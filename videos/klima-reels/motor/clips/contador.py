# CONTADOR DE KLIMA (Manim): N facturas en rejilla que se sellan una a una con «+X €» mientras un contador sube hasta
# el total. Todo dentro de la zona segura (x 120–780, y 288–1248). Lee el JSON de KLIMA_CLIP:
#   {"n":12,"valor":40,"titulo":"12 FACTURAS PAGADAS TARDE","total_pre":"TE DEBEN","segundos":6.5}
import json, os
from pathlib import Path
from manim import *
import manimpango
from fontTools.ttLib import TTFont
RAIZ = Path(__file__).resolve().parents[2]
TTF = RAIZ / '.fuentes-ttf'; TTF.mkdir(exist_ok=True)
for f in (RAIZ / 'fonts').glob('*.woff2'):
    t = TTF / (f.stem + '.ttf')
    if not t.exists():
        x = TTFont(str(f)); x.flavor = None; x.save(str(t))
    manimpango.register_font(str(t))
D = json.loads(os.environ['KLIMA_CLIP'])
config.pixel_width, config.pixel_height, config.frame_rate = 1080, 1920, 30
config.frame_width, config.frame_height = 9, 16
config.background_color = '#2b0d18'
PX = 9 / 1080
def p(x, y): return np.array([x * PX - 4.5, 8 - y * PX, 0])
ORO, ROSA, BLANCO, TINTA = '#ffd23f', '#ff5a93', '#fbf6f2', '#2b0d18'
def texto(t, px, color=BLANCO, fuente='Bricolage Grotesque', w=BOLD):
    m = Text(t, font=fuente, weight=w, font_size=96, color=color)
    return m.scale(px * PX / m.height * 0.72) if m.height else m
class Contador(Scene):
    def construct(self):
        n, v = D['n'], D['valor']; seg = D.get('segundos', 6.5)
        # rayos que giran despacio detrás (el mismo lenguaje que los fondos de los reels)
        rayos = VGroup(*[Polygon(p(450, 760), p(450 + 1600 * np.cos(a), 760 + 1600 * np.sin(a)), p(450 + 1600 * np.cos(a + .13), 760 + 1600 * np.sin(a + .13)), stroke_width=0, fill_color='#3d0f27', fill_opacity=1) for a in np.arange(0, 2 * np.pi, .26)])
        self.add(rayos); rayos.add_updater(lambda m, dt: m.rotate(.05 * dt, about_point=p(450, 760)))
        tit = texto(D['titulo'], 52, ORO); tit.move_to(p(450, 330)); self.add(tit)
        cols, w, h, gx, gy = 4, 130, 168, 28, 24
        x0 = 450 - (cols * w + (cols - 1) * gx) / 2 + w / 2
        facturas = []
        for i in range(n):
            cx, cy = x0 + (i % cols) * (w + gx), 470 + (i // cols) * (h + gy)
            hoja = RoundedRectangle(corner_radius=.08, width=w * PX, height=h * PX, fill_color=BLANCO, fill_opacity=1, stroke_color=TINTA, stroke_width=5).move_to(p(cx, cy))
            cab = Rectangle(width=w * PX * .8, height=14 * PX, fill_color=ROSA, fill_opacity=1, stroke_width=0).move_to(p(cx, cy - h / 2 + 26))
            lin = VGroup(*[Line(p(cx - w * .3, cy - 20 + k * 22), p(cx + w * .3, cy - 20 + k * 22), color='#c8bcc0', stroke_width=5) for k in range(3)])
            g = VGroup(hoja, cab, lin); facturas.append((g, cx, cy))
        tot = ValueTracker(0)
        cifra = always_redraw(lambda: texto(f"{int(round(tot.get_value()))} €", 150, ORO).move_to(p(450, 1130)))
        pre = texto(D.get('total_pre', 'TOTAL'), 40, BLANCO).move_to(p(450, 1020))
        self.add(pre, cifra)
        paso = (seg - 1.6) / n
        for i, (g, cx, cy) in enumerate(facturas):
            g.shift(UP * 2).set_opacity(0)
            sello = texto(f"+{v} €", 40, TINTA).move_to(p(cx, cy + 40))
            fondo = RoundedRectangle(corner_radius=.06, width=sello.width + .18, height=sello.height + .12, fill_color=ORO, fill_opacity=1, stroke_color=TINTA, stroke_width=4).move_to(sello).rotate(-.12)
            sello.rotate(-.12)
            self.play(g.animate.shift(DOWN * 2).set_opacity(1), run_time=paso * .45, rate_func=rate_functions.ease_out_back)
            self.play(FadeIn(VGroup(fondo, sello), scale=2.2), tot.animate.set_value((i + 1) * v), run_time=paso * .55, rate_func=rate_functions.ease_out_cubic)
        self.play(Indicate(cifra, color=ROSA, scale_factor=1.25), run_time=.6)
        self.wait(D.get('espera', .8))
