# REVISOR AUTOMÁTICO DE UN REEL 3D (Blender 4.2, bpy como módulo): mide fotograma a fotograma los defectos que a ojo
# se escapan y los devuelve agrupados por tramos, con su gravedad.
#
# Inspirado en las comprobaciones de blender-skills (blender-asset-qa, blender-clothing: «poke check» por rayos,
# objetos flotantes, z-fighting), adaptado a personas animadas y a la pantalla de un reel:
#   · piel que asoma a través de la ropa (rayos a lo largo de la normal de cada vértice de piel visible)
#   · manos que atraviesan lo que cogen / objetos que flotan junto a la mano
#   · pies que flotan o se hunden en el suelo
#   · personas que se meten en muebles, paredes u otras personas
#   · rótulos 3D que pisan los subtítulos, el titular o la interfaz de Instagram, o se salen del cuadro
#   · rótulos que tapan una cara; cabezas fuera del cuadro
#
#   ~/herramientas/venv-bpy/bin/python qa_reel.py -- <blend> <proyecto> [--paso 3] [--malla 9] [--desde N] [--hasta M]
#   → <proyecto>/revision/qa-reel.json y qa-reel.md
import sys, os, json, math
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from bpy_extras.object_utils import world_to_camera_view

a = sys.argv[sys.argv.index('--') + 1:]
BLEND, PROY = a[0], a[1]
def opt(k, d): return type(d)(a[a.index(k) + 1]) if k in a else d
PASO, MALLA = opt('--paso', 3), opt('--malla', 9)
bpy.ops.wm.open_mainfile(filepath=BLEND)
sc = bpy.context.scene; cam = sc.camera
F0, F1 = opt('--desde', sc.frame_start), opt('--hasta', sc.frame_end)
FPS = sc.render.fps
SUELO = -3.4


def suelo_de(ob):
    """Altura del suelo que pisa una persona: la que guardó Humano en su raíz (p. ej. una tarima), o SUELO."""
    while ob is not None:
        if 'suelo' in ob.keys(): return float(ob['suelo'])
        ob = ob.parent
    return SUELO
pal = json.load(open(os.path.join(PROY, 'palabras.json')))
E = json.load(open(os.path.join(PROY, 'estudio-efectivo-post.json'))) if os.path.exists(os.path.join(PROY, 'estudio-efectivo-post.json')) else {}
CORTES = [1] + E.get('cortes', []) + [sc.frame_end + 1]

# zonas de la pantalla (fracciones desde arriba, como en post.py / escenario.titular)
TITULAR = (0.090, 0.215)          # l1 a y=230 px y l2 a y=330 px de 1920
SUBT = (0.690, 0.760)             # SUB_Y = 0.725·H, letra de 76 px
UI_ABAJO = 0.86                   # pie de foto y botones del reel
UI_DCHA = 0.89                    # columna de iconos (me gusta, comentar…) en la mitad de abajo

def escena_de(f):
    for k in range(len(CORTES) - 1):
        if CORTES[k] <= f < CORTES[k + 1]: return k
    return len(CORTES) - 2

def hablando(f):
    t = (f - 1) / FPS
    return any(w['s'] - 0.05 <= t <= w['e'] + 0.35 for w in pal)

def visible(o):
    if o.hide_render: return False
    p = o
    while p:
        if p.hide_render: return False
        p = p.parent
    s = o.matrix_world.to_scale()
    return min(abs(s.x), abs(s.y), abs(s.z)) > 0.02     # «crece» parte de escala 0.001: aún no se ve

def caja_mundo(o):
    M = o.matrix_world
    return [M @ Vector(c) for c in o.bound_box]

def en_pantalla(pts):
    """Caja 2D (x0, y0, x1, y1) en fracciones de pantalla, y arriba = 0; None si queda detrás de la cámara."""
    q = [world_to_camera_view(sc, cam, p) for p in pts]
    q = [v for v in q if v.z > 0]
    if not q: return None
    xs = [v.x for v in q]; ys = [1 - v.y for v in q]
    return min(xs), min(ys), max(xs), max(ys)

def solapa(c, banda):
    return c and c[1] < banda[1] and c[3] > banda[0] and c[2] > 0.02 and c[0] < 0.98

def en_cuadro(c):
    return c and c[2] > 0 and c[0] < 1 and c[3] > 0 and c[1] < 1

# ── personas: esqueleto + mallas con modificador Armature ─────────────────────────────────────────────────────────────
personas = {}
for o in bpy.data.objects:
    if o.type != 'MESH': continue
    md = next((m for m in o.modifiers if m.type == 'ARMATURE' and m.object), None)
    if not md: continue
    personas.setdefault(md.object.name, {'arm': md.object, 'piel': None, 'ropa': [], 'pelo': None})
    n = o.name
    if '-piel' in n: personas[md.object.name]['piel'] = o
    elif '-ropa' in n: personas[md.object.name]['ropa'].append(o)
    elif '-pelo' in n: personas[md.object.name]['pelo'] = o
personas = {k: v for k, v in personas.items() if v['piel']}
def quien(arm): return arm.name.split('-esqueleto')[0]
def alto(arm):
    return max(v.z for v in (arm.matrix_world @ b.head_local for b in arm.data.bones)) - min(v.z for v in (arm.matrix_world @ b.head_local for b in arm.data.bones))

# objetos cogidos con la mano (hijos de un hueso de la muñeca)
cogidos = [o for o in bpy.data.objects if o.parent_type == 'BONE' and o.parent_bone.startswith('wrist')]
def mallas_de(o):
    return [m for m in [o] + list(o.children_recursive) if m.type == 'MESH']

textos = [o for o in bpy.data.objects if o.type == 'MESH' and o.name.startswith(('texto', 'cifra'))]
NO_CHOCA = ('sombra', 'suelo', 'luz', 'gota', 'destello', 'lluvia', 'estrella', 'confeti', 'texto', 'barrido', 'charco', 'alfombr',
            'cielo', 'edificio', 'rayo', 'nube', 'tinta')

dg = None
def ev(o):
    return o.evaluated_get(dg)

def bvh_de(o, mundo=True):
    e = ev(o); me = e.to_mesh()
    try:
        M = o.matrix_world
        V = [M @ v.co for v in me.vertices] if mundo else [v.co.copy() for v in me.vertices]
        P = [tuple(p.vertices) for p in me.polygons]
        return BVHTree.FromPolygons(V, P), V
    finally:
        e.to_mesh_clear()

def asoma(piel, prenda, alto_p):
    """Vértices de piel visibles que quedan por fuera de la prenda (la prenda se ve por detrás de la piel)."""
    tol = 0.0015 * alto_p; reach = 0.04 * alto_p
    pe = ev(piel); bme = pe.to_mesh()
    try:
        bvh, _ = bvh_de(prenda)
        bmw = piel.matrix_world; nmat = bmw.to_3x3().inverted().transposed()
        n_in = 0; peor = 0.0; cubiertos = 0; donde = Vector()
        for v in bme.vertices:
            p = bmw @ v.co; n = (nmat @ v.normal).normalized()
            ho = bvh.ray_cast(p, n, reach); hi = bvh.ray_cast(p, -n, reach)
            do = (ho[0] - p).length if ho[0] is not None else None
            di = (hi[0] - p).length if hi[0] is not None else None
            if do is None and di is None: continue
            cubiertos += 1
            # asoma de verdad: la tela está justo detrás de la piel y mirando hacia fuera como ella (no es la pared
            # del otro lado de una manga o de un cuello) y no hay tela por delante
            if (di is not None and do is None and tol < di < 0.012 * alto_p and hi[1] is not None and hi[1].dot(n) > 0.5):
                n_in += 1; donde += p
                peor = max(peor, di)
        return n_in, peor, (donde / n_in if n_in else None), cubiertos
    finally:
        pe.to_mesh_clear()

def problemas_mano(per, obj, alto_p):
    """Cuánto entra la mano en el objeto y si el objeto queda separado de la mano."""
    arm = per['arm']; lado = obj.parent_bone.split('.')[-1]
    w = arm.matrix_world @ arm.pose.bones[f'wrist.{lado}'].head
    pe = ev(per['piel']); me = pe.to_mesh()
    try:
        M = per['piel'].matrix_world
        mano = [M @ v.co for v in me.vertices if ((M @ v.co) - w).length < 0.13 * alto_p]
    finally:
        pe.to_mesh_clear()
    if not mano: return None
    dentro = 0; hondo = 0.0; cerca = 1e9
    for m in mallas_de(obj):
        if not visible(m): continue
        bvh, _ = bvh_de(m)
        for p in mano:
            loc, nor, i, d = bvh.find_nearest(p)
            if loc is None: continue
            cerca = min(cerca, d)
            if (p - loc).dot(nor) < 0 and d > 0.006 * alto_p:
                dentro += 1; hondo = max(hondo, d)
    return dentro, hondo, cerca

_cache_caras = {}
def parte_del_cuerpo(per, pares):
    """El hueso más cercano al centro de las caras que chocan (mano, antebrazo, cabeza, pierna…)."""
    pe = ev(per['piel']); me = pe.to_mesh()
    try:
        M = per['piel'].matrix_world
        c = Vector()
        for i, _ in pares[:400]:
            c += M @ me.polygons[i].center
        c /= min(len(pares), 400)
    finally:
        pe.to_mesh_clear()
    arm = per['arm']; mejor = None
    for pb in arm.pose.bones:
        d = ((arm.matrix_world @ pb.head).lerp(arm.matrix_world @ pb.tail, 0.5) - c).length
        if mejor is None or d < mejor[0]: mejor = (d, pb.name)
    n = mejor[1]
    for clave, nombre in (('finger', 'los dedos'), ('metacarpal', 'la mano'), ('wrist', 'la mano'), ('lowerarm', 'el antebrazo'),
                          ('upperarm', 'el brazo'), ('head', 'la cabeza'), ('neck', 'el cuello'), ('upperleg', 'el muslo'),
                          ('lowerleg', 'la pierna'), ('foot', 'el pie'), ('toe', 'el pie'), ('spine', 'el tronco'), ('pelvis', 'la cadera'),
                          ('breast', 'el pecho'), ('clavicle', 'el hombro'), ('shoulder', 'el hombro')):
        if clave in n: return nombre + (' derecho' if n.endswith('.R') else ' izquierdo' if n.endswith('.L') else '')
    return n

hallazgos = []
def andando(arm, f):
    """¿Se está desplazando la persona (su raíz) alrededor del fotograma f? (entradas y salidas andando)"""
    r = arm
    while r.parent is not None: r = r.parent
    ad = r.animation_data
    if not ad or not ad.action: return False
    loc = lambda t: Vector([next((c.evaluate(t) for c in ad.action.fcurves if c.data_path == 'location' and c.array_index == i),
                                 r.location[i]) for i in range(3)])
    return (loc(f + 2) - loc(f - 2)).length > 0.02 * alto(arm)

def apunta(f, tipo, que, gravedad, dato=''):
    hallazgos.append(dict(f=f, escena=escena_de(f), tipo=tipo, que=que, gravedad=gravedad, dato=dato))

for f in range(F0, F1 + 1):
    hacer_pantalla = (f - F0) % PASO == 0
    hacer_malla = (f - F0) % MALLA == 0
    if not (hacer_pantalla or hacer_malla): continue
    sc.frame_set(f); dg = bpy.context.evaluated_depsgraph_get()
    vis_per = {}
    for k, per in personas.items():
        if not visible(per['piel']): continue
        c = en_pantalla(caja_mundo(per['piel']))
        if en_cuadro(c): vis_per[k] = (per, c)
    if hacer_pantalla:
        caras = {}
        for k, (per, c) in vis_per.items():
            arm = per['arm']; hb = arm.pose.bones.get('head')
            if not hb: continue
            cab = arm.matrix_world @ hb.tail; cue = arm.matrix_world @ hb.head
            cc = en_pantalla([cab, cue])
            if cc: caras[k] = cc
            if cc and (cc[1] < -0.01 or cc[3] > 1.01 or cc[0] < -0.01 or cc[2] > 1.01):
                if andando(arm, f):            # entra o sale andando por el borde: es lo esperado, no un mal encuadre
                    apunta(f, 'encuadre', f'{quien(arm)}: entra o sale andando por el borde', 'leve')
                else:
                    apunta(f, 'encuadre', f'{quien(arm)}: la cabeza se sale del cuadro', 'grave')
            elif cc and cc[1] < TITULAR[1] and cc[3] > TITULAR[0] and 0.15 < (cc[0] + cc[2]) / 2 < 0.85:
                apunta(f, 'encuadre', f'{quien(arm)}: la cabeza queda debajo del titular', 'media')
        for t in textos:
            if not visible(t): continue
            c = en_pantalla(caja_mundo(t))
            if not en_cuadro(c): continue
            nombre = t.get('txt', t.name)
            cerca = (t.matrix_world.translation - cam.matrix_world.translation).length < 8.5
            if c[0] < -0.005 or c[2] > 1.005:
                apunta(f, 'texto', f'«{nombre}» cortado por el borde (x {c[0]:.2f}–{c[2]:.2f})', 'grave' if cerca else 'leve')
            if cerca and solapa(c, TITULAR):
                apunta(f, 'texto', f'«{nombre}» pisa el titular (y {c[1]:.2f}–{c[3]:.2f})', 'grave')
            if cerca and hablando(f) and solapa(c, SUBT):
                apunta(f, 'texto', f'«{nombre}» pisa los subtítulos (y {c[1]:.2f}–{c[3]:.2f})', 'grave')
            if cerca and (c[3] > UI_ABAJO or (c[2] > UI_DCHA and c[3] > 0.5)):
                apunta(f, 'texto', f'«{nombre}» en la zona de la interfaz de Instagram', 'media')
            for k, cc in caras.items():
                cx, cy = (cc[0] + cc[2]) / 2, (cc[1] + cc[3]) / 2
                if c[0] < cx < c[2] and c[1] < cy < c[3]:
                    dt = (t.matrix_world.translation - cam.matrix_world.translation).length
                    dp = (personas[k]['arm'].matrix_world.translation - cam.matrix_world.translation).length
                    if dt < dp: apunta(f, 'texto', f'«{nombre}» tapa la cara de {quien(personas[k]["arm"])}', 'grave')
    if hacer_malla:
        for k, (per, c) in vis_per.items():
            arm = per['arm']; ap = alto(arm); nom = quien(arm)
            # piel por fuera de la ropa
            for prenda in per['ropa']:
                if not visible(prenda): continue
                n_in, peor, donde, cub = asoma(per['piel'], prenda, ap)
                if n_in > 25:
                    hueso = min(arm.pose.bones, key=lambda pb: ((arm.matrix_world @ pb.head) - donde).length).name
                    apunta(f, 'ropa', f'{nom}: la piel asoma por «{prenda.name.split("-", 2)[-1]}» junto a {hueso} ({n_in} vért.)',
                           'grave' if n_in > 120 else 'media', f'{peor:.3f}')
            # pies: ni flotando ni hundidos
            pe = ev(per['piel']); me = pe.to_mesh()
            try:
                M = per['piel'].matrix_world; zs = [(M @ v.co).z for v in me.vertices]
            finally:
                pe.to_mesh_clear()
            zmin = min(zs)
            for prenda in per['ropa']:
                if visible(prenda) and any(x in prenda.name for x in ('shoe', 'boot', 'sneaker', 'flat')):
                    zmin = min(zmin, min(v.z for v in caja_mundo(prenda)))
            s0 = suelo_de(arm)                                                # su suelo: el general o la tarima donde está
            if nom.startswith('mano'): pass                                   # la mano suelta del final no tiene pies
            elif zmin - s0 > 0.04 * ap / 4.2:
                apunta(f, 'suelo', f'{nom}: flota {zmin - s0:.2f} sobre el suelo', 'media')
            elif s0 - zmin > 0.06:
                apunta(f, 'suelo', f'{nom}: se hunde {s0 - zmin:.2f} en el suelo', 'media')
            # lo que tiene en la mano
            for obj in cogidos:
                if obj.parent != arm or not visible(obj) or not any(visible(m) for m in mallas_de(obj)): continue
                r = problemas_mano(per, obj, ap)
                if not r: continue
                dentro, hondo, cerca_ = r
                if dentro > 15 and hondo > 0.01 * ap:
                    apunta(f, 'mano', f'{nom}: la mano atraviesa «{obj.name}» ({dentro} vért., {hondo:.3f})', 'media')
                if cerca_ > 0.02 * ap:
                    apunta(f, 'mano', f'{nom}: «{obj.name}» flota separado de la mano ({cerca_:.3f})', 'grave')
            # choques con muebles, paredes u otras personas (caras que se cruzan)
            bper, _ = bvh_de(per['piel'])
            ca = caja_mundo(per['piel']); lo = Vector((min(p.x for p in ca), min(p.y for p in ca), min(p.z for p in ca)))
            hi = Vector((max(p.x for p in ca), max(p.y for p in ca), max(p.z for p in ca)))
            propios = ({m for m in bpy.data.objects if m.type == 'MESH' and any(md.type == 'ARMATURE' and md.object == arm for md in m.modifiers)}
                       | {m for o in cogidos if o.parent == arm for m in mallas_de(o)})     # ojos, dientes, pestañas… son suyos
            for o in bpy.data.objects:
                if o.type != 'MESH' or o in propios or not visible(o) or any(x in o.name.lower() for x in NO_CHOCA): continue
                if o.name.endswith(('-ojos', '-dientes', '-lengua', '-cejas', '-pestanas')): continue
                cb = caja_mundo(o)
                if (min(p.x for p in cb) > hi.x or max(p.x for p in cb) < lo.x or min(p.y for p in cb) > hi.y or max(p.y for p in cb) < lo.y
                        or min(p.z for p in cb) > hi.z or max(p.z for p in cb) < lo.z): continue
                try:
                    bo, _ = bvh_de(o)
                except Exception:
                    continue
                pares = bper.overlap(bo)
                if len(pares) > 25:
                    zona = parte_del_cuerpo(per, pares)
                    apunta(f, 'choque', f'{nom} se mete en «{o.name}» por {zona} ({len(pares)} caras)', 'grave' if len(pares) > 150 else 'media')
    if f % 60 == 0: print(f'… {f}/{F1}  ({len(hallazgos)} hallazgos)', flush=True)

# ── agrupar en tramos seguidos ─────────────────────────────────────────────────────────────────────────────────────────
grupos = {}
for h in hallazgos:
    grupos.setdefault((h['tipo'], h['que'].split(' (')[0], h['gravedad']), []).append(h['f'])
tramos = []
for (tipo, que, grav), fs in grupos.items():
    fs = sorted(set(fs)); ini = prev = fs[0]
    for x in fs[1:] + [None]:
        if x is None or x - prev > max(PASO, MALLA) * 2:
            tramos.append(dict(tipo=tipo, que=que, gravedad=grav, desde=ini, hasta=prev, escena=escena_de(ini)))
            if x is not None: ini = x
        if x is not None: prev = x
orden = {'grave': 0, 'media': 1, 'leve': 2}
tramos.sort(key=lambda t: (orden[t['gravedad']], t['desde']))
os.makedirs(os.path.join(PROY, 'revision'), exist_ok=True)
json.dump(dict(tramos=tramos, hallazgos=hallazgos), open(os.path.join(PROY, 'revision', 'qa-reel.json'), 'w'), ensure_ascii=False, indent=1)
with open(os.path.join(PROY, 'revision', 'qa-reel.md'), 'w') as fh:
    fh.write(f'# Revisión automática ({F0}–{F1}, pantalla cada {PASO}, mallas cada {MALLA})\n\n| Gravedad | Fotogramas | Escena | Tipo | Qué |\n|---|---|---|---|---|\n')
    for t in tramos:
        fh.write(f"| {t['gravedad']} | {t['desde']}–{t['hasta']} | {t['escena']} | {t['tipo']} | {t['que']} |\n")
print(f'✓ {len(tramos)} tramos con defectos ({sum(t["gravedad"] == "grave" for t in tramos)} graves) → revision/qa-reel.md')
