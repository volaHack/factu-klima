# ESTUDIO (Blender 4.2, EEVEE): biblioteca para montar reels en «diorama de papel» 3D, el acabado de estudio de los reels.
# Cada escena es un escenario (fondo ilustrado al fondo, suelo que recibe sombras, luces de estudio); los personajes son
# recortes de cartón con sombra real; los objetos son tarjetas o modelos 3D; las cifras son texto 3D con bisel y brillo;
# monedas con caída y rebote, billetes en arco, lluvia, confeti, destellos y rayos; una cámara con planos distintos por
# escena (acercamiento, grúa, giro, travelling) y barridos rápidos con desenfoque de movimiento entre escenas.
# Lo usa el guion de cada reel (p. ej. videos/klima-documental/<reel>/estudio.py) dentro de Blender (módulo bpy).
import bpy, json, math, os, random, unicodedata
from mathutils import Vector

FPS = 30
RAIZ = os.path.normpath(os.path.join(os.path.dirname(__file__), '..', '..'))
PJ = os.path.join(RAIZ, 'personajes')
FUENTE = '/usr/share/fonts/opentype/inter/Inter-Black.otf'
SEP = 40.0          # distancia entre escenarios en X
SUELO = -3.4        # altura del suelo
FONDO_Y = 7.0       # profundidad del fondo ilustrado

# ── tiempo ───────────────────────────────────────────────────────────────────────────────────────────────────────────
def _limpia(s):
    s = unicodedata.normalize('NFD', str(s).lower())
    return ''.join(c for c in s if c.isalnum() and not unicodedata.combining(c))

class Reloj:
    def __init__(s, proy):
        s.pal = json.load(open(os.path.join(proy, 'palabras.json')))
        s.ini = {}
        for w in s.pal: s.ini.setdefault(w['linea'], w['s'])
        s.fin = s.pal[-1]['e']
    def t(s, r, mas=0.0):
        if isinstance(r, (int, float)): return float(r) + mas
        if isinstance(r, str) and r.startswith('L'): return s.ini[int(r[1:])] + mas
        if isinstance(r, str): r = {'p': r}
        hits = [w for w in s.pal if _limpia(w['w']) == _limpia(r['p'])]
        v = r.get('v', 1)
        if len(hits) < v: raise SystemExit(f"palabra «{r['p']}» (vez {v}) no está en palabras.json")
        return hits[v - 1]['s'] + r.get('mas', 0) + mas
    def f(s, r, mas=0.0): return 1 + round(s.t(r, mas) * FPS)

# ── escena y render ──────────────────────────────────────────────────────────────────────────────────────────────────
def nueva_escena(n_frames, ancho=720, alto=1280, muestras=8):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'BLENDER_EEVEE_NEXT'
    s.render.resolution_x, s.render.resolution_y, s.render.fps = ancho, alto, FPS
    s.frame_start, s.frame_end = 1, n_frames
    s.eevee.taa_render_samples = muestras
    s.render.use_motion_blur = True; s.render.motion_blur_shutter = 0.6
    try: s.eevee.use_shadows = True
    except Exception: pass
    try: s.eevee.shadow_ray_count = 1; s.eevee.shadow_step_count = 4
    except Exception: pass
    s.view_settings.view_transform = 'Standard'; s.view_settings.look = 'None'
    w = bpy.data.worlds.new('mundo'); s.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.02, 0.01, 0.025, 1)
    w.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0
    # brillo (bloom) y aberración cromática suave en el compositor
    s.use_nodes = True; nt = s.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    rl = nt.nodes.new('CompositorNodeRLayers'); gl = nt.nodes.new('CompositorNodeGlare')
    gl.glare_type = 'FOG_GLOW'; gl.quality = 'MEDIUM'; gl.threshold = 1.0; gl.size = 7; gl.mix = 0.06
    ld = nt.nodes.new('CompositorNodeLensdist'); ld.inputs['Dispersion'].default_value = 0.012; ld.use_fit = True
    out = nt.nodes.new('CompositorNodeComposite')
    nt.links.new(rl.outputs['Image'], gl.inputs['Image']); nt.links.new(gl.outputs['Image'], ld.inputs['Image']); nt.links.new(ld.outputs['Image'], out.inputs['Image'])
    return s

# ── keyframes ────────────────────────────────────────────────────────────────────────────────────────────────────────
def key(obj, prop, frame, valor, interp='BEZIER', easing='AUTO', idx=None):
    if idx is None: setattr(obj, prop, valor)
    else: getattr(obj, prop)[idx] = valor
    obj.keyframe_insert(data_path=prop, frame=frame, index=-1 if idx is None else idx)
    ad = obj.animation_data
    if ad and ad.action:
        for fc in ad.action.fcurves:
            if fc.data_path == prop and (idx is None or fc.array_index == idx):
                for kp in fc.keyframe_points:
                    if abs(kp.co[0] - frame) < 0.01: kp.interpolation = interp; kp.easing = easing

def aparece(obj, f, escala=1.0, dur=10, desde=0.0):
    """Entrada con rebote (escala desde 0 con BACK)."""
    base = obj.scale.copy() if escala is None else Vector((escala,) * 3)
    key(obj, 'scale', max(1, f - 1), Vector((desde,) * 3), 'CONSTANT')
    key(obj, 'scale', f, Vector((desde,) * 3) if desde else Vector((0.001,) * 3), 'BACK', 'EASE_OUT')
    key(obj, 'scale', f + dur, base)

def desaparece(obj, f, dur=6):
    key(obj, 'scale', f, obj.scale.copy(), 'BACK', 'EASE_IN')
    key(obj, 'scale', f + dur, Vector((0.001,) * 3), 'CONSTANT')

def oculto_hasta(obj, f):
    s0 = obj.scale.copy()
    key(obj, 'scale', 1, Vector((0.001,) * 3), 'CONSTANT'); key(obj, 'scale', max(2, f), s0, 'CONSTANT')

# ── materiales ───────────────────────────────────────────────────────────────────────────────────────────────────────
_imgs = {}
def imagen(ruta):
    if ruta not in _imgs: _imgs[ruta] = bpy.data.images.load(ruta)
    return _imgs[ruta]

def mat_imagen(ruta, luz=0.0, rough=0.55, sombra=True):
    m = bpy.data.materials.new(os.path.basename(ruta)); m.use_nodes = True; nt = m.node_tree
    b = nt.nodes['Principled BSDF']; tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = imagen(ruta); tx.interpolation = 'Cubic'
    nt.links.new(tx.outputs['Color'], b.inputs['Base Color']); nt.links.new(tx.outputs['Alpha'], b.inputs['Alpha'])
    b.inputs['Roughness'].default_value = rough
    try: b.inputs['Specular IOR Level'].default_value = 0.25
    except Exception: pass
    if luz:
        nt.links.new(tx.outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = luz
    try: m.surface_render_method = 'DITHERED'
    except Exception: pass
    return m

def mat_fondo(ruta, fuerza=1.0):
    m = bpy.data.materials.new('fondo'); m.use_nodes = True; nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = imagen(ruta)
    em = nt.nodes.new('ShaderNodeEmission'); em.inputs['Strength'].default_value = fuerza
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(tx.outputs['Color'], em.inputs['Color']); nt.links.new(em.outputs['Emission'], out.inputs['Surface'])
    return m

def mat_color(rgb, metal=0.0, rough=0.4, luz=0.0, alpha=1.0):
    m = bpy.data.materials.new('c'); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough
    if luz: b.inputs['Emission Color'].default_value = (*rgb, 1); b.inputs['Emission Strength'].default_value = luz
    if alpha < 1: b.inputs['Alpha'].default_value = alpha
    try: m.surface_render_method = 'DITHERED'
    except Exception: pass
    return m

def hexrgb(h): h = h.lstrip('#'); return tuple((int(h[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4))

# ── objetos básicos ──────────────────────────────────────────────────────────────────────────────────────────────────
def tarjeta(ruta, centro, alto=None, ancho=None, luz=0.0, nombre='tarjeta'):
    """Plano con una imagen (con transparencia) mirando a cámara. centro=(x,y,z) en metros."""
    im = imagen(ruta); asp = im.size[0] / im.size[1]
    if alto is None: alto = ancho / asp
    ancho = alto * asp
    bpy.ops.mesh.primitive_plane_add(size=1, location=centro, rotation=(math.radians(90), 0, 0))
    o = bpy.context.object; o.name = nombre; o.scale = (ancho, alto, 1)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(mat_imagen(ruta, luz=luz))
    return o

def vacio(loc, nombre='v'):
    o = bpy.data.objects.new(nombre, None); bpy.context.collection.objects.link(o); o.location = loc; return o

def hijo(o, padre):
    s0 = padre.scale.copy(); padre.scale = (1, 1, 1); bpy.context.view_layer.update()
    o.parent = padre; o.matrix_parent_inverse = padre.matrix_world.inverted(); padre.scale = s0

def texto3d(txt, loc, tam=1.0, color='#ffd23f', luz=1.2, ext=0.12, nombre='texto'):
    cu = bpy.data.curves.new(nombre, 'FONT'); cu.body = txt; cu.font = bpy.data.fonts.load(FUENTE) if 'Inter' not in [f.name for f in bpy.data.fonts] else bpy.data.fonts[[f.name for f in bpy.data.fonts if 'Inter' in f.name][0]]
    cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.size = tam; cu.extrude = ext; cu.bevel_depth = 0.025; cu.bevel_resolution = 3
    o = bpy.data.objects.new(nombre, cu); bpy.context.collection.objects.link(o)
    o.location = loc; o.rotation_euler = (math.radians(90), 0, 0)
    frente = mat_color(hexrgb(color), rough=0.25, luz=luz); lado = mat_color(tuple(c * 0.35 for c in hexrgb(color)), rough=0.35)
    cu.materials.append(frente); cu.materials.append(lado)
    return o

def caja_redonda(tam, loc, color, radio=0.12, metal=0.0, rough=0.35, nombre='caja'):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc); o = bpy.context.object; o.name = nombre; o.scale = tam
    bpy.ops.object.transform_apply(scale=True)
    bv = o.modifiers.new('bisel', 'BEVEL'); bv.width = radio; bv.segments = 6; bv.limit_method = 'NONE'
    o.data.materials.append(mat_color(hexrgb(color), metal, rough)); bpy.ops.object.shade_smooth()
    return o

# ── escenario ────────────────────────────────────────────────────────────────────────────────────────────────────────
def escenario(i, fondo, suelo='#2a1430', clave='#ffe2c4', borde='#ff5a93', energia=1.0):
    """Monta el escenario i: fondo ilustrado, suelo que recibe sombras y luces de estudio (clave, relleno y contraluz)."""
    X = i * SEP
    ruta = os.path.join(PJ, 'fondos', f'{fondo}.png'); im = imagen(ruta); asp = im.size[0] / im.size[1]
    alto = 21.0; ancho = alto * asp
    bpy.ops.mesh.primitive_plane_add(size=1, location=(X, FONDO_Y, 1.2), rotation=(math.radians(90), 0, 0))
    f = bpy.context.object; f.name = f'fondo{i}'; f.scale = (ancho, alto, 1); f.data.materials.append(mat_fondo(ruta, 0.95))
    bpy.ops.mesh.primitive_plane_add(size=1, location=(X, 1.5, SUELO)); s = bpy.context.object; s.name = f'suelo{i}'; s.scale = (ancho * 1.4, 12, 1)
    s.data.materials.append(mat_color(hexrgb(suelo), rough=0.8))
    luces = []
    for nombre, loc, col, en, tam in (('clave', (X - 4, -6, 6), clave, 1400, 5), ('relleno', (X + 5, -7, 1), '#b8c8ff', 350, 6), ('contra', (X + 1, 4, 5), borde, 1100, 4)):
        bpy.ops.object.light_add(type='AREA', location=loc); L = bpy.context.object; L.name = f'{nombre}{i}'
        L.data.energy = en * energia; L.data.size = tam; L.data.color = tuple(c ** (1 / 2.2) for c in hexrgb(col))
        tr = L.constraints.new('TRACK_TO'); tr.target = vacio((X, 0, 0)); tr.track_axis = 'TRACK_NEGATIVE_Z'; tr.up_axis = 'UP_Y'
        luces.append(L)
    return X

def personaje(quien, poses, rel, x, y=0.6, alto=3.6, entra='pop', tiembla=(), salta=None, sale=None):
    """Recorte de cartón con una tarjeta por pose; cambia de pose con un pequeño salto. poses=[(frame, pose), ...]."""
    raiz = vacio((x, y, SUELO - 0.35 + alto / 2), f'{quien}')
    usadas = sorted(set(p for _, p in poses)); tarj = {}
    for p in usadas:
        t = tarjeta(os.path.join(PJ, 'reparto', f'{quien}-{p}.png'), (x, y, SUELO - 0.35 + alto / 2), alto=alto, nombre=f'{quien}-{p}')
        hijo(t, raiz); tarj[p] = t
    f0 = poses[0][0]
    for p, t in tarj.items():
        key(t, 'scale', 1, Vector((0.001,) * 3), 'CONSTANT')
    for k, (fr, p) in enumerate(poses):
        nxt = poses[k + 1][0] if k + 1 < len(poses) else None
        t = tarj[p]
        key(t, 'scale', fr, Vector((1, 1, 1)), 'CONSTANT')
        if nxt: key(t, 'scale', nxt, Vector((0.001,) * 3), 'CONSTANT')
    # entrada y vida
    base = raiz.location.copy()
    if entra == 'pop':
        key(raiz, 'scale', max(1, f0 - 1), Vector((0.001,) * 3), 'CONSTANT'); key(raiz, 'scale', f0, Vector((0.001,) * 3), 'BACK', 'EASE_OUT'); key(raiz, 'scale', f0 + 12, Vector((1, 1, 1)))
    elif entra in ('izq', 'der', 'abajo'):
        off = Vector((-7, 0, 0)) if entra == 'izq' else Vector((7, 0, 0)) if entra == 'der' else Vector((0, 0, -6))
        key(raiz, 'location', max(1, f0 - 1), base + off, 'CONSTANT'); key(raiz, 'location', f0, base + off, 'BACK', 'EASE_OUT'); key(raiz, 'location', f0 + 14, base)
    # respiración: balanceo suave con un modificador de ruido en la rotación
    raiz.rotation_euler = (0, 0, 0); raiz.keyframe_insert('rotation_euler', frame=1)
    fc = raiz.animation_data.action.fcurves.find('rotation_euler', index=1)
    nz = fc.modifiers.new('NOISE'); nz.scale = 40; nz.strength = 0.05; nz.phase = random.random() * 100
    fcz = raiz.animation_data.action.fcurves.find('location', index=2) if entra in ('izq', 'der', 'abajo') else None
    for (fr, dur) in tiembla:
        for k in range(0, int(dur * FPS), 2):
            key(raiz, 'location', fr + k, base + Vector(((0.09 if k % 4 else -0.09), 0, 0)), 'LINEAR')
        key(raiz, 'location', fr + int(dur * FPS) + 1, base, 'LINEAR')
    if salta:
        f1, f2 = salta
        for k in range(f1, f2, 9):
            key(raiz, 'location', k, base, 'QUAD', 'EASE_OUT'); key(raiz, 'location', k + 5, base + Vector((0, 0, 0.45)), 'QUAD', 'EASE_IN')
        key(raiz, 'location', f2, base)
    if sale:
        fr, hacia = sale; off = Vector((8 if hacia == 'der' else -8, 0, 0))
        key(raiz, 'location', fr, raiz.location.copy() if not raiz.animation_data else base, 'BACK', 'EASE_IN'); key(raiz, 'location', fr + 12, base + off)
    return raiz

def carta(ruta, loc, alto, f_en, f_fin=None, giro=0.0, flota=True, entra='pop', luz=0.0, nombre='carta'):
    """Tarjeta 3D (con canto) que entra con rebote, flota y gira un poco."""
    raiz = vacio(loc, nombre)
    t = tarjeta(ruta, loc, alto=alto, luz=luz, nombre=nombre + '-cara'); hijo(t, raiz)
    sol = t.modifiers.new('grosor', 'SOLIDIFY'); sol.thickness = 0.025
    raiz.rotation_euler = (0, math.radians(giro), 0)
    if entra == 'pop': aparece(raiz, f_en, 1.0, 12)
    elif entra == 'cae':
        key(raiz, 'location', 1, Vector(loc) + Vector((0, 0, 12)), 'CONSTANT'); key(raiz, 'location', f_en, Vector(loc) + Vector((0, 0, 12)), 'BOUNCE', 'EASE_OUT'); key(raiz, 'location', f_en + 18, Vector(loc))
        oculto_hasta(raiz, f_en)
    if flota:
        for ax, amp, sc in ((2, 0.08, 55), (1, 0.06, 70)):
            prop = 'location' if ax == 2 else 'rotation_euler'
            raiz.keyframe_insert(prop, frame=1, index=ax if prop == 'location' else 2)
            fc = raiz.animation_data.action.fcurves.find(prop, index=ax if prop == 'location' else 2)
            nz = fc.modifiers.new('NOISE'); nz.scale = sc; nz.strength = amp * 3; nz.phase = random.random() * 50
    if f_fin: desaparece(raiz, f_fin)
    return raiz

def vuela(obj, f, hacia, dur=0.7, escala=None, giro=0.0, arco=1.2):
    """Vuelo en arco hasta 'hacia' (con escala y giro opcionales)."""
    a = obj.location.copy(); b = Vector(hacia); n = int(dur * FPS)
    for k in range(0, n + 1, 2):
        q = k / n; e = q * q * (3 - 2 * q)
        p = a.lerp(b, e) + Vector((0, 0, math.sin(q * math.pi) * arco))
        key(obj, 'location', f + k, p, 'LINEAR')
    if escala is not None:
        s0 = obj.scale.copy(); key(obj, 'scale', f, s0); key(obj, 'scale', f + n, Vector((escala,) * 3))
    if giro:
        r0 = obj.rotation_euler.copy(); key(obj, 'rotation_euler', f, r0); r1 = r0.copy(); r1[1] += math.radians(giro); key(obj, 'rotation_euler', f + n, r1)

def golpe_sello(obj_nuevo, f):
    """Sello que cae del aire y golpea (escala grande → normal)."""
    key(obj_nuevo, 'scale', 1, Vector((0.001,) * 3), 'CONSTANT'); key(obj_nuevo, 'scale', f - 1, Vector((0.001,) * 3), 'CONSTANT')
    key(obj_nuevo, 'scale', f, Vector((1.7,) * 3), 'QUAD', 'EASE_IN'); key(obj_nuevo, 'scale', f + 5, Vector((1, 1, 1)), 'BACK', 'EASE_OUT'); key(obj_nuevo, 'scale', f + 9, Vector((1, 1, 1)))

# ── efectos ──────────────────────────────────────────────────────────────────────────────────────────────────────────
_oro = None
def mat_oro():
    global _oro
    if _oro is None: _oro = mat_color(hexrgb('#ffc83d'), metal=1.0, rough=0.22)
    return _oro

def moneda(loc, r=0.32):
    bpy.ops.mesh.primitive_cylinder_add(vertices=40, radius=r, depth=r * 0.22, location=loc); o = bpy.context.object
    bv = o.modifiers.new('b', 'BEVEL'); bv.width = r * 0.06; bv.segments = 3
    o.data.materials.append(mat_oro()); bpy.ops.object.shade_smooth(); return o

def lluvia_monedas(X, f0, n=36, zona=(-2.6, 2.6), y=(-2.0, 1.0), semilla=3, r=0.3):
    """Monedas de oro que caen girando, rebotan en el suelo y se quedan (determinista)."""
    rnd = random.Random(semilla); g = 22.0
    for i in range(n):
        o = moneda((0, 0, 0), r * rnd.uniform(0.85, 1.15))
        x = X + rnd.uniform(*zona); yy = rnd.uniform(*y); z0 = rnd.uniform(6, 11); t0 = f0 + i * rnd.uniform(0.6, 1.6)
        rx, ry, rz = (rnd.uniform(-1, 1) * 9 for _ in range(3)); vz = 0.0; z = z0; v = 0.0; fr = int(t0)
        key(o, 'scale', 1, Vector((0.001,) * 3), 'CONSTANT'); key(o, 'scale', fr, Vector((1, 1, 1)), 'CONSTANT')
        rot = Vector((rnd.uniform(0, 6), rnd.uniform(0, 6), 0)); dt = 1 / FPS
        for k in range(0, 75, 2):
            for _ in range(2):
                v -= g * dt; z += v * dt
                if z < SUELO + 0.05 and v < 0: z = SUELO + 0.05; v = -v * 0.38
            rot += Vector((rx, ry, rz)) * dt * 2 * (1 if z > SUELO + 0.1 else 0.15)
            key(o, 'location', fr + k, Vector((x, yy, z)), 'LINEAR'); key(o, 'rotation_euler', fr + k, rot.copy(), 'LINEAR')

def billetes(desde, hacia, f0, n=12, semilla=5, alto=0.55, cada=2, dur=0.8, arco=2.5):
    rnd = random.Random(semilla); ruta = os.path.join(PJ, 'pegatinas', 'dinero.png')
    for i in range(n):
        o = tarjeta(ruta, desde, alto=alto, nombre='billete'); fr = f0 + i * cada
        a = Vector(desde) + Vector((rnd.uniform(-.6, .6), rnd.uniform(-.3, .3), rnd.uniform(-.3, .3)))
        b = Vector(hacia) + Vector((rnd.uniform(-.4, .4), rnd.uniform(-.3, .3), rnd.uniform(-.3, .3)))
        o.location = a; key(o, 'scale', 1, Vector((0.001,) * 3), 'CONSTANT'); key(o, 'scale', fr, Vector((1, 1, 1)), 'CONSTANT')
        nf = int(dur * FPS)
        for k in range(0, nf + 1, 2):
            q = k / nf; e = q * q * (3 - 2 * q)
            key(o, 'location', fr + k, a.lerp(b, e) + Vector((0, 0, math.sin(q * math.pi) * arco * rnd.uniform(.7, 1.2))), 'LINEAR')
            key(o, 'rotation_euler', fr + k, Vector((math.radians(90) + q * rnd.uniform(-4, 4), q * rnd.uniform(-6, 6), q * rnd.uniform(-3, 3))), 'LINEAR')
        key(o, 'scale', fr + nf, Vector((1, 1, 1)), 'LINEAR'); key(o, 'scale', fr + nf + 4, Vector((0.001,) * 3), 'CONSTANT')

def lluvia(X, f0, f1, n=1600):
    bpy.ops.mesh.primitive_cylinder_add(vertices=4, radius=0.012, depth=0.5, location=(X, -50, -50)); gota = bpy.context.object
    gota.data.materials.append(mat_color((0.7, 0.78, 1.0), luz=0.9, alpha=0.7))
    bpy.ops.mesh.primitive_plane_add(size=1, location=(X, 0, 9)); em = bpy.context.object; em.scale = (14, 10, 1); em.name = 'nubes'
    ps = em.modifiers.new('lluvia', 'PARTICLE_SYSTEM').particle_system.settings
    ps.count = n; ps.frame_start = max(1, f0 - 30); ps.frame_end = f1; ps.lifetime = 30; ps.emit_from = 'FACE'
    ps.normal_factor = 0; ps.object_align_factor = (0.4, 0, -16); ps.render_type = 'OBJECT'; ps.instance_object = gota
    ps.use_rotations = True; ps.rotation_mode = 'VEL'; ps.particle_size = 1.0; ps.use_rotation_instance = True
    em.show_instancer_for_render = False
    return em

def confeti(X, f0, n=500, colores=('#ff5a93', '#ffd23f', '#2fbf71', '#5aa9ff', '#ff8a3d', '#ffffff')):
    col = bpy.data.collections.new('confeti'); bpy.context.scene.collection.children.link(col)
    for k, c in enumerate(colores):
        bpy.ops.mesh.primitive_plane_add(size=0.16, location=(X, -60 - k, -60)); p = bpy.context.object; p.scale = (1, 0.45, 1)
        p.data.materials.append(mat_color(hexrgb(c), rough=0.4, luz=0.3)); bpy.context.collection.objects.unlink(p); col.objects.link(p)
    bpy.ops.mesh.primitive_plane_add(size=1, location=(X, -1, 7)); em = bpy.context.object; em.scale = (9, 4, 1)
    ps = em.modifiers.new('confeti', 'PARTICLE_SYSTEM').particle_system.settings
    ps.count = n; ps.frame_start = f0; ps.frame_end = f0 + 20; ps.lifetime = 120; ps.normal_factor = 0
    ps.object_align_factor = (0, 0, -3); ps.factor_random = 2.5; ps.render_type = 'COLLECTION'; ps.instance_collection = col
    ps.use_rotations = True; ps.rotation_mode = 'NONE'; ps.rotation_factor_random = 1.0; ps.angular_velocity_mode = 'RAND'; ps.angular_velocity_factor = 8
    ps.effector_weights.gravity = 0.18; ps.drag_factor = 0.4; ps.use_collection_pick_random = True
    em.show_instancer_for_render = False

def estrella(loc, tam=0.35, color='#ffd23f'):
    import bmesh
    me = bpy.data.meshes.new('estrella'); bm = bmesh.new(); pts = []
    for k in range(8):
        a = k * math.pi / 4; r = tam if k % 2 == 0 else tam * 0.22
        pts.append(bm.verts.new((r * math.cos(a), 0, r * math.sin(a))))
    c = bm.verts.new((0, 0, 0))
    for k in range(8): bm.faces.new((c, pts[k], pts[(k + 1) % 8]))
    bm.to_mesh(me); bm.free(); o = bpy.data.objects.new('estrella', me); bpy.context.collection.objects.link(o); o.location = loc
    o.data.materials.append(mat_color(hexrgb(color), luz=4.0)); return o

def destellos(X, f0, f1, n=10, zona=((-2.6, 2.6), (-1.5, -0.5), (-0.5, 3.2)), semilla=9):
    rnd = random.Random(semilla)
    for i in range(n):
        o = estrella((X + rnd.uniform(*zona[0]), rnd.uniform(*zona[1]), rnd.uniform(*zona[2])), rnd.uniform(0.15, 0.32))
        key(o, 'scale', 1, Vector((0.001,) * 3), 'CONSTANT'); fr = f0 + int(rnd.uniform(0, 20)); per = int(rnd.uniform(16, 30))
        while fr < f1:
            key(o, 'scale', fr, Vector((0.001,) * 3), 'SINE', 'EASE_IN_OUT'); key(o, 'scale', fr + per // 2, Vector((1, 1, 1)), 'SINE', 'EASE_IN_OUT'); fr += per
        key(o, 'scale', fr, Vector((0.001,) * 3), 'CONSTANT')
        o.keyframe_insert('rotation_euler', frame=1, index=1)
        fc = o.animation_data.action.fcurves.find('rotation_euler', index=1); m = fc.modifiers.new('GENERATOR'); m.coefficients = (0, 0.08)

def rayos(X, f0, f1, color='#fff3b0', n=14):
    piv = vacio((X, FONDO_Y - 0.5, 1.6), 'rayos')
    import bmesh
    for k in range(n):
        a = k * 2 * math.pi / n; b = a + math.pi / n / 1.4; R = 30
        me = bpy.data.meshes.new('rayo'); bm = bmesh.new()
        v = [bm.verts.new((0, 0, 0)), bm.verts.new((R * math.cos(a), 0, R * math.sin(a))), bm.verts.new((R * math.cos(b), 0, R * math.sin(b)))]
        bm.faces.new(v); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new('rayo', me); bpy.context.collection.objects.link(o)
        o.location = piv.location; hijo(o, piv); o.data.materials.append(mat_color(hexrgb(color), luz=0.6, alpha=0.22))
    key(piv, 'rotation_euler', f0, Vector((0, 0, 0)), 'LINEAR'); key(piv, 'rotation_euler', f1, Vector((0, math.radians(40), 0)), 'LINEAR')

# ── cámara: planos y barridos ────────────────────────────────────────────────────────────────────────────────────────
def camara(lente=32):
    cam = bpy.data.cameras.new('cam'); cam.lens = lente; cam.sensor_fit = 'AUTO'
    cam.dof.use_dof = True; cam.dof.aperture_fstop = 3.5
    o = bpy.data.objects.new('camara', cam); bpy.context.collection.objects.link(o); bpy.context.scene.camera = o
    mira = vacio((0, 0, 0), 'mira'); tr = o.constraints.new('TRACK_TO'); tr.target = mira; tr.track_axis = 'TRACK_NEGATIVE_Z'; tr.up_axis = 'UP_Y'
    cam.dof.focus_object = mira
    return o, mira

def plano(cam, mira, f0, f1, X, de, a, mde, ma, ease='SINE'):
    """Un plano entre f0 y f1: la cámara va de 'de' a 'a' y mira de 'mde' a 'ma' (coordenadas locales al escenario X)."""
    o = Vector((X, 0, 0))
    key(cam, 'location', f0, o + Vector(de), ease, 'EASE_IN_OUT'); key(cam, 'location', f1, o + Vector(a), ease, 'EASE_IN_OUT')
    key(mira, 'location', f0, o + Vector(mde), ease, 'EASE_IN_OUT'); key(mira, 'location', f1, o + Vector(ma), ease, 'EASE_IN_OUT')

def temblor(cam, f, fuerza=0.12, dur=8):
    """Golpe de cámara (impacto)."""
    for k in range(dur):
        s = fuerza * (1 - k / dur)
        cam.delta_location = Vector(((s if k % 2 else -s), 0, (s * 0.6 if k % 3 else -s * 0.6)))
        cam.keyframe_insert('delta_location', frame=f + k)
    cam.delta_location = Vector((0, 0, 0)); cam.keyframe_insert('delta_location', frame=f + dur)
    cam.keyframe_insert('delta_location', frame=max(1, f - 1))


def movil(loc, alto, pantallas, nombre='movil'):
    """Móvil 3D (cuerpo redondeado oscuro) con pantallas que cambian: pantallas=[(frame, ruta), ...]."""
    raiz = vacio(loc, nombre); ancho = alto * 0.5
    c = caja_redonda((ancho, 0.22, alto), loc, '#14111c', radio=0.22, rough=0.25, nombre=nombre + '-cuerpo'); hijo(c, raiz)
    sw, sh = ancho * 0.9, alto * 0.93
    for k, (fr, ruta) in enumerate(pantallas):
        t = tarjeta(ruta, (loc[0], loc[1] - 0.115 - k * 0.0005, loc[2]), alto=sh, luz=0.55, nombre=f'{nombre}-pantalla{k}')
        hijo(t, raiz)   # el recorte de pantalla (552×1152) ya tiene la proporción del cuerpo
        key(t, 'scale', 1, Vector((0.001,) * 3), 'CONSTANT'); key(t, 'scale', fr, Vector((1, 1, 1)), 'CONSTANT')
        nxt = pantallas[k + 1][0] if k + 1 < len(pantallas) else None
        if nxt: key(t, 'scale', nxt, Vector((0.001,) * 3), 'CONSTANT')
    return raiz

def moneda_klima(loc, r=0.6):
    """Moneda de oro con la cara del icono OFICIAL de Klima (public/icon-512.png), nunca un logo dibujado."""
    raiz = vacio(loc, 'moneda-klima'); o = moneda(loc, r); hijo(o, raiz); o.rotation_euler = (math.radians(90), 0, 0)
    ico = os.path.normpath(os.path.join(RAIZ, '../../Sistema-Verifactu-Facturación/facturacion-app/public/icon-512.png'))
    import bmesh
    me = bpy.data.meshes.new('cara'); bm = bmesh.new(); N = 48; rr = r * 0.8
    vs = [bm.verts.new((rr * math.cos(2 * math.pi * k / N), 0, rr * math.sin(2 * math.pi * k / N))) for k in range(N)]
    fa = bm.faces.new(vs[::-1]); uv = bm.loops.layers.uv.new()
    for lp in fa.loops: lp[uv].uv = (0.5 + 0.5 * lp.vert.co.x / rr * 0.92, 0.5 + 0.5 * lp.vert.co.z / rr * 0.92)
    bm.to_mesh(me); bm.free(); cara = bpy.data.objects.new('cara', me); bpy.context.collection.objects.link(cara)
    cara.location = (loc[0], loc[1] - r * 0.12, loc[2])
    m = mat_imagen(ico, luz=0.25, rough=0.3); cara.data.materials.append(m); hijo(cara, raiz)
    return raiz
