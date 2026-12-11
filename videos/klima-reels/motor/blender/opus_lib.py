# OPUS (Blender 4.2, EEVEE): el estudio de los reels con el acabado de dibujo de Lemo-Opuscar («Memphis Diorama»).
#
# Todo es 3D de verdad (personajes articulados, decorados, objetos), pero no se ve «de Blender»:
#   · color plano en tres tonos por objeto (cara iluminada, tono base, sombra ≈ base × violeta), sin degradados;
#   · sombras duras de un único sol, teñidas de violeta, y semitono (puntos) dentro de la sombra, como una impresión;
#   · contorno de tinta #25214A con casco invertido (sólo en volúmenes, nunca en planos ni partículas);
#   · patrones del mundo (lunares, rayas) en las superficies grandes; nada de reflejos, desenfoque ni bloom;
#   · las cosas no aparecen de golpe: crecen o rebotan con anticipación y rebote.
# Reutiliza el reloj, los keyframes y la cámara de estudio_lib; sustituye materiales, personajes y escenarios.
import bpy, math, os, random
from mathutils import Vector
from estudio_lib import (Reloj, key, aparece, desaparece, oculto_hasta, vacio, hijo, vuela, plano, temblor,
                         imagen, hexrgb, FPS, RAIZ, PJ, FUENTE, SUELO)

def hexrgb(h):
    h = h.lstrip('#')
    if len(h) == 3: h = ''.join(c * 2 for c in h)
    return tuple((int(h[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4))

TINTA = '#25214A'
SOL_DIR = (-0.57, -0.57, 0.59)   # hacia dónde está el sol (arriba, a la izquierda y delante); nunca cambia
GROSOR = 0.5        # multiplicador de todos los contornos (≈2 px de tinta a 720×1280)
APP = os.path.normpath(os.path.join(RAIZ, '../../Sistema-Verifactu-Facturación/facturacion-app/public'))
_ctx = bpy.context

# ── escena ───────────────────────────────────────────────────────────────────────────────────────────────────────────
def nueva_escena(n_frames, ancho=720, alto=1280, muestras=8):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'BLENDER_EEVEE_NEXT'
    s.render.resolution_x, s.render.resolution_y, s.render.fps = ancho, alto, FPS
    s.frame_start, s.frame_end = 1, n_frames
    s.eevee.taa_render_samples = muestras
    s.render.use_motion_blur = False
    try: s.eevee.use_shadows = True; s.eevee.shadow_ray_count = 1; s.eevee.shadow_step_count = 1
    except Exception: pass
    try: s.eevee.shadow_resolution_scale = 0.5
    except Exception: pass
    try: s.eevee.use_raytracing = False
    except Exception: pass
    s.view_settings.view_transform = 'Standard'; s.view_settings.look = 'None'
    w = bpy.data.worlds.new('mundo'); s.world = w; w.use_nodes = True
    bg = w.node_tree.nodes['Background']; bg.inputs['Color'].default_value = (1, 1, 1, 1); bg.inputs['Strength'].default_value = 0.0   # sin luz de ambiente: el tono de sombra lo pone el material
    s.use_nodes = False
    # un solo sol para todo el reel: la dirección de la luz no cambia nunca (regla del estilo)
    sol = bpy.data.lights.new('sol', 'SUN'); sol.energy = 3.3; sol.angle = math.radians(1.2)
    # sin sombras proyectadas del motor (dejaban arcos de los mapas de sombra): las sombras son
    # manchas dibujadas bajo cada cosa (sombra_suelo), como en una ilustración
    sol.use_shadow = False
    try: sol.shadow_cascade_max_distance = 60
    except Exception: pass
    so = bpy.data.objects.new('sol', sol); bpy.context.collection.objects.link(so)
    so.rotation_euler = (math.radians(48), math.radians(-28), math.radians(-22))
    return s

# ── materiales de dibujo ─────────────────────────────────────────────────────────────────────────────────────────────
def _grupo_toon():
    if 'toon' in bpy.data.node_groups: return bpy.data.node_groups['toon']
    g = bpy.data.node_groups.new('toon', 'ShaderNodeTree')
    g.interface.new_socket('Color', in_out='INPUT', socket_type='NodeSocketColor')
    g.interface.new_socket('Brillo', in_out='INPUT', socket_type='NodeSocketFloat')
    g.interface.new_socket('Semitono', in_out='INPUT', socket_type='NodeSocketFloat')
    g.interface.new_socket('Shader', in_out='OUTPUT', socket_type='NodeSocketShader')
    N, L = g.nodes, g.links
    gi = N.new('NodeGroupInput'); go = N.new('NodeGroupOutput')
    # La luz se calcula aquí, no con las luces del motor: N·L con un sol fijo (arriba, izquierda, delante).
    # Así no hay sombras ni luz indirecta del motor que dejen artefactos, y es determinista y rápido.
    geo = N.new('ShaderNodeNewGeometry')
    dot = N.new('ShaderNodeVectorMath'); dot.operation = 'DOT_PRODUCT'
    L.new(geo.outputs['Normal'], dot.inputs[0]); dot.inputs[1].default_value = SOL_DIR
    class _BW: pass
    bw = _BW(); bw.outputs = [dot.outputs['Value']]
    def mat(op, a, b=None, v=None):
        n = N.new('ShaderNodeMath'); n.operation = op
        if isinstance(a, (int, float)): n.inputs[0].default_value = a
        else: L.new(a, n.inputs[0])
        if b is not None:
            if isinstance(b, (int, float)): n.inputs[1].default_value = b
            else: L.new(b, n.inputs[1])
        return n.outputs[0]
    s1 = mat('GREATER_THAN', bw.outputs[0], 0.12)          # fuera de la sombra
    s2 = mat('GREATER_THAN', bw.outputs[0], 0.68)          # cara al sol
    # tres tonos: sombra violeta, base, luz
    som = N.new('ShaderNodeMix'); som.data_type = 'RGBA'; som.blend_type = 'MULTIPLY'; som.inputs['Factor'].default_value = 1
    L.new(gi.outputs['Color'], som.inputs[6]); som.inputs[7].default_value = (0.62, 0.50, 0.86, 1)
    luz = N.new('ShaderNodeMix'); luz.data_type = 'RGBA'; luz.blend_type = 'SCREEN'; luz.inputs['Factor'].default_value = 0.16
    L.new(gi.outputs['Color'], luz.inputs[6]); luz.inputs[7].default_value = (1, 0.97, 0.9, 1)
    m1 = N.new('ShaderNodeMix'); m1.data_type = 'RGBA'; L.new(s1, m1.inputs['Factor']); L.new(som.outputs[2], m1.inputs[6]); L.new(gi.outputs['Color'], m1.inputs[7])
    m2 = N.new('ShaderNodeMix'); m2.data_type = 'RGBA'; L.new(s2, m2.inputs['Factor']); L.new(m1.outputs[2], m2.inputs[6]); L.new(luz.outputs[2], m2.inputs[7])
    # semitono: puntos en pantalla (al tresbolillo) sólo dentro de la sombra
    tc = N.new('ShaderNodeTexCoord'); sep = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Window'], sep.inputs[0])
    D = 104.0
    u = mat('MULTIPLY', sep.outputs[0], D * 720 / 1280); v = mat('MULTIPLY', sep.outputs[1], D)
    fila = mat('FLOOR', v); u2 = mat('ADD', u, mat('MULTIPLY', fila, 0.5))
    fu = mat('SUBTRACT', mat('FRACT', u2), 0.5); fv = mat('SUBTRACT', mat('FRACT', v), 0.5)
    d = mat('SQRT', mat('ADD', mat('MULTIPLY', fu, fu), mat('MULTIPLY', fv, fv)))
    punto = mat('LESS_THAN', d, 0.27)
    en_sombra = mat('SUBTRACT', 1.0, s1)
    fac_ht = mat('MULTIPLY', mat('MULTIPLY', punto, en_sombra), gi.outputs['Semitono'])
    ht = N.new('ShaderNodeMix'); ht.data_type = 'RGBA'; L.new(fac_ht, ht.inputs['Factor']); L.new(m2.outputs[2], ht.inputs[6])
    claro = N.new('ShaderNodeMix'); claro.data_type = 'RGBA'; claro.blend_type = 'MIX'; claro.inputs['Factor'].default_value = 0.55
    L.new(som.outputs[2], claro.inputs[6]); L.new(gi.outputs['Color'], claro.inputs[7]); L.new(claro.outputs[2], ht.inputs[7])
    # brillo duro (metal, gafas, pantallas): una mancha blanca recortada
    refl = N.new('ShaderNodeVectorMath'); refl.operation = 'REFLECT'; refl.inputs[0].default_value = tuple(-c for c in SOL_DIR)
    L.new(geo.outputs['Normal'], refl.inputs[1])
    rv = N.new('ShaderNodeVectorMath'); rv.operation = 'DOT_PRODUCT'; L.new(refl.outputs[0], rv.inputs[0]); L.new(geo.outputs['Incoming'], rv.inputs[1])
    esp = mat('MULTIPLY', mat('GREATER_THAN', rv.outputs['Value'], 0.93), gi.outputs['Brillo'])
    fin = N.new('ShaderNodeMix'); fin.data_type = 'RGBA'; L.new(esp, fin.inputs['Factor']); L.new(ht.outputs[2], fin.inputs[6]); fin.inputs[7].default_value = (1, 1, 0.96, 1)
    em = N.new('ShaderNodeEmission'); L.new(fin.outputs[2], em.inputs['Color']); em.inputs['Strength'].default_value = 1.0
    L.new(em.outputs[0], go.inputs['Shader'])
    return g

_mats = {}
def toon(color, brillo=0.0, semitono=1.0, nombre=None):
    """Material de dibujo de un color plano (hex)."""
    clave = (color, brillo, semitono)
    if clave in _mats: return _mats[clave]
    m = bpy.data.materials.new(nombre or f'toon{color}'); m.use_nodes = True; nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    gr = nt.nodes.new('ShaderNodeGroup'); gr.node_tree = _grupo_toon()
    gr.inputs['Color'].default_value = (*hexrgb(color), 1); gr.inputs['Brillo'].default_value = brillo; gr.inputs['Semitono'].default_value = semitono
    out = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(gr.outputs['Shader'], out.inputs['Surface'])
    _mats[clave] = m; return m

def toon_patron(c1, c2, tipo='lunares', escala=6.0, nombre='patron'):
    """Material de dibujo con un patrón del mundo (lunares, rayas, cuadros) entre dos colores."""
    m = bpy.data.materials.new(nombre); m.use_nodes = True; nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    gr = nt.nodes.new('ShaderNodeGroup'); gr.node_tree = _grupo_toon(); gr.inputs['Semitono'].default_value = 1.0
    tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (escala,) * 3
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
    mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'
    mix.inputs[6].default_value = (*hexrgb(c1), 1); mix.inputs[7].default_value = (*hexrgb(c2), 1)
    if tipo == 'lunares':
        vo = nt.nodes.new('ShaderNodeTexVoronoi'); vo.feature = 'F1'; vo.inputs['Randomness'].default_value = 0.0
        nt.links.new(mp.outputs[0], vo.inputs['Vector'])
        lt = nt.nodes.new('ShaderNodeMath'); lt.operation = 'LESS_THAN'; lt.inputs[1].default_value = 0.2
        nt.links.new(vo.outputs['Distance'], lt.inputs[0]); nt.links.new(lt.outputs[0], mix.inputs['Factor'])
    elif tipo in ('rayas', 'rayas_y'):
        sx = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(mp.outputs[0], sx.inputs[0])
        fr = nt.nodes.new('ShaderNodeMath'); fr.operation = 'FRACT'; nt.links.new(sx.outputs[0 if tipo == 'rayas' else 2], fr.inputs[0])
        gt = nt.nodes.new('ShaderNodeMath'); gt.operation = 'GREATER_THAN'; gt.inputs[1].default_value = 0.5
        nt.links.new(fr.outputs[0], gt.inputs[0]); nt.links.new(gt.outputs[0], mix.inputs['Factor'])
    else:  # cuadros
        ch = nt.nodes.new('ShaderNodeTexChecker'); ch.inputs['Scale'].default_value = 1.0
        nt.links.new(mp.outputs[0], ch.inputs['Vector']); nt.links.new(ch.outputs['Fac'], mix.inputs['Factor'])
    nt.links.new(mix.outputs[2], gr.inputs['Color'])
    out = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(gr.outputs['Shader'], out.inputs['Surface'])
    return m

def toon_imagen(ruta, nombre=None, semitono=0.0):
    """Material de dibujo con una imagen (papel impreso, pantallas): sombreado plano, recorte por transparencia."""
    m = bpy.data.materials.new(nombre or os.path.basename(ruta)); m.use_nodes = True; nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = imagen(ruta); tx.interpolation = 'Cubic'
    gr = nt.nodes.new('ShaderNodeGroup'); gr.node_tree = _grupo_toon(); gr.inputs['Semitono'].default_value = semitono
    nt.links.new(tx.outputs['Color'], gr.inputs['Color'])
    tr = nt.nodes.new('ShaderNodeBsdfTransparent'); mx = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(tx.outputs['Alpha'], mx.inputs['Fac']); nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(gr.outputs['Shader'], mx.inputs[2])
    out = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(mx.outputs[0], out.inputs['Surface'])
    try: m.surface_render_method = 'DITHERED'
    except Exception: pass
    return m

def luz_mat(color, fuerza=1.0, alpha=1.0):
    """Lo que da luz (ventanas, lámparas, pantallas, luna): color plano sin sombrear."""
    clave = ('luz', color, fuerza, alpha)
    if clave in _mats: return _mats[clave]
    m = bpy.data.materials.new('luz'); m.use_nodes = True; nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    em = nt.nodes.new('ShaderNodeEmission'); em.inputs['Color'].default_value = (*hexrgb(color), 1); em.inputs['Strength'].default_value = fuerza
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    if alpha < 1:
        tr = nt.nodes.new('ShaderNodeBsdfTransparent'); mx = nt.nodes.new('ShaderNodeMixShader'); mx.inputs['Fac'].default_value = alpha
        nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(em.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], out.inputs['Surface'])
        try: m.surface_render_method = 'DITHERED'
        except Exception: pass
    else:
        nt.links.new(em.outputs[0], out.inputs['Surface'])
    _mats[clave] = m; return m

def _tinta():
    if 'tinta' in bpy.data.materials: return bpy.data.materials['tinta']
    m = bpy.data.materials.new('tinta'); m.use_nodes = True; nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    em = nt.nodes.new('ShaderNodeEmission'); em.inputs['Color'].default_value = (*hexrgb(TINTA), 1)
    out = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(em.outputs[0], out.inputs['Surface'])
    m.use_backface_culling = True
    # el casco invertido no proyecta sombra (si no, encierra al objeto y lo deja todo en sombra)
    try: m.use_backface_culling_shadow = True
    except Exception: pass
    try: m.shadow_method = 'NONE'
    except Exception: pass
    return m

def contorno(o, grosor=0.03):
    """Contorno de tinta con casco invertido. grosor en unidades del mundo (se compensa la escala del objeto)."""
    if o.type not in ('MESH',): return o
    esc = max(abs(o.scale[0]), abs(o.scale[1]), abs(o.scale[2]), 1e-4)
    o.data.materials.append(_tinta())
    sol = o.modifiers.new('tinta', 'SOLIDIFY'); sol.thickness = grosor * GROSOR / esc; sol.offset = 1.0
    sol.use_flip_normals = True; sol.use_rim = False; sol.material_offset = len(o.data.materials) - 1
    sol.use_quality_normals = True
    return o

# ── primitivas con estilo ────────────────────────────────────────────────────────────────────────────────────────────
def _nuevo(nombre, color, tinta=0.03, brillo=0.0, suave=True, mat=None, padre=None):
    o = bpy.context.object; o.name = nombre
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if suave: bpy.ops.object.shade_smooth()
    o.data.materials.append(mat if mat is not None else toon(color, brillo))
    if tinta: contorno(o, tinta)
    if padre is not None: hijo(o, padre)
    return o

def esfera(nombre, loc, r, color, esc=(1, 1, 1), tinta=0.03, brillo=0.0, seg=28, mat=None, padre=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=max(8, seg // 2), radius=r, location=loc)
    bpy.context.object.scale = esc
    return _nuevo(nombre, color, tinta, brillo, mat=mat, padre=padre)

def caja(nombre, tam, loc, color, radio=0.06, tinta=0.03, brillo=0.0, seg=4, mat=None, padre=None, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot); o = bpy.context.object; o.scale = tam
    o = _nuevo(nombre, color, 0, brillo, suave=True, mat=mat)
    if radio > 0:
        bv = o.modifiers.new('bisel', 'BEVEL'); bv.width = radio; bv.segments = seg; bv.limit_method = 'NONE'
        bv.harden_normals = False
    if tinta: contorno(o, tinta)
    if padre is not None: hijo(o, padre)
    return o

def cilindro(nombre, loc, r, alto, color, tinta=0.03, verts=32, rot=(0, 0, 0), brillo=0.0, mat=None, padre=None, bisel=0.0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=alto, location=loc, rotation=rot)
    o = _nuevo(nombre, color, 0, brillo, mat=mat)
    if bisel:
        bv = o.modifiers.new('bisel', 'BEVEL'); bv.width = bisel; bv.segments = 3; bv.limit_method = 'ANGLE'
    if tinta: contorno(o, tinta)
    if padre is not None: hijo(o, padre)
    return o

def cono(nombre, loc, r1, r2, alto, color, tinta=0.03, verts=32, rot=(0, 0, 0), mat=None, padre=None):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=alto, location=loc, rotation=rot)
    return _nuevo(nombre, color, tinta, mat=mat, padre=padre)

def toro(nombre, loc, R, r, color, tinta=0.0, rot=(0, 0, 0), arco=None, mat=None, padre=None):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=40, minor_segments=12, location=loc, rotation=rot)
    o = bpy.context.object
    if arco is not None:  # medio toro (sonrisa): borra los vértices de arriba
        import bmesh
        me = o.data; bm = bmesh.new(); bm.from_mesh(me)
        borrar = [v for v in bm.verts if v.co.y > arco]  # en coordenadas locales (antes de rotar)
        bmesh.ops.delete(bm, geom=borrar, context='VERTS'); bm.to_mesh(me); bm.free()
    return _nuevo(nombre, color, tinta, mat=mat, padre=padre)

def capsula(nombre, a, b, r, color, tinta=0.03, padre=None, mat=None):
    """Cilindro con extremos redondeados de a hasta b (en mundo)."""
    a, b = Vector(a), Vector(b); d = b - a; L = d.length; mid = (a + b) / 2
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=r, depth=L, location=mid)
    c = bpy.context.object; c.rotation_mode = 'QUATERNION'; c.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    for p in (a, b):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=r, location=p)
    objs = [o for o in bpy.context.scene.objects if o.select_get()]
    bpy.ops.object.select_all(action='DESELECT')
    for o in [c] + [o for o in bpy.context.scene.objects if o.name.startswith('Sphere')]:
        o.select_set(True)
    bpy.context.view_layer.objects.active = c
    bpy.ops.object.join()
    o = bpy.context.object; o.name = nombre
    bpy.ops.object.shade_smooth()
    o.data.materials.append(mat if mat is not None else toon(color))
    if tinta: contorno(o, tinta)
    if padre is not None: hijo(o, padre)
    return o

def plano_img(ruta, centro, alto=None, ancho=None, nombre='plano', rot=(math.radians(90), 0, 0), padre=None, luz=0.0):
    im = imagen(ruta); asp = im.size[0] / im.size[1]
    if alto is None: alto = ancho / asp
    ancho = alto * asp
    bpy.ops.mesh.primitive_plane_add(size=1, location=centro, rotation=rot)
    o = bpy.context.object; o.name = nombre; o.scale = (ancho, alto, 1)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(luz_img(ruta, luz) if luz else toon_imagen(ruta))
    if padre is not None: hijo(o, padre)
    return o

def luz_img(ruta, fuerza=1.0):
    m = bpy.data.materials.new('pantalla'); m.use_nodes = True; nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = imagen(ruta)
    em = nt.nodes.new('ShaderNodeEmission'); em.inputs['Strength'].default_value = fuerza
    tr = nt.nodes.new('ShaderNodeBsdfTransparent'); mx = nt.nodes.new('ShaderNodeMixShader')
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(tx.outputs['Color'], em.inputs['Color']); nt.links.new(tx.outputs['Alpha'], mx.inputs['Fac'])
    nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(em.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], out.inputs['Surface'])
    try: m.surface_render_method = 'DITHERED'
    except Exception: pass
    return m

def texto3d(txt, loc, tam=1.0, color='#ffd23f', ext=0.16, nombre='texto', tinta=0.05, lado=None):
    cu = bpy.data.curves.new(nombre, 'FONT'); cu.body = txt
    f = [x for x in bpy.data.fonts if 'Inter' in x.name]
    cu.font = f[0] if f else bpy.data.fonts.load(FUENTE)
    cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.size = tam; cu.extrude = ext; cu.bevel_depth = 0.02; cu.bevel_resolution = 2
    o = bpy.data.objects.new(nombre, cu); bpy.context.collection.objects.link(o)
    o.location = loc; o.rotation_euler = (math.radians(90), 0, 0)
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.convert(target='MESH')
    o = bpy.context.object; o.name = nombre; o['txt'] = txt     # el revisor automático lo nombra por lo que dice
    o.data.materials.clear(); o.data.materials.append(toon(color, semitono=0.0))
    # el canto, más oscuro: un segundo material en las caras laterales
    o.data.materials.append(toon(lado or _oscurece(color, 0.55), semitono=0.0))
    for p in o.data.polygons:
        if abs(p.normal.y) < 0.6: p.material_index = 1
    if tinta: contorno(o, tinta)
    o.visible_shadow = False
    return o

def _oscurece(h, k):
    h = h.lstrip('#')
    if len(h) == 3: h = ''.join(x * 2 for x in h)
    c = [int(h[i:i + 2], 16) for i in (0, 2, 4)]
    return '#%02x%02x%02x' % tuple(int(v * k) for v in c)

def sombra_suelo(x, y, ancho=1.2, fondo=0.7, z=None, alpha=0.42, padre=None):
    """Mancha de sombra dura y violeta en el suelo, desplazada hacia donde cae la luz."""
    bpy.ops.mesh.primitive_circle_add(vertices=48, radius=1.0, fill_type='NGON', location=(x + 0.35 * ancho, y + 0.45 * fondo, (SUELO if z is None else z) + 0.012))
    o = bpy.context.object; o.name = 'sombra'; o.scale = (ancho, fondo, 1)
    o.data.materials.append(luz_mat('#1a1238', 1.0, alpha=alpha))
    if padre is not None: hijo(o, padre)
    return o

def sin_sombra(raiz):
    """Los objetos que flotan delante (papeles, cifras, monedas) no proyectan sombra sobre los personajes."""
    for o in [raiz] + list(raiz.children_recursive):
        try: o.visible_shadow = False
        except Exception: pass
    return raiz

# ── animación: anticipación y rebote ─────────────────────────────────────────────────────────────────────────────────
def crece(obj, f, dur=12, escala=None):
    """Aparece creciendo con un pequeño rebote (nada aparece de golpe)."""
    base = obj.scale.copy() if escala is None else Vector((escala,) * 3)
    key(obj, 'scale', 1, Vector((0.001,) * 3), 'CONSTANT'); key(obj, 'scale', max(2, f - 1), Vector((0.001,) * 3), 'CONSTANT')
    key(obj, 'scale', f, Vector((0.001,) * 3), 'BACK', 'EASE_OUT'); key(obj, 'scale', f + dur, base)

def aplasta(obj, f, k=0.18, dur=8):
    """Aviso de cambio de estado: se aplasta y rebota (anticipación + sobrepaso)."""
    s0 = obj.scale.copy()
    key(obj, 'scale', f - 1, s0); key(obj, 'scale', f + 2, Vector((s0.x * (1 + k), s0.y * (1 + k), s0.z * (1 - k))), 'SINE', 'EASE_OUT')
    key(obj, 'scale', f + 5, Vector((s0.x * (1 - k * 0.5), s0.y * (1 - k * 0.5), s0.z * (1 + k * 0.6))), 'SINE', 'EASE_IN_OUT')
    key(obj, 'scale', f + dur, s0, 'BACK', 'EASE_OUT')

def flota(obj, amp=0.08, periodo=70, eje=2, fase=None):
    obj.keyframe_insert('location', frame=1, index=eje)
    fc = obj.animation_data.action.fcurves.find('location', index=eje)
    nz = fc.modifiers.new('NOISE'); nz.scale = periodo; nz.strength = amp * 3; nz.phase = random.random() * 50 if fase is None else fase

def gira_lento(obj, vel=0.02, eje=2):
    obj.keyframe_insert('rotation_euler', frame=1, index=eje)
    fc = obj.animation_data.action.fcurves.find('rotation_euler', index=eje)
    g = fc.modifiers.new('GENERATOR'); g.coefficients = (obj.rotation_euler[eje], vel)


# ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
# PERSONAJES: muñecos 3D articulados (cabeza grande, hombros y codos, cejas, boca y parpadeo)
# ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
REPARTO = {
    'prota':    dict(piel='#c98b5e', pelo='#2a1a14', ropa='#ff4f93', ropa2='#e23d7e', pantalon='#2c3768', zapato='#f6f1e7', suela='#ff4f93', pelo_tipo='rizos', sudadera=True),
    'cliente':  dict(piel='#f1c6a0', pelo='#26232e', ropa='#6b7385', ropa2='#575e6e', pantalon='#3a3f4c', zapato='#1f1d26', suela='#111', pelo_tipo='peinado', gafas='sol', corbata='#e0364f'),
    'hacienda': dict(piel='#f3c9a8', pelo='#e8e6ef', ropa='#2a3566', ropa2='#222b54', pantalon='#1d2448', zapato='#141826', suela='#0d0f1a', pelo_tipo='calvo', gafas='redondas', corbata='#ffcf3f', bigote=True),
    # el fontanero: camiseta amarilla, peto azul con bolsillo de herramientas y gorra naranja
    'fontanero': dict(piel='#d99a6c', pelo='#3b2a20', ropa='#ffd23f', ropa2='#f0b81f', pantalon='#2f6fd6', zapato='#3b2a20', suela='#1d1630', pelo_tipo='gorra', gorra='#ff8a3d', mono=True),
    'asesora':  dict(piel='#8a5a3f', pelo='#1c120e', ropa='#13a89e', ropa2='#0f8f86', pantalon='#2b2f4a', zapato='#ff5a5f', suela='#ff5a5f', pelo_tipo='mono', gafas='redondas', collar=True),
}

# poses: (subir, adelante, codo) por brazo [izq de pantalla, der de pantalla] en grados, y la cara
POSES = {
    'neutro':   ((14, 6, 12), (14, 6, 12), 'sonrisa', 'normal'),
    'hola':     ((14, 6, 12), (150, -6, 30), 'sonrisa', 'arriba'),
    'agobio':   ((148, -18, 74), (148, -18, 74), 'triste', 'preocupa'),
    'sorpresa': ((40, -62, 104), (40, -62, 104), 'abierta', 'arriba'),
    'piensa':   ((14, 6, 12), (34, -64, 128), 'o', 'duda'),
    'senala':   ((14, 6, 12), (92, -26, 6), 'sonrisa', 'normal'),
    'celebra':  ((165, -6, 12), (165, -6, 12), 'grande', 'arriba'),
    'enfada':   ((32, -40, 110), (32, -40, 110), 'triste', 'enfado'),
}

class Muneco:
    def __init__(s, quien, x, y=0.6, alto=4.3):
        P = REPARTO[quien]; s.quien = quien; s.P = P
        s.raiz = vacio((x, y, SUELO), quien)
        s.cuerpo = vacio((x, y, SUELO), quien + '-cuerpo'); hijo(s.cuerpo, s.raiz)
        k = alto  # el muñeco se construye en unidades de su altura (1.0) y se escala con la raíz
        def L(px, py, pz): return Vector((x + px * k, y + py * k, SUELO + pz * k))
        T = 0.012 * k  # grosor de la tinta
        # piernas y zapatillas
        for sx in (-1, 1):
            capsula(f'{quien}-pierna', L(sx * 0.075, 0, 0.07), L(sx * 0.075, 0, 0.27), 0.052 * k, P['pantalon'], T, padre=s.cuerpo)
            caja(f'{quien}-zapato', (0.1 * k, 0.15 * k, 0.06 * k), L(sx * 0.078, -0.025, 0.035), P['zapato'], radio=0.025 * k, tinta=T, padre=s.cuerpo)
            caja(f'{quien}-suela', (0.104 * k, 0.154 * k, 0.018 * k), L(sx * 0.078, -0.025, 0.009), P['suela'], radio=0.008 * k, tinta=0, padre=s.cuerpo)
        # tronco
        s.tronco = vacio(L(0, 0, 0.3), quien + '-tronco'); hijo(s.tronco, s.cuerpo)
        esfera(f'{quien}-torso', L(0, 0, 0.45), 0.2 * k, P['ropa'], esc=(1.0, 0.74, 1.0), tinta=T, padre=s.tronco)
        esfera(f'{quien}-cadera', L(0, 0, 0.3), 0.16 * k, P['pantalon'], esc=(1.05, 0.78, 0.55), tinta=T, padre=s.tronco)
        if P.get('sudadera'):
            toro(f'{quien}-capucha', L(0, 0.03, 0.61), 0.11 * k, 0.04 * k, P['ropa2'], tinta=T, rot=(math.radians(70), 0, 0), padre=s.tronco)
            for sx in (-1, 1):
                cilindro(f'{quien}-cordon', L(sx * 0.04, -0.14, 0.52), 0.007 * k, 0.09 * k, '#ffffff', tinta=0.004 * k, padre=s.tronco)
            caja(f'{quien}-bolsillo', (0.2 * k, 0.03 * k, 0.07 * k), L(0, -0.135, 0.38), P['ropa2'], radio=0.02 * k, tinta=T * 0.7, padre=s.tronco)
            ico = os.path.join(APP, 'icon-192.png')   # el logo OFICIAL, nunca uno dibujado
            if os.path.exists(ico):
                plano_img(ico, L(0.06, -0.149, 0.47), alto=0.07 * k, nombre=f'{quien}-logo', padre=s.tronco)
        elif P.get('mono'):
            # peto: el pantalón sube en un babero con dos tirantes, botones y un bolsillo con un lápiz
            caja(f'{quien}-peto', (0.2 * k, 0.03 * k, 0.15 * k), L(0, -0.132, 0.43), P['pantalon'], radio=0.03 * k, tinta=T * 0.7, padre=s.tronco)
            caja(f'{quien}-bolsillo', (0.09 * k, 0.012 * k, 0.06 * k), L(0, -0.15, 0.44), _oscurece(P['pantalon'], 0.82), radio=0.012 * k, tinta=T * 0.5, padre=s.tronco)
            cilindro(f'{quien}-lapiz', L(0.02, -0.15, 0.49), 0.006 * k, 0.07 * k, '#ff5a5f', tinta=0, padre=s.tronco)
            for sx in (-1, 1):
                caja(f'{quien}-tirante', (0.035 * k, 0.02 * k, 0.15 * k), L(sx * 0.075, -0.12, 0.55), P['pantalon'], radio=0.01 * k, tinta=T * 0.5, padre=s.tronco, rot=(math.radians(-14), 0, 0))
                esfera(f'{quien}-boton', L(sx * 0.075, -0.15, 0.49), 0.013 * k, '#ffd23f', tinta=0, brillo=1.0, padre=s.tronco)
        else:
            # traje: solapas (cuña blanca de camisa) y corbata
            caja(f'{quien}-camisa', (0.06 * k, 0.02 * k, 0.12 * k), L(0, -0.142, 0.53), '#f7f4ee', radio=0.01 * k, tinta=0, padre=s.tronco, rot=(math.radians(-8), 0, 0))
            if P.get('corbata'):
                caja(f'{quien}-corbata', (0.026 * k, 0.02 * k, 0.13 * k), L(0, -0.152, 0.49), P['corbata'], radio=0.008 * k, tinta=T * 0.6, padre=s.tronco, rot=(math.radians(-8), 0, 0))
            for sx in (-1, 1):
                caja(f'{quien}-solapa', (0.06 * k, 0.02 * k, 0.17 * k), L(sx * 0.07, -0.135, 0.5), P['ropa2'], radio=0.01 * k, tinta=T * 0.6, padre=s.tronco, rot=(math.radians(-8), 0, math.radians(-sx * 18)))
            if P.get('collar'):
                toro(f'{quien}-collar', L(0, -0.06, 0.6), 0.075 * k, 0.008 * k, '#ffd23f', tinta=0, rot=(math.radians(62), 0, 0), padre=s.tronco)
        # cabeza
        s.cuello = vacio(L(0, 0, 0.62), quien + '-cuello'); hijo(s.cuello, s.tronco)
        cab = s.cabeza = vacio(L(0, 0, 0.62), quien + '-cabeza'); hijo(cab, s.cuello)
        R = 0.205
        esfera(f'{quien}-cara', L(0, 0, 0.82), R * k, P['piel'], esc=(1.06, 0.98, 0.96), tinta=T, padre=cab)
        for sx in (-1, 1):
            esfera(f'{quien}-oreja', L(sx * 0.212, 0.0, 0.81), 0.04 * k, P['piel'], esc=(0.6, 1, 1), tinta=T * 0.8, padre=cab)
        esfera(f'{quien}-nariz', L(0, -0.205, 0.795), 0.024 * k, _oscurece(P['piel'], 0.88), tinta=T * 0.6, padre=cab)
        s._pelo(L, k, T)
        # ojos: negros con brillo; se cierran al parpadear
        s.ojos = []
        for sx in (-1, 1):
            o = esfera(f'{quien}-ojo', L(sx * 0.075, -0.197, 0.84), 0.028 * k, '#1d1630', esc=(0.85, 0.5, 1.25), tinta=0, padre=cab)
            esfera(f'{quien}-brillo', L(sx * 0.075 + 0.01, -0.211, 0.862), 0.0085 * k, '#ffffff', tinta=0, mat=luz_mat('#ffffff', 1.0), padre=o)
            s.ojos.append(o)
            esfera(f'{quien}-moflete', L(sx * 0.125, -0.165, 0.775), 0.03 * k, '#ff8fa8', esc=(1, 0.4, 0.7), tinta=0, mat=toon('#ff8fa8', semitono=0.0), padre=cab)
        s._gafas(L, k, T)
        # cejas
        s.cejas = []
        for sx in (-1, 1):
            c = caja(f'{quien}-ceja', (0.06 * k, 0.015 * k, 0.014 * k), L(sx * 0.075, -0.196, 0.905), _oscurece(P['pelo'], 0.8) if P['pelo_tipo'] != 'calvo' else '#9a96a8', radio=0.006 * k, tinta=0, padre=cab)
            s.cejas.append(c)
        if P.get('bigote'):
            esfera(f'{quien}-bigote', L(0, -0.205, 0.765), 0.05 * k, P['pelo'], esc=(1.3, 0.45, 0.45), tinta=T * 0.6, padre=cab)
        # bocas (se enseña una cada vez)
        s.bocas = {}
        bz = L(0, -0.198, 0.735)
        s.bocas['sonrisa'] = toro(f'{quien}-boca-sonrisa', bz, 0.045 * k, 0.009 * k, '#3a1420', rot=(math.radians(90), 0, 0), arco=0.0, padre=cab)
        s.bocas['triste'] = toro(f'{quien}-boca-triste', bz + Vector((0, 0, -0.03 * k)), 0.04 * k, 0.009 * k, '#3a1420', rot=(math.radians(-90), 0, 0), arco=0.0, padre=cab)
        s.bocas['abierta'] = esfera(f'{quien}-boca-abierta', bz + Vector((0, 0, -0.01 * k)), 0.04 * k, '#3a1420', esc=(0.8, 0.4, 1.0), tinta=0, padre=cab)
        s.bocas['o'] = esfera(f'{quien}-boca-o', bz, 0.02 * k, '#3a1420', esc=(0.9, 0.4, 1.0), tinta=0, padre=cab)
        g = esfera(f'{quien}-boca-grande', bz + Vector((0, 0, -0.012 * k)), 0.06 * k, '#3a1420', esc=(1.0, 0.4, 0.62), tinta=0, padre=cab)
        esfera(f'{quien}-lengua', bz + Vector((0, -0.006 * k, -0.03 * k)), 0.03 * k, '#ff6b81', esc=(1, 0.4, 0.5), tinta=0, padre=g)
        s.bocas['grande'] = g
        for b in s.bocas.values(): key(b, 'scale', 1, Vector((0.001,) * 3), 'CONSTANT')
        # brazos: hombro → brazo → codo → antebrazo → mano
        s.brazos = []
        for sx in (-1, 1):
            h = vacio(L(sx * 0.19, 0, 0.56), f'{quien}-hombro'); hijo(h, s.tronco)
            capsula(f'{quien}-brazo', L(sx * 0.19, 0, 0.56), L(sx * 0.19, 0, 0.43), 0.042 * k, P['ropa'], T, padre=h)
            c = vacio(L(sx * 0.19, 0, 0.43), f'{quien}-codo'); hijo(c, h)
            capsula(f'{quien}-antebrazo', L(sx * 0.19, 0, 0.43), L(sx * 0.19, 0, 0.31), 0.038 * k, P['ropa'], T, padre=c)
            esfera(f'{quien}-mano', L(sx * 0.19, 0, 0.285), 0.046 * k, P['piel'], tinta=T, padre=c)
            s.brazos.append((h, c, sx))
        s.escala = k; s.cara_actual = None
        s.sombra = sombra_suelo(x, y, 0.3 * k, 0.16 * k, padre=s.raiz)
        s.idle()

    def _pelo(s, L, k, T):
        P = s.P; t = P['pelo_tipo']; cab = s.cabeza; q = s.quien
        if t == 'rizos':
            rnd = random.Random(11)
            for i in range(44):
                a = rnd.uniform(-1.2, 1.2) * math.pi * 0.62; e = rnd.uniform(0.15, 1.0)
                px = math.sin(a) * 0.19 * (1.05 - 0.4 * e); pz = 0.88 + 0.12 * e; py = 0.02 + math.cos(a) * 0.12
                if py < -0.07 and pz < 0.95: continue
                esfera(f'{q}-rizo', L(px, py, pz), rnd.uniform(0.055, 0.075) * k, P['pelo'], tinta=T * 0.7, padre=cab)
        elif t == 'peinado':
            esfera(f'{q}-pelo', L(0, 0.02, 0.9), 0.214 * k, P['pelo'], esc=(1.04, 1.0, 0.62), tinta=T, padre=cab)
            esfera(f'{q}-tupe', L(-0.05, -0.12, 0.98), 0.08 * k, P['pelo'], esc=(1.6, 0.8, 0.6), tinta=T, padre=cab)
        elif t == 'calvo':
            for sx in (-1, 1):
                esfera(f'{q}-canas', L(sx * 0.19, 0.04, 0.83), 0.06 * k, P['pelo'], esc=(0.6, 1.0, 0.9), tinta=T * 0.7, padre=cab)
        elif t == 'gorra':
            # gorra de trabajo: copa, visera hacia delante, botón arriba y el pelo asomando por detrás
            esfera(f'{q}-pelo', L(0, 0.05, 0.86), 0.2 * k, P['pelo'], esc=(1.04, 1.0, 0.7), tinta=T, padre=cab)
            esfera(f'{q}-gorra', L(0, 0.02, 0.965), 0.214 * k, P['gorra'], esc=(1.03, 1.03, 0.56), tinta=T, padre=cab)
            caja(f'{q}-visera', (0.26 * k, 0.15 * k, 0.022 * k), L(0, -0.235, 0.93), _oscurece(P['gorra'], 0.85), radio=0.06 * k, tinta=T * 0.8, padre=cab, rot=(math.radians(10), 0, 0))
            esfera(f'{q}-boton-gorra', L(0, 0.02, 1.085), 0.022 * k, _oscurece(P['gorra'], 0.8), tinta=0, padre=cab)
        elif t == 'mono':
            esfera(f'{q}-pelo', L(0, 0.025, 0.89), 0.216 * k, P['pelo'], esc=(1.04, 1.0, 0.66), tinta=T, padre=cab)
            esfera(f'{q}-mono', L(0, 0.12, 1.06), 0.085 * k, P['pelo'], tinta=T, padre=cab)
            for sx in (-1, 1):
                esfera(f'{q}-mecha', L(sx * 0.19, -0.02, 0.8), 0.05 * k, P['pelo'], esc=(0.55, 0.9, 1.4), tinta=T * 0.7, padre=cab)

    def _gafas(s, L, k, T):
        P = s.P; g = P.get('gafas'); cab = s.cabeza; q = s.quien
        if g == 'sol':
            for sx in (-1, 1):
                caja(f'{q}-lente', (0.085 * k, 0.02 * k, 0.05 * k), L(sx * 0.075, -0.212, 0.845), '#121018', radio=0.016 * k, tinta=T * 0.6, brillo=1.0, padre=cab)
            caja(f'{q}-puente', (0.04 * k, 0.012 * k, 0.012 * k), L(0, -0.214, 0.858), '#121018', radio=0.004 * k, tinta=0, padre=cab)
        elif g == 'redondas':
            for sx in (-1, 1):
                toro(f'{q}-montura', L(sx * 0.075, -0.212, 0.842), 0.04 * k, 0.007 * k, '#2a2140', rot=(math.radians(90), 0, 0), padre=cab)
            caja(f'{q}-puente', (0.03 * k, 0.01 * k, 0.008 * k), L(0, -0.215, 0.852), '#2a2140', radio=0.003 * k, tinta=0, padre=cab)

    # ── vida ──
    def idle(s):
        """Respira, parpadea y balancea la cabeza (todo con su propia fase)."""
        rnd = random.Random(hash(s.quien) % 999)
        s.tronco.keyframe_insert('scale', frame=1, index=2)
        fc = s.tronco.animation_data.action.fcurves.find('scale', index=2); nz = fc.modifiers.new('NOISE'); nz.scale = 26; nz.strength = 0.03; nz.phase = rnd.uniform(0, 50)
        for idx, amp in ((0, 0.05), (1, 0.06)):
            s.cabeza.keyframe_insert('rotation_euler', frame=1, index=idx)
            fc = s.cabeza.animation_data.action.fcurves.find('rotation_euler', index=idx); nz = fc.modifiers.new('NOISE'); nz.scale = 45; nz.strength = amp; nz.phase = rnd.uniform(0, 50)
        s.raiz.keyframe_insert('rotation_euler', frame=1, index=2)
        fc = s.raiz.animation_data.action.fcurves.find('rotation_euler', index=2); nz = fc.modifiers.new('NOISE'); nz.scale = 70; nz.strength = 0.06; nz.phase = rnd.uniform(0, 50)
        f = int(rnd.uniform(20, 60))
        while f < 1400:
            for o in s.ojos:
                key(o, 'scale', f, Vector((1, 1, 1))); key(o, 'scale', f + 2, Vector((1, 1, 0.08))); key(o, 'scale', f + 5, Vector((1, 1, 1)))
            f += int(rnd.uniform(70, 130))

    def cara(s, f, boca, cejas):
        for n, b in s.bocas.items():
            key(b, 'scale', f, Vector((1, 1, 1)) if n == boca else Vector((0.001,) * 3), 'CONSTANT')
        ang = {'normal': (0, 0), 'arriba': (0, 0), 'preocupa': (-18, 18), 'enfado': (22, -22), 'duda': (0, -14)}[cejas]
        alto = {'normal': 0, 'arriba': 0.025, 'preocupa': 0.012, 'enfado': -0.012, 'duda': 0.0}[cejas]
        for c, a in zip(s.cejas, ang):
            if '_z0' not in c: c['_z0'] = c.location.z
            key(c, 'rotation_euler', f, Vector((0, math.radians(a), 0)), 'BACK', 'EASE_OUT')
            key(c, 'location', f, Vector((c.location.x, c.location.y, c['_z0'] + alto * s.escala)), 'BACK', 'EASE_OUT')

    def pose(s, f, nombre, dur=7):
        """Cambia de pose con anticipación: se agacha un poco, los brazos van con sobrepaso."""
        izq, der, boca, cejas = POSES[nombre]
        for (h, c, sx), (sub, ade, codo) in zip(s.brazos, (izq, der)):
            r_h = Vector((math.radians(ade), math.radians(sx * -sub), 0))
            r_c = Vector((0, math.radians(sx * -codo), 0))
            key(h, 'rotation_euler', f, h.rotation_euler.copy() if f > 1 else r_h, 'BACK', 'EASE_OUT')
            key(h, 'rotation_euler', f + dur, r_h, 'BACK', 'EASE_OUT')
            key(c, 'rotation_euler', f, c.rotation_euler.copy() if f > 1 else r_c, 'BACK', 'EASE_OUT')
            key(c, 'rotation_euler', f + dur, r_c, 'BACK', 'EASE_OUT')
            h.rotation_euler = r_h; c.rotation_euler = r_c
        s.cara(f + 2, boca, cejas)
        if f > 2: aplasta(s.tronco, f, k=0.06, dur=10)

    def saluda(s, f0, f1):
        """Mano que saluda (antebrazo que oscila)."""
        h, c, sx = s.brazos[1]
        for fr in range(f0 + 8, f1, 10):
            key(c, 'rotation_euler', fr, Vector((0, math.radians(sx * -15), 0)), 'SINE', 'EASE_IN_OUT')
            key(c, 'rotation_euler', fr + 5, Vector((0, math.radians(sx * -50), 0)), 'SINE', 'EASE_IN_OUT')

    def salta(s, f0, f1, alto=0.5, cada=12):
        base = s.cuerpo.location.copy()
        for fr in range(f0, f1, cada):
            key(s.cuerpo, 'location', fr, base, 'QUAD', 'EASE_OUT'); key(s.cuerpo, 'location', fr + cada // 2, base + Vector((0, 0, alto)), 'QUAD', 'EASE_IN')
        key(s.cuerpo, 'location', f1, base)

    def tiembla(s, f, dur=0.9, amp=0.08):
        base = s.cuerpo.location.copy()
        for k in range(0, int(dur * FPS), 2):
            key(s.cuerpo, 'location', f + k, base + Vector(((amp if k % 4 else -amp), 0, 0)), 'LINEAR')
        key(s.cuerpo, 'location', f + int(dur * FPS) + 1, base, 'LINEAR')

    def entra(s, f, desde='abajo'):
        if desde == 'quieto': return          # ya está en escena desde el primer fotograma (el gancho)
        base = s.raiz.location.copy()
        off = {'izq': Vector((-7, 0, 0)), 'der': Vector((7, 0, 0)), 'abajo': Vector((0, 0, -6))}.get(desde)
        if desde == 'pop':
            crece(s.raiz, f, 12, 1.0); return
        key(s.raiz, 'location', 1, base + off, 'CONSTANT'); key(s.raiz, 'location', max(2, f), base + off, 'BACK', 'EASE_OUT'); key(s.raiz, 'location', f + 14, base)

    def sale(s, f, hacia='der'):
        base = s.raiz.location.copy(); off = Vector((8 if hacia == 'der' else -8, 0, 0))
        key(s.raiz, 'location', f, base, 'BACK', 'EASE_IN'); key(s.raiz, 'location', f + 12, base + off)

    def mira(s, f, grados):
        """Gira el cuerpo hacia un lado (mira a quien habla)."""
        key(s.raiz, 'rotation_euler', f, Vector((0, 0, math.radians(grados))), 'BACK', 'EASE_OUT')


def muneco(quien, poses, x, y=0.6, alto=4.3, entra='abajo', f_entra=None):
    """Crea el muñeco y le pone las poses [(frame, pose), ...]."""
    m = Muneco(quien, x, y, alto)
    for k, (fr, p) in enumerate(poses):
        m.pose(fr if k else 1, p, dur=7 if k else 1)
        if k == 0: m.cara(1, POSES[p][2], POSES[p][3])
    m.entra(f_entra if f_entra is not None else poses[0][0], entra)
    return m


# ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
# DECORADOS modelados (sin fondos pintados): oficina de noche, Hacienda, azotea con lluvia, rayos, salón
# ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
def plana(o):
    """Sombreado plano: en cajas grandes el suave interpola las normales de las esquinas y la sombra sale en diagonal."""
    for p in o.data.polygons: p.use_smooth = False
    return o

def suelo(X, color='#3a2550', patron=None, ancho=34, fondo=14):
    if patron:
        o = caja(f'suelo{X}', (ancho, fondo, 0.4), (X, 2.5, SUELO - 0.2), None, radio=0, tinta=0, mat=toon_patron(color, patron[0], patron[1], patron[2] if len(patron) > 2 else 1.2, 'suelo'))
    else:
        o = caja(f'suelo{X}', (ancho, fondo, 0.4), (X, 2.5, SUELO - 0.2), color, radio=0, tinta=0)
    plana(o)

def cielo(X, color='#1c1640', y=9.5, alto=34, ancho=40):
    bpy.ops.mesh.primitive_plane_add(size=1, location=(X, y, 4), rotation=(math.radians(90), 0, 0))
    o = bpy.context.object; o.scale = (ancho, alto, 1); o.data.materials.append(luz_mat(color, 1.0)); return o

def estrellas(X, n=40, semilla=4, zona=((-10, 10), (6, 14)), y=9.3):
    rnd = random.Random(semilla)
    for i in range(n):
        o = esfera('estrella', (X + rnd.uniform(*zona[0]), y, rnd.uniform(*zona[1])), rnd.uniform(0.03, 0.08), '#fff7d6', tinta=0, mat=luz_mat('#fff7d6', 1.0), seg=8)
        f = int(rnd.uniform(1, 60)); per = int(rnd.uniform(40, 90))
        while f < 1300:
            key(o, 'scale', f, Vector((1, 1, 1)), 'SINE'); key(o, 'scale', f + per // 2, Vector((0.4, 0.4, 0.4)), 'SINE'); f += per

def edificios(X, y=7.5, n=9, semilla=2, color='#3c2c6e', alto=(3, 9), ancho=(1.4, 2.8), luces='#ffd36e', base=SUELO + 1.0):
    """Siluetas de edificios con ventanas encendidas (luz cálida plana)."""
    rnd = random.Random(semilla); x = X - 11
    win = luz_mat(luces, 1.0)
    while x < X + 11:
        w = rnd.uniform(*ancho); h = rnd.uniform(*alto)
        caja('edificio', (w, 1.2, h), (x + w / 2, y + rnd.uniform(-0.3, 0.6), base + h / 2), color, radio=0.05, tinta=0.04)
        for fx in range(int(w / 0.5)):
            for fz in range(int(h / 0.7)):
                if rnd.random() < 0.38:
                    bpy.ops.mesh.primitive_plane_add(size=1, location=(x + 0.32 + fx * 0.5, y - 0.62, base + 0.45 + fz * 0.7), rotation=(math.radians(90), 0, 0))
                    o = bpy.context.object; o.scale = (0.24, 0.32, 1); o.data.materials.append(win)
        x += w + rnd.uniform(0.1, 0.5)

def luna(X, loc=(4.5, 9.0, 8.5), r=1.1):
    esfera('luna', (X + loc[0], loc[1], loc[2]), r, '#fff0c2', tinta=0, mat=luz_mat('#fff0c2', 1.0))
    esfera('halo', (X + loc[0], loc[1] + 0.2, loc[2]), r * 1.7, '#fff0c2', tinta=0, mat=luz_mat('#6a5aa8', 1.0, alpha=0.35))

def planta(loc, alto=1.2, maceta='#ff7a59', hoja='#2fcb7a', semilla=1):
    x, y, z = loc; rnd = random.Random(semilla)
    cilindro('maceta', (x, y, z + 0.22), 0.26, 0.44, maceta, tinta=0.03, bisel=0.03)
    sombra_suelo(x, y, 0.4, 0.25, z=z)
    for i in range(7):
        a = i / 7 * 2 * math.pi
        o = esfera('hoja', (x + math.cos(a) * 0.2, y + math.sin(a) * 0.15, z + 0.55 + alto * rnd.uniform(0.3, 0.8)), rnd.uniform(0.2, 0.3), hoja if i % 2 else _oscurece(hoja, 0.85), esc=(0.7, 0.7, 1.2), tinta=0.03)
        o.rotation_euler = (rnd.uniform(-0.3, 0.3), rnd.uniform(-0.3, 0.3), 0)

def lampara(loc, color='#ffd23f'):
    x, y, z = loc
    cilindro('pie-lampara', (x, y, z + 0.04), 0.22, 0.08, '#25214a', tinta=0.02)
    cilindro('brazo-lampara', (x, y, z + 0.55), 0.03, 1.0, '#25214a', tinta=0.02)
    cono('pantalla-lampara', (x, y, z + 1.15), 0.42, 0.16, 0.42, color, tinta=0.03)
    esfera('bombilla', (x, y, z + 0.98), 0.12, '#fff3c4', tinta=0, mat=luz_mat('#fff3c4', 1.0))
    bpy.ops.mesh.primitive_circle_add(vertices=40, radius=1.3, fill_type='NGON', location=(x, y, z + 0.005))
    o = bpy.context.object; o.data.materials.append(luz_mat('#ffd36e', 1.0, alpha=0.32))

def mesa(loc, ancho=4.2, color='#f4a259', pata='#25214a'):
    x, y, z = loc
    caja('tablero', (ancho, 1.6, 0.16), (x, y, z), color, radio=0.06, tinta=0.03)
    sombra_suelo(x, y, ancho * 0.55, 0.9)
    for sx in (-1, 1):
        for sy in (-1, 1):
            cilindro('pata', (x + sx * (ancho / 2 - 0.25), y + sy * 0.6, (z + SUELO) / 2), 0.06, z - SUELO, pata, tinta=0.02)

def portatil(loc, pantalla='#5cc8ff'):
    x, y, z = loc
    caja('teclado', (1.1, 0.75, 0.05), (x, y, z), '#c9c6d6', radio=0.02, tinta=0.02)
    o = caja('tapa', (1.1, 0.05, 0.72), (x, y + 0.38, z + 0.36), '#c9c6d6', radio=0.02, tinta=0.02, rot=(math.radians(-12), 0, 0))
    bpy.ops.mesh.primitive_plane_add(size=1, location=(x, y + 0.35, z + 0.37), rotation=(math.radians(78), 0, 0))
    s = bpy.context.object; s.scale = (0.98, 0.62, 1); s.data.materials.append(luz_mat(pantalla, 1.0))

def taza(loc, color='#ff5a5f'):
    x, y, z = loc
    cilindro('taza', (x, y, z + 0.16), 0.13, 0.32, color, tinta=0.02)
    toro('asa', (x + 0.15, y, z + 0.17), 0.08, 0.025, color, tinta=0.0, rot=(math.radians(90), 0, 0))

def estanteria(loc, ancho=3.6, colores=('#ff7eb3', '#5cc8ff', '#ffd234', '#5edfb0', '#b9a0ff', '#ff9c6b')):
    x, y, z = loc
    caja('balda', (ancho, 0.5, 0.1), (x, y, z), '#f4a259', radio=0.02, tinta=0.03)
    rnd = random.Random(int(x * 7) % 97); px = x - ancho / 2 + 0.2
    while px < x + ancho / 2 - 0.3:
        h = rnd.uniform(0.5, 0.75); w = rnd.uniform(0.14, 0.24)
        caja('carpeta', (w, 0.4, h), (px + w / 2, y, z + 0.05 + h / 2), rnd.choice(colores), radio=0.015, tinta=0.02, rot=(0, rnd.uniform(-0.12, 0.12) if rnd.random() < 0.2 else 0, 0))
        px += w + 0.02

def zigzag(loc, largo=1.6, alto=0.25, grosor=0.09, color='#5cc8ff', rot=(math.radians(90), 0, 0), n=6):
    """Zigzag Memphis (tubo quebrado)."""
    x, y, z = loc
    cu = bpy.data.curves.new('zz', 'CURVE'); cu.dimensions = '3D'; sp = cu.splines.new('POLY'); sp.points.add(n)
    for i in range(n + 1):
        sp.points[i].co = (-largo / 2 + i * largo / n, 0, alto if i % 2 else -alto, 1)
    cu.bevel_depth = grosor; cu.bevel_resolution = 2
    o = bpy.data.objects.new('zigzag', cu); bpy.context.collection.objects.link(o); o.location = loc; o.rotation_euler = rot
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.convert(target='MESH'); o = bpy.context.object
    o.data.materials.append(toon(color)); contorno(o, 0.025)
    return o

def triangulo(loc, tam=0.6, color='#ff7eb3', rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cone_add(vertices=3, radius1=tam, radius2=0, depth=0.18, location=loc, rotation=rot)
    o = _nuevo('triangulo', color, 0.025, suave=False); return o

def ventana(loc, ancho=5.0, alto=4.4, marco='#f6f1e7', cielo_c='#2a1f5c'):
    """Ventana grande con marco y travesaños; detrás se ve lo que haya (cielo, ciudad)."""
    x, y, z = loc; g = 0.22
    for dz in (-alto / 2, alto / 2):
        caja('marco', (ancho + g, 0.3, g), (x, y, z + dz), marco, radio=0.03, tinta=0.03)
    for dx in (-ancho / 2, 0, ancho / 2):
        caja('marco', (g if dx else g * 0.6, 0.3, alto), (x + dx, y, z), marco, radio=0.03, tinta=0.03)
    caja('marco', (ancho, 0.26, g * 0.6), (x, y, z), marco, radio=0.02, tinta=0.03)

def pared(X, color, y=5.2, hueco=None, patron=None, alto=14):
    """Pared del fondo. hueco=(cx, cz, ancho, alto) deja la ventana abierta (cuatro paños)."""
    mat = toon_patron(color, patron[0], patron[1], patron[2] if len(patron) > 2 else 2.0, 'pared') if patron else None
    if not hueco:
        plana(caja('pared', (34, 0.4, alto), (X, y, SUELO + alto / 2), color, radio=0, tinta=0, mat=mat)); return
    cx, cz, w, h = hueco; zt = SUELO + alto; zb = SUELO
    for (xx, zz, ww, hh) in (
        (X - 17 + (cx - w / 2 + 17) / 2, (zb + zt) / 2, (cx - w / 2 + 17), alto),
        (X + 17 - (17 - cx - w / 2) / 2, (zb + zt) / 2, (17 - cx - w / 2), alto),
        (X + cx, (cz + h / 2 + zt) / 2, w, zt - (cz + h / 2)),
        (X + cx, (zb + cz - h / 2) / 2, w, (cz - h / 2) - zb)):
        plana(caja('pared', (ww, 0.4, hh), (xx, y, zz), color, radio=0, tinta=0, mat=mat))

def nube(loc, tam=1.0, color='#7d7aa8'):
    raiz = vacio(loc, 'nube'); x, y, z = loc
    for (dx, dz, r) in ((0, 0, 0.55), (-0.55, -0.12, 0.42), (0.55, -0.1, 0.45), (-0.25, 0.3, 0.4), (0.3, 0.28, 0.42), (0.95, -0.2, 0.3), (-0.95, -0.22, 0.3)):
        esfera('nube', (x + dx * tam, y, z + dz * tam), r * tam, color, esc=(1, 0.7, 0.85), tinta=0.03, padre=raiz)
    return raiz

def rayo_3d(loc, tam=1.0, color='#ffd23f'):
    """Rayo de tormenta: un zigzag plano con grosor, de luz amarilla."""
    import bmesh
    pts = [(0.0, 0.9), (0.3, 0.9), (0.06, 0.15), (0.4, 0.15), (-0.25, -0.9), (-0.02, 0.05), (-0.35, 0.05)]
    me = bpy.data.meshes.new('rayo'); bm = bmesh.new()
    vs = [bm.verts.new((px * tam, 0, pz * tam)) for px, pz in pts]; bm.faces.new(vs)
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new('rayo', me); bpy.context.collection.objects.link(o); o.location = loc
    sol = o.modifiers.new('grosor', 'SOLIDIFY'); sol.thickness = 0.12 * tam
    o.data.materials.append(luz_mat(color, 1.0)); return o

def sol_rayos(X, f0, f1, c1='#ffb347', c2='#ffd36e', n=18, y=8.0, z=2.0):
    """Fondo de rayos alternos (dos colores planos) que gira despacio."""
    import bmesh
    piv = vacio((X, y, z), 'sol-rayos')
    for k in range(n):
        a = k * 2 * math.pi / n; b = a + 2 * math.pi / n; R = 30
        me = bpy.data.meshes.new('rayo'); bm = bmesh.new()
        v = [bm.verts.new((0, 0, 0)), bm.verts.new((R * math.cos(a), 0, R * math.sin(a))), bm.verts.new((R * math.cos(b), 0, R * math.sin(b)))]
        bm.faces.new(v); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new('rayo', me); bpy.context.collection.objects.link(o)
        o.location = piv.location; hijo(o, piv); o.data.materials.append(luz_mat(c1 if k % 2 else c2, 1.0))
    key(piv, 'rotation_euler', f0, Vector((0, 0, 0)), 'LINEAR'); key(piv, 'rotation_euler', f1, Vector((0, math.radians(30), 0)), 'LINEAR')
    return piv

def memphis_flotantes(X, f0, f1, semilla=6, zona=((-6, 6), (2, 5), (-1.5, 7.5)), n=10):
    """Formas Memphis que flotan y giran (zigzag, triángulo, aro, bolas)."""
    rnd = random.Random(semilla); cols = ['#ff7eb3', '#5cc8ff', '#ffd234', '#5edfb0', '#b9a0ff', '#ff5a5f']
    for i in range(n):
        loc = (X + rnd.uniform(*zona[0]), rnd.uniform(*zona[1]), rnd.uniform(*zona[2])); c = rnd.choice(cols); t = i % 4
        if t == 0: o = zigzag(loc, largo=rnd.uniform(0.9, 1.4), color=c)
        elif t == 1: o = triangulo(loc, rnd.uniform(0.3, 0.5), c, rot=(math.radians(90), rnd.uniform(0, 3), 0))
        elif t == 2: o = toro('aro', loc, rnd.uniform(0.25, 0.4), 0.08, c, tinta=0.025, rot=(math.radians(90), 0, 0))
        else: o = esfera('bola', loc, rnd.uniform(0.15, 0.28), c, tinta=0.025)
        crece(o, f0 + int(rnd.uniform(0, 12)), 14, 1.0)
        flota(o, 0.15, 60 + rnd.uniform(0, 40)); gira_lento(o, rnd.uniform(-0.04, 0.04), 1)


def set_oficina(X, pared_c='#4b2f7a', pared_p=('#5a3a8f', 'lunares', 2.2), suelo_c='#2e1f4a', luz_mesa='#ffd23f', ciudad=True):
    """Despacho de noche: ventana grande con ciudad y luna, mesa con portátil y lámpara, estantería y planta."""
    suelo(X, suelo_c, ('#36265a', 'rayas', 1.0))
    pared(X, pared_c, hueco=(0, 3.4, 7.4, 5.4), patron=pared_p)
    ventana((X, 5.2, 3.4), 7.4, 5.4)
    cielo(X, '#20184a', y=11.5)
    if ciudad: edificios(X, y=9.5, n=9, semilla=int(X) % 7 + 1, base=SUELO + 0.5); estrellas(X, 30, int(X) % 5 + 2, y=11.2); luna(X, (3.2, 11.0, 6.6), 0.9)
    mesa((X + 5.2, 2.8, SUELO + 1.6), 3.4, '#f4a259')
    portatil((X + 5.0, 2.8, SUELO + 1.72)); taza((X + 6.3, 2.5, SUELO + 1.68))
    lampara((X - 5.6, 3.0, SUELO + 0.01), luz_mesa)
    planta((X - 7.6, 3.4, SUELO), 1.3)
    estanteria((X + 5.6, 4.8, SUELO + 3.6), 3.2)
    estanteria((X - 5.4, 4.8, SUELO + 4.4), 2.8)
    zigzag((X - 5.4, 4.95, SUELO + 6.2), 1.6, color='#ffd234'); triangulo((X + 6.8, 4.95, SUELO + 6.4), 0.45, '#5edfb0', rot=(math.radians(90), 0, 0.4))

def set_hacienda(X):
    """Fachada de Hacienda de noche: escalinata, columnas, frontón con el nombre, farolas."""
    suelo(X, '#3b3070', ('#463a82', 'cuadros', 0.6))
    cielo(X, '#1a1446', y=12); estrellas(X, 40, 3, y=11.8, zona=((-12, 12), (5, 14))); luna(X, (-5.0, 11.5, 9.0), 1.0)
    edificios(X, y=10.5, color='#2f2463', semilla=5, alto=(4, 10), base=SUELO + 0.5)
    y0 = 5.0
    for k in range(3):
        caja('escalon', (11 - k * 0.8, 1.2 - k * 0.15, 0.32), (X, y0 - 0.9 + k * 0.32, SUELO + 0.16 + k * 0.32), '#d9d4f0', radio=0.03, tinta=0.03)
    caja('basamento', (10, 1.4, 0.5), (X, y0, SUELO + 1.1), '#cfc8ee', radio=0.03, tinta=0.03)
    for i in range(6):
        cx = X - 4.0 + i * 1.6
        cilindro('columna', (cx, y0 - 0.2, SUELO + 3.3), 0.34, 4.0, '#efeaff', tinta=0.035, verts=24)
        caja('capitel', (0.95, 0.95, 0.24), (cx, y0 - 0.2, SUELO + 5.4), '#e3dcff', radio=0.03, tinta=0.03)
        caja('basa', (0.9, 0.9, 0.2), (cx, y0 - 0.2, SUELO + 1.42), '#e3dcff', radio=0.03, tinta=0.03)
    caja('muro', (9.6, 0.5, 4.2), (X, y0 + 0.4, SUELO + 3.4), '#9a8fd0', radio=0, tinta=0.03)
    caja('puerta', (1.9, 0.2, 3.0), (X, y0 + 0.12, SUELO + 2.85), '#2a1f5c', radio=0.04, tinta=0.03)
    caja('luz-puerta', (1.6, 0.05, 2.7), (X, y0 + 0.0, SUELO + 2.8), None, radio=0.0, tinta=0, mat=luz_mat('#ffd36e', 1.0))
    caja('arquitrabe', (10.2, 1.3, 0.9), (X, y0 - 0.1, SUELO + 6.0), '#efeaff', radio=0.03, tinta=0.035)
    import bmesh
    me = bpy.data.meshes.new('fronton'); bm = bmesh.new()
    a = [bm.verts.new((X - 5.3, y0 - 0.7, SUELO + 6.45)), bm.verts.new((X + 5.3, y0 - 0.7, SUELO + 6.45)), bm.verts.new((X, y0 - 0.7, SUELO + 8.1))]
    f = bm.faces.new(a); r = bmesh.ops.extrude_face_region(bm, geom=[f])
    for v in [g for g in r['geom'] if isinstance(g, bmesh.types.BMVert)]: v.co.y += 1.3
    bm.to_mesh(me); bm.free(); o = bpy.data.objects.new('fronton', me); bpy.context.collection.objects.link(o)
    o.data.materials.append(toon('#efeaff')); contorno(o, 0.035)
    t = texto3d('HACIENDA', (X, y0 - 0.8, SUELO + 6.0), 0.62, '#2a1f5c', ext=0.06, tinta=0)
    for sx in (-1, 1):
        cilindro('farola', (X + sx * 6.8, 2.0, SUELO + 2.0), 0.08, 4.0, '#25214a', tinta=0.02)
        esfera('globo', (X + sx * 6.8, 2.0, SUELO + 4.15), 0.32, '#fff3c4', tinta=0.02, mat=luz_mat('#fff3c4', 1.0))
        bpy.ops.mesh.primitive_circle_add(vertices=40, radius=1.6, fill_type='NGON', location=(X + sx * 6.8, 2.0, SUELO + 0.01))
        bpy.context.object.data.materials.append(luz_mat('#ffd36e', 1.0, alpha=0.28))
        planta((X + sx * 5.6, 3.4, SUELO), 1.0, maceta='#ffd234', semilla=3 + sx)

def set_azotea(X):
    """Azotea de noche con tormenta: pretil, depósito, antena y ciudad bajo la lluvia."""
    suelo(X, '#3b3a5e', ('#454468', 'cuadros', 0.8))
    cielo(X, '#2a2a52', y=12)
    edificios(X, y=10.5, color='#36345f', luces='#ffd36e', semilla=8, alto=(5, 12), base=SUELO - 2)
    for i in range(7):
        caja('pretil', (2.6, 0.5, 1.1), (X - 7.8 + i * 2.6, 4.2, SUELO + 0.55), '#8d89b8', radio=0.04, tinta=0.03)
    dep = (X + 6.2, 5.6)
    for sx in (-1, 1):
        for sy in (-1, 1):
            cilindro('pata-deposito', (dep[0] + sx * 0.7, dep[1] + sy * 0.7, SUELO + 1.1), 0.07, 2.2, '#25214a', tinta=0.02)
    cilindro('deposito', (dep[0], dep[1], SUELO + 3.2), 1.15, 2.2, '#c9744f', tinta=0.035)
    cono('techo-deposito', (dep[0], dep[1], SUELO + 4.75), 1.3, 0.05, 0.9, '#8f4f3a', tinta=0.035)
    cilindro('antena', (X - 6.0, 5.0, SUELO + 3.0), 0.05, 6.0, '#25214a', tinta=0.02)
    for k in range(3): cilindro('antena-t', (X - 6.0, 5.0, SUELO + 4.6 + k * 0.6), 0.03, 1.6 - k * 0.35, '#25214a', tinta=0.015, rot=(0, math.radians(90), 0))
    esfera('luz-antena', (X - 6.0, 5.0, SUELO + 6.1), 0.12, '#ff5a5f', tinta=0, mat=luz_mat('#ff5a5f', 1.0))
    for (dx, dy, r) in ((-2.5, 0.5, 1.0), (2.8, -0.5, 0.8), (0.4, 2.2, 1.2)):
        bpy.ops.mesh.primitive_circle_add(vertices=32, radius=r, fill_type='NGON', location=(X + dx, dy, SUELO + 0.01))
        o = bpy.context.object; o.scale = (1.4, 0.7, 1); o.data.materials.append(luz_mat('#6e6aa6', 1.0))

def set_rayos(X, f0, f1):
    """Escenario de revelación: rayos alternos, tarima redonda con rayas y formas Memphis flotando."""
    sol_rayos(X, f0, f1, '#ff9e4a', '#ffc94a', y=9.0)
    caja('suelo', (40, 14, 0.4), (X, 2.5, SUELO - 0.2), '#ff8a3d', radio=0, tinta=0)
    cilindro('tarima', (X, 0.9, SUELO + 0.2), 4.6, 0.4, '#fff1d6', tinta=0.04, verts=64)
    cilindro('tarima-borde', (X, 0.9, SUELO + 0.02), 4.75, 0.06, '#ff5a93', tinta=0.0, verts=64)
    memphis_flotantes(X, f0, f1)

def set_salon(X):
    """Salón al atardecer: ventana con sol poniente, sofá, alfombra, lámpara de pie y cuadros."""
    suelo(X, '#c86a4f', ('#d37a5c', 'rayas', 1.2))
    pared(X, '#ffb38a', hueco=(-3.6, 3.6, 5.0, 4.6), patron=('#ffc19c', 'lunares', 2.4))
    ventana((X - 3.6, 5.2, 3.6), 5.0, 4.6, marco='#fff6ea')
    cielo(X, '#ff9e7a', y=11)
    esfera('sol-poniente', (X - 3.4, 10.8, 2.6), 1.6, '#fff0b0', tinta=0, mat=luz_mat('#fff0b0', 1.0))
    edificios(X, y=10.2, color='#d0607a', luces='#ffe7a0', semilla=9, alto=(2, 6), base=SUELO)
    sx = X + 3.4; sy = 3.6
    caja('sofa-base', (4.6, 1.6, 0.8), (sx, sy, SUELO + 0.6), '#2fb5a8', radio=0.18, tinta=0.04)
    sombra_suelo(sx, sy, 2.6, 1.0)
    caja('sofa-respaldo', (4.6, 0.55, 1.5), (sx, sy + 0.75, SUELO + 1.3), '#2aa397', radio=0.2, tinta=0.04)
    for d in (-1, 1): caja('sofa-brazo', (0.55, 1.6, 1.1), (sx + d * 2.3, sy, SUELO + 0.9), '#2aa397', radio=0.2, tinta=0.04)
    for d in (-1, 1): caja('cojin', (1.0, 0.35, 0.8), (sx + d * 1.1, sy + 0.4, SUELO + 1.35), '#ffd234' if d < 0 else '#ff7eb3', radio=0.15, tinta=0.03, rot=(math.radians(-12), 0, math.radians(d * 8)))
    bpy.ops.mesh.primitive_circle_add(vertices=48, radius=3.0, fill_type='NGON', location=(X, 1.4, SUELO + 0.01))
    o = bpy.context.object; o.scale = (1.5, 0.75, 1); o.data.materials.append(toon_patron('#ffd234', '#ff7eb3', 'rayas', 1.6, 'alfombra'))
    lampara((X + 7.0, 3.6, SUELO), '#ff7eb3')
    for i, c in enumerate(('#5cc8ff', '#ffd234')):
        caja('cuadro', (1.3, 0.12, 1.0), (X + 2.4 + i * 1.9, 5.0, SUELO + 4.8 + i * 0.3), '#25214a', radio=0.02, tinta=0.02)
        caja('lamina', (1.05, 0.05, 0.75), (X + 2.4 + i * 1.9, 4.93, SUELO + 4.8 + i * 0.3), c, radio=0.0, tinta=0)
    planta((X - 7.4, 3.6, SUELO), 1.5, maceta='#5cc8ff', semilla=7)


# ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
# OBJETOS: papel, sello, monedas, billetes, calendario, sobre, móvil
# ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
def papel(ruta, loc, alto, f_en, giro=0.0, nombre='papel', entra='pop'):
    """Hoja de papel con grosor (caja fina) con lo impreso por delante. Entra creciendo y flota."""
    im = imagen(ruta); asp = im.size[0] / im.size[1]; ancho = alto * asp
    raiz = vacio(loc, nombre)
    caja(nombre + '-hoja', (ancho * 0.96, 0.04, alto * 0.96), loc, '#fffdf7', radio=0.02, tinta=0.03, padre=raiz)
    plano_img(ruta, (loc[0], loc[1] - 0.025, loc[2]), alto=alto, nombre=nombre + '-cara', padre=raiz)
    raiz.rotation_euler = (0, math.radians(giro), 0)
    if entra == 'pop': crece(raiz, f_en, 12, 1.0)
    elif entra == 'cae':
        key(raiz, 'location', 1, Vector(loc) + Vector((0, 0, 12)), 'CONSTANT'); key(raiz, 'location', f_en, Vector(loc) + Vector((0, 0, 12)), 'BOUNCE', 'EASE_OUT'); key(raiz, 'location', f_en + 18, Vector(loc))
        oculto_hasta(raiz, f_en)
    if entra == 'pop': flota(raiz, 0.06, 60)
    return sin_sombra(raiz)

def sello_goma(loc, f, marca_ruta, papel_raiz, color='#ff4d5e'):
    """Sello de goma 3D que baja, golpea y deja la marca impresa en el papel."""
    x, y, z = loc
    s = vacio((x, y - 0.6, z + 3.0), 'sello')
    cilindro('mango', (x, y - 0.6, z + 3.55), 0.18, 0.7, '#7a3b2e', tinta=0.03, padre=s)
    esfera('pomo', (x, y - 0.6, z + 4.0), 0.24, '#7a3b2e', tinta=0.03, padre=s)
    caja('base-sello', (1.3, 0.5, 0.25), (x, y - 0.6, z + 3.12), color, radio=0.05, tinta=0.03, padre=s)
    key(s, 'location', 1, Vector((x, y - 0.6, z + 9)), 'CONSTANT'); key(s, 'location', f - 8, Vector((x, y - 0.6, z + 9)), 'QUAD', 'EASE_IN')
    key(s, 'location', f - 3, Vector((x, y - 0.6, z + 3.6)), 'SINE', 'EASE_OUT')
    key(s, 'location', f, Vector((x, y - 0.6, z + 0.1)), 'BACK', 'EASE_OUT'); key(s, 'location', f + 8, Vector((x, y - 0.6, z + 3.4)), 'QUAD', 'EASE_IN')
    key(s, 'location', f + 16, Vector((x, y - 0.6, z + 10)))
    s.rotation_euler = (math.radians(-80), 0, 0)
    m = plano_img(marca_ruta, (x, y - 0.06, z), alto=0.55, nombre='marca')
    m.rotation_euler[1] = math.radians(-12); hijo(m, papel_raiz)
    key(m, 'scale', 1, Vector((0.001,) * 3), 'CONSTANT'); key(m, 'scale', f, Vector((1.25,) * 3), 'BACK', 'EASE_OUT'); key(m, 'scale', f + 6, Vector((1, 1, 1)))
    return s

_oro = None
def moneda(loc, r=0.32):
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=r, depth=r * 0.24, location=loc)
    o = bpy.context.object; o.name = 'moneda'
    bv = o.modifiers.new('b', 'BEVEL'); bv.width = r * 0.08; bv.segments = 2
    o.data.materials.append(toon('#ffc93c', brillo=1.0, semitono=0.0)); o.data.materials.append(toon('#e0a020', semitono=0.0))
    for p in o.data.polygons:
        if abs(p.normal.z) < 0.5: p.material_index = 1
    bpy.ops.object.shade_smooth(); contorno(o, r * 0.07); o.visible_shadow = False; return o

def lluvia_monedas(X, f0, n=30, zona=(-2.6, 2.6), y=(-2.0, 0.6), semilla=3, r=0.3):
    rnd = random.Random(semilla); g = 22.0
    for i in range(n):
        o = moneda((0, 0, 0), r * rnd.uniform(0.85, 1.15))
        x = X + rnd.uniform(*zona); yy = rnd.uniform(*y); z = rnd.uniform(6, 11); t0 = f0 + i * rnd.uniform(0.6, 1.6)
        rx, ry, rz = (rnd.uniform(-1, 1) * 9 for _ in range(3)); v = 0.0; fr = int(t0)
        key(o, 'scale', 1, Vector((0.001,) * 3), 'CONSTANT'); key(o, 'scale', fr, Vector((1, 1, 1)), 'CONSTANT')
        rot = Vector((rnd.uniform(0, 6), rnd.uniform(0, 6), 0)); dt = 1 / FPS
        for k in range(0, 75, 2):
            for _ in range(2):
                v -= g * dt; z += v * dt
                if z < SUELO + 0.05 and v < 0: z = SUELO + 0.05; v = -v * 0.38
            rot += Vector((rx, ry, rz)) * dt * 2 * (1 if z > SUELO + 0.1 else 0.15)
            key(o, 'location', fr + k, Vector((x, yy, z)), 'LINEAR'); key(o, 'rotation_euler', fr + k, rot.copy(), 'LINEAR')

def billete(loc):
    raiz = vacio(loc, 'billete')
    caja('billete-papel', (0.95, 0.03, 0.5), loc, '#5edfa0', radio=0.03, tinta=0.02, padre=raiz)
    cilindro('billete-sello', (loc[0], loc[1] - 0.02, loc[2]), 0.14, 0.02, '#2f9b6a', tinta=0, rot=(math.radians(90), 0, 0), padre=raiz)
    return raiz

def billetes(desde, hacia, f0, n=12, semilla=5, cada=2, dur=0.8, arco=2.5):
    rnd = random.Random(semilla)
    for i in range(n):
        o = billete(desde); fr = f0 + i * cada
        a = Vector(desde) + Vector((rnd.uniform(-.6, .6), rnd.uniform(-.3, .3), rnd.uniform(-.3, .3)))
        b = Vector(hacia) + Vector((rnd.uniform(-.4, .4), rnd.uniform(-.3, .3), rnd.uniform(-.3, .3)))
        key(o, 'scale', 1, Vector((0.001,) * 3), 'CONSTANT'); key(o, 'scale', fr, Vector((1, 1, 1)), 'CONSTANT')
        nf = int(dur * FPS)
        for k in range(0, nf + 1, 2):
            q = k / nf; e = q * q * (3 - 2 * q)
            key(o, 'location', fr + k, a.lerp(b, e) + Vector((0, 0, math.sin(q * math.pi) * arco * rnd.uniform(.7, 1.2))), 'LINEAR')
            key(o, 'rotation_euler', fr + k, Vector((q * rnd.uniform(-4, 4), q * rnd.uniform(-6, 6), q * rnd.uniform(-3, 3))), 'LINEAR')
        key(o, 'scale', fr + nf, Vector((1, 1, 1)), 'LINEAR'); key(o, 'scale', fr + nf + 4, Vector((0.001,) * 3), 'CONSTANT')

def calendario(loc, ruta, f_en):
    x, y, z = loc; raiz = vacio(loc, 'calendario')
    caja('cal-base', (1.9, 0.5, 0.12), (x, y + 0.3, z - 1.05), '#25214a', radio=0.03, tinta=0.02, padre=raiz)
    caja('cal-soporte', (1.9, 0.1, 2.0), (x, y + 0.45, z), '#4b2f7a', radio=0.04, tinta=0.03, padre=raiz)
    papel(ruta, (x, y, z), 1.9, f_en, nombre='hoja-cal', entra='pop')
    for i in range(5): toro('anilla', (x - 0.7 + i * 0.35, y - 0.02, z + 0.98), 0.07, 0.018, '#c9c6d6', rot=(0, math.radians(90), 0), padre=raiz)
    crece(raiz, f_en, 12, 1.0); return raiz

def sobre(loc, f_en, color='#fff1d6'):
    """Sobre (burofax) modelado: cuerpo, solapa y sello rojo."""
    x, y, z = loc; raiz = vacio(loc, 'sobre')
    caja('sobre-cuerpo', (1.6, 0.06, 1.0), loc, color, radio=0.03, tinta=0.03, padre=raiz)
    hijo(triangulo((x, y - 0.04, z + 0.18), 0.82, '#f4e2bd', rot=(math.radians(90), 0, math.radians(180))), raiz)
    esfera('lacre', (x, y - 0.09, z - 0.05), 0.16, '#e0364f', esc=(1, 0.4, 1), tinta=0.02, padre=raiz)
    hijo(texto3d('BUROFAX', (x, y - 0.06, z - 0.34), 0.17, '#e0364f', ext=0.01, tinta=0), raiz)
    crece(raiz, f_en, 12, 1.0); flota(raiz, 0.06, 60); return raiz

def movil(loc, alto, pantallas, nombre='movil'):
    raiz = vacio(loc, nombre); ancho = alto * 0.5
    caja(nombre + '-cuerpo', (ancho, 0.24, alto), loc, '#1c1830', radio=0.22, tinta=0.04, brillo=1.0, padre=raiz)
    sh = alto * 0.93
    for k, (fr, ruta) in enumerate(pantallas):
        t = plano_img(ruta, (loc[0], loc[1] - 0.125 - k * 0.0005, loc[2]), alto=sh, nombre=f'{nombre}-pantalla{k}', luz=1.0); hijo(t, raiz)
        key(t, 'scale', 1, Vector((0.001,) * 3), 'CONSTANT'); key(t, 'scale', fr, Vector((1, 1, 1)), 'CONSTANT')
        nxt = pantallas[k + 1][0] if k + 1 < len(pantallas) else None
        if nxt: key(t, 'scale', nxt, Vector((0.001,) * 3), 'CONSTANT')
    return raiz

def moneda_klima(loc, r=0.6):
    """Moneda de oro con la cara del icono OFICIAL de Klima (public/icon-512.png)."""
    raiz = vacio(loc, 'moneda-klima'); o = moneda(loc, r); hijo(o, raiz); o.rotation_euler = (math.radians(90), 0, 0)
    ico = os.path.join(APP, 'icon-512.png')
    import bmesh
    me = bpy.data.meshes.new('cara'); bm = bmesh.new(); N = 48; rr = r * 0.78
    vs = [bm.verts.new((rr * math.cos(2 * math.pi * k / N), 0, rr * math.sin(2 * math.pi * k / N))) for k in range(N)]
    fa = bm.faces.new(vs[::-1]); uv = bm.loops.layers.uv.new()
    for lp in fa.loops: lp[uv].uv = (0.5 + 0.5 * lp.vert.co.x / rr * 0.92, 0.5 + 0.5 * lp.vert.co.z / rr * 0.92)
    bm.to_mesh(me); bm.free(); cara = bpy.data.objects.new('cara', me); bpy.context.collection.objects.link(cara)
    cara.location = (loc[0], loc[1] - r * 0.13, loc[2]); cara.data.materials.append(toon_imagen(ico)); hijo(cara, raiz)
    return raiz

def lluvia(X, f0, f1, n=1400):
    bpy.ops.mesh.primitive_cylinder_add(vertices=4, radius=0.014, depth=0.55, location=(X, -50, -50)); gota = bpy.context.object
    gota.data.materials.append(luz_mat('#b8c4ff', 1.0, alpha=0.75))
    bpy.ops.mesh.primitive_plane_add(size=1, location=(X, 1, 10)); em = bpy.context.object; em.scale = (16, 12, 1); em.name = 'nubes'
    ps = em.modifiers.new('lluvia', 'PARTICLE_SYSTEM').particle_system.settings
    ps.count = n; ps.frame_start = max(1, f0 - 30); ps.frame_end = f1; ps.lifetime = 30; ps.emit_from = 'FACE'
    ps.normal_factor = 0; ps.object_align_factor = (0.4, 0, -16); ps.render_type = 'OBJECT'; ps.instance_object = gota
    ps.use_rotations = True; ps.rotation_mode = 'VEL'; ps.particle_size = 1.0; ps.use_rotation_instance = True
    em.show_instancer_for_render = False

def confeti(X, f0, n=420, colores=('#ff7eb3', '#ffd234', '#5edfb0', '#5cc8ff', '#ff9c6b', '#b9a0ff')):
    col = bpy.data.collections.new('confeti'); bpy.context.scene.collection.children.link(col)
    for k, c in enumerate(colores):
        bpy.ops.mesh.primitive_plane_add(size=0.18, location=(X, -60 - k, -60)); p = bpy.context.object; p.scale = (1, 0.42, 1)
        p.data.materials.append(luz_mat(c, 1.0)); bpy.context.collection.objects.unlink(p); col.objects.link(p)
    bpy.ops.mesh.primitive_plane_add(size=1, location=(X, -1, 7.5)); em = bpy.context.object; em.scale = (9, 4, 1)
    ps = em.modifiers.new('confeti', 'PARTICLE_SYSTEM').particle_system.settings
    ps.count = n; ps.frame_start = f0; ps.frame_end = f0 + 20; ps.lifetime = 120; ps.normal_factor = 0
    ps.object_align_factor = (0, 0, -3); ps.factor_random = 2.5; ps.render_type = 'COLLECTION'; ps.instance_collection = col
    ps.use_rotations = True; ps.rotation_mode = 'NONE'; ps.rotation_factor_random = 1.0; ps.angular_velocity_mode = 'RAND'; ps.angular_velocity_factor = 8
    ps.effector_weights.gravity = 0.18; ps.drag_factor = 0.4; ps.use_collection_pick_random = True
    em.show_instancer_for_render = False

def destello(loc, tam=0.3, color='#fff3b0'):
    """Destello de cuatro puntas (plano, luz plana)."""
    import bmesh
    me = bpy.data.meshes.new('destello'); bm = bmesh.new(); pts = []
    for k in range(8):
        a = k * math.pi / 4; r = tam if k % 2 == 0 else tam * 0.2
        pts.append(bm.verts.new((r * math.cos(a), 0, r * math.sin(a))))
    c = bm.verts.new((0, 0, 0))
    for k in range(8): bm.faces.new((c, pts[k], pts[(k + 1) % 8]))
    bm.to_mesh(me); bm.free(); o = bpy.data.objects.new('destello', me); bpy.context.collection.objects.link(o); o.location = loc
    o.data.materials.append(luz_mat(color, 1.0)); return o

def destellos(X, f0, f1, n=10, zona=((-2.6, 2.6), (-1.5, -0.5), (-0.5, 3.2)), semilla=9):
    rnd = random.Random(semilla)
    for i in range(n):
        o = destello((X + rnd.uniform(*zona[0]), rnd.uniform(*zona[1]), rnd.uniform(*zona[2])), rnd.uniform(0.14, 0.3))
        key(o, 'scale', 1, Vector((0.001,) * 3), 'CONSTANT'); fr = f0 + int(rnd.uniform(0, 20)); per = int(rnd.uniform(16, 30))
        while fr < f1:
            key(o, 'scale', fr, Vector((0.001,) * 3), 'SINE', 'EASE_IN_OUT'); key(o, 'scale', fr + per // 2, Vector((1, 1, 1)), 'SINE', 'EASE_IN_OUT'); fr += per
        key(o, 'scale', fr, Vector((0.001,) * 3), 'CONSTANT')

def camara(lente=30):
    cam = bpy.data.cameras.new('cam'); cam.lens = lente; cam.sensor_fit = 'AUTO'; cam.dof.use_dof = False
    cam.clip_end = 200
    o = bpy.data.objects.new('camara', cam); bpy.context.collection.objects.link(o); bpy.context.scene.camera = o
    mira = vacio((0, 0, 0), 'mira'); tr = o.constraints.new('TRACK_TO'); tr.target = mira; tr.track_axis = 'TRACK_NEGATIVE_Z'; tr.up_axis = 'UP_Y'
    return o, mira
