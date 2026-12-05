#!/usr/bin/env python3
# Revisión fotograma a fotograma de un reel ya renderizado (previsualización o final), escena por escena:
# una hoja por escena con un fotograma cada <paso>, y debajo de cada uno el tiempo, la palabra que está sonando
# en ese momento (palabras.json) y si cae un efecto de sonido. Sirve para comprobar de un vistazo la sincronía
# (que lo que pasa en pantalla caiga en su palabra), los cortes, lo que se sale del encuadre y lo que aparece raro.
#   ~/herramientas/venv-media/bin/python revisar.py <proyecto> <json_post> <carpeta_frames> [--paso 4]
#   → <proyecto>/revision/escena-XX.jpg
import json, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

a = sys.argv[1:]
proy = Path(a[0]); E = json.loads((proy / a[1]).read_text(encoding='utf-8')); carpeta = proy / a[2]
paso = int(a[a.index('--paso') + 1]) if '--paso' in a else 4
fps = E['fps']; pal = json.loads((proy / 'palabras.json').read_text(encoding='utf-8'))
F = ImageFont.truetype('/usr/share/fonts/opentype/inter/Inter-SemiBold.otf', 15)
sonidos = {1 + round(t * fps): n for t, n, _ in E['sonidos']}
limites = [1] + E.get('cortes', []) + [E['frames'] + 1]
def palabra(t):
    for w in pal:
        if w['s'] <= t <= w['e'] + 0.05: return w['w']
    return '·'
out = proy / 'revision'; out.mkdir(exist_ok=True)
for k in range(len(limites) - 1):
    f0, f1 = limites[k], limites[k + 1] - 1
    frs = [f for f in range(f0, f1 + 1, paso) if (carpeta / f'{f:04d}.png').exists() and (carpeta / f'{f:04d}.png').stat().st_size > 0]
    if not frs: continue
    col, w, h = 8, 200, 356
    filas = (len(frs) + col - 1) // col
    hoja = Image.new('RGB', (col * w, filas * (h + 40)), '#111'); g = ImageDraw.Draw(hoja)
    for i, f in enumerate(frs):
        x, y = (i % col) * w, (i // col) * (h + 40)
        hoja.paste(Image.open(carpeta / f'{f:04d}.png').convert('RGB').resize((w, h)), (x, y))
        t = (f - 1) / fps
        efecto = [n for fr, n in sonidos.items() if f <= fr < f + paso]
        g.text((x + 4, y + h + 2), f'{f}  {t:5.2f}s  «{palabra(t)}»', font=F, fill='#ffffff')
        if efecto: g.text((x + 4, y + h + 20), '♪ ' + ','.join(efecto), font=F, fill='#ffd23f')
    hoja.save(out / f'escena-{k:02d}.jpg', quality=82)
    print(f'✓ escena {k:02d}: fotogramas {f0}–{f1} ({len(frs)} en la hoja)')
