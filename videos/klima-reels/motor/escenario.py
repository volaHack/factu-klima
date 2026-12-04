#!/usr/bin/env python3
# Se corre con el entorno que tiene Pillow + soundfile: /home/user/herramientas/venv-media/bin/python
"""ESCENARIO: reels con la vida de los que se hacen virales. La historia pasa en escenarios ilustrados (oficina, Hacienda,
azotea con lluvia, rayos, salón) con cámara viva; los personajes del reparto entran, cambian de gesto, tiemblan y celebran;
los objetos vuelan, caen y reciben sellos que golpean; llueve, vuelan billetes y saltan destellos; arriba hay un titular fijo y
las cifras salen en placas que cuentan. Todo se engancha a las palabras de la voz real (palabras.json).

  python motor/escenario.py <proyecto> [--prueba 1.5,6,12]     → <proyecto>/final/<proyecto>.mp4 (o revision/escenario.jpg)

Lee <proyecto>/guion.json → "escenario" (ver documental/METODO.md) + palabras.json + voz.wav. Determinista.
Tiempos: {"linea": n} · {"palabra": "texto", "vez": 1} · {"en": segundos}, con "mas": desfase opcional. Un número = línea.
"""
import json, math, subprocess, sys, unicodedata
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

RAIZ = Path(__file__).resolve().parents[1]
PJ = RAIZ / "personajes"
SFX = Path(__import__("os").environ.get("KLIMA_AUDIO", str(RAIZ.parent / "klima-historia-animada/public"))) / "sfx"
MUS = SFX.parent / "musica"
W, H, FPS = 1080, 1920, 30
MW, MH = 1188, 2112
OX, OY = (MW - W) // 2, (MH - H) // 2
FUENTES = {"black": "/usr/share/fonts/opentype/inter/Inter-Black.otf", "bold": "/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf"}

# ── utilidades ───────────────────────────────────────────────────────────────────────────────────────────────────────
def limpia(s):
    s = unicodedata.normalize("NFD", str(s).lower())
    return "".join(c for c in s if c.isalnum() and not unicodedata.combining(c))
def cl(x, a=0.0, b=1.0): return max(a, min(b, x))
def back(x, s=1.7): x = cl(x) - 1; return 1 + (s + 1) * x ** 3 + s * x ** 2
def ocub(x): x = cl(x); return 1 - (1 - x) ** 3
def inout(x): x = cl(x); return x * x * (3 - 2 * x)
def lerp(a, b, k): return a + (b - a) * k

_f = {}
def fuente(tam, peso="black"):
    k = (tam, peso)
    if k not in _f: _f[k] = ImageFont.truetype(FUENTES[peso], tam)
    return _f[k]
_img = {}
def img(ruta):
    if ruta not in _img: _img[ruta] = Image.open(PJ / f"{ruta}.png").convert("RGBA")
    return _img[ruta]
_esc = {}
def escalada(ruta, ancho, giro=0):
    ancho = max(2, int(round(ancho / 2) * 2)); giro = int(round(giro))
    k = (ruta, ancho, giro)
    if k not in _esc:
        im = img(ruta); alto = max(2, int(im.height * ancho / im.width))
        e = im.resize((ancho, alto), Image.BILINEAR if ancho < im.width * 0.5 else Image.LANCZOS)
        if giro: e = e.rotate(giro, Image.BICUBIC, expand=True)
        if len(_esc) > 3000: _esc.clear()
        _esc[k] = e
    return _esc[k]
def pega(cv, im, cx, cy, alfa=1.0):
    if alfa <= 0.01: return
    if alfa < 0.99:
        im = im.copy(); a = im.getchannel("A").point(lambda v: int(v * alfa)); im.putalpha(a)
    cv.alpha_composite(im, (int(cx - im.width / 2) + OX, int(cy - im.height / 2) + OY)) if -im.width < cx + OX < MW + im.width and -im.height < cy + OY < MH + im.height else None

def miles(n): return f"{abs(int(round(n))):,}".replace(",", ".")

# ── reloj de la voz ──────────────────────────────────────────────────────────────────────────────────────────────────
class Reloj:
    def __init__(s, pal):
        s.pal = pal; s.ini = {}
        for w in pal: s.ini.setdefault(w["linea"], w["s"])
    def __call__(s, r, base=0.0):
        if r is None: return base
        if isinstance(r, (int, float)) and not isinstance(r, bool): return s.ini[int(r)]
        if isinstance(r, str): r = {"palabra": r}
        mas = r.get("mas", 0)
        if "en" in r: return r["en"] + mas
        if "linea" in r: return s.ini[r["linea"]] + mas
        hits = [w for w in s.pal if limpia(w["w"]) == limpia(r["palabra"])]
        v = r.get("vez", 1)
        if len(hits) < v: sys.exit(f"La palabra «{r['palabra']}» no aparece {v} veces en palabras.json")
        return hits[v - 1]["s"] + mas

# ── elementos ────────────────────────────────────────────────────────────────────────────────────────────────────────
class Personaje:
    def __init__(s, d, R, t0, t1):
        s.d = d; s.t0 = R(d.get("en"), t0); s.t1 = R(d.get("sale_en"), t1) if d.get("sale_en") else t1
        s.poses = sorted([(R(p[0], t0) if p[0] is not None else t0, p[1]) for p in d["poses"]], key=lambda x: x[0])
        s.tiembla = [(R(a, t0), dur) for a, dur in d.get("tiembla", [])]
        s.fase = (hash(d["quien"]) % 100) / 37
    def sonidos(s): return [(s.t0, s.d["sonido"], s.d.get("vol", 0.3))] if s.d.get("sonido") else []
    def dibuja(s, cv, t):
        d = s.d
        if t < s.t0 - 0.01 or t > s.t1 + 0.45: return
        pose, tp = s.poses[0][1], s.poses[0][0]
        for tc, pz in s.poses:
            if tc <= t: pose, tp = pz, tc
        esc = d.get("escala", 0.62); x, y = d["x"], d["y"]
        ent = d.get("entra", "pop"); k = (t - s.t0) / 0.45
        sc = 1.0
        if ent == "pop": sc = back(k) if k < 1 else 1
        elif ent in ("izq", "der"): x += (1 - ocub(k)) * (-700 if ent == "izq" else 700)
        elif ent == "abajo": y += (1 - ocub(k)) * 900
        if t > s.t1:
            q = (t - s.t1) / 0.4; sal = d.get("sale", "der")
            if sal in ("izq", "der"): x += ocub(q) * (-900 if sal == "izq" else 900)
            else: sc *= 1 - ocub(q)
        if 0 <= t - tp < 0.6 and tp > s.t0 + 0.05: sc *= 1 + 0.09 * math.exp(-(t - tp) * 7) * math.cos((t - tp) * 20)
        y += 7 * math.sin(2 * math.pi * t / 1.7 + s.fase)
        if pose == "celebra": y -= abs(math.sin((t - tp) * 7)) * 26
        for a, dur in s.tiembla:
            if a <= t < a + dur: x += 9 * math.sin(t * 75); y += 4 * math.sin(t * 53)
        giro = 2.0 * math.sin(2 * math.pi * t / 3.1 + s.fase)
        ancho = 800 * esc * sc
        if ancho < 4: return
        im = escalada(f"reparto/{d['quien']}-{pose}", ancho, giro)
        if d.get("espejo"): im = im.transpose(Image.FLIP_LEFT_RIGHT)
        pega(cv, im, x, y - im.height / 2)

class Objeto:
    def __init__(s, d, R, t0, t1):
        s.d = d; s.t0 = R(d.get("en"), t0); s.t1 = R(d.get("hasta"), t1) if d.get("hasta") is not None else t1
        s.cambios = sorted([(R(c[0], t0), c[1], c[2] if len(c) > 2 else None) for c in d.get("cambia", [])], key=lambda x: x[0])
        s.vuelo = d.get("vuela_a"); s.tv = R(s.vuelo["en"], t0) if s.vuelo else None
        s.toques = [R(r, t0) for r in d.get("toca", [])]
        s.fase = (hash(d["img"]) % 100) / 23
    def sonidos(s):
        o = [(s.t0, s.d["sonido"], s.d.get("vol", 0.3))] if s.d.get("sonido") else []
        o += [(tc, "golpe" if tipo == "sello" else "pop", 0.45 if tipo == "sello" else 0.25) for tc, _, tipo in s.cambios if tipo != "mudo"]
        if s.vuelo and s.vuelo.get("sonido"): o.append((s.tv, s.vuelo["sonido"], 0.3))
        o += [(tt, "clic", 0.4) for tt in s.toques]
        return o
    def golpes(s): return [tc for tc, _, tipo in s.cambios if tipo == "sello"]
    def dibuja(s, cv, t):
        d = s.d
        if t < s.t0 - 0.01 or t > s.t1 + 0.3: return
        ruta = d["img"]; tc_ult = None; tipo = None
        for tc, r2, tp in s.cambios:
            if tc <= t: ruta, tc_ult, tipo = r2, tc, tp
        x, y, tam = d["x"], d["y"], d.get("tam", 300)
        k = (t - s.t0) / 0.42; ent = d.get("entra", "pop"); sc = 1.0; giro = d.get("giro", 0)
        if ent == "pop": sc = back(k); giro += (1 - cl(k)) * -25
        elif ent == "cae": y -= (1 - back(k, 1.2)) * 1100
        elif ent == "vuela" and "desde" in d: x, y = lerp(d["desde"][0], x, ocub(k)), lerp(d["desde"][1], y, ocub(k)); giro += (1 - cl(k)) * 40
        if tc_ult is not None and tipo == "sello" and t - tc_ult < 0.35: sc *= 1 + 0.18 * (1 - (t - tc_ult) / 0.35) ** 2
        if s.vuelo and t >= s.tv:
            q = ocub((t - s.tv) / s.vuelo.get("dur", 0.7)); x, y = lerp(x, s.vuelo["a"][0], q), lerp(y, s.vuelo["a"][1], q) - math.sin(q * math.pi) * s.vuelo.get("arco", 120)
            sc *= lerp(1, s.vuelo.get("escala", 1), q); giro += q * s.vuelo.get("giro", 0)
        for tt in s.toques:
            if 0 <= t - tt < 0.25: sc *= 1 - 0.12 * math.sin((t - tt) / 0.25 * math.pi)
        if d.get("flota", True): y += 9 * math.sin(2 * math.pi * (t + s.fase) / 2.3); giro += 2.5 * math.sin(2 * math.pi * (t + s.fase) / 2.9)
        if d.get("brillo"): sc *= 0.8 + 0.2 * math.sin(2 * math.pi * (t + s.fase) / 0.9); giro += (t - s.t0) * 70
        if t > s.t1: sc *= 1 - ocub((t - s.t1) / 0.25)
        if sc * tam < 4: return
        pega(cv, escalada(ruta, tam * sc, giro), x, y)

ESTILOS = {"rojo": ("#e8344a", "#ffffff"), "verde": ("#20b46a", "#ffffff"), "amarillo": ("#ffd23f", "#2b0d18"), "oscuro": ("#1c1024", "#ffd23f"),
           "blanco": ("#fffaf6", "#2b0d18"), "rosa": ("#ff5a93", "#ffffff")}
class Placa:
    """Placa de texto o cifra (con cuenta opcional), al estilo de los rótulos de los reels virales."""
    def __init__(s, d, R, t0, t1):
        s.d = d; s.t0 = R(d.get("en"), t0); s.t1 = R(d.get("hasta"), t1) if d.get("hasta") is not None else t1
    def sonidos(s): return [(s.t0, s.d.get("sonido", "pop"), s.d.get("vol", 0.3))] if s.d.get("sonido", "pop") else []
    def texto(s, t):
        c = s.d.get("cuenta")
        if not c: return s.d["texto"]
        q = ocub((t - s.t0) / c.get("dur", 0.9)); v = lerp(c["de"], c["a"], q)
        return f"{c.get('pre', '')}{miles(v)}{c.get('suf', ' €')}"
    def dibuja(s, cv, t, ui):
        d = s.d
        if t < s.t0 - 0.01 or t > s.t1 + 0.25: return
        k = (t - s.t0) / 0.35; sc = back(k, 2.2)
        if t > s.t1: sc *= 1 - ocub((t - s.t1) / 0.22)
        if d.get("late"): sc *= 1 + 0.035 * math.sin((t - s.t0) * 9)
        if sc < 0.05: return
        tam = d.get("tam", 110); fondo, tinta = ESTILOS[d.get("estilo", "oscuro")]
        txt = s.texto(t); f = fuente(tam); bb = f.getbbox(txt); tw, th = bb[2] - bb[0], bb[3] - bb[1]
        sub = d.get("sub"); fs = fuente(int(tam * 0.3), "bold") if sub else None
        pw, ph = tw + tam * 0.7, th + tam * 0.62 + (tam * 0.42 if sub else 0)
        lay = Image.new("RGBA", (int(pw + 40), int(ph + 40)), (0, 0, 0, 0)); g = ImageDraw.Draw(lay)
        g.rounded_rectangle([20 + 8, 20 + 12, 20 + pw + 8, 20 + ph + 12], radius=int(tam * 0.32), fill=(20, 6, 14, 110))
        g.rounded_rectangle([20, 20, 20 + pw, 20 + ph], radius=int(tam * 0.32), fill=fondo, outline="#2b0d18", width=max(4, tam // 16))
        g.text((20 + (pw - tw) / 2 - bb[0], 20 + tam * 0.31 - bb[1]), txt, font=f, fill=tinta)
        if sub: g.text((20 + pw / 2, 20 + ph - tam * 0.3), sub, font=fs, fill=tinta, anchor="mm")
        giro = d.get("giro", -3) + (1 - cl(k)) * -12
        lay = lay.resize((max(2, int(lay.width * sc)), max(2, int(lay.height * sc))), Image.BILINEAR).rotate(giro, Image.BICUBIC, expand=True)
        ui.alpha_composite(lay, (int(d["x"] - lay.width / 2), int(d["y"] - lay.height / 2)))

class Particulas:
    def __init__(s, d, R, t0, t1):
        s.d = d; s.t0 = R(d.get("en"), t0); s.t1 = R(d.get("hasta"), t1) if d.get("hasta") is not None else t1
        rnd = np.random.default_rng(d.get("semilla", 3)); n = d.get("n", 60)
        s.p = rnd.random((n, 6))
    def sonidos(s): return [(s.t0, s.d["sonido"], s.d.get("vol", 0.35))] if s.d.get("sonido") else []
    def dibuja(s, cv, t):
        d = s.d; tipo = d["clase"]
        if t < s.t0 or t > s.t1 + 1.5: return
        e = t - s.t0
        if tipo == "lluvia":
            g = ImageDraw.Draw(cv)
            for a, b, c, *_ in s.p:
                vy = 2600 + 900 * c; y = (b * MH + e * vy) % (MH + 200) - 100; x = (a * (MW + 300) - 150 + (y * 0.12)) % (MW + 100)
                if t > s.t1 and y > (t - s.t1) * 2000: continue
                g.line([(x, y), (x - 9, y + 70)], fill=(190, 205, 255, 150), width=3)
        elif tipo in ("lanza",):     # sprites que vuelan de "desde" a "hacia" en arco, uno tras otro (billetes, aviones...)
            dur = d.get("dur", 0.9); esc = d.get("cada", 0.09)
            for i, (a, b, c, dd, *_ ) in enumerate(s.p):
                ti = s.t0 + i * esc
                if ti > s.t1: break
                q = (t - ti) / dur
                if not (0 <= q <= 1): continue
                x0, y0 = d["desde"][0] + (a - .5) * d.get("abre", 160), d["desde"][1] + (b - .5) * 80
                x1, y1 = d["hacia"][0] + (c - .5) * d.get("cierra", 120), d["hacia"][1] + (dd - .5) * 60
                qq = inout(q); x, y = lerp(x0, x1, qq), lerp(y0, y1, qq) - math.sin(q * math.pi) * d.get("arco", 260)
                tam = d.get("tam", 150) * (1 - 0.35 * q) * (0.85 + 0.3 * a)
                pega(cv, escalada(d["img"], tam, (a - .5) * 70 + q * 200 * (1 if b > .5 else -1)), x, y, 1 - max(0, q - 0.85) / 0.15)
        elif tipo == "lluvia_img":   # billetes/monedas que caen girando por toda la pantalla
            for i, (a, b, c, dd, *_ ) in enumerate(s.p):
                ti = s.t0 + b * d.get("reparte", 1.2)
                q = t - ti
                if q < 0 or ti > s.t1: continue
                y = -200 + q * (900 + 700 * c); x = a * W + 60 * math.sin(q * 3 + dd * 6)
                if y > H + 200: continue
                pega(cv, escalada(d["img"], d.get("tam", 140) * (0.7 + 0.5 * dd), (q * 160 * (1 if c > .5 else -1)) + dd * 90), x, y)
        elif tipo == "destellos":
            for i, (a, b, c, dd, *_ ) in enumerate(s.p[: d.get("n", 8)]):
                ph = (e * (0.9 + c) + dd) % 1.6
                if ph > 1: continue
                sc = math.sin(ph * math.pi)
                x0, y0, x1, y1 = d.get("zona", [80, 500, 1000, 1300])
                pega(cv, escalada("pegatinas/destello", 40 + 90 * sc * (0.6 + 0.6 * a), e * 90), lerp(x0, x1, a), lerp(y0, y1, b))
        elif tipo == "confeti":
            g = ImageDraw.Draw(cv); cols = ["#ff5a93", "#ffd23f", "#2fbf71", "#5aa9ff", "#ff8a3d", "#ffffff"]
            for i, (a, b, c, dd, ee, ff) in enumerate(s.p):
                q = e - b * 0.3
                if q < 0: continue
                x = OX + a * W + math.sin(q * 4 + dd * 7) * 60; y = OY - 50 + q * (520 + 480 * c) - (1 - min(q, 1)) * 0
                if y > MH: continue
                ang = q * 7 + ee * 6; w2, h2 = 12 + 10 * ff, 26
                pts = [(x + math.cos(ang) * w2 - math.sin(ang) * h2 * .4, y + math.sin(ang) * w2 + math.cos(ang) * h2 * .4),
                       (x - math.cos(ang) * w2 - math.sin(ang) * h2 * .4, y - math.sin(ang) * w2 + math.cos(ang) * h2 * .4),
                       (x - math.cos(ang) * w2 + math.sin(ang) * h2 * .4, y - math.sin(ang) * w2 - math.cos(ang) * h2 * .4),
                       (x + math.cos(ang) * w2 + math.sin(ang) * h2 * .4, y + math.sin(ang) * w2 - math.cos(ang) * h2 * .4)]
                g.polygon(pts, fill=cols[i % len(cols)])

def rayos(cv, t, cx=594, cy=900, color=(255, 255, 255, 46)):
    lay = Image.new("RGBA", (MW, MH), (0, 0, 0, 0)); g = ImageDraw.Draw(lay); R = 2600; n = 18; a0 = t * 0.35
    for i in range(n):
        a = a0 + i * 2 * math.pi / n; b = a + math.pi / n
        g.polygon([(cx, cy), (cx + R * math.cos(a), cy + R * math.sin(a)), (cx + R * math.cos(b), cy + R * math.sin(b))], fill=color)
    cv.alpha_composite(lay)

# ── titular fijo ─────────────────────────────────────────────────────────────────────────────────────────────────────
def titular(ui, l1, l2, c2, k):
    for txt, y, tam, col in ((l1, 230, 66, "#ffffff"), (l2, 330, 96, c2)):
        if not txt: continue
        f = fuente(tam); tw = f.getlength(txt)
        while tw > W - 90 and tam > 40: tam -= 4; f = fuente(tam); tw = f.getlength(txt)
        sc = back(k, 2.0)
        lay = Image.new("RGBA", (int(tw + 60), int(tam * 1.6)), (0, 0, 0, 0)); g = ImageDraw.Draw(lay)
        g.text((30 + 6, tam * 0.2 + 8), txt, font=f, fill=(20, 6, 14, 150))
        g.text((30, tam * 0.2), txt, font=f, fill=col, stroke_width=max(6, tam // 10), stroke_fill="#1a0b14")
        if sc < 0.999: lay = lay.resize((max(2, int(lay.width * sc)), max(2, int(lay.height * sc))), Image.BILINEAR)
        ui.alpha_composite(lay, (int(W / 2 - lay.width / 2), int(y - lay.height / 2)))

# ── el reel ──────────────────────────────────────────────────────────────────────────────────────────────────────────
def main():
    a = sys.argv[1:]; proy = Path(a[0]).resolve()
    prueba = [float(x) for x in a[a.index("--prueba") + 1].split(",")] if "--prueba" in a else None
    g = json.loads((proy / "guion.json").read_text(encoding="utf-8")); E = g["escenario"]
    pal = json.loads((proy / "palabras.json").read_text(encoding="utf-8")); R = Reloj(pal)
    dur = pal[-1]["e"] + E.get("cola", 0.7); n = int(math.ceil(dur * FPS))
    escenas = []
    for i, es in enumerate(E["escenas"]):
        t0 = R(es["desde"])
        escenas.append(dict(es, t0=t0))
    for i, es in enumerate(escenas): es["t1"] = escenas[i + 1]["t0"] if i + 1 < len(escenas) else dur
    for es in escenas:
        es["items"] = []
        for it in es.get("elementos", []):
            K = {"personaje": Personaje, "objeto": Objeto, "placa": Placa, "particulas": Particulas}[it["tipo"]]
            es["items"].append(K(it, R, es["t0"], es["t1"]))
        es["golpes"] = [R(r) for r in es.get("golpes", [])] + [x for o in es["items"] if isinstance(o, Objeto) for x in o.golpes()]
    tits = sorted([(R(x["desde"]), x) for x in E.get("titular", [])], key=lambda y: y[0])
    fondos = {}
    def fondo(nombre):
        if nombre not in fondos: fondos[nombre] = Image.open(PJ / "fondos" / f"{nombre}.png").convert("RGBA")
        return fondos[nombre]

    def mundo(es, t):
        cv = fondo(es["fondo"]).copy()
        if es["fondo"] == "rayos" or es.get("rayos"): rayos(cv, t)
        capas = sorted(es["items"], key=lambda o: o.d.get("z", 0))
        for o in capas:
            if not isinstance(o, Placa): o.dibuja(cv, t)
        # cámara: acercamiento lento + golpes (zoom y temblor) + respiración
        k = inout((t - es["t0"]) / max(0.5, es["t1"] - es["t0"])); z0, z1 = es.get("zoom", [1.0, 1.07])
        z = lerp(z0, z1, k); dx = lerp(*es.get("pan_x", [0, 0]), k); dy = lerp(*es.get("pan_y", [0, 0]), k)
        for gt in es["golpes"]:
            if 0 <= t - gt < 0.35: q = 1 - (t - gt) / 0.35; z += 0.05 * q; dx += 16 * q * math.sin(t * 90); dy += 10 * q * math.sin(t * 70)
        dx += 6 * math.sin(t * 0.9); dy += 5 * math.sin(t * 0.7)
        cw, ch = W / z, H / z; cx, cy = MW / 2 + dx, MH / 2 + dy
        box = (cx - cw / 2, cy - ch / 2, cx + cw / 2, cy + ch / 2)
        return cv.resize((W, H), Image.BILINEAR, box=box)

    def ui(es, t, base):
        u = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        for o in es["items"]:
            if isinstance(o, Placa): o.dibuja(None, t, u)
        cur = None
        for tt, x in tits:
            if tt <= t: cur = (tt, x)
        if cur: titular(u, cur[1].get("l1"), cur[1].get("l2"), cur[1].get("c2", "#ffd23f"), (t - cur[0]) / 0.35 if cur[0] > 0.05 else 1)
        base.alpha_composite(u)
        return base

    def cuadro(t):
        i = max(j for j, es in enumerate(escenas) if es["t0"] <= t + 1e-6) if any(es["t0"] <= t + 1e-6 for es in escenas) else 0
        es = escenas[i]; fr = mundo(es, t)
        tr = es.get("trans", "barrido"); q = (t - es["t0"]) / 0.24
        if i > 0 and q < 1 and tr != "corte":
            prev = mundo(escenas[i - 1], es["t0"] - 0.01)
            if tr == "barrido":
                off = int(ocub(q) * W)
                comp = Image.new("RGBA", (W, H)); comp.paste(prev, (-off, 0)); comp.paste(fr, (W - off, 0))
                blur = comp.resize((W // 6, H), Image.BILINEAR).resize((W, H), Image.BILINEAR)
                fr = Image.blend(comp, blur, 0.65 * math.sin(q * math.pi))
            elif tr == "zoom":
                z = 1 + 0.35 * (1 - ocub(q)); cw, ch = W / z, H / z
                fr = Image.blend(prev, fr.resize((W, H), Image.BILINEAR, box=(W / 2 - cw / 2, H / 2 - ch / 2, W / 2 + cw / 2, H / 2 + ch / 2)), ocub(q))
            elif tr == "flash":
                fr = Image.blend(fr, Image.new("RGBA", (W, H), (255, 255, 255, 255)), 0.8 * (1 - q))
        return ui(es, t, fr)

    if prueba:
        fotos = [cuadro(t).convert("RGB").resize((360, 640), Image.LANCZOS) for t in prueba]
        cols = min(4, len(fotos)); filas = math.ceil(len(fotos) / cols)
        hoja = Image.new("RGB", (cols * 360, filas * 640), "black")
        for k, f in enumerate(fotos): hoja.paste(f, ((k % cols) * 360, (k // cols) * 640))
        (proy / "revision").mkdir(exist_ok=True); hoja.save(proy / "revision" / "escenario.jpg", quality=88)
        print("✓", proy / "revision" / "escenario.jpg"); return

    fin = proy / "final"; fin.mkdir(exist_ok=True); mudo = fin / "escenario-mudo.mp4"
    ff = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                           "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", str(mudo)], stdin=subprocess.PIPE)
    for f in range(n):
        ff.stdin.write(cuadro(f / FPS).convert("RGB").tobytes())
        if f % 150 == 0: print(f"  {f}/{n}", flush=True)
    ff.stdin.close(); ff.wait()

    # ── audio: voz + música baja que se aparta cuando habla + un efecto en cada acción ──
    ev = []
    for es in escenas:
        if es.get("sonido"): ev.append((es["t0"], es["sonido"], es.get("vol", 0.3)))
        elif es is not escenas[0]: ev.append((es["t0"] - 0.05, "whoosh", 0.22))
        for o in es["items"]: ev += o.sonidos()
    ev = [(round(max(0, tt), 3), s, v) for tt, s, v in ev if (SFX / f"{s}.mp3").exists()]
    musica = E.get("musica")
    ins = ["-i", str(proy / "voz.wav")]
    if musica: ins += ["-stream_loop", "-1", "-i", str(MUS / musica)]
    for _, s, _ in ev: ins += ["-i", str(SFX / f"{s}.mp3")]
    fl = ["[0:a]aresample=48000,asplit=2[voz][llave]"]
    mezcla = ["[voz]"]
    j0 = 1
    if musica:
        fl.append(f"[1:a]aresample=48000,atrim=0:{dur:.2f},volume={E.get('vol_musica', 0.16)}[m0]")
        fl.append("[m0][llave]sidechaincompress=threshold=0.03:ratio=6:attack=20:release=400[mus]"); mezcla.append("[mus]"); j0 = 2
    else: fl.append("[llave]anullsink")
    for k, (tt, s, v) in enumerate(ev):
        fl.append(f"[{j0 + k}:a]aresample=48000,atrim=0:1.4,afade=t=out:st=1.0:d=0.4,adelay={int(tt * 1000)}:all=1,volume={v}[e{k}]"); mezcla.append(f"[e{k}]")
    fl.append(f"{''.join(mezcla)}amix=inputs={len(mezcla)}:duration=first:normalize=0,apad,atrim=0:{dur:.2f},loudnorm=I=-14:TP=-1.5:LRA=11[a]")
    aud = fin / "escenario-audio.m4a"
    r = subprocess.run(["ffmpeg", "-v", "error", "-y", *ins, "-filter_complex", ";".join(fl), "-map", "[a]", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", str(aud)])
    if r.returncode: sys.exit("falló la mezcla de audio")
    out = fin / f"{proy.name}.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(mudo), "-i", str(aud), "-c:v", "copy", "-c:a", "copy", "-shortest", "-movflags", "+faststart", str(out)], check=True)
    print(f"✓ {out} · {dur:.1f} s · {len(ev)} efectos de sonido")

if __name__ == "__main__":
    main()
