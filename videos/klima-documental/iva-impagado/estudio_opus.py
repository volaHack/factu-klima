# Reel «¿Tu cliente no te paga… y Hacienda te cobra el IVA?» — versión OPUS: todo modelado en Blender con el acabado
# de dibujo «Memphis Diorama» (opus_lib): color plano en tres tonos, sombra violeta con semitono, tinta y patrones.
#   ~/herramientas/venv-bpy/bin/python estudio_opus.py -- --prueba 60,200,400   → revision/opus-<f>.png
#   ~/herramientas/venv-bpy/bin/python estudio_opus.py -- --render [--desde 1 --hasta 1166]   → final/frames-opus/####.png
# Después: ~/herramientas/venv-media/bin/python ../../klima-reels/motor/blender/post.py . --opus
import sys, os, json, math
sys.path.insert(0, os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../klima-reels/motor/blender')))
from opus_lib import *
from mathutils import Vector

PROY = os.path.dirname(os.path.abspath(__file__))
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
MUESTRAS = int(args[args.index('--muestras') + 1]) if '--muestras' in args else 6
R = Reloj(PROY); F = R.f
N = 1 + round((R.fin + 0.9) * FPS)
s = nueva_escena(N, muestras=MUESTRAS)
cam, mira = camara(30)
P = lambda *a: os.path.join(PJ, *a)
sonidos = []
snd = lambda fr, n, v=0.35: sonidos.append(((fr - 1) / FPS, n, v))
W = 4                                   # fotogramas que el barrido de rayas tapa a cada lado del corte
L = {i: F(f'L{i}') for i in range(1, 14)}
fin = N
ESC = 60                                # distancia entre decorados: ninguno se ve desde otro
cortes = []

def barrido(f):
    cortes.append(f); snd(f - 3, 'whoosh', 0.3)

# ── piezas modeladas que sólo usa este reel ──────────────────────────────────────────────────────────────────────────
def cifra(txt, loc, tam, color, f, lado=None):
    """Cifra 3D gruesa con su canto oscuro: entra rebotando y da un pequeño aplastón al llegar."""
    t = texto3d(txt, loc, tam, color, ext=0.22, lado=lado, tinta=0.05)
    crece(t, f, 10, 1.0); aplasta(t, f + 10, k=0.12, dur=8)
    return t

def alerta3d(loc, f, tam=1.0):
    """Señal de aviso: triángulo amarillo con canto y la exclamación en tinta."""
    raiz = vacio(loc, 'alerta')
    hijo(triangulo(loc, 0.75 * tam, '#ffd23f', rot=(math.radians(90), 0, 0)), raiz)
    hijo(texto3d('!', (loc[0], loc[1] - 0.14, loc[2] - 0.08 * tam), 0.62 * tam, '#25214a', ext=0.05, tinta=0), raiz)
    crece(raiz, f, 10, 1.0); flota(raiz, 0.06, 50)
    key(raiz, 'rotation_euler', f, Vector((0, math.radians(-14), 0)), 'BACK', 'EASE_OUT')
    key(raiz, 'rotation_euler', f + 12, Vector((0, math.radians(8), 0)))
    return sin_sombra(raiz)

def interrogacion3d(loc, f, tam=1.2, color='#5cc8ff'):
    t = texto3d('?', loc, tam, color, ext=0.24, tinta=0.05)
    crece(t, f, 12, 1.0); flota(t, 0.08, 46); gira_lento(t, 0.03, 2)
    return t

def campana3d(loc, f, tam=0.55):
    """Campana de aviso: cuerpo cónico, labio, badajo y asa; se balancea al sonar."""
    x, y, z = loc; raiz = vacio(loc, 'campana')
    cono('campana-cuerpo', (x, y, z), 0.62 * tam, 0.28 * tam, 0.8 * tam, '#ffd23f', tinta=0.03, padre=raiz)
    toro('campana-labio', (x, y, z - 0.4 * tam), 0.6 * tam, 0.07 * tam, '#f0b81f', padre=raiz)
    esfera('campana-cima', (x, y, z + 0.44 * tam), 0.3 * tam, '#ffd23f', tinta=0.03, padre=raiz)
    esfera('campana-badajo', (x, y, z - 0.52 * tam), 0.13 * tam, '#ff9c6b', tinta=0.02, padre=raiz)
    toro('campana-asa', (x, y, z + 0.78 * tam), 0.12 * tam, 0.035 * tam, '#25214a', rot=(math.radians(90), 0, 0), padre=raiz)
    crece(raiz, f, 10, 1.0)
    for k in range(0, 40, 6):
        key(raiz, 'rotation_euler', f + 10 + k, Vector((0, math.radians((18 if (k // 6) % 2 else -18) * (1 - k / 44)), 0)), 'SINE', 'EASE_IN_OUT')
    key(raiz, 'rotation_euler', f + 54, Vector((0, 0, 0)))
    return sin_sombra(raiz)

def dedo3d(loc, nombre='dedo'):
    """El dedo que pulsa: puño, índice estirado con uña y la manga rosa de la sudadera."""
    x, y, z = loc; raiz = vacio(loc, nombre)
    capsula(nombre + '-indice', Vector((x, y, z)), Vector((x, y, z - 0.55)), 0.09, '#c98b5e', 0.02, padre=raiz)
    esfera(nombre + '-una', (x, y - 0.06, z + 0.02), 0.06, '#f3c3a1', esc=(1, 0.5, 1.1), tinta=0, padre=raiz)
    esfera(nombre + '-puno', (x + 0.05, y, z - 0.75), 0.24, '#c98b5e', esc=(1.1, 0.9, 1.0), tinta=0.02, padre=raiz)
    cilindro(nombre + '-manga', (x + 0.06, y, z - 1.35), 0.27, 0.85, '#ff4f93', tinta=0.025, padre=raiz)
    toro(nombre + '-puno-manga', (x + 0.06, y, z - 0.95), 0.27, 0.05, '#e23d7e', padre=raiz)
    return sin_sombra(raiz)

def avion3d(loc, nombre='avion'):
    """Avión de papel: dos alas y la quilla, en blanco con la tinta del mundo."""
    raiz = vacio(loc, nombre); x, y, z = loc
    for sx in (-1, 1):
        hijo(triangulo((x + sx * 0.12, y, z), 0.3, '#ffffff', rot=(math.radians(90), math.radians(sx * 22), math.radians(90))), raiz)
    hijo(triangulo((x, y, z - 0.08), 0.22, '#dfe6ff', rot=(0, 0, math.radians(90))), raiz)
    return sin_sombra(raiz)


# ── 0 · GANCHO: la factura recibe el sello IMPAGADA y el dinero se va ───────────────────────────────────────────────
X = 0
set_oficina(X)
plano(cam, mira, 1, L[2] - W, X, (0.7, -4.6, 1.1), (0.0, -9.8, 0.5), (0.6, -1, 1.0), (0, 0, 0.45))
fac = papel(P('props', 'factura.png'), (X + 0.6, -1.0, 1.0), 2.3, 1, giro=-6)
sello_goma((X + 0.65, -1.0, 0.72), F('paga…'), P('estudio', 'sello-impagada.png'), fac)
temblor(cam, F('paga…'), 0.14); snd(F('paga…'), 'golpe', 0.5)
pr = muneco('prota', [(1, 'sorpresa'), (F('Hacienda'), 'agobio')], X - 1.5, alto=4.2, entra='abajo', f_entra=1)
billetes((X - 1.4, -0.8, 0.0), (X + 4.0, -2.5, 6.5), F('cobra'), n=12, cada=2); snd(F('cobra'), 'monedas', 0.35)
cifra('-2.100 €', (X + 0.2, -1.7, 2.75), 0.78, '#ff4d5e', F('IVA')); temblor(cam, F('IVA'), 0.1); snd(F('IVA'), 'golpe', 0.4)
destellos(X, 1, L[2], n=6)

# ── 1 · Álex factura 10.000 €… y el cliente, ni un euro ─────────────────────────────────────────────────────────────
X = 1 * ESC; barrido(L[2])
set_oficina(X, pared_c='#43306f', pared_p=('#523c86', 'rayas', 1.6))
plano(cam, mira, L[2], L[4] - W, X, (-1.4, -9.6, 0.3), (1.1, -9.0, 0.6), (-0.6, 0, 0.35), (0.6, 0, 0.5))
pr = muneco('prota', [(L[2], 'hola'), (L[3], 'agobio')], X - 1.8, alto=4.1, entra='izq')
cl = muneco('cliente', [(L[2], 'hola'), (L[3], 'piensa')], X + 1.8, alto=4.1, entra='der')
cl.mira(L[2] + 2, -16); cl.sale(F('euro.', 0.15), 'der'); pr.mira(L[2] + 2, 14)
fac = papel(P('props', 'factura.png'), (X, -1.3, 1.05), 2.0, F('facturó'), giro=5)
sello_goma((X + 0.05, -1.3, 0.75), F('euro.'), P('estudio', 'sello-impagada.png'), fac)
temblor(cam, F('euro.'), 0.15); snd(F('euro.'), 'golpe', 0.5)
t = cifra('10.000 €', (X, -1.7, 2.75), 0.64, '#ffffff', F('10.000'), lado='#b9a0ff'); desaparece(t, L[3]); snd(F('10.000'), 'cifra', 0.3)
cifra('0 €', (X, -1.7, 2.75), 0.95, '#ff4d5e', F('Ni')); snd(F('Ni'), 'pop', 0.35)

# ── 2 · Hacienda le pide 2.100 € de IVA ──────────────────────────────────────────────────────────────────────────────
X = 2 * ESC; barrido(L[4])
set_hacienda(X)
plano(cam, mira, L[4], L[6] - W, X, (0, -9.0, -1.6), (0, -11.0, 1.4), (0, 0, -0.5), (0, 3, 1.2))
pr = muneco('prota', [(L[4], 'agobio'), (F('nunca'), 'sorpresa')], X - 1.8, alto=4.1, entra='pop')
pr.tiembla(F({'p': 'IVA', 'v': 2}), 1.2)
ha = muneco('hacienda', [(L[4], 'senala')], X + 1.9, alto=4.3, entra='der'); ha.mira(L[4] + 4, -14)
billetes((X - 1.2, -0.9, -1.4), (X, 5.0, -0.8), F({'p': 'IVA', 'v': 2}), n=16, cada=2, dur=0.9, arco=1.0); snd(F({'p': 'IVA', 'v': 2}), 'monedas2', 0.35)
cifra('-2.100 €', (X, -1.7, 2.6), 0.95, '#ff4d5e', F('2.100')); temblor(cam, F('2.100'), 0.16); snd(F('2.100'), 'golpe', 0.5)
alerta3d((X + 2.6, -1.8, 1.4), F('nunca')); snd(F('nunca'), 'pop', 0.3)

# ── 3 · ¿Te parece justo? (azotea, tormenta) ─────────────────────────────────────────────────────────────────────────
X = 3 * ESC; barrido(L[6])
set_azotea(X)
plano(cam, mira, L[6], L[7] - W, X, (0, -8.8, 2.6), (0, -6.8, 1.4), (0, 0, -0.3), (0, 0, 0.3))
lluvia(X, L[6], L[7]); snd(L[6], 'lluvia', 0.25)
pr = muneco('prota', [(L[6], 'agobio')], X, alto=4.1, entra='abajo')
nb = nube((X, -0.2, 1.9), 1.15, '#8d89b8'); crece(nb, L[6] + 4, 12, 1.0); flota(nb, 0.08, 40)
rayo = rayo_3d((X + 0.6, -0.4, 1.1), 0.55); crece(rayo, F('justo?'), 6, 1.0); desaparece(rayo, F('justo?') + 10, 4)
cifra('¿JUSTO?', (X, -1.7, 2.9), 0.72, '#ffffff', F('justo?'), lado='#8d89b8'); snd(F('justo?'), 'golpe', 0.35); temblor(cam, F('justo?'), 0.1)
cifra('COMÉNTALO', (X, -1.7, 2.25), 0.4, '#ff5a93', F('comentarios.')); snd(F('comentarios.'), 'pop', 0.3)
interrogacion3d((X + 2.3, -1.4, 0.3), F('comentarios.'))

# ── 4 · Lo que casi nadie te cuenta: ese IVA se recupera ─────────────────────────────────────────────────────────────
X = 4 * ESC; barrido(L[7])
set_rayos(X, L[7], L[8]); snd(L[7], 'brillo', 0.35)
plano(cam, mira, L[7], L[8] - W, X, (-3.0, -8.4, 1.0), (3.0, -8.2, 1.2), (0, -1, 0.9), (0, -1, 1.1))
pr = muneco('prota', [(L[7], 'sorpresa'), (F('recupera.'), 'hola')], X - 1.8, alto=4.1, entra='pop')
ase = muneco('asesora', [(L[7], 'senala')], X + 1.8, alto=4.0, entra='der'); ase.mira(L[7] + 4, -14)
papel(P('props', 'ley.png'), (X - 0.05, -1.3, 1.45), 1.85, F('cuenta:'), giro=-4); snd(F('cuenta:'), 'tarjeta', 0.35)
destellos(X, L[7], L[8], n=12)

# ── 5 · Uno: espera seis meses ───────────────────────────────────────────────────────────────────────────────────────
X = 5 * ESC; barrido(L[8])
set_oficina(X, pared_c='#3d2a6b', pared_p=('#4a3480', 'cuadros', 1.2), luz_mesa='#5cc8ff')
plano(cam, mira, L[8], L[9] - W, X, (0, -10.2, 0.8), (0.3, -7.4, 0.9), (0, 0, 0.7), (0.2, -1, 1.1))
cifra('1', (X - 1.0, -1.7, 2.6), 1.15, '#ffd23f', L[8]); snd(L[8], 'pop', 0.35)
calendario((X + 0.1, -1.2, 1.45), P('props', 'calendario-6.png'), F('seis')); snd(F('seis'), 'tarjeta', 0.35)
pr = muneco('prota', [(L[8], 'piensa')], X - 1.8, alto=4.1, entra='pop')
ase = muneco('asesora', [(L[8], 'hola')], X + 1.9, alto=4.0, entra='pop'); ase.saluda(L[8], L[8] + 40)

# ── 6 · Dos: burofax ─────────────────────────────────────────────────────────────────────────────────────────────────
X = 6 * ESC; barrido(L[9])
set_oficina(X, pared_c='#4b2f7a', pared_p=('#5a3a8f', 'lunares', 1.6))
plano(cam, mira, L[9], L[10] - W, X, (-1.6, -9.2, 0.6), (1.4, -9.2, 0.5), (-1.0, 0, 0.5), (1.2, 0, 0.45))
cifra('2', (X - 0.2, -1.7, 2.75), 1.15, '#ffd23f', L[9]); snd(L[9], 'pop', 0.35)
pr = muneco('prota', [(L[9], 'senala')], X - 1.8, alto=4.1, entra='pop')
cl = muneco('cliente', [(L[9], 'hola'), (F('burofax.', 0.7), 'sorpresa')], X + 1.9, alto=4.1, entra='der')
cl.tiembla(F('burofax.', 0.7), 0.9); cl.mira(L[9] + 2, -16)
bf = sobre((X - 0.4, -1.4, 1.1), F('reclámale'))
vuela(bf, F('burofax.'), (X + 1.7, -0.6, 0.3), dur=0.7, escala=0.6, giro=30, arco=1.0); snd(F('burofax.'), 'whoosh', 0.35)

# ── 7 · Tres: factura rectificativa a Hacienda ───────────────────────────────────────────────────────────────────────
X = 7 * ESC; barrido(L[10])
set_hacienda(X)
plano(cam, mira, L[10], L[11] - W, X, (0, -10.6, 0.4), (0, -7.0, 0.2), (0, 2, 0.4), (0, 4, 0.0))
cifra('3', (X - 0.9, -1.7, 2.45), 1.15, '#ffd23f', L[10]); snd(L[10], 'pop', 0.35)
pr = muneco('prota', [(L[10], 'senala')], X - 1.9, alto=4.1, entra='pop')
ha = muneco('hacienda', [(L[10], 'hola'), (F('comunícaselo', 0.6), 'piensa')], X + 1.9, alto=4.3, entra='pop'); ha.mira(L[10] + 2, -14)
rf = papel(P('props', 'factura-rectificativa.png'), (X, -1.3, 0.95), 2.0, F('rectificativa'), giro=6); snd(F('rectificativa'), 'hoja', 0.35)
vuela(rf, F('comunícaselo'), (X, 5.0, -0.6), dur=0.8, escala=0.25, giro=-20, arco=0.8); snd(F('comunícaselo'), 'whoosh', 0.35)

# ── 8 · Álex recupera sus 2.100 € (salón, lluvia de oro y confeti) ──────────────────────────────────────────────────
X = 8 * ESC; barrido(L[11])
set_salon(X)
plano(cam, mira, L[11], L[12] - W, X, (-2.4, -8.2, -1.0), (2.4, -8.2, -0.6), (0, -1.2, 0.3), (0, -1.2, 0.5))
fr2 = F({'p': 'recupera', 'v': 2}); frc = F({'p': '2.100', 'v': 2})
pr = muneco('prota', [(L[11], 'celebra')], X, alto=4.3, entra='abajo'); pr.salta(fr2, L[12] - 2, alto=0.5)
lluvia_monedas(X, fr2, n=34); snd(fr2, 'monedas', 0.45)
confeti(X, frc)
cifra('+2.100 €', (X, -1.9, 2.35), 1.25, '#3ee08a', frc, lado='#1f8f55')
temblor(cam, frc, 0.12); snd(frc, 'cifra', 0.4); snd(frc + 2, 'brillo', 0.35)

# ── 9 · Con Klima, cada factura vencida te avisa sola ────────────────────────────────────────────────────────────────
X = 9 * ESC; barrido(L[12])
set_oficina(X)
plano(cam, mira, L[12], L[13] - W, X, (0.8, -8.8, 0.8), (0.2, -7.2, 0.9), (0.6, 0, 0.8), (0.6, -1, 1.0))
fv = F({'p': 'factura', 'v': 3})
pr = muneco('prota', [(L[12], 'hola'), (fv + 6, 'senala')], X - 1.2, alto=4.1, entra='pop')
m = movil((X + 1.3, -1.2, 0.8), 3.0, [(fv, P('estudio', 'pantalla-aviso.png'))]); crece(m, fv, 12, 1.0); snd(fv, 'pop', 0.35)
flota(m, 0.05, 60); sin_sombra(m)
mk = moneda_klima((X - 0.5, -1.8, 2.3), 0.5); crece(mk, F('Klima,'), 12, 1.0); snd(F('Klima,'), 'brillo', 0.35)
key(mk, 'rotation_euler', F('Klima,'), Vector((0, 0, 0)), 'LINEAR'); key(mk, 'rotation_euler', L[13], Vector((0, 0, math.radians(540))), 'LINEAR')
campana3d((X + 2.6, -1.6, 2.5), F('avisa')); snd(F('avisa'), 'campana', 0.35)
destellos(X, L[12], L[13], n=6, zona=((-2.4, 2.4), (-2.2, -1.6), (1.2, 3.0)))

# ── 10 · Síguenos y mándaselo (móvil, el dedo pulsa Seguir y Enviar) ─────────────────────────────────────────────────
X = 10 * ESC; barrido(L[13])
set_rayos(X, L[13], fin)
plano(cam, mira, L[13], fin, X, (0, -8.0, 0.6), (0, -6.8, 0.6), (0, -0.4, 0.6), (0, -0.4, 0.6))
fs = F('Síguenos', 0.55); fm = F('mándaselo'); fa = F('amigo'); fmo = F('moroso.')
ph = movil((X, -0.4, 0.55), 4.3, [(L[13], P('estudio', 'pantalla-seguir.png')), (fs, P('estudio', 'pantalla-siguiendo.png')),
                                  (fm, P('estudio', 'pantalla-compartir-0.png')), (fa, P('estudio', 'pantalla-compartir-2.png')),
                                  (fmo, P('estudio', 'pantalla-compartir-4.png'))])
sin_sombra(ph)
key(ph, 'location', L[13], Vector((X, -0.4, -9)), 'BACK', 'EASE_OUT'); key(ph, 'location', L[13] + 14, Vector((X, -0.4, 0.55))); snd(L[13], 'whoosh', 0.3)
alto_p = 4.3 * 0.93; ancho_p = 4.3 * 0.45
def boton(u, v): return (X + (u - 0.5) * ancho_p, -0.85, 0.55 + (0.5 - v) * alto_p)
dd = dedo3d(boton(0.5, 0.333))
key(dd, 'scale', 1, Vector((0.001,) * 3), 'CONSTANT'); key(dd, 'scale', F('Síguenos'), Vector((1, 1, 1)), 'CONSTANT')
for fr in (fs, fa, fmo):
    key(dd, 'location', fr - 4, Vector(boton(0.5, 0.333) if fr == fs else boton(0.85, 0.40 if fr == fa else 0.73)) + Vector((0, -0.35, 0)))
    key(dd, 'location', fr, Vector(boton(0.5, 0.333) if fr == fs else boton(0.85, 0.40 if fr == fa else 0.73)), 'BACK', 'EASE_OUT')
    key(dd, 'location', fr + 5, Vector(boton(0.5, 0.333) if fr == fs else boton(0.85, 0.40 if fr == fa else 0.73)) + Vector((0, -0.3, 0)))
    snd(fr, 'clic', 0.45)
key(dd, 'location', fm - 2, Vector(boton(0.5, 0.333)) + Vector((0, -0.3, 0))); key(dd, 'location', fm + 6, Vector(boton(0.85, 0.40)) + Vector((0, -0.35, 0)))
key(dd, 'location', fa + 8, Vector(boton(0.85, 0.40)) + Vector((0, -0.3, 0))); key(dd, 'location', fa + 14, Vector(boton(0.85, 0.73)) + Vector((0, -0.35, 0)))
for k, fr in enumerate((fa, fa + 4, fmo, fmo + 4)):
    av = avion3d(boton(0.85, 0.40 if k < 2 else 0.73), f'avion{k}')
    key(av, 'scale', 1, Vector((0.001,) * 3), 'CONSTANT'); key(av, 'scale', fr, Vector((1.6,) * 3), 'CONSTANT')
    av.rotation_euler = (0, 0, math.radians(-30))
    vuela(av, fr, (X + 4.5, -2.0, 6.5), dur=0.9, arco=0.6, giro=25)
snd(fa, 'whoosh', 0.25); snd(fmo, 'whoosh', 0.25)

# ── cada decorado sólo existe mientras está en cámara (el resto no se calcula: el render va mucho más rápido) ─────────
ventanas = [(1, L[2] - 1)] + [(a, b - 1) for a, b in zip([L[2], L[4], L[6], L[7], L[8], L[9], L[10], L[11], L[12]],
                                                           [L[4], L[6], L[7], L[8], L[9], L[10], L[11], L[12], L[13]])] + [(L[13], fin)]
fuentes = set()
for o in bpy.data.objects:
    for ps in getattr(o, 'particle_systems', []):
        if ps.settings.instance_object: fuentes.add(ps.settings.instance_object.name)
        if ps.settings.instance_collection: fuentes.update(x.name for x in ps.settings.instance_collection.objects)
s.frame_set(1)
ocultos = 0
for o in bpy.data.objects:
    if o.type not in ('MESH', 'CURVE', 'FONT') or o.name in fuentes: continue
    i = int(round(o.matrix_world.translation.x / ESC))
    if not 0 <= i < len(ventanas): continue
    f0, f1 = ventanas[i]
    o.hide_render = f0 > 1; o.keyframe_insert('hide_render', frame=1)
    if f0 > 1: o.hide_render = False; o.keyframe_insert('hide_render', frame=max(2, f0 - 2))
    if f1 < fin: o.hide_render = True; o.keyframe_insert('hide_render', frame=f1 + 3)
    ocultos += 1
print('decorados por escena:', ocultos, 'objetos')

# ── salida ───────────────────────────────────────────────────────────────────────────────────────────────────────────
json.dump({'frames': N, 'fps': FPS, 'sonidos': sonidos, 'cortes': cortes, 'carpeta': 'frames-opus', 'salida': 'iva-impagado-opus.mp4',
           'titular': [{'desde': 0, 'l1': '¿TU CLIENTE NO TE PAGA?', 'l2': 'Y HACIENDA TE COBRA EL IVA', 'c2': '#ffd23f'},
                       {'desde': R.t('recupera.'), 'l1': '¿TU CLIENTE NO TE PAGA?', 'l2': 'ESE IVA SE RECUPERA', 'c2': '#3ee08a'}],
           'musica': 'gracia--mischief-maker.mp3', 'vol_musica': 0.14},
          open(os.path.join(PROY, 'estudio-opus-post.json'), 'w'), ensure_ascii=False, indent=1)
if '--guardar' in args: bpy.ops.wm.save_as_mainfile(filepath=os.path.join(PROY, 'final', args[args.index('--guardar') + 1] if len(args) > args.index('--guardar') + 1 and args[args.index('--guardar') + 1].endswith('.blend') else 'estudio-opus.blend'))
if '--prueba' in args:
    os.makedirs(os.path.join(PROY, 'revision'), exist_ok=True)
    for fr in [int(x) for x in args[args.index('--prueba') + 1].split(',')]:
        s.frame_set(fr); s.render.filepath = os.path.join(PROY, 'revision', f'opus-{fr:04d}.png'); bpy.ops.render.render(write_still=True)
if '--render' in args:
    d = int(args[args.index('--desde') + 1]) if '--desde' in args else 1
    h = int(args[args.index('--hasta') + 1]) if '--hasta' in args else N
    os.makedirs(os.path.join(PROY, 'final', 'frames-opus'), exist_ok=True)
    s.frame_start, s.frame_end = d, h; s.render.filepath = os.path.join(PROY, 'final', 'frames-opus', '')
    s.render.image_settings.file_format = 'PNG'; s.render.use_overwrite = '--rehacer' in args; s.render.use_placeholder = '--rehacer' not in args
    bpy.ops.render.render(animation=True)
print('✓ opus', N, 'fotogramas, cortes', cortes)
