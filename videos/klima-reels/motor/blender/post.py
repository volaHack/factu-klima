#!/usr/bin/env python3
# Se corre con /home/user/herramientas/venv-media/bin/python (Pillow + numpy).
"""POST del estudio 3D: los fotogramas de Blender (720×1280) pasan a 1080×1920 con enfoque, grano de película y viñeta;
encima va el titular fijo (a resolución completa, nítido); se mezcla voz + música (que se aparta cuando habla) + un efecto
en cada acción, a −14 LUFS; y sale el MP4 de publicación.

  post.py <proyecto>                         → <proyecto>/final/<proyecto>-estudio.mp4
  post.py <proyecto> --prueba 20,250,470     → revision/estudio-post.jpg (esos fotogramas, ya acabados, en una hoja)
  post.py <proyecto> --json estudio-opus-post.json   → la versión «opus» (carpeta y salida las dice el JSON)
Lee <proyecto>/estudio-post.json (lo escribe estudio.py) y voz.wav. Si el JSON trae `cortes` (fotogramas donde cambia
de escena), cada corte se tapa con un barrido de rayas de colores con tinta, por debajo del titular."""
import json, math, subprocess, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

MOTOR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(MOTOR))
import escenario as ES   # titular(), fuentes y rutas de sonido compartidas con el motor 2D

W, H = 1080, 1920

def _vineta():
    y, x = np.mgrid[0:H, 0:W]; d = np.sqrt(((x - W / 2) / (W * 0.62)) ** 2 + ((y - H * 0.52) / (H * 0.62)) ** 2)
    return np.clip(1 - 0.38 * np.clip(d - 0.55, 0, 1) ** 1.6, 0, 1)[..., None].astype(np.float32)
VIN = None

# ── barrido de rayas entre escenas (estilo Opuscar: bandas planas con tinta, entran por la derecha y salen por la izquierda)
RAYAS = ('#ff4f93', '#ffd23f', '#5cc8ff', '#25214a', '#5edfb0', '#ff9c6b')
TINTA = '#25214a'
MEDIO = 7            # fotogramas a cada lado del corte

def _suave(q): return 4 * q ** 3 if q < 0.5 else 1 - (-2 * q + 2) ** 3 / 2

def rayas(im, t):
    """t ∈ [-1, 1]: -1 nada, 0 pantalla tapada, 1 nada otra vez. Seis bandas inclinadas, cada una con su retraso."""
    n, d = len(RAYAS), 0.09; sesgo = int(0.2 * H); ancho = (W + sesgo) / n
    capa = Image.new('RGBA', (W, H), (0, 0, 0, 0)); g = ImageDraw.Draw(capa)
    for i, c in enumerate(RAYAS):
        if t <= 0:
            q = min(1, max(0, (t + 1) * (1 + (n - 1) * d) - (n - 1 - i) * d)); dx = (1 - _suave(q)) * (W + sesgo) * 1.15
        else:
            q = min(1, max(0, t * (1 + (n - 1) * d) - (n - 1 - i) * d)); dx = -_suave(q) * (W + sesgo) * 1.15
        x0 = -sesgo + i * ancho + dx; x1 = x0 + ancho + 3
        pol = [(x0 + sesgo, 0), (x1 + sesgo, 0), (x1, H), (x0, H)]
        g.polygon(pol, fill=c)
        g.line(pol + [pol[0]], fill=TINTA, width=6, joint='curve')
    im.alpha_composite(capa)
    return im

# ── subtítulos palabra a palabra (para entenderlo también sin sonido) ─────────────────────────────────────────────
SUB_Y = int(H * 0.725)          # dentro de la zona segura: por debajo de las cifras 3D y por encima de la interfaz del reel
SUB_PX = 76
PUNT = '.,:;…'

def frases(pal, max_car=17, max_pal=3):
    """Agrupa las palabras en golpes de 1–3 (cortando en la puntuación), con su ventana de tiempo."""
    toks = []
    for w in pal:
        t = w['w'].strip()
        if not t: continue
        if toks and t.rstrip(PUNT) in ('%', '€') :      # «25» «%.» → «25%»
            toks[-1]['t'] += t.rstrip(PUNT); toks[-1]['e'] = w['e']; toks[-1]['fin'] = t[-1:] in PUNT; continue
        toks.append(dict(t=t.rstrip(',;:'), s=w['s'], e=w['e'], fin=t[-1:] in PUNT + '?!'))
    grupos, cur = [], []
    for k in toks:
        cur.append(k)
        if k['fin'] or len(cur) >= max_pal or len(' '.join(x['t'] for x in cur)) >= max_car:
            grupos.append(cur); cur = []
    if cur: grupos.append(cur)
    out = []
    for i, g in enumerate(grupos):
        sig = grupos[i + 1][0]['s'] if i + 1 < len(grupos) else g[-1]['e'] + 0.8
        out.append(dict(pal=g, desde=g[0]['s'] - 0.04, hasta=min(sig - 0.02, g[-1]['e'] + 0.45)))
    return out

def subtitulo(ui, frs, t):
    g = next((x for x in frs if x['desde'] <= t < x['hasta']), None)
    if not g: return
    tam = SUB_PX; f = ES.fuente(tam)
    palabras = [w['t'].rstrip('.…') if w['t'].rstrip('.…') else w['t'] for w in g['pal']]
    sep = f.getlength(' ')
    anchos = [f.getlength(w) for w in palabras]; total = sum(anchos) + sep * (len(palabras) - 1)
    while total > W - 200 and tam > 44:
        tam -= 4; f = ES.fuente(tam); sep = f.getlength(' '); anchos = [f.getlength(w) for w in palabras]; total = sum(anchos) + sep * (len(palabras) - 1)
    k = min(1.0, (t - g['desde']) / 0.12); sc = ES.back(k, 1.6) if k < 1 else 1.0
    lay = Image.new('RGBA', (int(total + 60), int(tam * 1.7)), (0, 0, 0, 0)); d = ImageDraw.Draw(lay)
    x = 30
    for w, a_, info in zip(palabras, anchos, g['pal']):
        dicha = info['s'] - 0.03 <= t
        col = '#ffd23f' if dicha and t < info['e'] + 0.08 else ('#ffffff' if dicha else '#e9e4f5')
        d.text((x + 5, tam * 0.2 + 7), w, font=f, fill=(20, 6, 14, 150))
        d.text((x, tam * 0.2), w, font=f, fill=col, stroke_width=max(7, tam // 9), stroke_fill='#1a0b14')
        x += a_ + sep
    if sc < 0.999: lay = lay.resize((max(2, int(lay.width * sc)), max(2, int(lay.height * sc))), Image.BILINEAR)
    ui.alpha_composite(lay, (int(W / 2 - lay.width / 2), int(SUB_Y - lay.height / 2)))

def acaba(im, t, tits, fr, cortes=(), frs=None):
    global VIN
    if VIN is None: VIN = _vineta()
    im = im.convert('RGB').resize((W, H), Image.LANCZOS).filter(ImageFilter.UnsharpMask(radius=1.6, percent=55, threshold=2))
    a = np.asarray(im).astype(np.float32) * VIN
    rng = np.random.default_rng(fr); a += rng.normal(0, 3.2, (H // 2, W // 2, 1)).repeat(2, 0).repeat(2, 1)
    im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).convert('RGBA')
    for c in cortes:
        if abs(fr - c) <= MEDIO:
            # el fotograma del corte (c) es el primero de la escena nueva: tapado justo entre c-1 y c
            im = rayas(im, (fr - c + 0.5) / (MEDIO + 0.5))
    cur = None
    for x in tits:
        if x['desde'] <= t: cur = x
    if cur or frs:
        ui = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        if cur: ES.titular(ui, cur.get('l1'), cur.get('l2'), cur.get('c2', '#ffd23f'), (t - cur['desde']) / 0.35 if cur['desde'] > 0.05 else 1)
        if frs: subtitulo(ui, frs, t)
        im.alpha_composite(ui)
    return im.convert('RGB')

def main():
    a = sys.argv[1:]; proy = Path(a[0]).resolve()
    nombre_json = a[a.index('--json') + 1] if '--json' in a else 'estudio-post.json'
    E = json.loads((proy / nombre_json).read_text(encoding='utf-8')); fps = E['fps']; tits = E['titular']
    cortes = E.get('cortes', []); carpeta = E.get('carpeta', 'frames3d'); sufijo = '' if carpeta == 'frames3d' else '-' + carpeta
    frs = frases(json.loads((proy / 'palabras.json').read_text(encoding='utf-8'))) if E.get('subtitulos') else None
    if '--prueba' in a:
        frs_sub = frs; frs = [int(x) for x in a[a.index('--prueba') + 1].split(',')]
        pref = 'opus' if carpeta != 'frames3d' else 'estudio'
        fotos = [acaba(Image.open(proy / 'revision' / f'{pref}-{f:04d}.png'), (f - 1) / fps, tits, f, cortes, frs_sub).resize((360, 640), Image.LANCZOS) for f in frs]
        hoja = Image.new('RGB', (360 * len(fotos), 640));
        for k, f in enumerate(fotos): hoja.paste(f, (360 * k, 0))
        hoja.save(proy / 'revision' / 'estudio-post.jpg', quality=88); print('✓', proy / 'revision' / 'estudio-post.jpg'); return
    frames = sorted((proy / 'final' / carpeta).glob('*.png')); n = len(frames)
    if n < E['frames']: print(f'aviso: hay {n} de {E["frames"]} fotogramas')
    mudo = proy / 'final' / f'estudio{sufijo}-mudo.mp4'
    ff = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(fps), '-i', '-',
                           '-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-pix_fmt', 'yuv420p', str(mudo)], stdin=subprocess.PIPE)
    for k, p in enumerate(frames):
        ff.stdin.write(acaba(Image.open(p), k / fps, tits, k + 1, cortes, frs).tobytes())
        if k % 150 == 0: print(f'  {k}/{n}', flush=True)
    ff.stdin.close(); ff.wait()
    dur = n / fps
    ev = [(round(max(0, t), 3), s, v) for t, s, v in E['sonidos'] if (ES.SFX / f'{s}.mp3').exists()]
    ins = ['-i', str(proy / 'voz.wav'), '-stream_loop', '-1', '-i', str(ES.MUS / E['musica'])]
    for _, s, _ in ev: ins += ['-i', str(ES.SFX / f'{s}.mp3')]
    clara = E.get('voz_clara', False)
    vz = ('[0:a]aresample=48000,highpass=f=85,equalizer=f=3200:width_type=o:width=1.3:g=3.5,equalizer=f=250:width_type=o:width=1.5:g=-2,'
          'acompressor=threshold=-20dB:ratio=3:attack=4:release=90:makeup=1.5,asplit=3[voz][llave][llave2]') if clara else '[0:a]aresample=48000,asplit=2[voz][llave]'
    fl = [vz, f"[1:a]aresample=48000,atrim=0:{dur:.2f},volume={E.get('vol_musica', 0.14)}[m0]",
          f"[m0][llave]sidechaincompress=threshold={0.02 if clara else 0.03}:ratio={8 if clara else 6}:attack=20:release=400[mus]"]
    mez = ['[voz]', '[mus]']; efs = []
    vol_ef = E.get('vol_efectos', 0.8 if clara else 1.0)
    for k, (t, s, v) in enumerate(ev):
        fl.append(f'[{2 + k}:a]aresample=48000,atrim=0:1.4,afade=t=out:st=1.0:d=0.4,adelay={int(t * 1000)}:all=1,volume={v * vol_ef:.3f}[e{k}]')
        (efs if clara else mez).append(f'[e{k}]')
    if clara and efs:
        # los efectos, en un bus: hueco en 1–4 kHz (donde se entienden las consonantes) y se apartan mientras habla
        fl.append(f"{''.join(efs)}amix=inputs={len(efs)}:duration=longest:normalize=0,equalizer=f=2600:width_type=o:width=1.6:g=-7[ef0]")
        fl.append('[ef0][llave2]sidechaincompress=threshold=0.02:ratio=5:attack=3:release=220[ef]'); mez.append('[ef]')
    fl.append(f"{''.join(mez)}amix=inputs={len(mez)}:duration=first:normalize=0,apad,atrim=0:{dur:.2f},loudnorm=I=-14:TP=-1.5:LRA=11,volume=1.6dB,alimiter=limit=0.8:level=false[a]")
    aud = proy / 'final' / f'estudio{sufijo}-audio.m4a'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *ins, '-filter_complex', ';'.join(fl), '-map', '[a]', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', str(aud)], check=True)
    out = proy / 'final' / E.get('salida', f'{proy.name}-estudio.mp4')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(mudo), '-i', str(aud), '-c:v', 'copy', '-c:a', 'copy', '-shortest', '-movflags', '+faststart', str(out)], check=True)
    print(f'✓ {out} · {dur:.1f} s · {len(ev)} efectos')

if __name__ == '__main__':
    main()
