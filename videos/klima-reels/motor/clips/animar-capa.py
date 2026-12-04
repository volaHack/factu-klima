#!/usr/bin/env python3
# Se corre con el entorno que tiene Pillow + soundfile: /home/user/herramientas/venv-media/bin/python
"""ANIMAR CAPA: el avatar presentador que HABLA con la voz real y las pegatinas que entran con cada palabra, en un vídeo
con canal alfa del largo del reel. Lo compone después motor/clips/componer.mjs encima del vídeo del kit.

  python motor/clips/animar-capa.py <proyecto>        → <proyecto>/final/capa-avatar.webm + capa-avatar.sonidos.json

Lee de <proyecto>/guion.json:
  "avatar": {"x": 20, "y": 1290, "escala": 0.62, "poses": [{"linea": 1, "pose": "sorpresa"}, {"palabra": "recuperó", "pose": "celebra"}]}
  "pegatinas": [{"img": "reloj", "palabra": "tarde", "x": 840, "y": 1420, "tam": 260, "giro": -8, "sonido": "pop"},
                {"img": "destello", "linea": 1, "x": 930, "y": 330, "tam": 110, "brillo": true, "hasta": 2.0}]
  Cada pegatina entra (salto con rebote) en su palabra/línea/segundo y sale al cambiar de escena (o en "hasta", segundos).
Y de palabras.json + voz.wav: la boca se abre según la voz de ese fotograma (cerrada / media / abierta), solo mientras
suena una palabra; parpadea cada 3-4,5 s; respira (balanceo suave), salta un poco con cada golpe de voz y hace «pop» al
cambiar de pose. Todo determinista (mismo resultado en cada render).
"""
import json, math, subprocess, sys
from pathlib import Path
import numpy as np
from PIL import Image

RAIZ = Path(__file__).resolve().parents[2]
AV = RAIZ / "personajes/avatar/habla"
PEG = RAIZ / "personajes/pegatinas"
W, H, FPS = 1080, 1920, 30


def limpia(s):
    import unicodedata
    s = unicodedata.normalize("NFD", str(s).lower())
    return "".join(c for c in s if c.isalnum() and not unicodedata.combining(c))


def main():
    proy = Path(sys.argv[1]).resolve()
    g = json.loads((proy / "guion.json").read_text(encoding="utf-8"))
    pal = json.loads((proy / "palabras.json").read_text(encoding="utf-8"))
    lineas = g["lineas"]
    ini_linea = {}
    for w in pal: ini_linea.setdefault(w["linea"], w["s"])
    escenas = sorted(ini_linea[i + 1] for i, ln in enumerate(lineas) if ln.get("escena") and (i + 1) in ini_linea)
    dur = pal[-1]["e"] + 0.45
    n = int(math.ceil(dur * FPS))

    def cuando(d):
        if "en" in d: return float(d["en"])
        if "linea" in d: return ini_linea[d["linea"]]
        hits = [w for w in pal if limpia(w["w"]) == limpia(d["palabra"])]
        if len(hits) < d.get("vez", 1): sys.exit(f"La palabra «{d['palabra']}» no está {d.get('vez', 1)} veces en palabras.json")
        return hits[d.get("vez", 1) - 1]["s"]

    def fin_escena(t):
        nxt = [e for e in escenas if e > t + 0.05]
        return nxt[0] if nxt else dur

    # ── voz: energía por fotograma ──
    import soundfile as sf
    y, sr = sf.read(proy / "voz.wav", always_2d=True); y = y.mean(1)
    hop = sr // FPS
    rms = np.array([np.sqrt(np.mean(y[i * hop:(i + 1) * hop] ** 2)) if i * hop < len(y) else 0 for i in range(n)])
    ref = np.percentile(rms[rms > 0], 90) if (rms > 0).any() else 1
    en_palabra = np.zeros(n, bool)
    for w in pal: en_palabra[int(w["s"] * FPS):int(w["e"] * FPS) + 1] = True

    # ── avatar ──
    A = g.get("avatar")
    cache = {}
    def av(pose, boca, ojo, esc):
        k = (pose, boca, ojo, round(esc, 3))
        if k not in cache:
            im = Image.open(AV / f"{pose}-{boca}-{ojo}.png").convert("RGBA")
            cache[k] = im.resize((max(1, int(im.width * esc)), max(1, int(im.height * esc))), Image.LANCZOS)
        return cache[k]
    poses = sorted(((cuando(p), p["pose"]) for p in (A or {}).get("poses", [])), key=lambda x: x[0]) if A else []
    rnd = np.random.default_rng(11)
    parpadeos = []; t = 1.8
    while t < dur: parpadeos.append(t); t += 3.0 + rnd.random() * 1.5

    # ── pegatinas ──
    pegs = []
    for i, p in enumerate(g.get("pegatinas", [])):
        t0 = cuando(p); h = p.get("hasta")
        t1 = (t0 + h) if isinstance(h, (int, float)) else (cuando(h) - 0.1) if isinstance(h, dict) else fin_escena(t0)
        im = Image.open(PEG / f"{p['img']}.png").convert("RGBA"); tam = p.get("tam", 240)
        pegs.append(dict(p, t0=t0, t1=t1, im=im.resize((tam, tam), Image.LANCZOS), fase=i * 0.77))
    sonidos = [{"t": round(p["t0"], 3), "sonido": p["sonido"], "vol": p.get("vol", 0.22)} for p in pegs if p.get("sonido")]

    def back(x, s=1.7):  # easeOutBack
        x = min(max(x, 0), 1) - 1; return 1 + (s + 1) * x ** 3 + s * x ** 2

    out = proy / "final" / "capa-avatar.webm"; out.parent.mkdir(exist_ok=True)
    ff = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                           "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-b:v", "0", "-crf", "32", "-row-mt", "1", "-deadline", "good",
                           "-cpu-used", "5", "-auto-alt-ref", "0", str(out)], stdin=subprocess.PIPE)
    boca_prev, hold = "c", 0
    for f in range(n):
        t = f / FPS
        cv = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        # pegatinas (detrás del avatar)
        for p in pegs:
            if not (p["t0"] - 0.01 <= t < p["t1"] + 0.2): continue
            a = (t - p["t0"]) / 0.42; sale = max(0.0, (t - p["t1"]) / 0.2)
            esc = back(a) * (1 - sale ** 2)
            if esc <= 0.02: continue
            fl = math.sin(2 * math.pi * (t + p["fase"]) / 2.3)
            if p.get("brillo"): esc *= 0.75 + 0.25 * (0.5 + 0.5 * math.sin(2 * math.pi * (t + p["fase"]) / 0.9))
            rot = p.get("giro", 0) + (1 - min(a, 1)) * -25 + 4 * fl + (t - p["t0"]) * (60 if p.get("brillo") else 0)
            im = p["im"].resize((max(1, int(p["im"].width * esc)), max(1, int(p["im"].height * esc))), Image.BICUBIC).rotate(rot, Image.BICUBIC, expand=True)
            cx, cy = p["x"], p["y"] + 10 * fl * (0 if p.get("brillo") else 1)
            cv.alpha_composite(im, (int(cx - im.width / 2), int(cy - im.height / 2)))
        # avatar
        if A:
            pose = poses[0][1] if poses else "hola"; tp = 0.0
            for (tc, pz) in poses:
                if tc <= t + 1e-6: pose, tp = pz, tc
            e = rms[f] / ref if en_palabra[f] else 0
            boca = "a" if e > 0.55 else "m" if e > 0.2 else "c"
            if boca != boca_prev and hold < 2: boca = boca_prev
            hold = hold + 1 if boca == boca_prev else 0; boca_prev = boca
            ojo = "x" if any(0 <= t - b < 0.1 for b in parpadeos) else "o"
            pop = 1 + 0.08 * math.exp(-(t - tp) * 7) * math.cos((t - tp) * 18) if t - tp < 0.8 else 1
            entra = min(1, t / 0.35); entra = 1 - (1 - entra) ** 3
            esc = A.get("escala", 0.62) * pop
            im = av(pose, boca, ojo, esc)
            rot = 1.6 * math.sin(2 * math.pi * t / 3.1)
            if abs(rot) > 0.05: im = im.rotate(rot, Image.BICUBIC, expand=True)
            base_w = 800 * A.get("escala", 0.62)
            x = A.get("x", 20) + base_w / 2 - im.width / 2
            yy = A.get("y", 1290) + (1 - entra) * 500 + 7 * math.sin(2 * math.pi * t / 1.7) - 10 * min(e, 1.2)
            cv.alpha_composite(im, (int(x), int(yy)))
        ff.stdin.write(cv.tobytes())
    ff.stdin.close(); ff.wait()
    if ff.returncode: sys.exit("ffmpeg falló")
    (proy / "final" / "capa-avatar.sonidos.json").write_text(json.dumps(sonidos, indent=1), encoding="utf-8")
    print(f"✓ capa del avatar y {len(pegs)} pegatinas ({n} fotogramas, {len(sonidos)} sonidos) → {out}")


if __name__ == "__main__":
    main()
