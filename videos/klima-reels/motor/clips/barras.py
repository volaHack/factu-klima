# GRÁFICA DE BARRAS DE KLIMA (Manim). Dos o tres barras que crecen contando, y la diferencia señalada.
# Todo dentro de la zona segura de Reels (x 120–780, y 288–1248 en 1080×1920). Colores y letras de la marca.
#   venv-media/bin/manim -qh --format=mp4 motor/clips/barras.py Barras   (lee el JSON de la variable KLIMA_CLIP)
import json, os
from pathlib import Path
from manim import *
import manimpango
RAIZ = Path(__file__).resolve().parents[2]
# Pango no lee woff2: se pasan a TTF una vez (en .fuentes-ttf, fuera del repositorio) y se registran.
from fontTools.ttLib import TTFont
TTF = RAIZ / '.fuentes-ttf'; TTF.mkdir(exist_ok=True)
for f in (RAIZ / 'fonts').glob('*.woff2'):
    t = TTF / (f.stem + '.ttf')
    if not t.exists():
        x = TTFont(str(f)); x.flavor = None; x.save(str(t))
    manimpango.register_font(str(t))
D = json.loads(os.environ['KLIMA_CLIP'])
config.pixel_width, config.pixel_height, config.frame_rate = 1080, 1920, 30
config.frame_width, config.frame_height = 9, 16
config.background_color = D.get('fondo', '#3d0f27')
PX = 9 / 1080  # unidades por píxel
def p(x, y): return np.array([x * PX - 4.5, 8 - y * PX, 0])   # píxeles → coordenadas de Manim
FUENTE = D.get('fuente', 'Bricolage Grotesque')
class Barras(Scene):
    def construct(self):
        barras = D['barras']; maxv = max(b['valor'] for b in barras)
        base_y, alto_max = 1040, 480
        ancho = 600 / len(barras) - 40
        if D.get('titulo'):
            t = Text(D['titulo'], font=FUENTE, weight=BOLD, font_size=120, color='#ffffff'); t.scale_to_fit_width(min(660 * PX, t.width)); t.move_to(p(450, 380))
            self.add(t)
        eje = Line(p(130, base_y), p(770, base_y), color='#ffffff', stroke_width=6); self.play(Create(eje), run_time=0.4)
        vt = [ValueTracker(0) for _ in barras]; grupos = []
        for i, (b, v) in enumerate(zip(barras, vt)):
            cx = 130 + (i + 0.5) * (640 / len(barras))
            r = Rectangle(width=ancho * PX, height=0.001, fill_color=b.get('color', '#ffd23f'), fill_opacity=1, stroke_color='#2b0d18', stroke_width=6)
            def act(m, b=b, v=v, cx=cx):
                h = max(0.001, alto_max * PX * v.get_value() / maxv); m.stretch_to_fit_height(h); m.move_to(p(cx, base_y), aligned_edge=DOWN)
            r.add_updater(act); act(r)
            num = always_redraw(lambda b=b, v=v, r=r: Text(b.get('formato', '{:.2f} €').format(v.get_value()).replace('.', ','), font=FUENTE, weight=BOLD, font_size=50, color=b.get('color', '#ffd23f')).next_to(r, UP, buff=0.15))
            et = Text(b['etiqueta'], font=FUENTE, weight=BOLD, font_size=40, color='#ffffff').move_to(p(cx, base_y + 50))
            self.add(r, num, et); grupos.append(r)
        self.play(*[v.animate.set_value(b['valor']) for b, v in zip(barras, vt)], run_time=D.get('crece', 1.6), rate_func=rate_functions.ease_out_cubic)
        if D.get('diferencia'):
            d = D['diferencia']; a, b2 = barras[d['de']], barras[d['a']]
            ya = base_y - alto_max * a['valor'] / maxv; yb = base_y - alto_max * b2['valor'] / maxv
            x = 130 + (d['a'] + 0.5) * (640 / len(barras))
            linea = DashedLine(p(x - ancho / 2, ya), p(x + ancho / 2, ya), color='#ff5a93', stroke_width=6)
            hueco = Rectangle(width=ancho * PX, height=(yb - ya) * PX, fill_color='#ff5a93', fill_opacity=0.25, stroke_width=0).move_to(p(x, (ya + yb) / 2))
            txt = Text(d['texto'], font=FUENTE, weight=BOLD, font_size=96, color='#ff5a93').move_to(p(450, base_y + 210))
            self.play(Create(linea), FadeIn(hueco), run_time=0.4); self.play(FadeIn(txt, scale=1.5), run_time=0.35)
        self.wait(D.get('espera', 1.0))
