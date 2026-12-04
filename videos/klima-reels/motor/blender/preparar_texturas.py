#!/usr/bin/env python3
# Texturas extra del estudio 3D (Pillow): sellos sueltos y pantallas del móvil recortadas de los dibujos de props.mjs.
#   ~/herramientas/venv-media/bin/python motor/blender/preparar_texturas.py  → personajes/estudio/*.png
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
RAIZ = Path(__file__).resolve().parents[2]; PJ = RAIZ / 'personajes'; OUT = PJ / 'estudio'; OUT.mkdir(exist_ok=True)
F = lambda t: ImageFont.truetype('/usr/share/fonts/opentype/inter/Inter-Black.otf', t)
def sello(txt, col, nombre):
    f = F(120); w = int(f.getlength(txt)) + 120; h = 220
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0)); g = ImageDraw.Draw(im)
    g.rounded_rectangle([12, 12, w - 12, h - 12], radius=30, outline=col, width=22)
    g.text((w / 2, h / 2 + 4), txt, font=f, fill=col, anchor='mm'); im.save(OUT / f'{nombre}.png')
sello('IMPAGADA', '#e8344a', 'sello-impagada'); sello('COBRADA', '#20b46a', 'sello-cobrada')
# pantallas del móvil: el interior blanco de los dibujos (552×1152 desde (64,44), escalados ×0,92 alrededor del centro)
for n in ['telefono-seguir', 'telefono-siguiendo'] + [f'telefono-compartir-{k}' for k in range(5)]:
    im = Image.open(PJ / 'props' / f'{n}.png').convert('RGBA'); W, H = im.size
    k = 0.92; cx, cy = W / 2, H / 2; x0 = cx + (64 - cx) * k; y0 = cy + (44 - cy) * k; x1 = cx + (616 - cx) * k; y1 = cy + (1196 - cy) * k
    im.crop((int(x0), int(y0), int(x1), int(y1))).save(OUT / f'pantalla-{n.replace("telefono-", "")}.png')
# pantalla con el aviso de factura vencida (lo que hace Klima: avisa sola de cada factura vencida)
W, H = 552, 1152; im = Image.new('RGBA', (W, H), '#1b1424'); g = ImageDraw.Draw(im)
g.text((W / 2, 150), '9:41', font=F(90), fill='#ffffff', anchor='mm')
g.text((W / 2, 230), 'viernes, 4 de diciembre', font=ImageFont.truetype('/usr/share/fonts/opentype/inter/Inter-SemiBold.otf', 30), fill='#c9bfd6', anchor='mm')
for i, (t1, t2) in enumerate((('Factura Nº 27 vencida', 'Hace 6 meses · 12.100 €'), ('Recordatorio enviado', 'Al cliente, por correo'))):
    y = 330 + i * 190
    g.rounded_rectangle([28, y, W - 28, y + 160], radius=36, fill='#ffffff')
    g.rounded_rectangle([52, y + 34, 140, y + 122], radius=22, fill='#ff5a93')
    g.text((96, y + 78), '!', font=F(60), fill='#ffffff', anchor='mm')
    g.text((166, y + 60), t1, font=ImageFont.truetype('/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf', 30), fill='#2b0d18', anchor='lm')
    g.text((166, y + 104), t2, font=ImageFont.truetype('/usr/share/fonts/opentype/inter/Inter-SemiBold.otf', 24), fill='#7a6a72', anchor='lm')
im.save(OUT / 'pantalla-aviso.png')
print('✓ texturas →', OUT)
