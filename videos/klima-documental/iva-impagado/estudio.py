# Reel «¿Tu cliente no te paga… y Hacienda te cobra el IVA?» en el estudio 3D (Blender + EEVEE).
#   ~/herramientas/venv-bpy/bin/python estudio.py -- --prueba 60,200,400      → revision/estudio-<f>.png
#   ~/herramientas/venv-bpy/bin/python estudio.py -- --render [--desde 1 --hasta 1166]   → final/frames3d/####.png
# Después: ~/herramientas/venv-media/bin/python ../../klima-reels/motor/blender/post.py .   (titular, grano, audio, MP4)
import sys, os, json, math
sys.path.insert(0, os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../klima-reels/motor/blender')))
from estudio_lib import *
from mathutils import Vector

PROY = os.path.dirname(os.path.abspath(__file__))
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
R = Reloj(PROY); F = R.f
N = 1 + round((R.fin + 0.9) * FPS)
s = nueva_escena(N)
cam, mira = camara(30)
P = lambda *a: os.path.join(PJ, *a)
sonidos = []                                   # (segundo, efecto, volumen) para el montaje de audio
snd = lambda fr, n, v=0.35: sonidos.append(((fr - 1) / FPS, n, v))
W = 4                                          # fotogramas de barrido entre escenas

# límites de cada escena (fotograma de entrada de cada línea)
L = {i: F(f'L{i}') for i in range(1, 14)}
fin = N

def barrido(f):                                # el barrido cae en la línea nueva: sonido «whoosh» justo antes
    snd(f - 3, 'whoosh', 0.3)

# ── 0 · GANCHO: oficina de noche, la factura recibe el sello y el dinero se va ──────────────────────────────────────
X = escenario(0, 'oficina', suelo='#3a1c38', clave='#ffd9b0', borde='#ff5a93')
plano(cam, mira, 1, L[2] - W, X, (0.4, -4.8, 1.3), (0.0, -9.6, 0.6), (0, -1.0, 1.05), (0, 0, 0.5))
fac = carta(P('props', 'factura.png'), (X, -1.0, 1.05), 2.4, 1, giro=-6)
sel = tarjeta(P('estudio', 'sello-impagada.png'), (X + 0.05, -1.13, 0.75), alto=0.6, nombre='sello'); sel.rotation_euler[1] = math.radians(14); hijo(sel, fac)
golpe_sello(sel, F('paga…')); temblor(cam, F('paga…'), 0.14); snd(F('paga…'), 'golpe', 0.5)
personaje('prota', [(1, 'sorpresa'), (F('Hacienda'), 'agobio')], None, X + 0.0, alto=4.5, entra='abajo')
billetes((X, -1.0, 0.9), (X + 3.5, -3.0, 6.0), F('cobra'), n=12, cada=2); snd(F('cobra'), 'monedas', 0.35)
t = texto3d('-2.100 €', (X + 0.6, -1.6, 1.85), 0.8, '#ff4d5e', luz=0.35); aparece(t, F('IVA'), 1.0, 10); temblor(cam, F('IVA'), 0.1); snd(F('IVA'), 'golpe', 0.4)
destellos(X, 1, L[2], n=6)

# ── 1 · Álex factura 10.000 €… y el cliente, ni un euro ─────────────────────────────────────────────────────────────
X = escenario(1, 'oficina', suelo='#3a1c38', clave='#ffe2c4', borde='#5aa9ff'); barrido(L[2])
plano(cam, mira, L[2], L[4] - W, X, (-1.3, -9.4, 0.3), (1.1, -8.9, 0.7), (-0.6, 0, 0.4), (0.6, 0, 0.5))
personaje('prota', [(L[2], 'hola'), (L[3], 'agobio')], None, X - 1.45, alto=4.2, entra='izq')
personaje('cliente', [(L[2], 'hola'), (L[3], 'piensa')], None, X + 1.5, alto=4.2, entra='der', sale=(F('euro.', 0.15), 'der'))
fac = carta(P('props', 'factura.png'), (X, -1.2, 0.95), 2.2, F('facturó'), giro=5)
sel = tarjeta(P('estudio', 'sello-impagada.png'), (X + 0.05, -1.33, 0.65), alto=0.55, nombre='sello2'); sel.rotation_euler[1] = math.radians(-12); hijo(sel, fac)
golpe_sello(sel, F('euro.')); temblor(cam, F('euro.'), 0.15); snd(F('euro.'), 'golpe', 0.5)
t = texto3d('10.000 €', (X, -1.6, 2.05), 0.62, '#ffffff', luz=0.15); aparece(t, F('10.000'), 1.0, 10); desaparece(t, L[3]); snd(F('10.000'), 'cifra', 0.3)
t = texto3d('0 €', (X, -1.6, 2.05), 0.9, '#ff4d5e', luz=0.35); aparece(t, F('Ni'), 1.0, 10); snd(F('Ni'), 'pop', 0.35)

# ── 2 · Hacienda le pide 2.100 € de IVA ──────────────────────────────────────────────────────────────────────────────
X = escenario(2, 'hacienda', suelo='#2b2440', clave='#ffe7b8', borde='#ffd23f'); barrido(L[4])
plano(cam, mira, L[4], L[6] - W, X, (0, -8.8, -2.0), (0, -11.2, 1.6), (0, 0, -0.6), (0, 3, 1.3))
personaje('prota', [(L[4], 'agobio'), (F('nunca'), 'sorpresa')], None, X - 1.6, alto=4.2, entra='pop', tiembla=[(F({'p': 'IVA', 'v': 2}), 1.2)])
personaje('hacienda', [(L[4], 'senala')], None, X + 1.7, alto=4.2, entra='der')
billetes((X - 1.6, -0.6, -0.6), (X, 6.5, -1.0), F({'p': 'IVA', 'v': 2}), n=16, cada=2, dur=0.9, arco=2.2); snd(F({'p': 'IVA', 'v': 2}), 'monedas2', 0.35)
t = texto3d('-2.100 €', (X, -1.6, 1.85), 0.95, '#ff4d5e', luz=0.35); aparece(t, F('2.100'), 1.0, 10); temblor(cam, F('2.100'), 0.16); snd(F('2.100'), 'golpe', 0.5)
a = carta(P('pegatinas', 'alerta.png'), (X + 2.0, -1.6, 0.6), 1.0, F('nunca'), giro=-10); snd(F('nunca'), 'pop', 0.3)

# ── 3 · ¿Te parece justo? (azotea, lluvia) ───────────────────────────────────────────────────────────────────────────
X = escenario(3, 'azotea', suelo='#2a2a44', clave='#b8c8ff', borde='#8fb0ff', energia=0.9); barrido(L[6])
plano(cam, mira, L[6], L[7] - W, X, (0, -8.6, 2.8), (0, -6.6, 1.6), (0, 0, -0.2), (0, 0, 0.4))
lluvia(X, L[6], L[7]); snd(L[6], 'lluvia', 0.25)
personaje('prota', [(L[6], 'agobio')], None, X, alto=4.2, entra='abajo')
nube = carta(P('props', 'nube.png'), (X, -0.4, 0.85), 1.1, L[6], entra='cae')
t = texto3d('¿JUSTO?', (X, -1.6, 2.15), 0.7, '#ffffff', luz=0.15); aparece(t, F('justo?'), 1.0, 10); snd(F('justo?'), 'golpe', 0.35)
t2 = texto3d('COMÉNTALO', (X, -1.6, 1.62), 0.38, '#ff5a93', luz=0.4); aparece(t2, F('comentarios.'), 1.0, 10); snd(F('comentarios.'), 'pop', 0.3)
carta(P('pegatinas', 'interrogacion.png'), (X + 2.0, -1.4, 0.2), 0.95, F('comentarios.'), giro=8)

# ── 4 · Lo que casi nadie te cuenta: ese IVA se recupera (rayos, la asesora trae la ley) ───────────────────────────────
X = escenario(4, 'rayos', suelo='#e8790f', clave='#fff2d0', borde='#ffffff', energia=0.8); barrido(L[7])
plano(cam, mira, L[7], L[8] - W, X, (-3.4, -8.2, 1.0), (3.2, -8.0, 1.3), (0, -1, 1.0), (0, -1, 1.2))
rayos(X, L[7], L[8]); snd(L[7], 'brillo', 0.35)
personaje('prota', [(L[7], 'sorpresa'), (F('recupera.'), 'hola')], None, X - 1.6, alto=4.2)
personaje('asesora', [(L[7], 'senala')], None, X + 1.6, alto=4.2, entra='der')
carta(P('props', 'ley.png'), (X, -1.2, 0.95), 2.3, F('cuenta:'), giro=-4); snd(F('cuenta:'), 'tarjeta', 0.35)
destellos(X, L[7], L[8], n=12)

# ── 5 · Uno: espera seis meses ───────────────────────────────────────────────────────────────────────────────────────
X = escenario(5, 'oficina', suelo='#3a1c38', clave='#ffe2c4', borde='#ffd23f'); barrido(L[8])
plano(cam, mira, L[8], L[9] - W, X, (0, -10.2, 0.8), (0.3, -7.2, 0.9), (0, 0, 0.8), (0.2, -1, 1.2))
n1 = texto3d('1', (X - 1.35, -1.6, 1.7), 1.0, '#ffd23f', luz=0.35); aparece(n1, L[8], 1.0, 10); snd(L[8], 'pop', 0.35)
carta(P('props', 'calendario-6.png'), (X + 0.3, -1.2, 0.85), 2.0, F('seis'), giro=8); snd(F('seis'), 'tarjeta', 0.35)
personaje('prota', [(L[8], 'piensa')], None, X - 1.5, alto=4.2)
personaje('asesora', [(L[8], 'hola')], None, X + 1.6, alto=4.2)

# ── 6 · Dos: burofax ─────────────────────────────────────────────────────────────────────────────────────────────────
X = escenario(6, 'oficina', suelo='#3a1c38', clave='#ffe2c4', borde='#ff5a93'); barrido(L[9])
plano(cam, mira, L[9], L[10] - W, X, (-1.6, -9.0, 0.6), (1.4, -9.0, 0.5), (-1.0, 0, 0.6), (1.2, 0, 0.5))
n2 = texto3d('2', (X - 1.35, -1.6, 1.7), 1.0, '#ffd23f', luz=0.35); aparece(n2, L[9], 1.0, 10); snd(L[9], 'pop', 0.35)
personaje('prota', [(L[9], 'senala')], None, X - 1.6, alto=4.2)
personaje('cliente', [(L[9], 'hola'), (F('burofax.', 0.7), 'sorpresa')], None, X + 1.6, alto=4.2, entra='der', tiembla=[(F('burofax.', 0.7), 0.9)])
bf = carta(P('props', 'burofax.png'), (X - 0.5, -1.3, 1.0), 1.3, F('reclámale'), giro=-6)
vuela(bf, F('burofax.'), (X + 1.5, 0.0, 0.1), dur=0.7, escala=0.55, giro=30, arco=1.0); snd(F('burofax.'), 'whoosh', 0.35)

# ── 7 · Tres: factura rectificativa a Hacienda ───────────────────────────────────────────────────────────────────────
X = escenario(7, 'hacienda', suelo='#2b2440', clave='#ffe7b8', borde='#5aa9ff'); barrido(L[10])
plano(cam, mira, L[10], L[11] - W, X, (0, -10.6, 0.4), (0, -6.8, 0.2), (0, 2, 0.4), (0, 4, 0.0))
n3 = texto3d('3', (X - 1.35, -1.6, 1.7), 1.0, '#ffd23f', luz=0.35); aparece(n3, L[10], 1.0, 10); snd(L[10], 'pop', 0.35)
personaje('prota', [(L[10], 'senala')], None, X - 1.7, alto=4.2)
personaje('hacienda', [(L[10], 'hola'), (F('comunícaselo', 0.6), 'piensa')], None, X + 1.7, alto=4.2)
rf = carta(P('props', 'factura-rectificativa.png'), (X, -1.3, 0.9), 2.1, F('rectificativa'), giro=6); snd(F('rectificativa'), 'hoja', 0.35)
vuela(rf, F('comunícaselo'), (X, 6.3, -1.3), dur=0.8, escala=0.25, giro=-20, arco=0.8); snd(F('comunícaselo'), 'whoosh', 0.35)

# ── 8 · Álex recupera sus 2.100 € (salón, lluvia de oro y confeti) ──────────────────────────────────────────────────
X = escenario(8, 'salon', suelo='#c87a64', clave='#fff0dc', borde='#ff5a93'); barrido(L[11])
plano(cam, mira, L[11], L[12] - W, X, (-2.4, -8.0, -1.2), (2.4, -8.0, -0.8), (0, -1.2, 0.4), (0, -1.2, 0.6))
personaje('prota', [(L[11], 'celebra')], None, X, alto=4.5, entra='abajo', salta=(F('recupera', mas=0) if False else F({'p': 'recupera', 'v': 2}), L[12] - 2))
lluvia_monedas(X, F({'p': 'recupera', 'v': 2}), n=34); snd(F({'p': 'recupera', 'v': 2}), 'monedas', 0.45)
confeti(X, F({'p': '2.100', 'v': 2}))
t = texto3d('+2.100 €', (X, -1.6, 1.35), 0.9, '#3ee08a', luz=0.35); aparece(t, F({'p': '2.100', 'v': 2}), 1.0, 10)
temblor(cam, F({'p': '2.100', 'v': 2}), 0.12); snd(F({'p': '2.100', 'v': 2}), 'cifra', 0.4); snd(F({'p': '2.100', 'v': 2}) + 2, 'brillo', 0.35)

# ── 9 · Con Klima, cada factura vencida te avisa sola ────────────────────────────────────────────────────────────────
X = escenario(9, 'oficina', suelo='#3a1c38', clave='#ffe2c4', borde='#ff5a93'); barrido(L[12])
plano(cam, mira, L[12], L[13] - W, X, (0.8, -8.6, 0.8), (0.2, -7.0, 0.9), (0.6, 0, 0.8), (0.6, -1, 1.0))
personaje('prota', [(L[12], 'hola')], None, X - 1.5, alto=4.2)
m = movil((X + 1.2, -1.2, 0.9), 3.0, [(F('factura', mas=0) if False else F({'p': 'factura', 'v': 3}), P('estudio', 'pantalla-aviso.png'))])
aparece(m, F({'p': 'factura', 'v': 3}), 1.0, 12); snd(F({'p': 'factura', 'v': 3}), 'pop', 0.35)
mk = moneda_klima((X - 0.4, -1.8, 1.75), 0.5); aparece(mk, F('Klima,'), 1.0, 12); snd(F('Klima,'), 'brillo', 0.35)
key(mk, 'rotation_euler', F('Klima,'), Vector((0, 0, 0)), 'LINEAR'); key(mk, 'rotation_euler', L[13], Vector((0, 0, math.radians(540))), 'LINEAR')
carta(P('pegatinas', 'campana.png'), (X + 2.3, -1.6, 2.4), 0.9, F('avisa'), giro=12); snd(F('avisa'), 'campana', 0.35)
destellos(X, L[12], L[13], n=6, zona=((-2.4, 2.4), (-2.2, -1.6), (1.2, 3.0)))

# ── 10 · Síguenos y mándaselo (móvil 3D, el dedo pulsa Seguir y Enviar) ─────────────────────────────────────────────
X = escenario(10, 'rayos', suelo='#e8790f', clave='#fff2d0', borde='#ffffff', energia=0.8); barrido(L[13])
plano(cam, mira, L[13], fin, X, (0, -7.8, 0.6), (0, -6.6, 0.6), (0, -0.4, 0.6), (0, -0.4, 0.6))
rayos(X, L[13], fin)
fs = F('Síguenos', 0.55); fm = F('mándaselo'); fa = F('amigo'); fmo = F('moroso.')
ph = movil((X, -0.4, 0.55), 4.3, [(L[13], P('estudio', 'pantalla-seguir.png')), (fs, P('estudio', 'pantalla-siguiendo.png')),
                                  (fm, P('estudio', 'pantalla-compartir-0.png')), (fa, P('estudio', 'pantalla-compartir-2.png')), (fmo, P('estudio', 'pantalla-compartir-4.png'))])
key(ph, 'location', L[13], Vector((X, -0.4, -9)), 'BACK', 'EASE_OUT'); key(ph, 'location', L[13] + 14, Vector((X, -0.4, 0.55))); snd(L[13], 'whoosh', 0.3)
# el dedo: punta en el botón Seguir y luego en los «Enviar»
alto_p = 4.3 * 0.93; ancho_p = 4.3 * 0.45
def boton(u, v): return (X + (u - 0.5) * ancho_p, -0.75, 0.55 + (0.5 - v) * alto_p - 0.45)
dedo = tarjeta(P('props', 'dedo.png'), boton(0.5, 0.333), alto=1.05, nombre='dedo')
key(dedo, 'scale', 1, Vector((0.001,) * 3), 'CONSTANT'); key(dedo, 'scale', F('Síguenos'), Vector((1, 1, 1)), 'CONSTANT')
for fr in (fs, fa, fmo):
    key(dedo, 'scale', fr - 3, Vector((1, 1, 1))); key(dedo, 'scale', fr, Vector((0.86, 0.86, 0.86))); key(dedo, 'scale', fr + 4, Vector((1, 1, 1))); snd(fr, 'clic', 0.45)
key(dedo, 'location', fm - 2, Vector(boton(0.5, 0.333))); key(dedo, 'location', fm + 6, Vector(boton(0.85, 0.40)))
key(dedo, 'location', fa + 6, Vector(boton(0.85, 0.40))); key(dedo, 'location', fa + 12, Vector(boton(0.85, 0.73)))
for k, fr in enumerate((fa, fa + 4, fmo, fmo + 4)):
    av = tarjeta(P('props', 'avion.png'), boton(0.85, 0.40 if k < 2 else 0.73), alto=0.6, nombre='avion')
    key(av, 'scale', 1, Vector((0.001,) * 3), 'CONSTANT'); key(av, 'scale', fr, Vector((1, 1, 1)), 'CONSTANT')
    vuela(av, fr, (X + 4.5, -2.0, 6.5), dur=0.9, arco=0.6, giro=25)
snd(fa, 'whoosh', 0.25); snd(fmo, 'whoosh', 0.25)

# ── salida ───────────────────────────────────────────────────────────────────────────────────────────────────────────
json.dump({'frames': N, 'fps': FPS, 'sonidos': sonidos,
           'titular': [{'desde': 0, 'l1': '¿TU CLIENTE NO TE PAGA?', 'l2': 'Y HACIENDA TE COBRA EL IVA', 'c2': '#ffd23f'},
                       {'desde': R.t('recupera.'), 'l1': '¿TU CLIENTE NO TE PAGA?', 'l2': 'ESE IVA SE RECUPERA', 'c2': '#3ee08a'}],
           'musica': 'gracia--mischief-maker.mp3', 'vol_musica': 0.14},
          open(os.path.join(PROY, 'estudio-post.json'), 'w'), ensure_ascii=False, indent=1)
if '--guardar' in args: bpy.ops.wm.save_as_mainfile(filepath=os.path.join(PROY, 'final', 'estudio.blend'))
if '--prueba' in args:
    os.makedirs(os.path.join(PROY, 'revision'), exist_ok=True)
    for fr in [int(x) for x in args[args.index('--prueba') + 1].split(',')]:
        s.frame_set(fr); s.render.filepath = os.path.join(PROY, 'revision', f'estudio-{fr:04d}.png'); bpy.ops.render.render(write_still=True)
if '--render' in args:
    d = int(args[args.index('--desde') + 1]) if '--desde' in args else 1
    h = int(args[args.index('--hasta') + 1]) if '--hasta' in args else N
    os.makedirs(os.path.join(PROY, 'final', 'frames3d'), exist_ok=True)
    s.frame_start, s.frame_end = d, h; s.render.filepath = os.path.join(PROY, 'final', 'frames3d', '')
    s.render.image_settings.file_format = 'PNG'; s.render.use_overwrite = False; s.render.use_placeholder = True
    bpy.ops.render.render(animation=True)
print('✓ estudio', N, 'fotogramas')
