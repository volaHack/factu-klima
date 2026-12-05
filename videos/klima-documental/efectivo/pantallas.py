#!/usr/bin/env python3
# Pantallas del móvil y billetes del reel del efectivo (PIL). El logotipo es el archivo OFICIAL (icon-512.png).
#   ~/herramientas/venv-media/bin/python pantallas.py
import os
from PIL import Image, ImageDraw, ImageFont

PROY = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(PROY, 'piezas'); os.makedirs(OUT, exist_ok=True)
APP = os.path.normpath(os.path.join(PROY, '../../../Sistema-Verifactu-Facturación/facturacion-app/public'))
FD = '/usr/share/fonts/opentype/inter/'
def F(peso, t): return ImageFont.truetype(FD + f'Inter-{peso}.otf', t)
W, H = 900, 1950
TINTA = '#25214a'; ROSA = '#ff4f93'; VERDE = '#1fbf75'; FONDO = '#fbf6f2'

def logo(tam):
    return Image.open(os.path.join(APP, 'icon-512.png')).convert('RGBA').resize((tam, tam), Image.LANCZOS)

def barra(d):
    d.text((70, 52), '9:41', font=F('SemiBold', 40), fill=TINTA)
    for i, h in enumerate((14, 22, 30, 38)): d.rounded_rectangle((W - 250 + i * 22, 90 - h, W - 236 + i * 22, 90), 4, fill=TINTA)
    d.rounded_rectangle((W - 150, 58, W - 80, 92), 9, outline=TINTA, width=4); d.rounded_rectangle((W - 145, 63, W - 100, 87), 5, fill=TINTA)

def centrado(d, y, txt, f, color):
    w = d.textlength(txt, font=f); d.text(((W - w) / 2, y), txt, font=f, fill=color)

def boton(d, y, txt, fondo, color='#ffffff', icono=None):
    d.rounded_rectangle((70, y, W - 70, y + 140), 44, fill=fondo)
    centrado(d, y + 42, txt, F('Bold', 50), color)

def pago():
    im = Image.new('RGB', (W, H), FONDO); d = ImageDraw.Draw(im); barra(d)
    im.paste(logo(120), (70, 150), logo(120)); d.text((210, 168), 'KlimaFacturas', font=F('Bold', 46), fill=TINTA)
    d.text((210, 224), 'Factura con enlace de pago', font=F('Medium', 32), fill='#6b5a60')
    d.rounded_rectangle((70, 330, W - 70, 1040), 40, fill='#ffffff', outline='#eadfd8', width=4)
    d.text((120, 380), 'Fontanería Ruiz', font=F('Bold', 52), fill=TINTA)
    d.text((120, 450), 'Factura FAC-2026-0042', font=F('Medium', 36), fill='#6b5a60')
    for i, (a, b) in enumerate((('Reparación de fuga', '1.239,67 €'), ('IVA 21 %', '260,33 €'))):
        y = 560 + i * 80; d.text((120, y), a, font=F('Medium', 38), fill=TINTA)
        w = d.textlength(b, font=F('SemiBold', 38)); d.text((W - 120 - w, y), b, font=F('SemiBold', 38), fill=TINTA)
    d.line((120, 740, W - 120, 740), fill='#eadfd8', width=4)
    d.text((120, 790), 'Total', font=F('Bold', 46), fill=TINTA)
    w = d.textlength('1.500,00 €', font=F('Black', 92)); d.text((W - 120 - w, 760), '1.500,00 €', font=F('Black', 92), fill=TINTA)
    d.rounded_rectangle((120, 920, 450, 990), 35, fill='#fdeef2'); d.text((150, 932), 'Con factura', font=F('Bold', 36), fill=ROSA)
    boton(d, 1120, 'Pagar con Bizum', '#1fbfb3')
    boton(d, 1300, 'Pagar con tarjeta', ROSA)
    boton(d, 1480, 'Transferencia', '#ffffff', TINTA); d.rounded_rectangle((70, 1480, W - 70, 1620), 44, outline=TINTA, width=5)
    centrado(d, 1700, 'Sin efectivo · justificante al momento', F('Medium', 34), '#6b5a60')
    im.save(os.path.join(OUT, 'pantalla-pago.png'))

def pagado():
    im = Image.new('RGB', (W, H), FONDO); d = ImageDraw.Draw(im); barra(d)
    d.ellipse((W / 2 - 190, 260, W / 2 + 190, 640), fill=VERDE)
    d.line(((W / 2 - 95, 455), (W / 2 - 25, 525), (W / 2 + 110, 375)), fill='#ffffff', width=46, joint='curve')
    centrado(d, 700, 'Pagado', F('Black', 110), TINTA)
    centrado(d, 850, '1.500,00 €', F('Bold', 76), VERDE)
    d.rounded_rectangle((70, 1010, W - 70, 1380), 40, fill='#ffffff', outline='#eadfd8', width=4)
    d.text((120, 1060), 'Factura FAC-2026-0042', font=F('Bold', 44), fill=TINTA)
    d.text((120, 1130), 'Enviada a tu correo', font=F('Medium', 38), fill='#6b5a60')
    d.text((120, 1210), 'Justificante de pago', font=F('Bold', 44), fill=TINTA)
    d.text((120, 1280), 'Guárdalo 5 años', font=F('Medium', 38), fill=ROSA)
    im.paste(logo(96), (int(W / 2 - 230), 1560), logo(96)); d.text((W / 2 - 115, 1580), 'KlimaFacturas', font=F('Bold', 46), fill=TINTA)
    im.save(os.path.join(OUT, 'pantalla-pagado.png'))

def billete(valor, fondo, oscuro, nombre):
    """Billete de dibujo (no imita el diseño real del euro): papel de color, marco, cifra grande y sello."""
    bw, bh = 760, 400
    im = Image.new('RGB', (bw, bh), fondo); d = ImageDraw.Draw(im)
    d.rounded_rectangle((14, 14, bw - 14, bh - 14), 26, outline=oscuro, width=10)
    d.rounded_rectangle((40, 40, bw - 40, bh - 40), 18, outline=oscuro, width=3)
    d.ellipse((bw - 300, 90, bw - 80, 310), outline=oscuro, width=10)
    w = d.textlength('€', font=F('Black', 150)); d.text((bw - 190 - w / 2, 105), '€', font=F('Black', 150), fill=oscuro)
    d.text((70, 60), valor, font=F('Black', 210), fill=oscuro)
    d.text((76, 300), valor, font=F('Bold', 50), fill=oscuro)
    for i in range(9): d.line((300 + i * 22, 300, 330 + i * 22, 340), fill=oscuro, width=5)
    im.save(os.path.join(OUT, nombre))

def factura():
    """La factura del fontanero (la que no quería hacer)."""
    fw, fh = 1000, 1300
    im = Image.new('RGB', (fw, fh), '#fffdf7'); d = ImageDraw.Draw(im)
    d.rectangle((0, 0, fw, 150), fill='#2f6fd6'); d.text((60, 42), 'FACTURA', font=F('Black', 72), fill='#ffffff')
    d.text((60, 200), 'Fontanería Ruiz', font=F('Bold', 54), fill=TINTA); d.text((60, 272), 'Nº 2026-0042', font=F('Medium', 40), fill='#6b5a60')
    for i, (a_, b_) in enumerate((('Reparación de fuga', '1.239,67 €'), ('IVA 21 %', '260,33 €'))):
        y = 420 + i * 90; d.text((60, y), a_, font=F('Medium', 44), fill=TINTA)
        w = d.textlength(b_, font=F('SemiBold', 44)); d.text((fw - 60 - w, y), b_, font=F('SemiBold', 44), fill=TINTA)
    d.line((60, 640, fw - 60, 640), fill='#e0d6cf', width=5)
    d.text((60, 690), 'TOTAL', font=F('Black', 60), fill=TINTA)
    w = d.textlength('1.500,00 €', font=F('Black', 96)); d.text((fw - 60 - w, 665), '1.500,00 €', font=F('Black', 96), fill=TINTA)
    for i in range(6): d.rounded_rectangle((60, 860 + i * 60, 60 + (fw - 200) * (0.9 - 0.1 * (i % 3)), 885 + i * 60), 10, fill='#efe7e1')
    im.save(os.path.join(OUT, 'factura-fontaneria.png'))

def justificante():
    jw, jh = 900, 1200
    im = Image.new('RGB', (jw, jh), '#ffffff'); d = ImageDraw.Draw(im)
    d.rectangle((0, 0, jw, 130), fill=VERDE); d.text((50, 34), 'JUSTIFICANTE', font=F('Black', 62), fill='#ffffff')
    d.text((50, 200), 'Pago con tarjeta', font=F('Bold', 52), fill=TINTA)
    d.text((50, 280), '5 de diciembre de 2026', font=F('Medium', 40), fill='#6b5a60')
    w = d.textlength('1.500,00 €', font=F('Black', 110)); d.text(((jw - w) / 2, 420), '1.500,00 €', font=F('Black', 110), fill=TINTA)
    d.text((50, 640), 'Fontanería Ruiz', font=F('Bold', 46), fill=TINTA); d.text((50, 710), 'Factura 2026-0042', font=F('Medium', 40), fill='#6b5a60')
    d.rounded_rectangle((50, 860, jw - 50, 1000), 30, fill='#e9f9f0'); d.text((90, 895), 'Guárdalo 5 años', font=F('Black', 58), fill='#13834f')
    im.save(os.path.join(OUT, 'justificante.png'))

pago(); pagado(); factura(); justificante()
billete('50', '#ffb36b', '#9a4a12', 'billete-50.png')
billete('100', '#7fd88f', '#1e6b36', 'billete-100.png')
print('✓ pantallas y billetes en', OUT)
