#!/usr/bin/env python3
# Pasa la textura de color de cada modelo de Poly Haven a «dibujo»: filtro de mediana (quita el grano de la foto),
# más saturación y luz, y pocos colores (manchas planas). Deja <nombre>_toon.png al lado de la original.
# Dentro de Blender, opus_poly.py usa esa textura con el sombreado de tres tonos, el semitono y la tinta de opus_lib.
#   ~/herramientas/venv-media/bin/python toonificar.py <carpeta_modelos> [--colores 12] [--rehacer]
import glob, os, sys
from PIL import Image, ImageEnhance, ImageFilter

a = sys.argv[1:]
raiz = a[0]
n = int(a[a.index('--colores') + 1]) if '--colores' in a else 12
rehacer = '--rehacer' in a

def toon(ruta, colores=n):
    sal = ruta.rsplit('.', 1)[0] + '_toon.png'
    if os.path.exists(sal) and not rehacer: return sal
    im = Image.open(ruta); alfa = im.getchannel('A') if im.mode in ('RGBA', 'LA') else None
    rgb = im.convert('RGB')
    if max(rgb.size) > 1024: rgb = rgb.resize((rgb.width * 1024 // max(rgb.size), rgb.height * 1024 // max(rgb.size)), Image.LANCZOS)
    rgb = rgb.filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.MedianFilter(5))
    rgb = ImageEnhance.Color(rgb).enhance(1.35)
    rgb = ImageEnhance.Brightness(rgb).enhance(1.07)
    rgb = ImageEnhance.Contrast(rgb).enhance(1.08)
    q = rgb.quantize(colors=colores, method=Image.Quantize.MEDIANCUT, kmeans=3).convert('RGB')
    q = q.filter(ImageFilter.ModeFilter(5))   # quita islas de un píxel: bordes de mancha limpios
    if alfa is not None:
        q = q.convert('RGBA'); q.putalpha(alfa.resize(q.size))
    q.save(sal); return sal

hechas = 0
for ruta in sorted(glob.glob(os.path.join(raiz, '*', 'textures', '*'))):
    nombre = os.path.basename(ruta).lower()
    if '_toon' in nombre or not ('diff' in nombre or 'albedo' in nombre or 'col' in nombre.split('_')[-2:][0]): continue
    toon(ruta); hechas += 1
print('✓', hechas, 'texturas de color pasadas a dibujo')
