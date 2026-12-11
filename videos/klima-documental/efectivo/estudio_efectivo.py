# Reel «¿Pagas en billetes? La multa es para los dos» — límite de pagos en efectivo (Ley 7/2012, art. 7).
# Formato Opus (FORMATO-OPUS.md) con modelos de Poly Haven (CC0) pasados a dibujo (opus_poly) y piezas modeladas a mano
# que Poly Haven no tiene (móvil, billetes: opus_piezas).
#   ~/herramientas/venv-bpy/bin/python estudio_efectivo.py -- --prueba 30,120,200    → revision/ef-<f>.png
#   ~/herramientas/venv-bpy/bin/python estudio_efectivo.py -- --guardar efectivo.blend
#   ~/herramientas/venv-bpy/bin/python ../../klima-reels/motor/blender/render_blend.py -- final/efectivo.blend final/frames 1 N
# Después: ~/herramientas/venv-media/bin/python ../../klima-reels/motor/blender/post.py . --json estudio-efectivo-post.json
import sys, os, json, math, random
sys.path.insert(0, os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../klima-reels/motor/blender')))
from opus_lib import *
from opus_lib import plana
from opus_poly import modelo
from opus_piezas import movil_pro, abanico, fajo, billete, en_la_mano
from mathutils import Vector
import humano_mh as HM

# ── personas de proporciones reales en lugar de los muñecos ─────────────────────────────────────────────────────────
# Malla, ropa, pelo, esqueleto y gestos de cara de MakeHuman (CC0 / CC-BY, créditos en HM.CREDITOS), leídos con
# código propio. Misma interfaz que el muñeco: la escena no cambia.
if HM.disponible():
    _ICONO = os.path.join(APP, 'icon-192.png')
    def muneco(quien, poses, x, y=0.6, alto=4.3, entra='abajo', f_entra=None, suelo=None):
        z0 = SUELO if suelo is None else suelo
        h = HM.Humano(quien, HM.FICHAS[quien], x, y, alto=alto, suelo=z0, contorno=contorno,
                      logo=_ICONO if HM.FICHAS[quien].get('logo') else None)
        for k, (fr, p) in enumerate(poses):
            h.pose(fr if k else 1, p, dur=8 if k else 1)
        h.mallas.append(sombra_suelo(x, y, 0.22 * alto, 0.12 * alto, z=z0 + 0.004, padre=h.raiz))
        h.entra(f_entra if f_entra is not None else poses[0][0], entra)
        return h
    _en_la_mano = en_la_mano
    def en_la_mano(obj, m, lado=1, off=(0, -0.05, 0), giro=(0, 0, 0), f=None):
        if isinstance(m, HM.Humano): return HM.en_la_mano_h(obj, m, lado, off, giro, f)
        return _en_la_mano(obj, m, lado, off, giro, f)

    # ── personas que cogen cosas de verdad ──────────────────────────────────────────────────────────────────────────
    # Las poses con objeto se calculan para cada persona: el objeto se apoya en la palma, los dedos se cierran hasta
    # tocarlo (HM.Humano.agarra) y la muñeca se coloca para que la pieza quede donde la escena la necesita
    # (resuelve_pose). La mano que sujeta algo no hace otros gestos: los hace la otra.
    POSE = HM.Humano.POSES
    NEUTRO = ((0.026, -0.021, -0.262), (0.3, 0.6, -0.4), 0.35)
    ENFADA = ((0.026, 0.029, -0.219), (1, 0.6, 0.3), 0.9)
    SORPRESA = ((0.071, -0.121, 0.011), (0.8, 0.4, -1), 0.0)
    MUESTRA = ((-0.029, -0.231, -0.029), (0.6, 0.4, -1), 0.55)
    CELEBRA = ((0.051, -0.021, 0.271), (1, 0.2, -0.3), 1.0)
    SENALA = POSE['senala']['L']
    PULGAR = dict(m=(-0.02, -0.17, -0.08), codo=(0.5, 0.4, -1), cierre=1.0, pulgar=0.0, dedos=(-0.2, -1, 0.1), palma=(-1, 0, 0.1))
    POSE['senala_d'] = dict(L=NEUTRO, R=SENALA, cara='sonrisa', cejas='normal')     # señala con la otra mano
    POSE['hola_d'] = dict(L=NEUTRO, R=POSE['hola']['L'], cara='sonrisa', cejas='arriba')  # saluda con la mano de dentro (no se sale del cuadro)

    def persona(quien, x, y=0.6, alto=4.3):
        h = HM.Humano(quien, HM.FICHAS[quien], x, y, alto=alto, suelo=SUELO, contorno=contorno,
                      logo=_ICONO if HM.FICHAS[quien].get('logo') else None)
        h.mallas.append(sombra_suelo(x, y, 0.22 * alto, 0.12 * alto, padre=h.raiz))
        return h

    def actua(h, poses, entra='abajo', f_entra=None):
        for k, (fr, p) in enumerate(poses):
            h.pose(fr if k else 1, p, dur=8 if k else 1)
        h.entra(f_entra if f_entra is not None else poses[0][0], entra)
        return h

    def cabeza(h, f=1):
        s.frame_set(f); bpy.context.view_layer.update()
        return h.arm.matrix_world @ h.arm.pose.bones['head'].tail.lerp(h.arm.pose.bones['head'].head, 0.5)

    def palabras_entre(desde, hasta):
        """Las palabras de la voz desde la primera `desde` (palabra, vez) hasta `hasta` incluidas."""
        i0 = next(i for i, w in enumerate(R.pal) if 1 + round(w['s'] * FPS) >= F(desde))
        i1 = next(i for i, w in enumerate(R.pal) if 1 + round(w['s'] * FPS) >= F(hasta))
        return R.pal[i0:i1 + 1]

    def ojo(h, signo):
        o = h.proxies['ojos'][0]
        q = [v.co for v in o.data.vertices if (v.co.x > 0) == (signo > 0)]
        return sum(q, Vector()) / len(q)

    def en_mundo_a_brazo(h, p, f=1):
        s.frame_set(f); bpy.context.view_layer.update()
        return h.arm.matrix_world.inverted() @ Vector(p)

    def objeto_en_pose(h, nombre, lado, A):
        """Dónde queda (mundo) un objeto cogido con A cuando h está en la pose `nombre` (sin claves)."""
        L = 'L' if lado > 0 else 'R'
        Q = h.calcula_pose(nombre)
        for n, q in Q.items(): h._hueso(n).rotation_quaternion = q
        bpy.context.view_layer.update()
        M = h.arm.matrix_world @ h.arm.pose.bones[f'wrist.{L}'].matrix @ h.arm.data.bones[f'wrist.{L}'].matrix_local.inverted() @ A['M']
        h._pose_en_reposo()
        return M

    def aparece_en(obj, f, desde=True):
        """Visible desde f (desde=True) o hasta f (desde=False), de golpe: para pasar un objeto de mano en mano."""
        if desde:
            key(obj, 'scale', 1, Vector((0.001,) * 3), 'CONSTANT'); key(obj, 'scale', f, Vector((1, 1, 1)), 'CONSTANT')
        else:
            key(obj, 'scale', f, Vector((1, 1, 1)), 'CONSTANT'); key(obj, 'scale', f + 1, Vector((0.001,) * 3), 'CONSTANT')

PROY = os.path.dirname(os.path.abspath(__file__))
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
MUESTRAS = int(args[args.index('--muestras') + 1]) if '--muestras' in args else 6
R = Reloj(PROY); F = R.f
N = 1 + round((R.fin + 0.9) * FPS)
s = nueva_escena(N, muestras=MUESTRAS)
cam, mira = camara(30)
P = lambda *a: os.path.join(PJ, *a)
PZ = lambda n: os.path.join(PROY, 'piezas', n)
B50, B100 = PZ('billete-50.png'), PZ('billete-100.png')
sonidos = []
snd = lambda fr, n, v=0.35: sonidos.append(((fr - 1) / FPS, n, v))
W = 4
L = {i: F(f'L{i}') for i in range(1, 15)}
fin = N
ESC = 60
cortes = []
escenas = []          # (índice del decorado, primer fotograma, último fotograma)

def barrido(f):
    cortes.append(f); snd(f - 3, 'whoosh', 0.3)

# ── piezas de este reel ──────────────────────────────────────────────────────────────────────────────────────────────
def fija_en_pantalla(obj, f0, f1, sx, sy, dist):
    """Mantiene obj en el punto (sx, sy) de la pantalla (0..1, y desde arriba) a `dist` de la cámara entre f0 y f1:
    aunque la cámara se aleje o se mueva, el rótulo no encoge ni se va encima de nadie."""
    sc = bpy.context.scene; ant = sc.frame_current
    for f in range(f0, f1 + 1):
        sc.frame_set(f)
        M = cam.matrix_world; fr = cam.data.view_frame(scene=sc)          # esquinas del encuadre en espacio de cámara
        xs = [v.x for v in fr]; ys = [v.y for v in fr]; z = fr[0].z
        p = Vector((min(xs) + sx * (max(xs) - min(xs)), max(ys) - sy * (max(ys) - min(ys)), z))
        d = (M.to_3x3() @ p).normalized()
        obj.location = M.translation + d * dist; obj.keyframe_insert('location', frame=f)
    sc.frame_set(ant)

def cifra(txt, loc, tam, color, f, lado=None, hasta=None):
    t = texto3d(txt, loc, tam, color, ext=0.22, lado=lado, tinta=0.05)
    crece(t, f, 10, 1.0); aplasta(t, f + 10, k=0.12, dur=8)
    if hasta: desaparece(t, hasta)
    return t

def alerta3d(loc, f, tam=1.0, color='#ff4d5e'):
    raiz = vacio(loc, 'alerta')
    hijo(triangulo(loc, 0.7 * tam, color, rot=(math.radians(90), 0, 0)), raiz)
    hijo(texto3d('!', (loc[0], loc[1] - 0.14, loc[2] - 0.08 * tam), 0.6 * tam, '#ffffff', ext=0.05, tinta=0), raiz)
    crece(raiz, f, 10, 1.0); flota(raiz, 0.06, 40)
    key(raiz, 'rotation_euler', f, Vector((0, math.radians(-16), 0)), 'BACK', 'EASE_OUT')
    key(raiz, 'rotation_euler', f + 12, Vector((0, math.radians(8), 0)))
    return sin_sombra(raiz)

def interrogacion3d(loc, f, tam=1.2, color='#5cc8ff'):
    t = texto3d('?', loc, tam, color, ext=0.24, tinta=0.05)
    crece(t, f, 12, 1.0); flota(t, 0.08, 46); gira_lento(t, 0.03, 2)
    return t

def prohibido(loc, f, tam=1.0):
    """Señal de prohibido (aro rojo con barra) encima de un billete: «no se puede pagar en efectivo»."""
    raiz = vacio(loc, 'prohibido'); x, y, z = loc
    b = billete((x, y + 0.05, z), B50, 1.25 * tam, 'billete-prohibido'); hijo(b, raiz)
    toro('aro', (x, y - 0.06, z), 0.85 * tam, 0.11 * tam, '#ff4d5e', tinta=0.02, rot=(math.radians(90), 0, 0), padre=raiz)
    caja('barra', (1.62 * tam, 0.12, 0.2 * tam), (x, y - 0.07, z), '#ff4d5e', radio=0.04, tinta=0.02, padre=raiz, rot=(0, math.radians(-42), 0))
    crece(raiz, f, 10, 1.0); flota(raiz, 0.05, 50)
    return sin_sombra(raiz)

def tacha(loc, f, tam=1.0):
    """Aspa roja que cae sobre algo (la factura que no se hace)."""
    raiz = vacio(loc, 'aspa'); x, y, z = loc
    for a in (45, -45):
        caja('aspa', (1.9 * tam, 0.14, 0.3 * tam), (x, y, z), '#ff4d5e', radio=0.06, tinta=0.03, padre=raiz, rot=(0, math.radians(a), 0))
    crece(raiz, f, 7, 1.0); return sin_sombra(raiz)

def pastilla(txt, loc, f, color='#1fbfb3', tam=0.32, texto_c='#ffffff'):
    """Etiqueta redonda con grosor (métodos de pago, rótulos)."""
    raiz = vacio(loc, 'pastilla'); x, y, z = loc
    an = len(txt) * tam * 0.62 + tam * 1.2
    caja('pastilla', (an, 0.18, tam * 1.6), loc, color, radio=tam * 0.7, seg=6, tinta=0.03, padre=raiz)
    hijo(texto3d(txt, (x, y - 0.1, z - tam * 0.05), tam, texto_c, ext=0.02, tinta=0), raiz)
    crece(raiz, f, 10, 1.0); flota(raiz, 0.05, 44)
    return sin_sombra(raiz)

def gotas(X, desde, hasta, f0, f1, n=10, semilla=3, color='#7fd3ff'):
    """Agua que cae a chorro desde una junta de la tubería hasta el cubo (ciclos de 16 fotogramas)."""
    rnd = random.Random(semilla); a = Vector(desde); b = Vector(hasta)
    for i in range(n):
        g = esfera('gota', tuple(a), 0.11, color, esc=(0.8, 0.8, 1.3), tinta=0, mat=luz_mat(color, 1.0))
        g.visible_shadow = False
        off = rnd.randint(0, 15); dx = rnd.uniform(-0.08, 0.08)
        key(g, 'scale', 1, Vector((0.001,) * 3), 'CONSTANT'); key(g, 'scale', max(2, f0 + off), Vector((1, 1, 1)), 'CONSTANT')
        key(g, 'scale', f1, Vector((0.001,) * 3), 'CONSTANT')
        fr = f0 + off
        while fr < f1:
            key(g, 'location', fr, a + Vector((dx, 0, 0)), 'QUAD', 'EASE_IN'); key(g, 'location', fr + 15, b + Vector((dx * 2, 0, 0)), 'CONSTANT')
            fr += 16

def charco(loc, ancho=1.6, fondo=0.7):
    bpy.ops.mesh.primitive_circle_add(vertices=40, radius=1.0, fill_type='NGON', location=(loc[0], loc[1], SUELO + 0.015))
    o = bpy.context.object; o.scale = (ancho, fondo, 1); o.data.materials.append(luz_mat('#9be3ff', 1.0, alpha=0.85)); return o

def dedo3d(loc, nombre='dedo', inclina=-32):
    """Una mano que señala con el índice: la punta en `loc`, el brazo entrando en diagonal desde abajo a la derecha
    (`inclina`, grados sobre el eje Y). Lleva nudillos de los dedos doblados y el pulgar para que se lea como una mano
    y no como un objeto (sin ellos, el índice y la manga juntos parecían un desatascador)."""
    x, y, z = loc; raiz = vacio(loc, nombre)
    PIEL, PIEL2 = '#c98b5e', '#b97a4f'
    capsula(nombre + '-indice', Vector((x, y, z)), Vector((x, y, z - 0.5)), 0.085, PIEL, 0.02, padre=raiz)
    esfera(nombre + '-una', (x, y - 0.06, z + 0.01), 0.055, '#f3c3a1', esc=(1, 0.5, 1.1), tinta=0, padre=raiz)
    esfera(nombre + '-palma', (x + 0.04, y, z - 0.72), 0.25, PIEL, esc=(1.05, 0.85, 1.0), tinta=0.02, padre=raiz)
    for k, dx in enumerate((-0.02, 0.1, 0.2)):          # medio, anular y meñique, doblados hacia la palma
        esfera(nombre + '-nudillo', (x + dx, y - 0.17, z - 0.6 - k * 0.05), 0.085, PIEL2, tinta=0.015, padre=raiz)
    capsula(nombre + '-pulgar', Vector((x - 0.17, y - 0.08, z - 0.86)), Vector((x - 0.25, y - 0.14, z - 0.62)), 0.075, PIEL, 0.018, padre=raiz)
    toro(nombre + '-puno-manga', (x + 0.04, y, z - 0.98), 0.25, 0.055, '#e23d7e', padre=raiz)
    cilindro(nombre + '-manga', (x + 0.04, y, z - 1.5), 0.27, 1.0, '#ff4f93', tinta=0.025, padre=raiz)
    raiz.rotation_euler = (0, math.radians(inclina), 0)
    return sin_sombra(raiz)

def vuelan_billetes(desde, hacia, f0, n=6, cada=2, dur=0.7, arco=1.2, semilla=4):
    """Billetes con su cara impresa que vuelan dando vueltas de una mano a otra."""
    rnd = random.Random(semilla)
    for i in range(n):
        b = billete(desde, B50 if i % 2 else B100, 0.75, f'vuela{i}')
        fr = f0 + i * cada
        key(b, 'scale', 1, Vector((0.001,) * 3), 'CONSTANT'); key(b, 'scale', fr, Vector((1, 1, 1)), 'CONSTANT')
        b.rotation_euler = (0, rnd.uniform(-0.5, 0.5), 0)
        vuela(b, fr, tuple(Vector(hacia) + Vector((rnd.uniform(-.3, .3), 0, rnd.uniform(-.2, .2)))), dur=dur, giro=rnd.uniform(-60, 60), arco=arco * rnd.uniform(0.8, 1.2))
        key(b, 'scale', fr + int(dur * FPS), Vector((1, 1, 1)), 'LINEAR'); key(b, 'scale', fr + int(dur * FPS) + 3, Vector((0.001,) * 3), 'CONSTANT')
        sin_sombra(b)

TUBO_DX = 3.4                                    # la subida de la tubería: a la derecha del fontanero, no detrás de su cabeza
FUGA = lambda X: (X + TUBO_DX, 4.55, SUELO + 2.4)  # la junta que pierde agua (en la subida de la tubería)

def chorro(X, f0, f1, n=16, semilla=5, color='#7fd3ff'):
    """El agua que sale a presión por la junta: gotas en parábola hacia delante y abajo, hasta el charco."""
    rnd = random.Random(semilla); a = Vector(FUGA(X))
    for i in range(n):
        g = esfera('chorro', tuple(a), rnd.uniform(0.06, 0.1), color, esc=(0.8, 0.8, 1.2), tinta=0, mat=luz_mat(color, 1.0)); g.visible_shadow = False
        b = Vector((X + rnd.uniform(1.2, 2.2), rnd.uniform(2.2, 3.2), SUELO + 0.05)); per = rnd.randint(13, 18); off = rnd.randint(0, per)
        key(g, 'scale', 1, Vector((0.001,) * 3), 'CONSTANT'); key(g, 'scale', max(2, f0 + off), Vector((1, 1, 1)), 'CONSTANT'); key(g, 'scale', f1, Vector((0.001,) * 3), 'CONSTANT')
        fr = f0 + off
        while fr < f1:
            for k in range(0, per + 1, 3):
                q = k / per; pnt = a.lerp(b, q) + Vector((0, 0, math.sin(q * math.pi) * 0.5 - q * q * 0.2))
                key(g, 'location', fr + k, pnt, 'LINEAR')
            fr += per

def archivador(loc, f_abre, f_cierra, color='#8fa3c7'):
    """Archivador metálico de cuatro cajones (modelado: el de Poly Haven parecía una estantería). El segundo cajón
    sale con sus carpetas de colores en f_abre y vuelve a entrar en f_cierra."""
    x, y, z = loc; raiz = vacio(loc, 'archivador')
    caja('arch-cuerpo', (1.7, 1.6, 3.5), (x, y, z + 1.75), color, radio=0.05, tinta=0.03, padre=raiz)
    for k in range(4):
        zc = z + 3.05 - k * 0.82
        if k == 1:
            cj = vacio((x, y, zc), 'cajon'); hijo(cj, raiz)
            caja('cajon-frente', (1.5, 0.08, 0.72), (x, y - 0.82, zc), '#a9bad9', radio=0.03, tinta=0.02, padre=cj)
            caja('cajon-caja', (1.38, 1.4, 0.62), (x, y - 0.1, zc - 0.02), '#7d90b5', radio=0.02, tinta=0.02, padre=cj)
            for i, c in enumerate(('#ff7eb3', '#ffd23f', '#5edfb0', '#5cc8ff', '#ff9c6b')):
                caja('carpeta', (1.2, 0.05, 0.62), (x, y - 0.55 + i * 0.22, zc + 0.12), c, radio=0.02, tinta=0.012, padre=cj)
            capsula('cajon-tirador', Vector((x - 0.28, y - 0.9, zc + 0.12)), Vector((x + 0.28, y - 0.9, zc + 0.12)), 0.045, '#25214a', 0, padre=cj)
            key(cj, 'location', f_abre, Vector((x, y, zc)), 'BACK', 'EASE_OUT'); key(cj, 'location', f_abre + 10, Vector((x, y - 1.05, zc)))
            key(cj, 'location', f_cierra, Vector((x, y - 1.05, zc)), 'QUAD', 'EASE_IN'); key(cj, 'location', f_cierra + 6, Vector((x, y, zc)))
        else:
            caja('cajon-frente', (1.5, 0.08, 0.72), (x, y - 0.82, zc), '#a9bad9', radio=0.03, tinta=0.02, padre=raiz)
            capsula('cajon-tirador', Vector((x - 0.28, y - 0.9, zc + 0.12)), Vector((x + 0.28, y - 0.9, zc + 0.12)), 0.045, '#25214a', 0, padre=raiz)
        caja('etiqueta', (0.5, 0.02, 0.18), (x, y - 0.875, zc - 0.15), '#ffffff', radio=0.01, tinta=0.006, padre=raiz if k != 1 else cj)
    sombra_suelo(x, y, 1.0, 0.7, padre=raiz)
    return raiz

def reloj(loc, r=0.75, hora=10, minuto=10):
    """Reloj de pared: esfera, aro, doce marcas (las de las horas en punto, más largas) y las dos agujas."""
    x, y, z = loc; R90 = math.radians(90)
    cilindro('reloj-esfera', (x, y, z), r, 0.12, '#fbf6f2', tinta=0.03, rot=(R90, 0, 0))
    toro('reloj-aro', (x, y - 0.07, z), r, 0.075, '#25214a', tinta=0.015, rot=(R90, 0, 0))
    for i in range(12):
        a = i * math.pi / 6; larga = i % 3 == 0; lm = 0.17 if larga else 0.1
        d = r * 0.8
        caja('reloj-marca', (0.06 if larga else 0.04, 0.03, lm), (x + d * math.sin(a), y - 0.09, z + d * math.cos(a)), '#25214a', radio=0, tinta=0, rot=(0, a, 0))
    for nombre, ang, largo, grueso in (('hora', (hora % 12 + minuto / 60) * math.pi / 6, 0.45 * r, 0.075), ('minuto', minuto * math.pi / 30, 0.72 * r, 0.05)):
        caja('reloj-' + nombre, (grueso, 0.03, largo), (x + largo / 2 * math.sin(ang), y - 0.11, z + largo / 2 * math.cos(ang)), '#25214a', radio=0.01, tinta=0, rot=(0, ang, 0))
    esfera('reloj-eje', (x, y - 0.13, z), 0.06, '#ff4d5e', tinta=0)

def cuadro(loc, ancho=1.5, alto=1.1, fondo='#5cc8ff', formas=('#ffd23f', '#ff7eb3')):
    """Cuadro de pared modelado: marco con tinta y una lámina Memphis (círculo, triángulo y zigzag de colores)."""
    x, y, z = loc; raiz = vacio(loc, 'cuadro')
    caja('cuadro-marco', (ancho, 0.1, alto), (x, y, z), '#25214a', radio=0.03, tinta=0.02, padre=raiz)
    caja('cuadro-lamina', (ancho * 0.84, 0.04, alto * 0.8), (x, y - 0.05, z), fondo, radio=0, tinta=0, padre=raiz)
    cilindro('cuadro-sol', (x - ancho * 0.18, y - 0.08, z + alto * 0.1), alto * 0.2, 0.03, formas[0], tinta=0, rot=(math.radians(90), 0, 0), padre=raiz)
    hijo(triangulo((x + ancho * 0.18, y - 0.08, z - alto * 0.05), alto * 0.28, formas[1], rot=(math.radians(90), 0, 0)), raiz)
    return raiz

def bano(X, pared_c='#ffe3cf', suelo_c='#3f7fc9'):
    """Baño de verdad: zócalo de azulejo, mueble de lavabo con encimera, lavabo y grifo, espejo con su luz, y la
    tubería vista conectada (subida, derivación al lavabo con llave de paso, abrazaderas y la junta que pierde)."""
    suelo(X, suelo_c, ('#4a8ad4', 'cuadros', 1.3))
    pared(X, pared_c, patron=('#ffeadb', 'lunares', 2.6))
    plana(caja('azulejo', (34, 0.3, 3.6), (X, 4.98, SUELO + 1.8), None, radio=0, tinta=0, mat=toon_patron('#d9f4ef', '#c4ece5', 'cuadros', 0.55, 'azulejo')))
    caja('remate', (34, 0.42, 0.14), (X, 4.95, SUELO + 3.62), '#2fb5a8', radio=0.03, tinta=0.02)
    # mueble de lavabo
    caja('mueble', (3.0, 1.3, 2.0), (X, 4.15, SUELO + 1.0), '#f4a259', radio=0.06, tinta=0.03)
    for sx in (-1, 1):
        caja('puerta', (1.38, 0.06, 1.66), (X + sx * 0.72, 3.48, SUELO + 1.04), '#f7b56f', radio=0.04, tinta=0.02)
        capsula('tirador', Vector((X + sx * 0.18, 3.42, SUELO + 1.3)), Vector((X + sx * 0.18, 3.42, SUELO + 1.7)), 0.035, '#25214a', 0)
    caja('encimera', (3.3, 1.5, 0.18), (X, 4.1, SUELO + 2.09), '#fbf6f2', radio=0.05, tinta=0.03)
    caja('lavabo', (1.5, 0.95, 0.3), (X, 4.0, SUELO + 2.32), '#ffffff', radio=0.14, tinta=0.03)
    caja('seno', (1.2, 0.68, 0.04), (X, 3.98, SUELO + 2.48), '#bfe7f7', radio=0.1, tinta=0)
    cilindro('grifo', (X, 4.42, SUELO + 2.72), 0.07, 0.5, '#d9d6e6', tinta=0.015, brillo=1.0)
    capsula('cano', Vector((X, 4.42, SUELO + 2.95)), Vector((X, 4.08, SUELO + 2.92)), 0.05, '#d9d6e6', 0.012, mat=toon('#d9d6e6', 1.0))
    esfera('mando', (X + 0.22, 4.42, SUELO + 2.62), 0.07, '#ff5a5f', tinta=0.01)
    # espejo y su luz
    caja('espejo-marco', (2.3, 0.12, 2.0), (X, 4.9, SUELO + 4.75), '#2fb5a8', radio=0.12, tinta=0.03)
    caja('espejo', (2.0, 0.06, 1.7), (X, 4.83, SUELO + 4.75), None, radio=0.08, tinta=0, mat=luz_mat('#d7f4ff', 1.0))
    for k, (dx, an) in enumerate(((-0.35, 0.16), (0.05, 0.07))):
        caja('reflejo', (an, 0.02, 1.9), (X + dx, 4.79, SUELO + 4.75), None, radio=0, tinta=0, mat=luz_mat('#ffffff', 1.0, alpha=0.55), rot=(0, math.radians(-32), 0))
    capsula('aplique', Vector((X - 0.9, 4.72, SUELO + 5.95)), Vector((X + 0.9, 4.72, SUELO + 5.95)), 0.09, '#fff3c4', 0, mat=luz_mat('#fff3c4', 1.0))
    # tubería vista: subida del suelo al techo, derivación al lavabo con llave de paso
    TUBO = toon('#c9cfda', 1.0)
    T = X + TUBO_DX
    capsula('subida', Vector((T, 4.72, SUELO - 0.1)), Vector((T, 4.72, SUELO + 7.0)), 0.13, '#c9cfda', 0.022, mat=TUBO)
    capsula('derivacion', Vector((T, 4.72, SUELO + 1.2)), Vector((X + 1.48, 4.72, SUELO + 1.2)), 0.1, '#c9cfda', 0.02, mat=TUBO)
    esfera('te', (T, 4.72, SUELO + 1.2), 0.17, '#aeb6c4', tinta=0.02)
    cilindro('llave-vastago', (X + 2.4, 4.72, SUELO + 1.38), 0.035, 0.32, '#25214a', tinta=0.01)
    toro('llave', (X + 2.4, 4.72, SUELO + 1.55), 0.14, 0.035, '#ff4d5e', tinta=0.012)
    for z in (SUELO + 0.04, SUELO + 2.4, SUELO + 4.6):
        toro('junta', (T, 4.72, z), 0.17, 0.05, '#aeb6c4', tinta=0.012)
    for z in (SUELO + 3.3, SUELO + 5.8):
        caja('abrazadera', (0.42, 0.3, 0.12), (T, 4.85, z), '#8d93a3', radio=0.03, tinta=0.015)
    # el resto del baño
    capsula('toallero', Vector((X - 4.6, 4.75, SUELO + 3.1)), Vector((X - 2.9, 4.75, SUELO + 3.1)), 0.05, '#d9d6e6', 0.012)
    caja('toalla', (1.2, 0.12, 1.5), (X - 3.75, 4.68, SUELO + 2.45), '#ff7eb3', radio=0.08, tinta=0.025)
    caja('toalla-raya', (1.22, 0.13, 0.14), (X - 3.75, 4.67, SUELO + 2.0), '#ffd23f', radio=0.03, tinta=0)
    bpy.ops.mesh.primitive_circle_add(vertices=48, radius=1.0, fill_type='NGON', location=(X, 2.3, SUELO + 0.012))
    o = bpy.context.object; o.scale = (1.6, 0.7, 1); o.data.materials.append(toon_patron('#ff9c6b', '#ffd23f', 'rayas', 1.4, 'alfombrilla'))
    modelo('WetFloorSign_01', (X - 4.4, 1.5, SUELO), alto=1.9, giro=28)
    modelo('plunger', (X + 4.3, 3.6, SUELO), alto=1.5, giro=10)
    modelo('wooden_bucket_01', (X + TUBO_DX - 0.1, 3.85, SUELO), alto=0.95)   # bajo la junta: recoge las gotas
    modelo('potted_plant_04', (X + 5.6, 3.9, SUELO), alto=1.3)
    caja('balda', (2.0, 0.5, 0.12), (X - 5.6, 4.78, SUELO + 4.3), '#ffffff', radio=0.03, tinta=0.02)
    for i, c in enumerate(('#ffd23f', '#ff7eb3', '#5edfb0')):
        cilindro('bote', (X - 6.0 + i * 0.45, 4.7, SUELO + 4.62), 0.16, 0.5, c, tinta=0.02)

# ═══ 0 · GANCHO: el abanico de billetes cambia de mano… y la multa cae sobre los dos ═══════════════════════════════
X = 0; escenas.append((0, 1, L[2] - 1))
bano(X)
plano(cam, mira, 1, 34, X, (-0.3, -5.0, -0.45), (-0.1, -5.4, -0.35), (-0.05, 0, -0.7), (0.0, 0, -0.6))
plano(cam, mira, 34, F('multa') + 2, X, (-0.1, -5.4, -0.35), (0.0, -9.7, 0.5), (0.0, 0, -0.6), (0, 0, 0.35))
plano(cam, mira, F('multa') + 2, L[2] - W, X, (0.0, -9.7, 0.5), (0.0, -9.9, 0.5), (0, 0, 0.35), (0, 0, 0.35))
# Marta le tiende el abanico de billetes con el puño cerrado en la esquina; el fontanero alarga la mano, lo coge justo
# encima de su puño y se lo queda (en el fotograma del cambio los dos agarres están en el mismo sitio: no salta).
pr = persona('prota', X - 1.0, alto=4.1); fo = persona('fontanero', X + 1.1, alto=4.2)
pr.mira(1, 22); fo.mira(1, -22)
FH = F('billetes')
def abanico_de_billetes(abre):
    ab, hojas = abanico((0, 0, 0), [B50, B100], n=7, ancho=0.6, apertura=8)
    for k, h in enumerate(hojas):
        a = h.rotation_euler.y
        if abre:          # se abre en el primer segundo: la acción empieza en el fotograma 1
            key(h, 'rotation_euler', 1, Vector((0, a * 0.3, 0)), 'BACK', 'EASE_OUT'); key(h, 'rotation_euler', 14 + k, Vector((0, a * 9, 0)))
        else:
            h.rotation_euler.y = a * 9
    return ab
ab1 = abanico_de_billetes(True); ab2 = abanico_de_billetes(False)
s.frame_set(1); bpy.context.view_layer.update()
_V, _ = HM._malla_local(ab2); _c = sum(_V, Vector()) / len(_V)
EJE_AB = Vector((_c.x, 0, _c.z)).normalized(); FR_AB = Vector((-EJE_AB.z, 0, EJE_AB.x))
AG_M = dict(punto=EJE_AB * 0.03, eje=EJE_AB, frente=FR_AB, oblicuo=10)
AG_F = dict(punto=EJE_AB * 0.27, eje=EJE_AB, frente=FR_AB, oblicuo=10)     # su puño justo encima del de Marta, sin montarse
A_m = pr.prepara_agarre(ab1, lado=1, **AG_M); A_f = fo.prepara_agarre(ab2, lado=-1, **AG_F)
POSE['prota-ofrece'] = dict(L=dict(m=(0.19, -0.34, -0.23), codo=(0.3, 0.5, -1), cierre=0.9, dedos=(0.35, -1, 0.25), palma=(-1, 0.1, 0)),
                         R=NEUTRO, cara='sonrisa', cejas='arriba')
pr.resuelve_pose('prota-ofrece', 1, A_m, AG_M['punto'], en_mundo_a_brazo(pr, (X - 0.02, -0.02, SUELO + 0.64 * 4.1)))
_M = objeto_en_pose(pr, 'prota-ofrece', 1, A_m)
_d, _p, _w = fo.mano_para(-1, fo.arm.matrix_world.inverted() @ _M, A_f)
POSE['fontanero-coge'] = dict(L=NEUTRO, R=dict(m=_w, codo=(0.3, 0.6, -1), cierre=0.9, dedos=_d, palma=_p), cara='grande', cejas='arriba')
_hom = fo.arm.data.bones['upperarm01.R'].head_local
POSE['fontanero-guarda'] = dict(L=NEUTRO, R=dict(m=(0.0, -0.15, -0.1), codo=(0.5, 0.4, -1), cierre=0.9, dedos=(-0.25, -1, 0.3), palma=(-1, 0, 0)),
                             cara='grande', cejas='arriba')
fo.resuelve_pose('fontanero-guarda', -1, A_f, AG_F['punto'], _hom + Vector((-0.06, -0.17, -0.12)) * 4.2)
POSE['fontanero-sorpresa'] = dict(L=SORPRESA, R=POSE['fontanero-guarda']['R'], cara='abierta', cejas='arriba')
actua(pr, [(1, 'prota-ofrece'), (FH + 2, 'neutro'), (F('multa'), 'sorpresa'), (F('dos'), 'agobio')], entra='quieto')
actua(fo, [(1, 'hola_d'), (FH - 16, 'fontanero-coge'), (FH + 4, 'fontanero-guarda'), (F('multa'), 'fontanero-sorpresa')], entra='quieto')
# miradas: los dos al dinero mientras se lo pasan; en «multa», a cámara
_T = Vector((X - 0.02, -0.02, SUELO + 0.64 * 4.1))
pr.mira_a(1, _T, dur=1, peso=0.8); fo.mira_a(1, _T, dur=1, peso=0.8)
pr.mira_a(F('multa') - 2, (X, -9.7, 0.5), dur=6); fo.mira_a(F('multa') - 2, (X, -9.7, 0.5), dur=6)
pr.agarra(ab1, lado=1, f=1, hasta=FH, A=A_m); fo.agarra(ab2, lado=-1, f=FH, A=A_f)
aparece_en(ab1, FH, desde=False); aparece_en(ab2, FH + 1)
snd(2, 'monedas', 0.3)
c1500 = cifra('1.500 €', (X, -1.3, -1.2), 0.3, '#ffffff', F('1.500'), lado='#9a4a12', hasta=F('multa') - 2); snd(F('1.500'), 'cifra', 0.35)
fija_en_pantalla(c1500, F('1.500') - 1, F('multa'), 0.5, 0.35, 4.0)   # mismo sitio y tamaño en pantalla mientras la cámara se aleja
snd(FH, 'monedas2', 0.3)
m = cifra('MULTA', (X, -1.8, 2.55), 1.0, '#ff4d5e', F('multa'), lado='#8f1f2f'); temblor(cam, F('multa'), 0.16); snd(F('multa'), 'golpe', 0.55)
alerta3d((X - 1.0, -0.8, 1.55), F('dos')); alerta3d((X + 1.1, -0.8, 1.6), F('dos') + 3); snd(F('dos'), 'pop', 0.35)
destellos(X, 1, F('multa'), n=5)

# ═══ 1 · Marta tenía una fuga ═══════════════════════════════════════════════════════════════════════════════════════
X = 1 * ESC; barrido(L[2]); escenas.append((1, L[2], L[3] - 1))
bano(X)
plano(cam, mira, L[2], L[3] - W, X, (0.0, -8.8, 0.0), (1.9, -7.8, -0.2), (1.0, 0, -0.6), (2.3, 1.0, -0.9))
pr = muneco('prota', [(L[2], 'agobio')], X + 0.6, alto=4.1, entra='quieto'); pr.tiembla(F('fuga') + 4, 0.7, 0.05)   # entera en cuadro al llegar a la fuga
gotas(X, FUGA(X), (X + TUBO_DX - 0.1, 3.85, SUELO + 0.95), L[2], L[3] + 3, n=12)
chorro(X, L[2], L[3] + 3, n=18)
charco((X + 2.9, 2.7), 1.5, 0.75); snd(L[2], 'lluvia', 0.3)
alerta3d((X + TUBO_DX, 3.9, SUELO + 3.4), F('fuga')); snd(F('fuga'), 'pop', 0.35)

# ═══ 2 · El fontanero lo arregla: «en efectivo y sin factura, te sale más barato» ═════════════════════════════════
X = 2 * ESC; barrido(L[3]); escenas.append((2, L[3], L[4] - 1))
bano(X)
plano(cam, mira, L[3], L[4] - W, X, (1.4, -8.8, 0.6), (-0.2, -9.4, 0.5), (0.6, 0, 0.3), (0, 0, 0.35))
# el fontanero levanta la llave grifa (la ha arreglado) en la mano que da a Marta; con la otra explica y hace «👍»
fo = persona('fontanero', X + 1.6, alto=4.2)
ll, AG_L, PT_L = HM.objeto_llave(1.0)
A_l = fo.prepara_agarre(ll, lado=-1, **AG_L)
_hom = fo.arm.data.bones['upperarm01.R'].head_local
POSE['fontanero-llave'] = dict(L=NEUTRO, R=dict(m=(0.0516, -0.0536, -0.0119), codo=(0.6, 0.3, -1), cierre=0.9, dedos=(-0.1, -1, 0.4), palma=(-1, 0, 0)),
                            cara='sonrisa', cejas='arriba')
fo.resuelve_pose('fontanero-llave', -1, A_l, PT_L['cabeza'], _hom + Vector((-0.01, -0.07, 0.13)) * 4.2)
POSE['fontanero-llave-explica'] = dict(L=MUESTRA, R=POSE['fontanero-llave']['R'], cara='sonrisa', cejas='arriba')
POSE['fontanero-llave-pulgar'] = dict(L=PULGAR, R=POSE['fontanero-llave']['R'], cara='grande', cejas='arriba')
actua(fo, [(L[3], 'fontanero-llave'), (F('efectivo'), 'fontanero-llave-explica'), (F('barato'), 'fontanero-llave-pulgar')], entra='der')
fo.agarra(ll, lado=-1, f=L[3], A=A_l)
pr = muneco('prota', [(L[3], 'neutro'), (F('barato'), 'piensa')], X - 1.8, alto=4.1, entra='pop')
fo.mira(F('efectivo'), -18); pr.mira(L[3] + 2, 16)
fo.habla(palabras_entre(R.t('efectivo') - 0.12, 'barato'))       # «en efectivo y sin factura, te sale más barato»
fo.mira_a(F('efectivo') - 4, cabeza(pr, F('efectivo')), dur=8, peso=0.7); pr.mira_a(L[3] + 14, cabeza(fo, L[3] + 30), dur=8, peso=0.8)
modelo('metal_toolbox', (X + 3.8, 0.4, SUELO), alto=1.0, giro=-25); snd(L[3] + 6, 'metal', 0.3)
modelo('tongue_groove_pliers', (X + 3.0, -0.9, SUELO), ancho=0.9, giro=40)
modelo('measuring_tape_01', (X + 4.4, -1.0, SUELO), alto=0.45, giro=-30)
fac = papel(PZ('factura-fontaneria.png'), (X - 0.1, -1.3, 0.75), 1.5, F('factura'), giro=-5); snd(F('factura'), 'hoja', 0.35)
ta = tacha((X - 0.1, -1.5, 0.75), F('factura') + 6, 0.75); snd(F('factura') + 6, 'golpe', 0.4); desaparece(ta, F('barato') - 1)
desaparece(fac, F('barato') - 1);
cifra('¿MÁS BARATO?', (X, -1.7, 2.45), 0.48, '#ffd23f', F('barato'), lado='#9a7a12'); snd(F('barato'), 'cifra', 0.3)

# ═══ 3 · Error: si uno es autónomo, desde 1.000 € no se puede pagar en efectivo ═════════════════════════════════════
X = 3 * ESC; barrido(L[4]); escenas.append((3, L[4], L[5] - 1))
set_hacienda(X)
plano(cam, mira, L[4], L[5] - W, X, (0, -9.4, -1.2), (0, -10.6, 1.0), (0, 0, -0.3), (0, 2, 0.9))
# el inspector mira por la lupa (cristal delante del ojo derecho, el puño cerrado en el mango) y, en «1.000 €»,
# la baja junto a la cara y señala la cifra con la otra mano
def inspector(x, y, poses, entra, f_entra=None):
    ha = persona('hacienda', x, y=y, alto=4.3)
    lupa, ag, pt = HM.objeto_lupa(0.65)
    A_u = ha.prepara_agarre(lupa, lado=-1, **ag)
    hom = ha.arm.data.bones['upperarm01.R'].head_local
    POSE['hacienda-lupa-ojo'] = dict(L=ENFADA, R=dict(m=(-0.0363, -0.1157, 0.0546), codo=(0.4, 0.4, -1), cierre=0.9, dedos=(-0.15, -1, 0.35),
                                                    palma=(-1, 0, 0)), cara='o', cejas='duda')
    ha.resuelve_pose('hacienda-lupa-ojo', -1, A_u, pt['lente'], ojo(ha, -1) + Vector((0, -0.075, 0.005)) * 4.3)
    POSE['hacienda-lupa-senala'] = dict(L=SENALA, R=dict(m=(0.0524, -0.0644, 0.0642), codo=(0.5, 0.4, -1), cierre=0.9, dedos=(0.1, -1, 0.5),
                                                       palma=(-1, 0.2, 0)), cara='triste', cejas='enfado')
    ha.resuelve_pose('hacienda-lupa-senala', -1, A_u, pt['lente'], hom + Vector((-0.02, -0.09, 0.16)) * 4.3)
    actua(ha, poses, entra=entra, f_entra=f_entra)
    ha.agarra(lupa, lado=-1, f=poses[0][0], A=A_u)
    return ha, lupa
ha, lupa = inspector(X - 1.8, 0.6, [(L[4], 'hacienda-lupa-ojo'), (F('1.000'), 'hacienda-lupa-senala')], 'pop')
fo = muneco('fontanero', [(F('autónomo'), 'sorpresa')], X + 1.9, alto=4.2, entra='der', f_entra=F('autónomo')); fo.mira(F('autónomo'), -16)
fo.mira_a(F('autónomo') + 18, cabeza(ha, F('autónomo')), dur=8, peso=0.8)
er = cifra('ERROR', (X, -1.7, 1.85), 0.85, '#ff4d5e', F('Error'), lado='#8f1f2f', hasta=F('1.000') - 2); temblor(cam, F('Error'), 0.14); snd(F('Error'), 'golpe', 0.5)
for fz, z in ((L[4], 1.85), (L[4] + 21, 1.87), (L[4] + 36, 2.02), (L[4] + 51, 2.29), (F('1.000') - 2, 2.6)):   # sube con la cámara: quieto en pantalla, entre el titular y el cartel
    key(er, 'location', fz, Vector((X, -1.7, z)))
cifra('1.000 €', (X, -1.7, 2.6), 0.85, '#ffd23f', F('1.000'), lado='#9a7a12'); snd(F('1.000'), 'cifra', 0.35)
prohibido((X, -1.4, 0.95), F({'p': 'efectivo', 'v': 2}), 0.85); snd(F({'p': 'efectivo', 'v': 2}), 'golpe', 0.4)

# ═══ 4 · Multa del 25 %: 375 €… y Hacienda se la puede cobrar a cualquiera de los dos ══════════════════════════════
X = 4 * ESC; barrido(L[5]); escenas.append((4, L[5], L[7] - 1))
suelo(X, '#7a6fd0', ('#857adb', 'rayas', 1.0))
pared(X, '#d9d3ff', patron=('#e4dfff', 'rayas', 1.2))
caja('cuadro-ley', (2.2, 0.1, 1.0), (X - 3.05, 5.0, SUELO + 5.6), '#25214a', radio=0.02, tinta=0.02)
caja('cuadro-ley-l', (1.9, 0.05, 0.75), (X - 3.05, 4.93, SUELO + 5.6), '#ffd23f', radio=0, tinta=0)
modelo('metal_office_desk', (X, 2.4, SUELO), alto=2.0, giro=0)
modelo('desk_lamp_arm_01', (X - 1.7, 2.5, SUELO + 2.0), alto=1.5, giro=-35)
for i, (c, g) in enumerate((('#5cc8ff', 4), ('#ff7eb3', -6), ('#ffd23f', 9))):   # un montón de carpetas, dentro de la mesa
    caja('carpeta-mesa', (1.0, 0.72, 0.07), (X + 1.05, 2.15, SUELO + 2.05 + i * 0.075), c, radio=0.015, tinta=0.012, rot=(0, 0, math.radians(g)))
modelo('drawer_cabinet', (X + 4.6, 3.6, SUELO), alto=3.2, giro=-10)
modelo('potted_plant_02', (X - 5.0, 3.2, SUELO), alto=1.9)
reloj((X + 3.2, 4.86, SUELO + 5.3), 0.75)   # apartado: «25 %» y «-375 €» van a su altura
estanteria((X - 3.4, 4.8, SUELO + 3.2), 3.0); estanteria((X - 3.4, 4.8, SUELO + 4.6), 3.0)
hijo(texto3d('LEY 7/2012', (X - 3.05, 4.86, SUELO + 5.6), 0.26, '#25214a', ext=0.02, tinta=0), vacio((X, 0, 0)))
plano(cam, mira, L[5], F('cualquiera'), X, (0, -7.4, 0.4), (0, -8.0, 0.4), (0, 1.5, -0.2), (0, 1.5, -0.1))
plano(cam, mira, F('cualquiera'), L[7] - W, X, (0, -8.0, 0.4), (0, -10.2, 0.6), (0, 1.5, -0.1), (0, 0, 0.3))
ha, lupa = inspector(X, 4.0, [(L[5], 'hacienda-lupa-senala'), (F('cobrárselos'), 'hacienda-lupa-ojo')], 'abajo')   # detrás de la mesa, no dentro
pr = muneco('prota', [(F('cualquiera'), 'agobio')], X - 2.15, alto=4.1, entra='izq', f_entra=F('cualquiera'))
fo = muneco('fontanero', [(F('cualquiera'), 'sorpresa')], X + 2.15, alto=4.2, entra='der', f_entra=F('cualquiera'))
ha.mira(F('cualquiera'), 22); ha.mira(F({'p': 'dos', 'v': 3}), -22)
cifra('25 %', (X, -1.7, 1.45), 0.9, '#ffd23f', F('25'), lado='#9a7a12', hasta=F('375') - 2); snd(F('25'), 'cifra', 0.35)
cifra('-375 €', (X, -1.7, 1.5), 0.85, '#ff4d5e', F('375'), lado='#8f1f2f', hasta=F('cualquiera') + 4); temblor(cam, F('375'), 0.14); snd(F('375'), 'golpe', 0.5)   # se va al entrar los dos y sus alertas
alerta3d((X - 2.15, -0.8, 1.5), F('cualquiera') + 8); alerta3d((X + 2.2, -0.8, 1.55), F({'p': 'dos', 'v': 3})); snd(F({'p': 'dos', 'v': 3}), 'pop', 0.35)

# ═══ 5 · El primero que lo denuncie en tres meses… se libra. ¿Tú lo denunciarías? ═════════════════════════════════
X = 5 * ESC; barrido(L[7]); escenas.append((5, L[7], L[9] - 1))
suelo(X, '#2f2b55', ('#38336a', 'cuadros', 1.0))
cielo(X, '#1c1840', y=12); estrellas(X, 30, 6, y=11.8); luna(X, (4.6, 11.5, 8.4), 0.9)
edificios(X, y=10.5, color='#2f2763', semilla=3, alto=(4, 10), base=SUELO + 0.3)
pared(X, '#5b3f8f', y=5.0, patron=('#65489b', 'rayas', 0.9), alto=5.2)
modelo('korean_public_payphone_01', (X + 1.6, 4.4, SUELO + 1.2), alto=2.6, giro=0)
caja('repisa-tel', (1.8, 0.8, 0.2), (X + 1.6, 4.5, SUELO + 1.1), '#3b2a6e', radio=0.04, tinta=0.02)
modelo('street_lamp_01', (X - 4.2, 3.0, SUELO), alto=6.4)
bpy.ops.mesh.primitive_circle_add(vertices=40, radius=1.8, fill_type='NGON', location=(X - 4.2, 3.0, SUELO + 0.02))
bpy.context.object.data.materials.append(luz_mat('#ffd36e', 1.0, alpha=0.3))
lluvia(X, L[7], L[9]); snd(L[7], 'lluvia', 0.25)
plano(cam, mira, L[7], L[8] - W, X, (-0.6, -9.6, 0.6), (0.4, -8.4, 0.8), (0.2, 0, 0.4), (0.6, 0, 0.6))
plano(cam, mira, L[8], L[9] - W, X, (0.4, -8.4, 0.8), (0.0, -8.6, 1.2), (0.6, 0, 0.6), (0, 0, 0.8))
pr = muneco('prota', [(L[7], 'piensa'), (F('denuncie'), 'senala'), (F('libra'), 'celebra'), (L[8], 'piensa')], X - 1.0, alto=4.1, entra='izq')
pr.mira(F('denuncie'), 24)
cifra('3 MESES', (X, -1.7, 2.1), 0.75, '#ffd23f', F('tres'), lado='#9a7a12', hasta=F('libra') - 2); snd(F('tres'), 'cifra', 0.35)
cifra('SE LIBRA', (X, -1.7, 2.1), 0.8, '#3ee08a', F('libra'), lado='#1f8f55', hasta=L[8] - 1); snd(F('libra'), 'brillo', 0.4)
nb = nube((X + 1.7, -0.2, 1.05), 0.8, '#8d89b8'); crece(nb, L[8], 12, 1.0); flota(nb, 0.08, 40)
rayo = rayo_3d((X + 1.9, -0.4, 0.35), 0.45); crece(rayo, F('denunciarías'), 6, 1.0); desaparece(rayo, F('denunciarías') + 10, 4)
cifra('¿TÚ LO', (X, -1.7, 2.3), 0.46, '#ffffff', F('denunciarías') - 4, lado='#8d89b8'); cifra('DENUNCIARÍAS?', (X, -1.7, 1.85), 0.38, '#ffd23f', F('denunciarías'), lado='#9a7a12'); snd(F('denunciarías'), 'golpe', 0.4); temblor(cam, F('denunciarías'), 0.1)
cifra('COMÉNTALO', (X, -1.7, 1.55), 0.38, '#ff5a93', F('comentarios')); snd(F('comentarios'), 'pop', 0.3)
interrogacion3d((X - 0.3, -1.2, 0.75), F('denunciarías') + 4)   # en el hueco entre Marta y la cabina (antes se cortaba por la izquierda)

# ═══ 6 · Para no tener que elegir (rayos: la asesora trae la salida) ═════════════════════════════════════════════════
X = 6 * ESC; barrido(L[9]); escenas.append((6, L[9], L[10] - 1))
set_rayos(X, L[9], L[10]); snd(L[9], 'brillo', 0.35)
plano(cam, mira, L[9], L[10] - W, X, (-2.4, -8.6, 0.8), (2.4, -8.2, 1.0), (0, -1, 0.7), (0, -1, 0.9))
pr = muneco('prota', [(L[9], 'sorpresa')], X - 1.9, alto=4.1, entra='pop', suelo=SUELO + 0.4)          # de pie sobre la tarima
ase = muneco('asesora', [(L[9], 'senala_d')], X + 1.9, alto=4.0, entra='der', suelo=SUELO + 0.4); ase.mira(L[9] + 4, -14)   # señala el móvil con la mano de dentro
mv = movil_pro((X, -1.4, 1.1), 2.2, [(L[9], PZ('pantalla-pago.png'))]); crece(mv, F('elegir'), 12, 1.0); flota(mv, 0.05, 50); sin_sombra(mv)
snd(F('elegir'), 'pop', 0.35)
destellos(X, L[9], L[10], n=10)

# ═══ 7 · Uno: transferencia, tarjeta o Bizum ════════════════════════════════════════════════════════════════════════
X = 7 * ESC; barrido(L[10]); escenas.append((7, L[10], L[11] - 1))
set_oficina(X, pared_c='#3d2a6b', pared_p=('#4a3480', 'cuadros', 1.2), luz_mesa='#5cc8ff')
plano(cam, mira, L[10], L[11] - W, X, (0, -9.8, 0.8), (0.1, -8.8, 0.8), (0, 0, 0.6), (0.1, -1, 0.7))
cifra('1', (X - 1.05, -1.7, 2.1), 1.2, '#ffd23f', L[10]); snd(L[10], 'pop', 0.35)
mv = movil_pro((X + 0.3, -1.2, 1.55), 2.4, [(L[10], PZ('pantalla-pago.png'))], color='#5cc8ff')
crece(mv, L[10] + 2, 12, 1.0); sin_sombra(mv)
key(mv, 'rotation_euler', L[10] + 2, Vector((0, 0, math.radians(180))), 'BACK', 'EASE_OUT'); key(mv, 'rotation_euler', L[10] + 20, Vector((0, 0, 0)))
pr = muneco('prota', [(L[10], 'senala')], X - 2.3, alto=4.0, entra='pop')
pastilla('TRANSFERENCIA', (X + 0.3, -2.0, 0.05), F('transferencia'), '#ffffff', 0.26, '#25214a'); snd(F('transferencia'), 'tarjeta', 0.35)
pastilla('TARJETA', (X - 0.8, -2.1, -0.5), F('tarjeta'), '#ff4f93', 0.27); snd(F('tarjeta'), 'tarjeta', 0.35)   # las tres dentro del encuadre y sin pisarse
pastilla('BIZUM', (X + 0.85, -2.1, -0.5), F('Bizum'), '#1fbfb3', 0.27); snd(F('Bizum'), 'tarjeta', 0.35)

# ═══ 8 · Dos: trocearlo no vale, se suma todo (la caja registradora de Poly Haven) ═══════════════════════════════════
X = 8 * ESC; barrido(L[11]); escenas.append((8, L[11], L[12] - 1))
suelo(X, '#ff8a3d', ('#ff9a55', 'rayas', 1.0))
pared(X, '#ffd8a8', patron=('#ffe2bb', 'lunares', 1.8))
mostrador = caja('mostrador', (5.4, 1.6, 2.2), (X, 1.2, SUELO + 1.1), '#2fb5a8', radio=0.12, tinta=0.04)
caja('mostrador-tapa', (5.7, 1.8, 0.18), (X, 1.2, SUELO + 2.28), '#f6f1e7', radio=0.06, tinta=0.03)
modelo('CashRegister_01', (X + 0.2, 1.3, SUELO + 2.37), alto=1.6, giro=-12)
modelo('potted_plant_04', (X - 2.3, 1.4, SUELO + 2.37), alto=0.9)
estanteria((X - 3.6, 4.8, SUELO + 3.4), 3.2); estanteria((X + 3.6, 4.8, SUELO + 3.4), 3.2); estanteria((X + 3.6, 4.8, SUELO + 4.8), 3.2)
letrero_caja = pastilla('CAJA', (X + 0.2, 3.0, SUELO + 6.0), 1, '#25214a', 0.34)
plano(cam, mira, L[11], L[12] - W, X, (-0.8, -8.6, 1.0), (0.6, -8.0, 0.8), (0, 0, -0.3), (0.2, 0, -0.2))
cifra('2', (X - 1.0, -1.7, 1.45), 1.0, '#ffd23f', L[11], hasta=F('suma') - 6); snd(L[11], 'pop', 0.35)   # bajo el titular fijo; se va antes de «= 1.500 €»
fo = muneco('fontanero', [(L[11], 'piensa'), (F('suma'), 'sorpresa')], X + 2.4, y=2.6, alto=4.2, entra='pop')
for k, (dx, fr) in enumerate(((-1.05, F('trocearlo')), (1.05, F('trocearlo') + 8))):   # en cuadro: antes estaban fuera
    fj = fajo((X + dx, -1.6, -1.35), B50, n=8, ancho=1.2, nombre=f'fajo{k}'); crece(fj, fr, 10, 1.0); sin_sombra(fj)
    hijo(texto3d('750 €', (X + dx, -2.1, -0.6), 0.46, '#ffffff', ext=0.06, tinta=0.03, lado='#9a4a12'), fj)
    fj.scale = Vector((1.0,) * 3)   # hijo() deja la escala evaluada en el fotograma 1 (0): sin esto el fajo se encogía antes de volar
    vuela(fj, F('suma') - 5, (X + 0.2, -0.6, -0.4), dur=0.4, escala=0.6, giro=0, arco=0.8)   # en «se suma»: el total se ve antes de la cortinilla
    key(fj, 'scale', F('suma') + 8, Vector((0.6,) * 3), 'LINEAR'); key(fj, 'scale', F('suma') + 10, Vector((0.001,) * 3), 'CONSTANT')
snd(F('trocearlo'), 'pop', 0.3); snd(F('trocearlo') + 8, 'pop', 0.3)
letrero_caja.scale = Vector((1.0,) * 3); desaparece(letrero_caja, F('suma') - 6)   # el total va delante: que no asome entre las cifras (escala explícita: hijo() la deja evaluada en el fotograma 1)
cifra('= 1.500 €', (X + 0.25, -1.7, 1.75), 0.75, '#ff4d5e', F('suma') - 2, lado='#8f1f2f'); snd(F('suma') - 2, 'cifra', 0.4); temblor(cam, F('suma') - 2, 0.1)
snd(F('suma') - 5, 'monedas', 0.35)

# ═══ 9 · Tres: guarda el justificante cinco años (archivador de Poly Haven) ═════════════════════════════════════════
X = 9 * ESC; barrido(L[12]); escenas.append((9, L[12], L[13] - 1))
suelo(X, '#3a6fd6', ('#467ae0', 'cuadros', 1.1))
pared(X, '#9fd0ff', patron=('#aad6ff', 'rayas', 1.3))
archivador((X + 1.7, 2.4, SUELO), F('cinco') - 8, F('años') + 6)
reloj((X - 0.4, 4.86, SUELO + 5.5), 0.75, hora=4, minuto=50)
modelo('potted_plant_02', (X - 4.6, 3.2, SUELO), alto=1.8)
cuadro((X - 4.1, 4.92, SUELO + 5.0), 1.7, 1.25, '#ff9c6b', ('#ffd23f', '#5cc8ff'))   # lejos de la cabeza de Marta
plano(cam, mira, L[12], L[13] - W, X, (0, -10.0, 0.6), (-0.4, -8.6, 0.7), (0, 0, 0.4), (0.2, 0, 0.5))
cifra('3', (X - 1.0, -1.7, 2.3), 1.0, '#ffd23f', L[12], hasta=F('cinco') - 4); snd(L[12], 'pop', 0.35)   # fuera antes de «5 AÑOS»: juntos se leía «35 AÑOS»
pr = muneco('prota', [(L[12], 'hola'), (F('años'), 'celebra')], X - 1.8, alto=4.1, entra='pop')
ju = papel(PZ('justificante.png'), (X - 0.2, -1.2, 1.25), 1.7, F('justificante'), giro=-6); snd(F('justificante'), 'hoja', 0.35)
vuela(ju, F('cinco'), (X + 1.7, 1.2, SUELO + 2.4), dur=0.55, escala=0.35, giro=20, arco=0.8); snd(F('cinco') - 8, 'puerta', 0.3); snd(F('años') + 6, 'puerta', 0.35)
key(ju, 'scale', F('cinco') + 17, ju.scale.copy(), 'CONSTANT'); key(ju, 'scale', F('cinco') + 18, Vector((0.001,) * 3), 'CONSTANT')
cifra('5 AÑOS', (X, -1.7, 2.0), 0.85, '#ffffff', F('años'), lado='#3a6fd6'); snd(F('años'), 'cifra', 0.35)

# ═══ 10 · Marta pagó con el móvil, y con factura (salón con muebles de Poly Haven) ══════════════════════════════════
X = 10 * ESC; barrido(L[13]); escenas.append((10, L[13], L[14] - 1))
suelo(X, '#c86a4f', ('#d37a5c', 'rayas', 1.2))
pared(X, '#ffb38a', patron=('#ffc19c', 'lunares', 2.4))
modelo('Sofa_01', (X + 2.2, 3.4, SUELO), alto=2.4, colores={'': '#2fb5a8'})
modelo('throw_pillows_01', (X + 2.2, 3.1, SUELO + 1.05), alto=0.7)
modelo('modern_coffee_table_01', (X + 0.4, 1.4, SUELO), alto=1.0, giro=8)
modelo('potted_plant_02', (X - 4.8, 3.4, SUELO), alto=2.2)
modelo('potted_plant_04', (X + 0.9, 1.4, SUELO + 1.0), alto=0.6)
modelo('television_02', (X - 3.0, 3.6, SUELO + 1.4), alto=1.5, giro=18)
caja('mueble-tv', (2.6, 1.0, 1.4), (X - 3.0, 3.7, SUELO + 0.7), '#ffd234', radio=0.08, tinta=0.03)
reloj((X - 3.3, 4.86, SUELO + 5.4), 0.7, hora=7, minuto=25)   # sobre la tele, no detrás de la cabeza
cuadro((X + 3.2, 4.92, SUELO + 5.0), 1.6, 1.2, '#5cc8ff', ('#ffd23f', '#ff7eb3'))
plano(cam, mira, L[13], L[14] - W, X, (-1.6, -9.2, 0.15), (1.0, -9.0, 0.15), (0.4, -1.0, 0.45), (0.5, -1.0, 0.5))   # sin contrapicado: se veía el borde de la pared
# Marta enseña el móvil (cogido por abajo, la pantalla hacia la cámara: «pagar» → «pagado») y celebra con la otra mano
pr = persona('prota', X - 0.6, y=0.2, alto=4.2)
_A0 = 0.75
mv = movil_pro((0, 0, 0), _A0, [(L[13], PZ('pantalla-pago.png')), (F('móvil'), PZ('pantalla-pagado.png'))], color='#ff7eb3'); sin_sombra(mv)
AG_V = dict(punto=(0, 0, -0.3 * _A0), eje=(0, 0, 1), frente=(1, 0, 0), oblicuo=0)
A_v = pr.prepara_agarre(mv, lado=1, **AG_V)
_hom = pr.arm.data.bones['upperarm01.L'].head_local
POSE['prota-movil'] = dict(L=dict(m=(-0.02, -0.15, -0.05), codo=(0.5, 0.4, -1), cierre=0.9, dedos=(-0.25, -1, 0.15), palma=(-1, 0, 0)), R=NEUTRO,
                        cara='sonrisa', cejas='arriba')
pr.resuelve_pose('prota-movil', 1, A_v, (0, 0, 0), _hom + Vector((-0.06, -0.17, -0.03)) * 4.2)
POSE['prota-movil-celebra'] = dict(L=POSE['prota-movil']['L'], R=CELEBRA, cara='grande', cejas='arriba')
actua(pr, [(L[13], 'prota-movil'), (F({'p': 'factura', 'v': 2}), 'prota-movil-celebra')], entra='abajo')
pr.agarra(mv, lado=1, f=L[13], A=A_v)
fo = muneco('fontanero', [(F('móvil'), 'hola')], X + 2.1, y=0.6, alto=4.2, entra='der', f_entra=F('móvil')); fo.saluda(F('móvil') + 4, L[14])
fo.mira_a(F('móvil') + 16, cabeza(pr, F('móvil')), dur=8, peso=0.7)
snd(F('móvil'), 'clic', 0.45); snd(F('móvil') + 3, 'brillo', 0.35)
cifra('PAGADO', (X, -1.9, 2.4), 1.0, '#3ee08a', F({'p': 'factura', 'v': 2}), lado='#1f8f55'); snd(F({'p': 'factura', 'v': 2}), 'cifra', 0.4)
confeti(X, F({'p': 'factura', 'v': 2}))

# ═══ 11 · Con Klima, la factura llega con su enlace de pago. Síguenos ═══════════════════════════════════════════════
X = 11 * ESC; barrido(L[14]); escenas.append((11, L[14], fin))
set_rayos(X, L[14], fin)
plano(cam, mira, L[14], fin, X, (0, -8.0, 0.6), (0, -6.9, 0.6), (0, -0.4, 0.6), (0, -0.4, 0.6))
fs = F('Síguenos', 0.5)
ph = movil_pro((X, -0.4, 0.55), 4.3, [(L[14], PZ('pantalla-pago.png')), (F('pago'), PZ('pantalla-pagado.png')),
                                      (F('Síguenos'), P('estudio', 'pantalla-seguir.png')), (fs, P('estudio', 'pantalla-siguiendo.png'))], color='#ff7eb3')
sin_sombra(ph)
key(ph, 'location', L[14], Vector((X, -0.4, -9)), 'BACK', 'EASE_OUT'); key(ph, 'location', L[14] + 14, Vector((X, -0.4, 0.55))); snd(L[14], 'whoosh', 0.3)
key(ph, 'rotation_euler', L[14], Vector((0, 0, math.radians(-200))), 'BACK', 'EASE_OUT'); key(ph, 'rotation_euler', L[14] + 18, Vector((0, 0, 0)))
mk = moneda_klima((X - 0.95, -1.9, -1.2), 0.3); crece(mk, F('Klima'), 12, 1.0); snd(F('Klima'), 'brillo', 0.35)
key(mk, 'rotation_euler', F('Klima'), Vector((0, 0, 0)), 'LINEAR'); key(mk, 'rotation_euler', fin, Vector((0, 0, math.radians(720))), 'LINEAR')
alto_p = 4.3 * 0.93; ancho_p = alto_p * 900 / 1950
def boton(u, v): return (X + (u - 0.5) * ancho_p, -0.95, 0.55 + (0.5 - v) * alto_p)
if HM.disponible():   # una mano de verdad (la de Marta, con su manga), el índice en el botón
    dd, _mano = HM.mano_suelta(HM.FICHAS['prota'], boton(0.5, 0.333), direccion=(-0.45, 0.35, 0.82), giro=180, largo=2.3, contorno=contorno)
else:
    dd = dedo3d(boton(0.5, 0.333))
key(dd, 'scale', 1, Vector((0.001,) * 3), 'CONSTANT'); key(dd, 'scale', F('Síguenos') - 4, Vector((1, 1, 1)), 'CONSTANT')
key(dd, 'location', fs - 6, Vector(boton(0.5, 0.333)) + Vector((0.45, -0.4, -0.7)))   # llega por el eje del brazo
key(dd, 'location', fs, Vector(boton(0.5, 0.333)), 'BACK', 'EASE_OUT'); key(dd, 'location', fs + 6, Vector(boton(0.5, 0.333)) + Vector((0, -0.35, 0)))
snd(fs, 'clic', 0.45); snd(fs + 2, 'campana', 0.3)
destellos(X, L[14], fin, n=6, zona=((-2.4, 2.4), (-2.2, -1.6), (1.2, 3.0)))

for fc in cam.animation_data.action.fcurves:
    if fc.data_path == 'location':
        nz = fc.modifiers.new('NOISE'); nz.scale = 60; nz.strength = 0.035; nz.phase = 7 * fc.array_index

# ── cada decorado sólo existe mientras está en cámara (el resto no se calcula) ───────────────────────────────────────
fuentes = set()
for o in bpy.data.objects:
    for ps in getattr(o, 'particle_systems', []):
        if ps.settings.instance_object: fuentes.add(ps.settings.instance_object.name)
        if ps.settings.instance_collection: fuentes.update(x.name for x in ps.settings.instance_collection.objects)
ventana = {i: (f0, f1) for i, f0, f1 in escenas}
s.frame_set(1)
ocultos = 0
for o in bpy.data.objects:
    if o.type not in ('MESH', 'CURVE', 'FONT') or o.name in fuentes: continue
    i = int(round(o.matrix_world.translation.x / ESC))
    if i not in ventana: continue
    f0, f1 = ventana[i]
    o.hide_render = f0 > 1; o.keyframe_insert('hide_render', frame=1)
    if f0 > 1: o.hide_render = False; o.keyframe_insert('hide_render', frame=max(2, f0 - 2))
    if f1 < fin: o.hide_render = True; o.keyframe_insert('hide_render', frame=f1 + 3)
    ocultos += 1
print('decorados por escena:', ocultos, 'objetos')

# ── salida ───────────────────────────────────────────────────────────────────────────────────────────────────────────
json.dump({'frames': N, 'fps': FPS, 'sonidos': sonidos, 'cortes': cortes, 'carpeta': 'frames', 'salida': 'efectivo-opus.mp4',
           'titular': [{'desde': 0, 'l1': '¿PAGAS EN BILLETES?', 'l2': 'LA MULTA ES PARA LOS DOS', 'c2': '#ffd23f'},
                       {'desde': R.t('elegir'), 'l1': '¿PAGAS EN BILLETES?', 'l2': 'ASÍ PAGAS SIN MULTA', 'c2': '#3ee08a'}],
           'musica': 'gracia--sneaky-snitch.mp3', 'vol_musica': 0.11, 'subtitulos': True, 'voz_clara': True},
          open(os.path.join(PROY, 'estudio-efectivo-post.json'), 'w'), ensure_ascii=False, indent=1)
if '--guardar' in args:
    os.makedirs(os.path.join(PROY, 'final'), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(PROY, 'final', args[args.index('--guardar') + 1]))
if '--prueba' in args:
    os.makedirs(os.path.join(PROY, 'revision'), exist_ok=True)
    for fr in [int(x) for x in args[args.index('--prueba') + 1].split(',')]:
        s.frame_set(fr); s.render.filepath = os.path.join(PROY, 'revision', f'ef-{fr:04d}.png'); bpy.ops.render.render(write_still=True)
print('✓ efectivo', N, 'fotogramas, cortes', cortes)
