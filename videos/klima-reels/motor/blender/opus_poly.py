# Modelos de Poly Haven (CC0, polyhaven.com) con el acabado de dibujo de opus_lib.
#
# Un modelo escaneado o modelado con fotos se ve «de Blender» en cuanto lleva su textura fotográfica y su luz
# física. Aquí se queda la forma (que es lo bueno del modelo) y se le cambia la piel:
#   · la textura de color pasa por toonificar.py (mediana + pocos colores: manchas planas, sin grano);
#   · se pinta con el grupo «toon» de opus_lib: tres tonos con el sol fijo, sombra violeta con semitono;
#   · tinta #25214A con casco invertido alrededor del volumen;
#   · sin mapas de normales, de rugosidad ni metal: nada de reflejos.
# Se puede girar el tono (hue) o fijar un color plano por material para casar el objeto con la paleta del set.
#
#   from opus_poly import modelo
#   caja = modelo('metal_toolbox', (X + 1.2, -0.6, SUELO), alto=0.9, giro=-20)
import bpy, glob, math, os
from mathutils import Matrix, Vector
from opus_lib import _grupo_toon, contorno, sombra_suelo, toon, hexrgb, vacio, hijo, imagen

PH = os.environ.get('POLYHAVEN', '/home/user/herramientas/polyhaven/modelos')   # fuera del repo: unos 60 MB de modelos y texturas
_mats = {}
_hechos = {}

def _textura_color(mat):
    """La imagen de color (y si recorta por alfa) del material PBR importado."""
    if not mat or not mat.use_nodes: return None, False, None
    bsdf = next((n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not bsdf: return None, False, None
    img, alfa = None, False
    bc = bsdf.inputs['Base Color']
    if bc.is_linked:
        n = bc.links[0].from_node
        while n and n.type != 'TEX_IMAGE' and n.inputs and any(i.is_linked for i in n.inputs):
            n = next(i.links[0].from_node for i in n.inputs if i.is_linked)
        if n and n.type == 'TEX_IMAGE': img = n.image
    if bsdf.inputs['Alpha'].is_linked: alfa = True
    color = tuple(bc.default_value)[:3]
    return img, alfa, color

def _mat_dibujo(img, alfa, color, hue=0.5, sat=1.0, val=1.0, plano=None, semitono=1.0):
    clave = (img.name if img else None, alfa, hue, sat, val, plano, tuple(round(c, 3) for c in color or ()))
    if clave in _mats: return _mats[clave]
    m = bpy.data.materials.new('ph-' + (img.name if img else 'plano')); m.use_nodes = True; nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    gr = nt.nodes.new('ShaderNodeGroup'); gr.node_tree = _grupo_toon(); gr.inputs['Semitono'].default_value = semitono
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    tx = None
    if plano:
        gr.inputs['Color'].default_value = (*hexrgb(plano), 1)
    elif img:
        ruta = bpy.path.abspath(img.filepath)
        toonp = ruta.rsplit('.', 1)[0] + '_toon.png'
        tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = imagen(toonp if os.path.exists(toonp) else ruta); tx.interpolation = 'Closest'
        src = tx.outputs['Color']
        if hue != 0.5 or sat != 1.0 or val != 1.0:
            hs = nt.nodes.new('ShaderNodeHueSaturation'); hs.inputs['Hue'].default_value = hue
            hs.inputs['Saturation'].default_value = sat; hs.inputs['Value'].default_value = val
            nt.links.new(src, hs.inputs['Color']); src = hs.outputs['Color']
        nt.links.new(src, gr.inputs['Color'])
    else:
        c = color or (0.8, 0.8, 0.8)
        gr.inputs['Color'].default_value = (*c, 1)
    if alfa and tx is not None:
        tr = nt.nodes.new('ShaderNodeBsdfTransparent'); mx = nt.nodes.new('ShaderNodeMixShader')
        nt.links.new(tx.outputs['Alpha'], mx.inputs['Fac']); nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(gr.outputs['Shader'], mx.inputs[2])
        nt.links.new(mx.outputs[0], out.inputs['Surface'])
        try: m.surface_render_method = 'DITHERED'
        except Exception: pass
    else:
        nt.links.new(gr.outputs['Shader'], out.inputs['Surface'])
    _mats[clave] = m
    return m

def modelo(ident, loc, alto=None, ancho=None, giro=0.0, inclina=(0.0, 0.0), hue=0.5, sat=1.0, val=1.0, colores=None,
           tinta=0.022, sombra=True, nombre=None, quitar=()):
    """Importa un modelo de Poly Haven ya «dibujado». Devuelve un vacío en la base del objeto (centro abajo).
    alto/ancho: tamaño final en unidades (manda alto si se dan los dos). giro: grados alrededor de Z.
    colores: {nombre_de_material_contiene: '#hex'} para pintar piezas en un color plano de la paleta.
    quitar: trozos de nombre de objeto que no se quieren (p. ej. piezas sueltas de un kit modular)."""
    clave = (ident, alto, ancho, giro, tuple(inclina), hue, sat, val, tuple(sorted((colores or {}).items())), tinta, tuple(quitar))
    if clave in _hechos:          # ya importado con esa forma: copias enlazadas (mucho más rápido que volver a importar)
        mallas, dimk = _hechos[clave]
        raiz = vacio(loc, nombre or ident)
        for o in mallas:
            c = o.copy(); c.parent = None; c.matrix_parent_inverse.identity(); bpy.context.collection.objects.link(c)
            c.location = Vector(loc); c.rotation_euler = (0, 0, 0); c.scale = (1, 1, 1); hijo(c, raiz)
        if sombra:
            r = dimk * 0.5
            sombra_suelo(loc[0], loc[1], r * 1.15, r * 0.75, z=loc[2] + 0.004, padre=raiz)
        return raiz
    rutas = glob.glob(os.path.join(PH, ident, '*.gltf'))
    if not rutas: raise SystemExit(f'falta el modelo {ident} en {PH}')
    antes = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=rutas[0], import_shading='NORMALS')
    nuevos = [o for o in bpy.data.objects if o not in antes]
    mallas = [o for o in nuevos if o.type == 'MESH' and not any(q in o.name for q in quitar)]
    # la transformación de cada pieza pasa a sus vértices (las piezas pueden compartir malla: se copia)
    vistas = set()
    for o in mallas:
        if o.data.name in vistas or o.data.users > 1: o.data = o.data.copy()
        vistas.add(o.data.name)
        mw = o.matrix_world.copy(); o.parent = None; o.data.transform(mw); o.matrix_world = Matrix.Identity(4)
    for o in nuevos:
        if o not in mallas: bpy.data.objects.remove(o, do_unlink=True)
    # caja que lo envuelve todo → base al origen y tamaño pedido
    pts = [v.co for o in mallas for v in o.data.vertices]
    mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    dim = mx - mn
    k = alto / dim.z if alto else (ancho / max(dim.x, dim.y) if ancho else 1.0)
    T = (Matrix.Rotation(math.radians(inclina[0]), 4, 'X') @ Matrix.Rotation(math.radians(inclina[1]), 4, 'Y') @
         Matrix.Rotation(math.radians(giro), 4, 'Z') @ Matrix.Scale(k, 4) @
         Matrix.Translation(-Vector(((mn.x + mx.x) / 2, (mn.y + mx.y) / 2, mn.z))))
    raiz = vacio(loc, nombre or ident)
    for o in mallas:
        o.data.transform(T)
        for i, ms in enumerate(o.material_slots):
            img, alfa, color = _textura_color(ms.material)
            plano = None
            if colores:
                for trozo, hx in colores.items():
                    if trozo.lower() in (ms.material.name if ms.material else '').lower() or trozo.lower() in o.name.lower(): plano = hx
            o.data.materials[i] = _mat_dibujo(img, alfa, color, hue, sat, val, plano)
        for p in o.data.polygons: p.use_smooth = True
        con_alfa = any('Alpha' in [l.to_socket.name for l in (ms.material.node_tree.links if ms.material and ms.material.use_nodes else [])]
                       for ms in o.material_slots)
        if tinta and not con_alfa: contorno(o, tinta)
        o.location = Vector(loc); hijo(o, raiz)
        o['poly'] = ident
    _hechos[clave] = (mallas, max(dim.x, dim.y) * k)
    if sombra:
        r = max(dim.x, dim.y) * k * 0.5
        sombra_suelo(loc[0], loc[1], r * 1.15, r * 0.75, z=loc[2] + 0.004, padre=raiz)
    return raiz
