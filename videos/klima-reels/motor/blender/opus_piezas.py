# Piezas modeladas a mano para los reels Opus que no existen en Poly Haven (revisado su catálogo entero de 522
# modelos: no hay ni un móvil moderno ni billetes), con el mismo acabado de dibujo de opus_lib.
import bpy, math, random
from mathutils import Vector
from opus_lib import (vacio, hijo, caja, cilindro, esfera, toro, capsula, plano_img, luz_mat, toon, key, crece,
                      aplasta, flota, sin_sombra, _oscurece, FPS)

def movil_pro(loc, alto, pantallas, color='#b9a0ff', nombre='movil'):
    """Smartphone actual: marco de metal con brillo, cristal frontal, trasera de color, isla dinámica, botones de
    volumen y encendido, módulo de tres cámaras con anillos y flash, altavoz y puerto de carga.
    pantallas: [(frame, ruta_png), ...] que se van enseñando en orden."""
    x, y, z = loc; an = alto * 0.49; gr = alto * 0.06
    raiz = vacio(loc, nombre)
    caja(nombre + '-marco', (an, gr, alto), loc, '#d9d6e6', radio=an * 0.17, tinta=0.035, brillo=1.0, padre=raiz)
    caja(nombre + '-trasera', (an * 0.965, gr * 0.42, alto * 0.982), (x, y + gr * 0.33, z), color, radio=an * 0.16, tinta=0, padre=raiz)
    caja(nombre + '-cristal', (an * 0.965, gr * 0.42, alto * 0.982), (x, y - gr * 0.33, z), '#0e0c14', radio=an * 0.16, tinta=0, brillo=1.0, padre=raiz)
    sh = alto * 0.93
    for k, (fr, ruta) in enumerate(pantallas):
        t = plano_img(ruta, (x, y - gr * 0.56 - k * 0.0006, z), alto=sh, nombre=f'{nombre}-pantalla{k}', luz=1.0); hijo(t, raiz)
        key(t, 'scale', 1, Vector((0.001,) * 3), 'CONSTANT'); key(t, 'scale', max(1, fr), Vector((1, 1, 1)), 'CONSTANT')
        if k + 1 < len(pantallas): key(t, 'scale', pantallas[k + 1][0], Vector((0.001,) * 3), 'CONSTANT')
    # isla dinámica, por encima de la pantalla
    capsula(nombre + '-isla', Vector((x - an * 0.1, y - gr * 0.6, z + alto * 0.435)), Vector((x + an * 0.1, y - gr * 0.6, z + alto * 0.435)),
            alto * 0.017, '#050407', 0, padre=raiz)
    # botones: encendido a la derecha, dos de volumen y el interruptor a la izquierda
    caja(nombre + '-encendido', (gr * 0.32, gr * 0.55, alto * 0.13), (x + an / 2 + gr * 0.08, y, z + alto * 0.17), '#c5c1d6', radio=gr * 0.12, tinta=0.012, brillo=1.0, padre=raiz)
    for k, dz in enumerate((0.27, 0.16, 0.06)):
        caja(nombre + '-volumen', (gr * 0.32, gr * 0.55, alto * (0.05 if k == 0 else 0.085)), (x - an / 2 - gr * 0.08, y, z + alto * dz), '#c5c1d6', radio=gr * 0.12, tinta=0.012, brillo=1.0, padre=raiz)
    # módulo de cámaras (detrás): placa, tres lentes con su anillo y el flash
    mx, mz = x - an * 0.2, z + alto * 0.33; ml = an * 0.44
    caja(nombre + '-modulo', (ml, gr * 0.42, ml), (mx, y + gr * 0.62, mz), _oscurece(color, 0.82), radio=ml * 0.22, tinta=0.02, brillo=1.0, padre=raiz)
    for (dx, dz) in ((-0.22, 0.22), (0.22, 0.0), (-0.22, -0.22)):
        cx, cz = mx + dx * ml, mz + dz * ml
        cilindro(nombre + '-lente', (cx, y + gr * 0.88, cz), ml * 0.17, gr * 0.3, '#1b1726', tinta=0.01, rot=(math.radians(90), 0, 0), brillo=1.0, padre=raiz)
        toro(nombre + '-anillo', (cx, y + gr * 1.03, cz), ml * 0.17, ml * 0.025, '#e8e6f2', rot=(math.radians(90), 0, 0), padre=raiz)
        esfera(nombre + '-cristal-lente', (cx, y + gr * 1.02, cz), ml * 0.09, '#3a4a8a', esc=(1, 0.35, 1), tinta=0, brillo=1.0, padre=raiz)
    esfera(nombre + '-flash', (mx + 0.22 * ml, y + gr * 0.86, mz + 0.24 * ml), ml * 0.06, '#fff3c4', tinta=0, mat=luz_mat('#fff3c4', 1.0), padre=raiz)
    # logo de la marca del móvil: ninguno (no se dibujan logos ajenos). Altavoz y puerto abajo.
    capsula(nombre + '-puerto', Vector((x - an * 0.06, y, z - alto / 2 - gr * 0.02)), Vector((x + an * 0.06, y, z - alto / 2 - gr * 0.02)), gr * 0.12, '#1b1726', 0, padre=raiz)
    for k in range(5):
        esfera(nombre + '-rejilla', (x + an * (0.14 + k * 0.035), y, z - alto / 2 - gr * 0.02), gr * 0.07, '#1b1726', tinta=0, padre=raiz)
    return raiz

def billete(loc, ruta, ancho=0.95, nombre='billete'):
    """Billete con grosor: papel del color del billete y su cara impresa delante y detrás."""
    from opus_lib import imagen
    im = imagen(ruta); alto = ancho * im.size[1] / im.size[0]
    raiz = vacio(loc, nombre); x, y, z = loc
    caja(nombre + '-papel', (ancho, 0.02, alto), loc, '#ffb36b', radio=0.02, tinta=0.015, padre=raiz)
    plano_img(ruta, (x, y - 0.012, z), alto=alto * 0.98, nombre=nombre + '-cara', padre=raiz)
    plano_img(ruta, (x, y + 0.012, z), alto=alto * 0.98, nombre=nombre + '-dorso', padre=raiz, rot=(math.radians(90), 0, math.radians(180)))
    return raiz

def abanico(loc, rutas, n=7, ancho=0.9, apertura=70, nombre='abanico'):
    """Fajo de billetes abierto en abanico (pivotan en la esquina de abajo)."""
    raiz = vacio(loc, nombre); x, y, z = loc
    hojas = []
    for i in range(n):
        piv = vacio(loc, f'{nombre}-piv{i}'); hijo(piv, raiz)
        b = billete((x + ancho * 0.42, y - 0.004 * i, z + ancho * 0.18), rutas[i % len(rutas)], ancho, f'{nombre}-b{i}'); hijo(b, piv)
        piv.rotation_euler = (0, math.radians(-apertura / 2 + apertura * i / max(1, n - 1)), 0)
        hojas.append(piv)
    return raiz, hojas

def fajo(loc, ruta, n=10, ancho=0.9, nombre='fajo', faja='#ff4f93'):
    """Taco de billetes apilados con su faja de papel."""
    raiz = vacio(loc, nombre); x, y, z = loc; rnd = random.Random(n)
    for i in range(n):
        b = billete((x + rnd.uniform(-.02, .02), y, z + i * 0.025), ruta, ancho, f'{nombre}-{i}'); hijo(b, raiz)
        b.rotation_euler = (math.radians(90), 0, math.radians(rnd.uniform(-3, 3)))
    caja(nombre + '-faja', (ancho * 0.25, ancho * 0.56, n * 0.025 + 0.03), (x, y, z + n * 0.0125), faja, radio=0.01, tinta=0.012, padre=raiz)
    return raiz

def en_la_mano(obj, m, lado=1, off=(0, -0.05, 0), giro=(0, 0, 0), f=None):
    """Pega un objeto a la mano del muñeco (sigue al brazo en cada pose). lado=1: brazo de la derecha de pantalla.
    f: un fotograma en el que el muñeco ya está entero (al entrar «pop» empieza con escala 0 y el objeto
    heredaría una escala ×1000)."""
    h, c, sx = m.brazos[1 if lado > 0 else 0]
    mano = next(o for o in c.children if o.name.split('.')[0].endswith('-mano'))
    sc = bpy.context.scene; f0 = sc.frame_current
    sc.frame_set(f if f is not None else sc.frame_end); bpy.context.view_layer.update()
    p = mano.matrix_world.translation
    obj.location = (p.x + off[0], p.y + off[1], p.z + off[2]); obj.rotation_euler = tuple(math.radians(g) for g in giro)
    bpy.context.view_layer.update()
    obj.parent = c; obj.matrix_parent_inverse = c.matrix_world.inverted()
    sc.frame_set(f0)
    return obj
