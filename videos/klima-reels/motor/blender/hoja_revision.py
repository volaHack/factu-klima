#!/usr/bin/env python3
# Hoja de revisión de un render: los fotogramas donde pasa algo (cada sonido del guion de montaje y alrededor de cada
# corte), en miniatura y numerados, para mirarlos de un vistazo buscando fallos.
#   ~/herramientas/venv-media/bin/python hoja_revision.py <proyecto> estudio-opus-post.json [salida.jpg] [--desde N --hasta M]
import json, sys
from pathlib import Path
from PIL import Image, ImageDraw

a = sys.argv[1:]
proy = Path(a[0]); E = json.loads((proy / a[1]).read_text(encoding='utf-8'))
salida = Path(a[2]) if len(a) > 2 and not a[2].startswith('--') else proy / 'revision' / 'hoja-render.jpg'
desde = int(a[a.index('--desde') + 1]) if '--desde' in a else 1
hasta = int(a[a.index('--hasta') + 1]) if '--hasta' in a else E['frames']
carpeta = proy / 'final' / E.get('carpeta', 'frames3d')
fps = E['fps']
claves = sorted({1 + round(t * fps) + 4 for t, _, _ in E['sonidos']} | {c + d for c in E.get('cortes', []) for d in (-2, 2)})
claves = [f for f in claves if desde <= f <= hasta and (carpeta / f'{f:04d}.png').exists() and (carpeta / f'{f:04d}.png').stat().st_size > 0]
col, w, h = 8, 180, 320
filas = (len(claves) + col - 1) // col or 1
hoja = Image.new('RGB', (col * w, filas * (h + 18)), '#111')
g = ImageDraw.Draw(hoja)
for i, f in enumerate(claves):
    im = Image.open(carpeta / f'{f:04d}.png').convert('RGB').resize((w, h))
    x, y = (i % col) * w, (i // col) * (h + 18)
    hoja.paste(im, (x, y + 18)); g.text((x + 4, y + 3), f'{f}  {(f - 1) / fps:.2f}s', fill='#fff')
salida.parent.mkdir(parents=True, exist_ok=True)
hoja.save(salida, quality=82)
print('✓', salida, len(claves), 'fotogramas')
