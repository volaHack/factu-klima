# PERSONAS CON PROPORCIONES REALES para los reels (Blender 4.2, bpy como módulo).
#
# Lee los datos libres de MakeHuman con código propio (no se ejecuta ningún complemento de terceros):
#   · malla base hm08, objetivos de forma (edad, sexo, musculatura, peso, altura) y el esqueleto «default»
#     con sus pesos  → copia CC0 que trae MPFB en  <MH_RAIZ>/mpfb2/src/mpfb/data
#   · ropa, pelo, pieles, ojos, cejas, pestañas, dientes (.mhclo/.mhmat/.obj) y los 52 gestos de cara
#     (faceunits, estilo ARKit)  → paquetes de makehumancommunity.org descomprimidos en  <MH_RAIZ>/data
# Licencias: los paquetes *_cc0 son CC0; los *_ccby piden atribución (se apunta en humano_mh.CREDITOS).
#
# Uso:
#   h = Humano('prota', FICHAS['prota'], x, y, alto=4.1)      → raíz, cuerpo, esqueleto y mallas
#   h.pose(fotograma, 'senala'); h.cara(fotograma, 'sonrisa', 'normal'); h.mira(f, grados) …
# Misma interfaz que el antiguo Muneco de opus_lib, para no tocar las escenas.
import bpy, gzip, json, math, os, random
import numpy as np
from mathutils import Vector, Matrix, Quaternion

RAIZ = os.environ.get('MH_RAIZ', '/home/user/herramientas/mh')
DATOS = os.path.join(RAIZ, 'mpfb2/src/mpfb/data')
REC = os.path.join(RAIZ, 'data')
CACHE = os.path.join(RAIZ, 'cache')
CREDITOS = set()      # autores CC-BY usados (para la descripción del vídeo)

# ── utilidades ───────────────────────────────────────────────────────────────────────────────────────────────────────
def disponible():
    return os.path.exists(os.path.join(DATOS, '3dobjs/base.obj')) and os.path.isdir(REC)

def mh2b(a):
    """Coordenadas MakeHuman (x, y arriba, z hacia delante) → Blender (x, -z, y). Vale para posiciones y desplazamientos."""
    a = np.asarray(a, dtype=np.float64)
    return np.stack([a[..., 0], -a[..., 2], a[..., 1]], axis=-1)

def _hex(h):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((x + 0.055) / 1.055) ** 2.4 if x > 0.04045 else x / 12.92 for x in c)

# ── malla base ───────────────────────────────────────────────────────────────────────────────────────────────────────
_BASE = None
def base():
    """Vértices, UV y caras (con su grupo) de base.obj. En caché .npz: leerlo cuesta segundos."""
    global _BASE
    if _BASE is not None: return _BASE
    os.makedirs(CACHE, exist_ok=True)
    cf = os.path.join(CACHE, 'base.npz')
    if os.path.exists(cf):
        z = np.load(cf, allow_pickle=True)
        _BASE = dict(V=z['V'], UV=z['UV'], fv=z['fv'], fuv=z['fuv'], fg=z['fg'], grupos=list(z['grupos']))
        return _BASE
    V, UV, fv, fuv, fg, grupos, gi = [], [], [], [], [], [], -1
    with open(os.path.join(DATOS, '3dobjs/base.obj')) as fh:
        for ln in fh:
            if ln.startswith('v '): V.append([float(x) for x in ln.split()[1:4]])
            elif ln.startswith('vt '): UV.append([float(x) for x in ln.split()[1:3]])
            elif ln.startswith('g '):
                n = ln.split(None, 1)[1].strip()
                if n not in grupos: grupos.append(n)
                gi = grupos.index(n)
            elif ln.startswith('f '):
                p = [t.split('/') for t in ln.split()[1:]]
                a = [int(t[0]) - 1 for t in p]; b = [int(t[1]) - 1 if len(t) > 1 and t[1] else -1 for t in p]
                if len(a) == 3: a.append(-1); b.append(-1)
                fv.append(a); fuv.append(b); fg.append(gi)
    _BASE = dict(V=np.array(V), UV=np.array(UV), fv=np.array(fv), fuv=np.array(fuv), fg=np.array(fg), grupos=grupos)
    np.savez(cf, V=_BASE['V'], UV=_BASE['UV'], fv=_BASE['fv'], fuv=_BASE['fuv'], fg=_BASE['fg'], grupos=np.array(grupos, dtype=object))
    return _BASE

def verts_de_grupo(nombre):
    B = base(); g = B['grupos'].index(nombre)
    f = B['fv'][B['fg'] == g]
    return np.unique(f[f >= 0])

# ── objetivos de forma ───────────────────────────────────────────────────────────────────────────────────────────────
_OBJ = {}
def objetivo(ruta):
    """(índices, desplazamientos) de un .target(.gz) en unidades MakeHuman."""
    if ruta in _OBJ: return _OBJ[ruta]
    op = gzip.open if ruta.endswith('.gz') else open
    idx, d = [], []
    with op(ruta, 'rt') as fh:
        for ln in fh:
            p = ln.split()
            if len(p) >= 4 and not ln.startswith('#'):
                idx.append(int(p[0])); d.append([float(p[1]), float(p[2]), float(p[3])])
    _OBJ[ruta] = (np.array(idx, dtype=np.int64), np.array(d) if d else np.zeros((0, 3)))
    return _OBJ[ruta]

def _partes(v, tramos):
    """Pesos de un mando macro entre sus tramos [(desde, hasta, bajo, alto)]."""
    for a, b, lo, hi in tramos:
        if v <= b or (a, b, lo, hi) == tramos[-1]:
            t = min(1.0, max(0.0, (v - a) / (b - a)))
            r = {}
            if lo: r[lo] = r.get(lo, 0) + 1 - t
            if hi: r[hi] = r.get(hi, 0) + t
            return r
    return {}

def forma(genero=0.5, edad=0.5, musculo=0.5, peso=0.5, altura=0.5, proporciones=0.5, raza=(1.0, 0.0, 0.0), extra=None):
    """Vértices MakeHuman con los objetivos macro aplicados (como el panel «Macro» de MakeHuman).
    edad: 0.5 = 25 años, 1.0 = 90 años (lineal entre medias). raza: (caucásica, africana, asiática)."""
    B = base(); V = B['V'].copy()
    M = os.path.join(DATOS, 'targets/macrodetails')
    G = _partes(genero, [(0, 1, 'female', 'male')])
    A = _partes(edad, [(0, 0.1875, 'baby', 'child'), (0.1875, 0.5, 'child', 'young'), (0.5, 1, 'young', 'old')])
    MU = _partes(musculo, [(0, 0.5, 'minmuscle', 'averagemuscle'), (0.5, 1, 'averagemuscle', 'maxmuscle')])
    PE = _partes(peso, [(0, 0.5, 'minweight', 'averageweight'), (0.5, 1, 'averageweight', 'maxweight')])
    AL = _partes(altura, [(0, 0.5, 'minheight', ''), (0.5, 1, '', 'maxheight')])
    PR = _partes(proporciones, [(0, 0.5, 'uncommonproportions', ''), (0.5, 1, '', 'idealproportions')])
    tot = sum(raza) or 1.0
    RZ = {'caucasian': raza[0] / tot, 'african': raza[1] / tot, 'asian': raza[2] / tot}
    def suma(ruta, w):
        if w < 1e-4 or not os.path.exists(ruta): return
        i, d = objetivo(ruta); V[i] += w * d
    for r, wr in RZ.items():
        for g, wg in G.items():
            for a, wa in A.items():
                suma(os.path.join(M, f'{r}-{g}-{a}.target.gz'), wr * wg * wa)
    for g, wg in G.items():
        for a, wa in A.items():
            for m, wm in MU.items():
                for p, wp in PE.items():
                    w = wg * wa * wm * wp
                    suma(os.path.join(M, f'universal-{g}-{a}-{m}-{p}.target.gz'), w)
                    for h, wh in AL.items():
                        suma(os.path.join(M, 'height', f'{g}-{a}-{m}-{p}-{h}.target.gz'), w * wh)
                    for q, wq in PR.items():
                        suma(os.path.join(M, 'proportions', f'{g}-{a}-{m}-{p}-{q}.target.gz'), w * wq)
    for ruta, w in (extra or {}).items():
        suma(ruta if os.path.isabs(ruta) else os.path.join(DATOS, 'targets', ruta), w)
    return V

# ── recursos .mhclo (ropa, pelo, ojos, cejas…) ──────────────────────────────────────────────────────────────────────
class Proxy:
    def __init__(s, ruta):
        s.ruta = ruta; s.dir = os.path.dirname(ruta)
        s.obj = s.material = s.nombre = s.licencia = s.autor = None
        s.escalas = [None, None, None]; s.borrar = set(); s.z_depth = 50
        refs, wts, offs, modo = [], [], [], None
        with open(ruta, encoding='utf-8', errors='replace') as fh:
            for ln in fh:
                t = ln.strip()
                if not t: continue
                if t.startswith('#'):
                    lw = t.lower()
                    if lw.startswith('# author'): s.autor = t.split(None, 2)[-1]
                    if lw.startswith('# license'): s.licencia = t.split(None, 2)[-1]
                    continue
                p = t.split()
                k = p[0]
                if modo == 'verts' and k[0].isdigit() or (modo == 'verts' and k[0] == '-'):
                    if len(p) >= 9:
                        refs.append([int(p[0]), int(p[1]), int(p[2])]); wts.append([float(p[3]), float(p[4]), float(p[5])]); offs.append([float(p[6]), float(p[7]), float(p[8])])
                    elif len(p) == 1:
                        refs.append([int(p[0])] * 3); wts.append([1.0, 0, 0]); offs.append([0, 0, 0])
                    continue
                if modo == 'borrar' and (k[0].isdigit() or k == '-'):
                    toks = p; i = 0
                    while i < len(toks):
                        if i + 2 < len(toks) and toks[i + 1] == '-':
                            s.borrar.update(range(int(toks[i]), int(toks[i + 2]) + 1)); i += 3
                        else:
                            if toks[i] != '-': s.borrar.add(int(toks[i]))
                            i += 1
                    continue
                # una línea de cabecera (material, z_depth…) puede venir después de «verts 0»: no corta la sección
                if k == 'verts': modo = 'verts'
                elif k == 'delete_verts': modo = 'borrar'
                elif k == 'obj_file': s.obj = os.path.join(s.dir, p[1])
                elif k == 'material': s.material = os.path.join(s.dir, p[1])
                elif k == 'name': s.nombre = p[1]
                elif k == 'license': s.licencia = ' '.join(p[1:])
                elif k == 'author': s.autor = ' '.join(p[1:])
                elif k == 'z_depth': s.z_depth = int(p[1])
                elif k in ('x_scale', 'y_scale', 'z_scale'):
                    s.escalas['xyz'.index(k[0])] = (int(p[1]), int(p[2]), float(p[3]))
        s.refs = np.array(refs, dtype=np.int64); s.wts = np.array(wts); s.offs = np.array(offs)

    def ajusta(s, V):
        """Posición de cada vértice del recurso sobre el cuerpo V (unidades MakeHuman)."""
        esc = np.ones(3)
        for ax, e in enumerate(s.escalas):
            if e: esc[ax] = abs(V[e[0], ax] - V[e[1], ax]) / e[2]
        return (V[s.refs] * s.wts[..., None]).sum(1) + s.offs * esc

def leer_obj(ruta):
    """OBJ de un recurso: vértices, UV y caras (con UV por esquina)."""
    V, UV, F, FUV = [], [], [], []
    with open(ruta, encoding='utf-8', errors='replace') as fh:
        for ln in fh:
            if ln.startswith('v '): V.append([float(x) for x in ln.split()[1:4]])
            elif ln.startswith('vt '): UV.append([float(x) for x in ln.split()[1:3]])
            elif ln.startswith('f '):
                p = [t.split('/') for t in ln.split()[1:]]
                F.append([int(t[0]) - 1 for t in p]); FUV.append([int(t[1]) - 1 if len(t) > 1 and t[1] else -1 for t in p])
    return np.array(V), np.array(UV) if UV else np.zeros((0, 2)), F, FUV

def leer_mhmat(ruta):
    r = {}
    if not ruta or not os.path.exists(ruta): return r
    d = os.path.dirname(ruta)
    with open(ruta, encoding='utf-8', errors='replace') as fh:
        for ln in fh:
            p = ln.strip().split(None, 1)
            if len(p) < 2 or p[0].startswith('#'): continue
            k, v = p
            if k.endswith('Texture'):
                cand = [os.path.join(d, v), os.path.join(d, os.path.basename(v)), os.path.join(REC, v)]
                r[k] = next((c for c in cand if os.path.exists(c)), None)
            else: r[k] = v
    return r

def buscar(sub, nombre, ext='.mhclo'):
    """Ruta de un recurso por su carpeta o nombre de archivo (data/<sub>/<nombre>/<algo>.mhclo)."""
    base_dir = os.path.join(REC, sub)
    d = os.path.join(base_dir, nombre)
    if os.path.isdir(d):
        for f in sorted(os.listdir(d)):
            if f.endswith(ext): return os.path.join(d, f)
    for raiz, _, fs in os.walk(base_dir):
        for f in fs:
            if f == nombre + ext or f == nombre: return os.path.join(raiz, f)
    raise FileNotFoundError(f'{sub}/{nombre}')

# ── materiales ───────────────────────────────────────────────────────────────────────────────────────────────────────
SOL_DIR = (-0.57, -0.57, 0.59)     # el mismo sol fijo del estilo (opus_lib.SOL_DIR)

def grupo_toon_suave():
    """Sombreado para personas: la misma luz fija del estilo pero con paso suave de luz a sombra (volumen de
    cine de animación, sin las manchas que dejan tres tonos duros sobre pliegues reales), un brillo cálido
    y un contorno de luz. Mismas entradas que el grupo toon de opus_lib (Color, Brillo, Semitono)."""
    if 'toon_suave' in bpy.data.node_groups: return bpy.data.node_groups['toon_suave']
    g = bpy.data.node_groups.new('toon_suave', 'ShaderNodeTree')
    g.interface.new_socket('Color', in_out='INPUT', socket_type='NodeSocketColor')
    g.interface.new_socket('Brillo', in_out='INPUT', socket_type='NodeSocketFloat')
    g.interface.new_socket('Semitono', in_out='INPUT', socket_type='NodeSocketFloat')
    g.interface.new_socket('Shader', in_out='OUTPUT', socket_type='NodeSocketShader')
    N, L = g.nodes, g.links
    gi = N.new('NodeGroupInput'); go = N.new('NodeGroupOutput')
    geo = N.new('ShaderNodeNewGeometry')
    def m(op, a, b=None, c=None):
        n = N.new('ShaderNodeMath'); n.operation = op
        for k, v in enumerate((a, b, c)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[k].default_value = v
            else: L.new(v, n.inputs[k])
        return n.outputs[0]
    dot = N.new('ShaderNodeVectorMath'); dot.operation = 'DOT_PRODUCT'
    L.new(geo.outputs['Normal'], dot.inputs[0]); dot.inputs[1].default_value = SOL_DIR
    ndl = dot.outputs['Value']
    def suave(x, a, b):     # smoothstep(a, b, x)
        t = m('MINIMUM', m('MAXIMUM', m('DIVIDE', m('SUBTRACT', x, a), b - a), 0.0), 1.0)
        return m('MULTIPLY', m('MULTIPLY', t, t), m('SUBTRACT', 3.0, m('MULTIPLY', t, 2.0)))
    luz = suave(ndl, -0.25, 0.55)
    som = N.new('ShaderNodeMix'); som.data_type = 'RGBA'; som.blend_type = 'MULTIPLY'; som.inputs['Factor'].default_value = 1
    L.new(gi.outputs['Color'], som.inputs[6]); som.inputs[7].default_value = (0.70, 0.58, 0.88, 1)
    base = N.new('ShaderNodeMix'); base.data_type = 'RGBA'; L.new(luz, base.inputs['Factor'])
    L.new(som.outputs[2], base.inputs[6]); L.new(gi.outputs['Color'], base.inputs[7])
    # brillo cálido donde la luz da de lleno
    calido = N.new('ShaderNodeMix'); calido.data_type = 'RGBA'; calido.blend_type = 'SCREEN'
    L.new(m('MULTIPLY', suave(ndl, 0.55, 0.95), 0.16), calido.inputs['Factor'])
    L.new(base.outputs[2], calido.inputs[6]); calido.inputs[7].default_value = (1, 0.94, 0.84, 1)
    # contorno de luz (borde de la silueta), suave
    nv = N.new('ShaderNodeVectorMath'); nv.operation = 'DOT_PRODUCT'
    L.new(geo.outputs['Normal'], nv.inputs[0]); L.new(geo.outputs['Incoming'], nv.inputs[1])
    borde = m('POWER', m('SUBTRACT', 1.0, m('ABSOLUTE', nv.outputs['Value'])), 3.0)
    rim = N.new('ShaderNodeMix'); rim.data_type = 'RGBA'; rim.blend_type = 'SCREEN'
    L.new(m('MULTIPLY', borde, 0.22), rim.inputs['Factor']); L.new(calido.outputs[2], rim.inputs[6]); rim.inputs[7].default_value = (0.85, 0.82, 1, 1)
    # brillo duro opcional (gafas, metal)
    refl = N.new('ShaderNodeVectorMath'); refl.operation = 'REFLECT'; refl.inputs[0].default_value = tuple(-c for c in SOL_DIR)
    L.new(geo.outputs['Normal'], refl.inputs[1])
    rv = N.new('ShaderNodeVectorMath'); rv.operation = 'DOT_PRODUCT'; L.new(refl.outputs[0], rv.inputs[0]); L.new(geo.outputs['Incoming'], rv.inputs[1])
    esp = m('MULTIPLY', m('GREATER_THAN', rv.outputs['Value'], 0.93), gi.outputs['Brillo'])
    fin = N.new('ShaderNodeMix'); fin.data_type = 'RGBA'; L.new(esp, fin.inputs['Factor']); L.new(rim.outputs[2], fin.inputs[6]); fin.inputs[7].default_value = (1, 1, 0.96, 1)
    em = N.new('ShaderNodeEmission'); L.new(fin.outputs[2], em.inputs['Color'])
    L.new(em.outputs[0], go.inputs['Shader'])
    return g

# (materiales: el grupo de sombreado que se pase, con textura)
def _imagen(ruta):
    n = os.path.basename(ruta)
    for im in bpy.data.images:
        if im.filepath == ruta: return im
    return bpy.data.images.load(ruta)

def material(nombre, color=None, textura=None, detalle=0.65, alfa=False, semitono=0.0, brillo=0.0, grupo_toon=None, emision=False):
    """Material de dibujo. color: tinte (hex); textura: se conserva su detalle (pliegues, labios, iris)
    mezclado con el tinte; alfa: recorta por la transparencia de la textura (pelo, cejas, pestañas)."""
    m = bpy.data.materials.new(nombre); m.use_nodes = True; nt = m.node_tree; N, L = nt.nodes, nt.links
    for n in list(N): N.remove(n)
    out = N.new('ShaderNodeOutputMaterial')
    col = None; alfa_out = None
    if textura:
        tx = N.new('ShaderNodeTexImage'); tx.image = _imagen(textura); tx.interpolation = 'Cubic'
        col = tx.outputs['Color']; alfa_out = tx.outputs['Alpha']
        if color:
            # detalle de la textura en luminancia, teñido con el color de la ficha
            bw = N.new('ShaderNodeRGBToBW'); L.new(col, bw.inputs[0])
            ga = N.new('ShaderNodeMath'); ga.operation = 'MULTIPLY_ADD'; L.new(bw.outputs[0], ga.inputs[0])
            ga.inputs[1].default_value = detalle * 1.6; ga.inputs[2].default_value = 1 - detalle * 0.55
            mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = 1
            mx.inputs[6].default_value = (*_hex(color), 1); L.new(ga.outputs[0], mx.inputs[7]); col = mx.outputs[2]
    elif color:
        rgb = N.new('ShaderNodeRGB'); rgb.outputs[0].default_value = (*_hex(color), 1); col = rgb.outputs[0]
    if emision:
        sh = N.new('ShaderNodeEmission'); L.new(col, sh.inputs['Color'])
    elif grupo_toon is not None:
        sh = N.new('ShaderNodeGroup'); sh.node_tree = grupo_toon
        sh.inputs['Semitono'].default_value = semitono; sh.inputs['Brillo'].default_value = brillo
        L.new(col, sh.inputs['Color'])
    else:
        sh = N.new('ShaderNodeBsdfPrincipled'); L.new(col, sh.inputs['Base Color']); sh.inputs['Roughness'].default_value = 0.6
    s_out = sh.outputs[0]
    if alfa and alfa_out is not None:
        tr = N.new('ShaderNodeBsdfTransparent'); mx = N.new('ShaderNodeMixShader')
        L.new(alfa_out, mx.inputs['Fac']); L.new(tr.outputs[0], mx.inputs[1]); L.new(s_out, mx.inputs[2]); s_out = mx.outputs[0]
        try: m.surface_render_method = 'BLENDED' if alfa == 'mezcla' else 'DITHERED'
        except Exception: pass
        try: m.use_transparency_overlap = True
        except Exception: pass
    L.new(s_out, out.inputs['Surface'])
    return m

# ── fichas de reparto ────────────────────────────────────────────────────────────────────────────────────────────────
# Cada recurso: (subcarpeta, nombre, color o None). Colores de la paleta de la marca para la ropa.
FICHAS = {
    'prota': dict(genero=0.0, edad=0.53, musculo=0.5, peso=0.48, altura=0.45, proporciones=0.8, raza=(0.8, 0.12, 0.08),
                  piel=('skins', 'young_caucasian_female', '#e7b48f'), ojos=('eyes', 'high-poly', None), iris='brown',
                  cejas=('eyebrows', 'eyebrow010', '#2a1a14'), pestanas=('eyelashes', 'eyelashes02', '#1a1210'),
                  pelo=('hair', 'toigo_curled_under_bob', '#2a1a14'),
                  ropa=[('clothes', 'elvs_hooded_sweat_jacket1', '#ff4f93'), ('clothes', 'punkduck_female_tight_jeans', '#2c3768'),
                        ('clothes', 'culturalibre_sneakers', '#f6f1e7')],
                  logo=True),
    'fontanero': dict(genero=1.0, edad=0.62, musculo=0.62, peso=0.62, altura=0.5, proporciones=0.6, raza=(0.85, 0.1, 0.05),
                      piel=('skins', 'middleage_caucasian_male', '#d9a07a'), ojos=('eyes', 'high-poly', None), iris='brown',
                      cejas=('eyebrows', 'eyebrow001', '#3b2a20'), pestanas=('eyelashes', 'eyelashes01', '#2a1d16'),
                      pelo=('hair', 'short02', '#3b2a20'),
                      ropa=[('clothes', 'elvs_male_coveralls_1', '#2f6fd6', 0.3),
                            ('clothes', 'toigo_ankle_boots_male', '#5a3d2b'), ('clothes', 'elvs_male_flat_cap1', '#ff8a3d', 0.0)]),
    'hacienda': dict(genero=1.0, edad=0.78, musculo=0.45, peso=0.6, altura=0.45, proporciones=0.5, raza=(0.95, 0.03, 0.02),
                     piel=('skins', 'old_caucasian_male', '#efc4a4'), ojos=('eyes', 'high-poly', None), iris='blue',
                     cejas=('eyebrows', 'eyebrow007', '#bdb8c4'), pestanas=('eyelashes', 'eyelashes01', '#6b6470'),
                     pelo=None,
                     ropa=[('clothes', 'toigo_male_suit_tie_and_jacket', '#2a3566'), ('clothes', 'mindfront_shoes_oxford_male', '#141826'),
                           ('clothes', 'spamrakuen_tbm_glasses_frames_01', '#2a2140')]),
    'asesora': dict(genero=0.0, edad=0.6, musculo=0.5, peso=0.5, altura=0.5, proporciones=0.8, raza=(0.2, 0.75, 0.05),
                    piel=('skins', 'middleage_african_female', '#8a5a3f'), ojos=('eyes', 'high-poly', None), iris='brown',
                    cejas=('eyebrows', 'eyebrow010', '#1c120e'), pestanas=('eyelashes', 'eyelashes02', '#120c0a'),
                    pelo=('hair', 'rehmanpolanski_hair_bun_brown', '#1c120e'),
                    ropa=[('clothes', 'toigo_female_suit', '#13a89e'), ('clothes', 'toigo_ballet_flats', '#ff5a5f'),
                          ('clothes', 'spamrakuen_tbm_glasses_frames_01', '#7a2140', 0.0)]),
}

# ── el personaje ─────────────────────────────────────────────────────────────────────────────────────────────────────
CARA_GESTOS = ['eyeBlinkLeft', 'eyeBlinkRight', 'jawOpen', 'mouthSmileLeft', 'mouthSmileRight', 'mouthFrownLeft', 'mouthFrownRight',
               'browInnerUp', 'browDownLeft', 'browDownRight', 'browOuterUpLeft', 'browOuterUpRight', 'eyeWideLeft', 'eyeWideRight',
               'mouthFunnel', 'mouthPucker', 'cheekSquintLeft', 'cheekSquintRight', 'mouthStretchLeft', 'mouthStretchRight',
               'mouthClose', 'mouthUpperUpLeft', 'mouthUpperUpRight', 'mouthLowerDownLeft', 'mouthLowerDownRight', 'eyeSquintLeft', 'eyeSquintRight']

class Humano:
    def __init__(s, quien, ficha, x=0.0, y=0.0, alto=4.2, suelo=0.0, grupo_toon=None, contorno=None, tinta=0.012, logo=None):
        s.quien = quien; s.F = ficha; s.alto = alto
        B = base()
        V = forma(ficha.get('genero', 0.5), ficha.get('edad', 0.5), ficha.get('musculo', 0.5), ficha.get('peso', 0.5),
                  ficha.get('altura', 0.5), ficha.get('proporciones', 0.5), ficha.get('raza', (1, 0, 0)), ficha.get('extra'))
        s.V = V
        cuerpo_v = verts_de_grupo('body')
        Vb = mh2b(V)
        zmin, zmax = Vb[cuerpo_v, 2].min(), Vb[cuerpo_v, 2].max()
        s.esc = alto / (zmax - zmin)
        cx, cy = Vb[cuerpo_v, 0].mean(), Vb[cuerpo_v, 1].mean()
        s.origen = np.array([cx, cy, zmin])
        def a_blender(P): return (mh2b(P) - s.origen) * s.esc

        # raíz (posición en la escena), cuerpo (temblores, saltos) y esqueleto
        s.raiz = bpy.data.objects.new(quien, None); bpy.context.collection.objects.link(s.raiz); s.raiz.location = (x, y, suelo)
        s.raiz['suelo'] = float(suelo)          # el revisor (qa_reel) mide los pies contra esta altura (tarimas, escalones)
        s.cuerpo = bpy.data.objects.new(quien + '-cuerpo', None); bpy.context.collection.objects.link(s.cuerpo); s.cuerpo.parent = s.raiz
        s.arm = s._esqueleto(V, a_blender); s.arm.parent = s.cuerpo
        W, nombres = s._pesos()

        s.mallas = []
        # piel
        mp = leer_mhmat(buscar(*ficha['piel'][:2], ext='.mhmat'))
        mat_piel = material(f'{quien}-piel', ficha['piel'][2], mp.get('diffuseTexture'), detalle=0.35, grupo_toon=grupo_toon or grupo_toon_suave())
        s.piel = s._malla_cuerpo(V, a_blender, W, nombres, mat_piel)
        if contorno: contorno(s.piel, tinta * alto / 4.2)

        # ojos, cejas, pestañas, dientes, pelo y ropa: todos .mhclo ajustados al cuerpo
        s.proxies = {}
        ocultar = set()
        def pon(clave, sub, nombre, color, alfa=False, tinta_k=None, detalle=0.65):
            ruta = buscar(sub, nombre)
            px = Proxy(ruta); P = px.ajusta(V)
            if px.licencia and 'by' in px.licencia.lower() and px.autor: CREDITOS.add(f'{px.nombre or nombre}: {px.autor} (CC-BY)')
            mm = leer_mhmat(px.material)
            tex = mm.get('diffuseTexture')
            if clave == 'ojos':
                tex = s._iris(ficha.get('iris', 'brown')) or tex
            mat = material(f'{quien}-{clave}', color if clave != 'ojos' else None, tex if (detalle > 0 or clave == 'ojos' or alfa) else None, detalle=detalle,
                           alfa=alfa or mm.get('transparent', '').lower() == 'true', grupo_toon=grupo_toon or grupo_toon_suave())
            o = s._malla_proxy(f'{quien}-{clave}', px, P, a_blender, W, nombres, mat)
            s.proxies[clave] = (o, px)
            ocultar.update(px.borrar)
            if contorno and tinta_k: contorno(o, tinta * tinta_k * alto / 4.2)
            return o
        if ficha.get('ojos'): pon('ojos', *ficha['ojos'])
        pon('dientes', 'teeth', 'teeth_base', '#f2efe6')
        pon('lengua', 'tongue', 'tongue01', '#c9606a')
        if ficha.get('cejas'): pon('cejas', *ficha['cejas'], alfa=True, detalle=0.2)
        if ficha.get('pestanas'): pon('pestanas', *ficha['pestanas'], alfa=True, detalle=0.2)
        for i, r in enumerate(ficha.get('ropa', [])):
            sub, nombre, color = r[:3]; det = r[3] if len(r) > 3 else 0.65   # detalle 0: color liso (texturas con letras)
            pon(f'ropa{i}-{nombre}', sub, nombre, color, tinta_k=0.8, detalle=det)
        if ficha.get('pelo'): pon('pelo', *ficha['pelo'], alfa='mezcla', detalle=0.55)
        # la piel que queda debajo de la ropa no se pinta (si no, asoma por los pliegues)
        if ocultar:
            vg = s.piel.vertex_groups.new(name='oculto')
            vg.add([s._mapa[i] for i in ocultar if i in s._mapa], 1.0, 'REPLACE')
            mk = s.piel.modifiers.new('ropa', 'MASK'); mk.vertex_group = 'oculto'; mk.invert_vertex_group = True
            # la máscara va antes del contorno para que la tinta no dibuje lo oculto
            s.piel.modifiers.move(s.piel.modifiers.find('ropa'), 1)
        # el modelo se coloca con la planta del pie (piel) en el suelo, pero la suela del zapato y el contorno de tinta
        # quedan por debajo: lo subo lo justo para que lo más bajo de verdad (suela + tinta) pise el suelo
        bpy.context.view_layer.update(); zb = 0.0
        for o in [s.piel] + [o for o, _ in s.proxies.values()]:
            if o.type != 'MESH' or not len(o.data.vertices): continue
            M = o.matrix_local
            t = sum(md.thickness for md in o.modifiers if md.type == 'SOLIDIFY' and md.name == 'tinta')
            zb = min(zb, min((M @ v.co).z for v in o.data.vertices) - t)
        s.alza = -zb
        if zb < 0: s.raiz.location.z = suelo - zb
        s._gestos_cara(V, a_blender)
        if logo and os.path.exists(logo):
            s._logo(logo)
        s._idle()

    # ── esqueleto ──
    def _esqueleto(s, V, a_blender):
        rig = json.load(open(os.path.join(DATOS, 'rigs/standard/rig.default.json')))
        cubos = {}
        def punto(e):
            st = e['strategy']
            if st == 'CUBE':
                n = e['cube_name']
                if n not in cubos: cubos[n] = V[verts_de_grupo(n)].mean(0)
                p = cubos[n]
            elif st == 'VERTEX': p = V[e['vertex_index']]
            else: p = V[e['vertex_indices']].mean(0)
            return Vector(a_blender(p[None])[0])
        ad = bpy.data.armatures.new(s.quien + '-esqueleto'); ad.display_type = 'STICK'
        arm = bpy.data.objects.new(s.quien + '-esqueleto', ad); bpy.context.collection.objects.link(arm)
        bpy.context.view_layer.objects.active = arm
        for o in bpy.context.selected_objects: o.select_set(False)
        arm.select_set(True)
        bpy.ops.object.mode_set(mode='EDIT')
        eb = ad.edit_bones
        for n, b in rig.items():
            e = eb.new(n); e.head = punto(b['head']); e.tail = punto(b['tail'])
            if (e.tail - e.head).length < 1e-5: e.tail = e.head + Vector((0, 0, 0.01))
            e.roll = b.get('roll', 0.0)
        for n, b in rig.items():
            if b.get('parent') and b['parent'] in eb:
                eb[n].parent = eb[b['parent']]; eb[n].use_connect = b.get('use_connect', False)
        bpy.ops.object.mode_set(mode='OBJECT')
        for pb in arm.pose.bones: pb.rotation_mode = 'QUATERNION'
        arm.hide_render = True
        return arm

    def _pesos(s):
        w = json.load(open(os.path.join(DATOS, 'rigs/standard/weights.default.json')))
        ws = w['weights']; nombres = list(ws.keys())
        W = np.zeros((len(base()['V']), len(nombres)), dtype=np.float32)
        for j, n in enumerate(nombres):
            a = np.array(ws[n])
            if len(a): W[a[:, 0].astype(int), j] = a[:, 1]
        return W, nombres

    def _vincular(s, o, W, nombres):
        """Grupos de vértices + modificador Armature (W: pesos por vértice de esta malla)."""
        for j, n in enumerate(nombres):
            col = W[:, j]; idx = np.nonzero(col > 1e-4)[0]
            if not len(idx): continue
            vg = o.vertex_groups.new(name=n)
            for i in idx: vg.add([int(i)], float(col[i]), 'REPLACE')
        md = o.modifiers.new('esqueleto', 'ARMATURE'); md.object = s.arm
        o.parent = s.cuerpo

    def _malla_cuerpo(s, V, a_blender, W, nombres, mat):
        B = base(); g = B['grupos'].index('body')
        sel = B['fg'] == g
        fv = B['fv'][sel]; fuv = B['fuv'][sel]
        usados = np.unique(fv[fv >= 0]); s._mapa = {int(v): i for i, v in enumerate(usados)}
        P = a_blender(V[usados])
        caras = [[s._mapa[int(v)] for v in f if v >= 0] for f in fv]
        me = bpy.data.meshes.new(s.quien + '-cuerpo'); me.from_pydata(P.tolist(), [], caras)
        uvl = me.uv_layers.new(name='UV'); uvs = B['UV']
        k = 0
        for f, fu in zip(fv, fuv):
            for t in fu[fu >= 0] if (fu >= 0).any() else []:
                uvl.data[k].uv = uvs[t]; k += 1
        for p in me.polygons: p.use_smooth = True
        me.materials.append(mat)
        o = bpy.data.objects.new(s.quien + '-piel', me); bpy.context.collection.objects.link(o)
        s._vincular(o, W[usados], nombres)
        s._usados = usados
        return o

    def _malla_proxy(s, nombre, px, P, a_blender, W, nombres, mat):
        Vo, UV, F, FUV = leer_obj(px.obj)
        n = len(P)
        if len(Vo) != n: P = P[:len(Vo)] if len(P) > len(Vo) else np.vstack([P, np.repeat(P[-1:], len(Vo) - len(P), 0)])
        me = bpy.data.meshes.new(nombre); me.from_pydata(a_blender(P).tolist(), [], F)
        if len(UV):
            uvl = me.uv_layers.new(name='UV'); k = 0
            for fu in FUV:
                for t in fu:
                    uvl.data[k].uv = UV[t] if t >= 0 else (0, 0); k += 1
        for p in me.polygons: p.use_smooth = True
        me.materials.append(mat)
        o = bpy.data.objects.new(nombre, me); bpy.context.collection.objects.link(o)
        Wp = (W[px.refs[:len(Vo)]] * px.wts[:len(Vo), :, None]).sum(1)
        s._vincular(o, Wp, nombres)
        s.mallas.append(o)
        return o

    def _iris(s, color):
        d = os.path.join(REC, 'eyes', 'materials')
        if os.path.isdir(d):
            for f in sorted(os.listdir(d)):
                if f.endswith(('.png', '.jpg')) and color in f.lower(): return os.path.join(d, f)
        return None

    # ── gestos de cara (52 objetivos estilo ARKit → claves de forma en piel, cejas, pestañas y dientes) ──
    def _gestos_cara(s, V, a_blender):
        s.gestos = {}
        dir_fu = os.path.join(REC, 'targets', 'faceunits')
        if not os.path.isdir(dir_fu): return
        def basis(o):
            if not o.data.shape_keys: o.shape_key_add(name='Basis', from_mix=False)
        basis(s.piel)
        prox = [(c, o, px) for c, (o, px) in s.proxies.items() if c in ('cejas', 'pestanas', 'dientes', 'lengua')]
        for o, _ in [(o, px) for _, o, px in prox]: basis(o)
        for g in CARA_GESTOS:
            ruta = os.path.join(dir_fu, g + '.target')
            if not os.path.exists(ruta): continue
            idx, d = objetivo(ruta)
            if not len(idx): continue
            V2 = V.copy(); V2[idx] += d
            kb = s.piel.shape_key_add(name=g, from_mix=False)
            P = a_blender(V2[s._usados]); kb.data.foreach_set('co', P.ravel())
            claves = [kb]
            for c, o, px in prox:
                k2 = o.shape_key_add(name=g, from_mix=False)
                Q = a_blender(px.ajusta(V2))[:len(o.data.vertices)]
                k2.data.foreach_set('co', Q.ravel()); claves.append(k2)
            s.gestos[g] = claves

    def gesto(s, f, valores, dur=6):
        """valores: {gesto: 0..1}; los que no aparecen vuelven a 0. Transición suave."""
        for g, claves in s.gestos.items():
            v = valores.get(g, 0.0)
            for kb in claves:
                kb.value = kb.value if f > 1 else v
                if f > 1: kb.keyframe_insert('value', frame=f)
                kb.value = v; kb.keyframe_insert('value', frame=f + dur if f > 1 else 1)

    def _logo(s, ruta):
        """El logo oficial en el pecho (lado izquierdo de la persona = derecha de pantalla), pegado al hueso del pecho."""
        from opus_lib import plano_img
        bpy.context.view_layer.update()
        o = next((o for c, (o, px) in s.proxies.items() if c.startswith('ropa0')), s.piel)
        mw = o.matrix_world
        co = np.array([(mw @ v.co)[:] for v in o.data.vertices])
        zc = s.raiz.location.z + 0.735 * s.alto          # a la altura del pecho
        x0 = s.raiz.location.x + 0.05 * s.alto
        zona = co[(np.abs(co[:, 2] - zc) < 0.03 * s.alto) & (np.abs(co[:, 0] - x0) < 0.02 * s.alto)]
        y = zona[:, 1].min() - 0.006 * s.alto if len(zona) else s.raiz.location.y - 0.06 * s.alto
        lg = plano_img(ruta, Vector((x0, y, zc)), alto=0.032 * s.alto, nombre=f'{s.quien}-logo')
        w = lg.matrix_world.copy()
        lg.parent = s.arm; lg.parent_type = 'BONE'; lg.parent_bone = 'spine01'
        bpy.context.view_layer.update(); lg.matrix_world = w
        s.logo = lg

    # ── vida ──
    def _idle(s):
        """Respira (pecho), balancea la cabeza y parpadea (con su propia fase: no van todos a la vez)."""
        rnd = random.Random(sum(ord(c) for c in s.quien))
        # «moving holds»: nunca una persona congelada; también los brazos se mueven un poco
        for b, amp, per in (('spine03', 0.012, 40), ('neck02', 0.02, 55), ('head', 0.03, 70),
                            ('upperarm01.L', 0.007, 62), ('upperarm01.R', 0.007, 58), ('lowerarm01.L', 0.006, 47), ('lowerarm01.R', 0.006, 51)):
            if b not in s.arm.pose.bones: continue
            pb = s.arm.pose.bones[b]
            pb.keyframe_insert('rotation_quaternion', frame=1)
            ac = s.arm.animation_data.action
            for i in (1, 3):
                fc = ac.fcurves.find(f'pose.bones["{b}"].rotation_quaternion', index=i)
                nz = fc.modifiers.new('NOISE'); nz.scale = per; nz.strength = amp; nz.phase = rnd.uniform(0, 80)
        f = int(rnd.uniform(18, 50))
        cl = s.gestos.get('eyeBlinkLeft', []) + s.gestos.get('eyeBlinkRight', [])
        while f < 1500 and cl:
            for kb in cl:
                kb.value = 0; kb.keyframe_insert('value', frame=f)
                kb.value = 1; kb.keyframe_insert('value', frame=f + 2)
                kb.value = 0; kb.keyframe_insert('value', frame=f + 5)
            f += int(rnd.uniform(70, 130))

    # ── poses ──
    def _hueso(s, n): return s.arm.pose.bones[n]

    def _apunta(s, n, direccion):
        """Orienta un hueso (su eje Y) hacia una dirección del esqueleto, con la rotación mínima."""
        pb = s._hueso(n)
        R = pb.bone.matrix_local.to_3x3()
        y0 = R.col[1].normalized(); d = Vector(direccion).normalized()
        q = y0.rotation_difference(d)
        M = (q.to_matrix() @ R).to_4x4(); M.translation = pb.head
        pb.matrix = M
        bpy.context.view_layer.update()

    def _brazo(s, lado, mano, codo_hacia):
        """IK de dos huesos analítica: lleva la mano (lado 'L'/'R') a 'mano' (espacio del esqueleto) con el codo
        hacia 'codo_hacia'. Los huesos de giro (…02) siguen a su padre."""
        up = s._hueso(f'upperarm01.{lado}'); lo = s._hueso(f'lowerarm01.{lado}')
        S = up.head.copy()
        a = (s._hueso(f'upperarm02.{lado}').bone.tail_local - up.bone.head_local).length
        b = (s._hueso(f'lowerarm02.{lado}').bone.tail_local - lo.bone.head_local).length
        T = Vector(mano); d = T - S; L = d.length
        L = min(max(L, abs(a - b) + 1e-3), a + b - 1e-3)
        dn = d.normalized()
        cos_a = (a * a + L * L - b * b) / (2 * a * L); ang = math.acos(max(-1, min(1, cos_a)))
        pol = Vector(codo_hacia); pol = (pol - dn * pol.dot(dn))
        if pol.length < 1e-6: pol = Vector((0, 0, -1)) - dn * dn.z
        pol.normalize()
        E = S + dn * (a * math.cos(ang)) + pol * (a * math.sin(ang))
        H = S + dn * L
        s._apunta(f'upperarm01.{lado}', E - S)
        s._apunta(f'upperarm02.{lado}', E - S)
        s._apunta(f'lowerarm01.{lado}', H - E)
        s._apunta(f'lowerarm02.{lado}', H - E)

    def _orienta_mano(s, lado, dedos, palma):
        """Gira la mano para que los dedos apunten a `dedos` y la palma mire a `palma` (espacio del esqueleto).
        El giro alrededor del antebrazo (pronación) se reparte entre los dos huesos del antebrazo, como en un brazo de
        verdad; a la muñeca sólo le queda doblarse (si no, la piel de la muñeca se retorcería como un caramelo)."""
        C, X, Y, Z = s.marco_mano(lado)
        B = s.arm.data.bones
        Rh0 = Matrix((X, Y, Z)).transposed()
        signo = 1 if X.dot(Y.cross(Z)) > 0 else -1
        Yt = Vector(dedos).normalized(); Zt = Vector(palma); Zt = (Zt - Yt * Zt.dot(Yt)).normalized(); Xt = Yt.cross(Zt) * signo
        Rht = Matrix((Xt, Yt, Zt)).transposed()
        Rw0 = B[f'wrist.{lado}'].matrix_local.to_3x3()
        Rwt = Rht @ Rh0.inverted() @ Rw0
        pw = s._hueso(f'wrist.{lado}')
        D = Rwt @ pw.matrix.to_3x3().inverted()
        lo2 = s._hueso(f'lowerarm02.{lado}')
        f = lo2.matrix.col[1].to_3d().normalized()
        q = D.to_quaternion()
        qv = Vector((q.x, q.y, q.z)); tw = Quaternion((q.w, *(f * qv.dot(f))))
        tw = tw.normalized() if tw.magnitude > 1e-6 else Quaternion()
        t1 = Quaternion().slerp(tw, 0.45)
        for n, t in ((f'lowerarm01.{lado}', t1), (f'lowerarm02.{lado}', None)):
            pb = s._hueso(n)
            if t is None: t = tw @ t1.inverted()
            M = pb.matrix.copy(); h = M.translation.copy()
            pb.matrix = Matrix.Translation(h) @ t.to_matrix().to_4x4() @ Matrix.Translation(-h) @ M
            bpy.context.view_layer.update()
        h = pw.matrix.translation.copy()
        pw.matrix = Matrix.Translation(h) @ Rwt.to_4x4()
        bpy.context.view_layer.update()

    def _dedos(s, lado, cierre=0.25, indice=None, pulgar=None):
        """cierre 0 = mano abierta, 1 = puño. indice/pulgar: su propio cierre (señalar, pulgar arriba)."""
        for dedo in range(1, 6):
            c = cierre
            if dedo == 2 and indice is not None: c = indice
            if dedo == 1 and pulgar is not None: c = pulgar
            for falange in range(1, 4):
                n = f'finger{dedo}-{falange}.{lado}'
                if n not in s.arm.pose.bones: continue
                pb = s._hueso(n)
                ang = math.radians((55 if dedo > 1 else 30) * c * (1.0 if falange > 1 else 0.85))
                pb.rotation_quaternion = Quaternion((1, 0, 0), ang)
        bpy.context.view_layer.update()

    # direcciones del cuerpo (espacio del esqueleto): +X = su izquierda (derecha de la pantalla), -Y = delante, +Z = arriba
    def _puntos(s):
        bones = s.arm.data.bones
        def p(n): return bones[n].head_local.copy()
        cab = p('head'); cue = p('neck01'); hom_l = p('upperarm01.L'); hom_r = p('upperarm01.R')
        cad = (p('upperleg01.L') + p('upperleg01.R')) / 2; alto = s.alto
        return dict(cab=cab, cue=cue, hl=hom_l, hr=hom_r, cad=cad, a=alto)

    # cada brazo: (muñeca respecto a SU hombro en alturas de la persona, con x hacia fuera; codo hacia (x fuera, y atrás, z arriba);
    # cierre de la mano; cierre del índice). Medidas tomadas del esqueleto: brazo 0.146, antebrazo 0.135 de la altura.
    POSES = {
        'neutro':   dict(L=((0.026, -0.021, -0.262), (0.3, 0.6, -0.4), 0.35), R=((0.026, -0.021, -0.262), (0.3, 0.6, -0.4), 0.35), cara='sonrisa', cejas='normal'),
        'hola':     dict(L=((0.071, -0.031, 0.181), (1, 0.3, -0.5), 0.05), R=((0.026, -0.021, -0.262), (0.3, 0.6, -0.4), 0.35), cara='sonrisa', cejas='arriba'),
        'agobio':   dict(L=((-0.029, -0.031, 0.176), (1, -0.6, 0.1), 0.25), R=((-0.029, -0.031, 0.176), (1, -0.6, 0.1), 0.25), cara='triste', cejas='preocupa'),
        'sorpresa': dict(L=((0.071, -0.121, 0.011), (0.8, 0.4, -1), 0.0), R=((0.071, -0.121, 0.011), (0.8, 0.4, -1), 0.0), cara='abierta', cejas='arriba'),
        'piensa':   dict(L=((-0.084, -0.112, 0.036), (0.3, -0.2, -1), 0.75, 0.6), R=((0.026, -0.021, -0.262), (0.3, 0.6, -0.4), 0.35), cara='o', cejas='duda'),
        'senala':   dict(L=dict(m=(0.11, -0.2, 0.12), codo=(0.4, 0.5, -1), cierre=0.95, indice=0.0, pulgar=0.7, dedos=(0.5, -0.55, 0.65), palma=(0.3, 0.4, -1)),
                         R=((0.026, -0.021, -0.262), (0.3, 0.6, -0.4), 0.35), cara='sonrisa', cejas='normal'),
        'celebra':  dict(L=((0.051, -0.021, 0.271), (1, 0.2, -0.3), 1.0), R=((0.051, -0.021, 0.271), (1, 0.2, -0.3), 1.0), cara='grande', cejas='arriba'),
        'enfada':   dict(L=((0.026, 0.029, -0.219), (1, 0.6, 0.3), 0.9), R=((0.026, 0.029, -0.219), (1, 0.6, 0.3), 0.9), cara='triste', cejas='enfado'),
        'muestra':  dict(L=((-0.029, -0.231, -0.029), (0.6, 0.4, -1), 0.55), R=((0.026, -0.021, -0.262), (0.3, 0.6, -0.4), 0.35), cara='sonrisa', cejas='arriba'),
    }
    CARAS = {
        'sonrisa': {'mouthSmileLeft': 0.55, 'mouthSmileRight': 0.55, 'cheekSquintLeft': 0.25, 'cheekSquintRight': 0.25},
        'triste':  {'mouthFrownLeft': 0.7, 'mouthFrownRight': 0.7, 'mouthStretchLeft': 0.2, 'mouthStretchRight': 0.2},
        'abierta': {'jawOpen': 0.42, 'mouthFunnel': 0.15, 'eyeWideLeft': 0.5, 'eyeWideRight': 0.5},
        'o':       {'mouthFunnel': 0.55, 'mouthPucker': 0.3, 'jawOpen': 0.12},
        'grande':  {'mouthSmileLeft': 0.9, 'mouthSmileRight': 0.9, 'jawOpen': 0.3, 'cheekSquintLeft': 0.45, 'cheekSquintRight': 0.45, 'eyeSquintLeft': 0.2, 'eyeSquintRight': 0.2},
    }
    CEJAS = {
        'normal': {}, 'arriba': {'browInnerUp': 0.55, 'browOuterUpLeft': 0.5, 'browOuterUpRight': 0.5},
        'preocupa': {'browInnerUp': 0.85}, 'enfado': {'browDownLeft': 0.8, 'browDownRight': 0.8, 'noseSneerLeft': 0.0},
        'duda': {'browOuterUpLeft': 0.7, 'browDownRight': 0.3},
    }

    def _pose_en_reposo(s):
        for pb in s.arm.pose.bones:
            pb.rotation_quaternion = (1, 0, 0, 0); pb.location = (0, 0, 0)
        bpy.context.view_layer.update()

    def calcula_pose(s, nombre):
        """Rotaciones (cuaternios) de los huesos de brazos y manos para una pose. Devuelve {hueso: q}."""
        P = s.POSES[nombre]; a = s.alto
        s._pose_en_reposo()
        for lado in ('L', 'R'):
            sp = _spec(P[lado]); off = sp['m']; codo = sp['codo']
            sx = 1 if lado == 'L' else -1
            esp = lambda v: Vector((v[0] * sx, v[1], v[2]))
            hombro = s.arm.data.bones[f'upperarm01.{lado}'].head_local
            mano = hombro + esp(off) * a
            s._brazo(lado, mano, esp(codo))
            if sp.get('dedos'): s._orienta_mano(lado, esp(sp['dedos']), esp(sp['palma']))
            s._dedos(lado, sp.get('cierre', 0.35), sp.get('indice'), sp.get('pulgar'))
        huesos = [b.name for b in s.arm.pose.bones if any(b.name.startswith(p) for p in ('upperarm', 'lowerarm', 'wrist', 'finger', 'metacarpal'))]
        r = {n: s._hueso(n).rotation_quaternion.copy() for n in huesos}
        s._pose_en_reposo()
        return r

    def _valor(s, n, f):
        """Rotación que tiene un hueso en el fotograma f según sus claves (identidad si no tiene)."""
        ad = s.arm.animation_data
        if not ad or not ad.action: return Quaternion((1, 0, 0, 0))
        c = [ad.action.fcurves.find(f'pose.bones["{n}"].rotation_quaternion', index=i) for i in range(4)]
        if not all(c): return Quaternion((1, 0, 0, 0))
        return Quaternion([x.evaluate(f) for x in c])

    _cache_pose = {}
    # Acción solapada (blender-animation: «offsets/overlap»): el brazo arranca, el antebrazo le sigue un fotograma
    # después y la mano y los dedos dos o tres; y el brazo se pasa un poco de la pose y vuelve (rebote), en vez de
    # pararse en seco como un robot.
    RETARDO = (('upperarm', 0), ('lowerarm', 1), ('wrist', 2), ('metacarpal', 3), ('finger', 3))
    def pose(s, f, nombre, dur=8):
        if (s.quien, nombre) not in s._cache_pose: s._cache_pose[(s.quien, nombre)] = s.calcula_pose(nombre)
        Q = s._cache_pose[(s.quien, nombre)]
        for n, q in Q.items():
            pb = s._hueso(n)
            if f <= 1:
                pb.rotation_quaternion = q; pb.keyframe_insert('rotation_quaternion', frame=1); continue
            d = next((r for k, r in s.RETARDO if n.startswith(k)), 0)
            q0 = s._valor(n, f + d)
            if q0.dot(q) < 0: q = Quaternion((-q.w, -q.x, -q.y, -q.z))
            pb.rotation_quaternion = q0; pb.keyframe_insert('rotation_quaternion', frame=f + d)     # mantiene la anterior hasta aquí
            ax, an = (q @ q0.inverted()).to_axis_angle()
            if n.startswith(('upperarm', 'lowerarm')) and an > 0.25:
                pb.rotation_quaternion = Quaternion(ax, an * 1.07) @ q0; pb.keyframe_insert('rotation_quaternion', frame=f + d + dur)
                pb.rotation_quaternion = q; pb.keyframe_insert('rotation_quaternion', frame=f + d + dur + 4)
            else:
                pb.rotation_quaternion = q; pb.keyframe_insert('rotation_quaternion', frame=f + d + dur)
        s.cara(f + 1, s.POSES[nombre]['cara'], s.POSES[nombre]['cejas'])

    def mira_a(s, f, punto, dur=8, peso=1.0):
        """Gira cuello y cabeza hacia un punto del mundo (a quien habla, lo que señala), sin girar el cuerpo."""
        sc = bpy.context.scene; f_ant = sc.frame_current
        sc.frame_set(f); bpy.context.view_layer.update()
        hb = s._hueso('head')
        d = s.arm.matrix_world.inverted() @ Vector(punto) - hb.head
        sc.frame_set(f_ant)
        yaw = max(-1.0, min(1.0, math.atan2(d.x, -d.y))) * peso
        elev = max(-0.45, min(0.45, math.atan2(d.z, math.hypot(d.x, d.y)))) * peso
        for n, k in (('neck02', 0.4), ('head', 0.6)):
            pb = s._hueso(n); Bm = pb.bone.matrix_local.to_3x3()
            R = Matrix.Rotation(yaw * k, 3, 'Z') @ Matrix.Rotation(-elev * k, 3, 'X')
            ql = (Bm.inverted() @ R @ Bm).to_quaternion()
            pb.rotation_quaternion = s._valor(n, f); pb.keyframe_insert('rotation_quaternion', frame=f)
            pb.rotation_quaternion = ql; pb.keyframe_insert('rotation_quaternion', frame=f + dur)

    VOCAL = {'a': 0.42, 'á': 0.42, 'e': 0.28, 'é': 0.28, 'i': 0.16, 'í': 0.16, 'o': 0.32, 'ó': 0.32, 'u': 0.18, 'ú': 0.18}
    def habla(s, palabras, fps=30, fuerza=1.0):
        """Mueve la boca con las palabras (dicts w, s, e en segundos): abre en cada vocal (más en la a, en ‘o’ con la
        o y la u) y cierra entre sílabas y entre palabras."""
        if 'jawOpen' not in s.gestos: return
        boca = ('jawOpen', 'mouthFunnel', 'mouthPucker', 'mouthClose')
        if palabras:   # lo que la cara de la pose ponía en la boca durante la frase, fuera: manda el habla
            a0 = 1 + round(palabras[0]['s'] * fps) - 1; b0 = 1 + round(palabras[-1]['e'] * fps) + 2
            for g in boca:
                for kb in s.gestos.get(g, []):
                    ad = kb.id_data.animation_data
                    c = ad and ad.action and ad.action.fcurves.find(f'key_blocks["{kb.name}"].value')
                    if not c: continue
                    for i in reversed([i for i, k in enumerate(c.keyframe_points) if a0 <= k.co.x <= b0]):
                        c.keyframe_points.remove(c.keyframe_points[i], fast=True)
                    c.update()
        def pon(g, f, v):
            for kb in s.gestos.get(g, []):
                kb.value = v; kb.keyframe_insert('value', frame=f)
        for w in palabras:
            a = 1 + round(w['s'] * fps); b = max(a + 2, 1 + round(w['e'] * fps))
            vs = [c for c in w['w'].lower() if c in s.VOCAL] or ['a']
            pon('jawOpen', a, 0.04); pon('mouthFunnel', a, 0.0)
            for i, v in enumerate(vs):
                fm = round(a + (b - a) * (i + 0.5) / len(vs))
                pon('jawOpen', fm, s.VOCAL[v] * fuerza); pon('mouthFunnel', fm, 0.45 if v in 'oóuú' else 0.0)
                if i + 1 < len(vs): pon('jawOpen', round(a + (b - a) * (i + 1) / len(vs)), 0.1 * fuerza)
            pon('jawOpen', b + 1, 0.03); pon('mouthFunnel', b + 1, 0.0)

    def cara(s, f, boca, cejas):
        v = dict(s.CARAS.get(boca, {})); v.update(s.CEJAS.get(cejas, {}))
        for g, claves in s.gestos.items():
            if g.startswith('eyeBlink'): continue
            val = v.get(g, 0.0)
            for kb in claves:
                if f > 2: kb.keyframe_insert('value', frame=f)
                kb.value = val; kb.keyframe_insert('value', frame=(f + 6) if f > 2 else 1)

    def saluda(s, f0, f1):
        """La mano levantada se balancea (saludo): gira el antebrazo alrededor del codo."""
        pb = s._hueso('lowerarm01.L')
        base = pb.rotation_quaternion.copy()
        for fr in range(f0 + 8, f1, 10):
            for k, ang in ((0, 14), (5, -14)):
                pb.rotation_quaternion = base @ Quaternion((0, 0, 1), math.radians(ang))
                pb.keyframe_insert('rotation_quaternion', frame=fr + k)

    def salta(s, f0, f1, alto=0.5, cada=12):
        b = s.cuerpo.location.copy()
        for fr in range(f0, f1, cada):
            s.cuerpo.location = b; s.cuerpo.keyframe_insert('location', frame=fr)
            s.cuerpo.location = b + Vector((0, 0, alto)); s.cuerpo.keyframe_insert('location', frame=fr + cada // 2)
        s.cuerpo.location = b; s.cuerpo.keyframe_insert('location', frame=f1)

    def tiembla(s, f, dur=0.9, amp=0.08, fps=30):
        b = s.cuerpo.location.copy()
        for k in range(0, int(dur * fps), 2):
            s.cuerpo.location = b + Vector(((amp if k % 4 else -amp) * 0.6, 0, 0)); s.cuerpo.keyframe_insert('location', frame=f + k)
        s.cuerpo.location = b; s.cuerpo.keyframe_insert('location', frame=f + int(dur * fps) + 1)

    def entra(s, f, desde='abajo'):
        """Entra en escena. 'izq'/'der': andando desde fuera del cuadro, de cara a donde va, y se gira al llegar.
        'pop'/'abajo': aparece y da un paso hacia delante (antes 'abajo' subía desde debajo del suelo y las entradas
        laterales eran un deslizamiento de 7 unidades en medio segundo: patinaba)."""
        if desde == 'quieto': return
        if desde in ('pop', 'abajo'):
            s.camina(f, f + 12, Vector((0, 0.7, 0)), aparece=True)
            return
        sentido = -1 if desde == 'izq' else 1
        d = s._fuera_de_cuadro(f + 10, sentido)
        n = max(12, round(d / (0.78 * s.alto) * 30))      # ≈ 0,78 alturas por segundo: paso tranquilo
        s.camina(max(2, f + 10 - n), f + 10, Vector((sentido * d, 0, 0)), aparece=True)

    def _puntos_suela(s):
        """Puntos de la suela (zapato o pie) en el espacio local del hueso que los mueve, por lado: la parte de abajo de
        todas las mallas pesadas a pie/dedos (no solo los huesos, que van por dentro: al levantar la punta o el talón,
        el borde de la suela baja más que el tobillo)."""
        if getattr(s, '_suela', None) is not None: return s._suela
        B = s.arm.data.bones; s._suela = {'L': [], 'R': []}
        Ainv = s.arm.matrix_local.inverted()
        for o in [s.piel] + list(s.mallas):
            if o.type != 'MESH' or not any(md.type == 'ARMATURE' and md.object == s.arm for md in o.modifiers): continue
            A = Ainv @ o.matrix_local; gn = {g.index: g.name for g in o.vertex_groups}
            for v in o.data.vertices:
                mejor, w = None, 0.0
                for g in v.groups:
                    n = gn.get(g.group, '')
                    if g.weight > w and (n.startswith('foot.') or n.startswith('toe')) and n in B: mejor, w = n, g.weight
                if mejor is None or w < 0.3: continue
                s._suela[mejor[-1]].append((mejor, A @ v.co))
        for k, pts in s._suela.items():          # me quedo con la capa de abajo (en reposo) y la aligero
            if not pts: continue
            zmin = min(p.z for _, p in pts); bajos = [(n, p) for n, p in pts if p.z < zmin + 0.03 * s.alto]
            paso = max(1, len(bajos) // 160)
            s._suela[k] = [(n, B[n].matrix_local.inverted() @ p) for n, p in bajos[::paso]]
        return s._suela

    def _suelo_pies(s, rot):
        """Altura (espacio del esqueleto) del punto más bajo de los pies con las rotaciones rot: suela real si la hay,
        si no tobillo y puntas de los dedos."""
        B = s.arm.data.bones; z = 1e9; suela = s._puntos_suela()
        for k in ('L', 'R'):
            raiz = f'upperleg01.{k}'; out = {}
            def m(n):
                if n in out: return out[n]
                b = B[n]
                M = b.matrix_local.copy() if n == raiz else m(b.parent.name) @ b.parent.matrix_local.inverted() @ b.matrix_local
                q = rot.get(n)
                if q is not None: M = M @ q.to_matrix().to_4x4()
                out[n] = M; return M
            if suela.get(k):
                for n, p in suela[k]: z = min(z, (m(n) @ p).z)
                continue
            for n in (f'foot.{k}', f'toe1-1.{k}', f'toe3-1.{k}', f'toe5-1.{k}'):
                if n not in B: continue
                M = m(n); z = min(z, M.translation.z, (M @ Vector((0, B[n].length, 0))).z)
        return z

    def _fuera_de_cuadro(s, f, sentido):
        """Cuánto hay que apartarse (en x) para quedar fuera del encuadre en el fotograma f."""
        from bpy_extras.object_utils import world_to_camera_view
        sc = bpy.context.scene; cam = sc.camera
        if not cam: return 2.5
        f_ant = sc.frame_current; sc.frame_set(f)
        b = s.raiz.matrix_world.translation.copy() if not s.raiz.animation_data else Vector(s.raiz.location)
        d = 1.5
        while d < 9:
            ok = True
            for dz in (0.15, 0.55, 0.95):
                p = b + Vector((sentido * d, 0, dz * s.alto))
                v = world_to_camera_view(sc, cam, p)
                margen = 0.19 * s.alto / max(0.5, v.z)        # media anchura de la persona, en fracción de pantalla (objetivo 30 mm)
                if 0 - margen < v.x < 1 + margen and v.z > 0: ok = False
            if ok: break
            d += 0.25
        sc.frame_set(f_ant)
        return d

    def camina(s, f0, f1, desde, aparece=False, brazos=None):
        """Va andando desde su sitio + `desde` hasta su sitio entre f0 y f1: ciclo de piernas (cadera, rodilla y
        tobillo), sube y baja de la cadera, de cara a donde va (si va de lado) y se gira al llegar."""
        b = s.raiz.location.copy(); desde = Vector(desde); dist = desde.length
        lado = abs(desde.x) > abs(desde.y)
        s.raiz.location = b + desde; s.raiz.keyframe_insert('location', frame=1); s.raiz.keyframe_insert('location', frame=f0)
        s.raiz.location = b; s.raiz.keyframe_insert('location', frame=f1)
        for c in s.raiz.animation_data.action.fcurves:
            if c.data_path == 'location':
                for kp in c.keyframe_points:
                    kp.interpolation = 'BEZIER'
                    kp.handle_left_type = kp.handle_right_type = 'AUTO_CLAMPED'
        if aparece and f0 > 1:
            for o in [s.piel] + s.mallas:
                o.hide_render = True; o.keyframe_insert('hide_render', frame=1); o.keyframe_insert('hide_render', frame=max(1, f0 - 1))
                o.hide_render = False; o.keyframe_insert('hide_render', frame=f0)
        if lado:   # de cara a donde va; al llegar se gira hacia la cámara (o hacia donde diga mira())
            yaw = math.radians(90 if desde.x < 0 else -90)
            s.raiz.rotation_euler = (0, 0, yaw); s.raiz.keyframe_insert('rotation_euler', frame=1); s.raiz.keyframe_insert('rotation_euler', frame=f1 - 3)
            s.raiz.rotation_euler = (0, 0, 0); s.raiz.keyframe_insert('rotation_euler', frame=f1 + 7)
            s._giro_llegada = (f0, f1 + 7)
        # ciclo de piernas: zancada ≈ 0,8 alturas
        zancada = 0.8 * s.alto; ciclos = max(0.5, dist / zancada)
        T = (f1 - f0) / ciclos
        def eje(n):
            pb = s._hueso(n); return pb.bone.matrix_local.to_3x3().col[0].to_3d(), (pb.bone.tail_local - pb.bone.head_local).normalized()
        def signo(n, quiere):          # qué sentido de giro (en X local) lleva la punta del hueso hacia `quiere`
            x, dvec = eje(n)
            return 1 if (Matrix.Rotation(0.2, 3, x) @ dvec).dot(Vector(quiere)) > dvec.dot(Vector(quiere)) else -1
        sg = {k: (signo(f'upperleg01.{k}', (0, -1, 0)), signo(f'lowerleg01.{k}', (0, 1, 0)), signo(f'foot.{k}', (0, 0, 1))) for k in ('L', 'R')}
        rest = Quaternion(); z_reposo = s._suelo_pies({})
        # un key por fotograma (y 6 más para asentarse) para que el pie más bajo no atraviese el suelo entre keys
        ASIENTA = 6
        for fr in range(f0, f1 + ASIENTA + 1):
            fase = 2 * math.pi * (min(fr, f1) - f0) / T
            if fr <= f1:
                amort = min(1.0, (fr - f0) / 4, (f1 - fr) / 4 + 0.25)      # arranca y para suave
            else:
                u = (fr - f1) / ASIENTA; amort = 0.25 * (1 - u * u * (3 - 2 * u))   # se asienta en reposo
            for k, ph in (('L', 0.0), ('R', math.pi)):
                cad = math.radians(24) * math.sin(fase + ph) * amort
                rod = math.radians(8 + 48 * max(0.0, math.cos(fase + ph)) ** 1.4) * amort
                tob = -0.4 * cad + 0.35 * rod
                for n, ang, sgn in ((f'upperleg01.{k}', cad, sg[k][0]), (f'lowerleg01.{k}', rod, sg[k][1]), (f'foot.{k}', tob, sg[k][2])):
                    pb = s._hueso(n); pb.rotation_quaternion = Quaternion((1, 0, 0), sgn * ang); pb.keyframe_insert('rotation_quaternion', frame=fr)
            # el pie más bajo siempre en el suelo: la cadera baja sola al abrir las piernas y ningún pie lo atraviesa
            rot = {}
            for k, ph in (('L', 0.0), ('R', math.pi)):
                for n in (f'upperleg01.{k}', f'lowerleg01.{k}', f'foot.{k}'):
                    rot[n] = s._hueso(n).rotation_quaternion.copy()
            s.cuerpo.location = Vector((0, 0, z_reposo - s._suelo_pies(rot))); s.cuerpo.keyframe_insert('location', frame=fr)
        # brazos: al andar van sueltos y se balancean al revés que las piernas; al llegar pasan a la pose que toque
        if brazos if brazos is not None else lado:
            Qn = s._cache_pose.get((s.quien, 'neutro')) or s.calcula_pose('neutro')
            s._cache_pose[(s.quien, 'neutro')] = Qn
            ac = s.arm.animation_data.action
            for k, ph in (('L', math.pi), ('R', 0.0)):
                for n in (f'upperarm01.{k}', f'upperarm02.{k}', f'lowerarm01.{k}', f'lowerarm02.{k}', f'wrist.{k}'):
                    if n not in Qn: continue
                    pb = s._hueso(n); vt = s._valor(n, f1 + 8)
                    for i in range(4):
                        c = ac.fcurves.find(f'pose.bones["{n}"].rotation_quaternion', index=i)
                        if not c: continue
                        for j in reversed([j for j, kp in enumerate(c.keyframe_points) if f0 - 1 <= kp.co.x <= f1 + 8]):
                            c.keyframe_points.remove(c.keyframe_points[j], fast=True)
                        c.update()
                    Bm = pb.bone.matrix_local.to_3x3()
                    for fr in list(range(f0, f1 + 1, 3)) + [f1]:
                        fase = 2 * math.pi * (fr - f0) / T
                        q = Qn[n]
                        if n.startswith('upperarm01'):
                            amort = min(1.0, (fr - f0) / 4, (f1 - fr) / 4 + 0.25)
                            R = Matrix.Rotation(math.radians(13) * math.sin(fase + ph) * amort, 3, 'X')
                            q = (Bm.inverted() @ R @ Bm).to_quaternion() @ q
                        pb.rotation_quaternion = q; pb.keyframe_insert('rotation_quaternion', frame=fr)
                    pb.rotation_quaternion = vt; pb.keyframe_insert('rotation_quaternion', frame=f1 + 8)
                    if f0 > 2:
                        pb.rotation_quaternion = Qn[n]; pb.keyframe_insert('rotation_quaternion', frame=f0 - 1)
        if f0 > 1:
            for k in ('L', 'R'):
                for n in (f'upperleg01.{k}', f'lowerleg01.{k}', f'foot.{k}'):
                    pb = s._hueso(n); pb.rotation_quaternion = rest; pb.keyframe_insert('rotation_quaternion', frame=1)
            s.cuerpo.keyframe_insert('location', frame=1)

    def sale(s, f, hacia='der'):
        b = s.raiz.location.copy(); off = Vector((8 if hacia == 'der' else -8, 0, 0))
        s.raiz.keyframe_insert('location', frame=f); s.raiz.location = b + off; s.raiz.keyframe_insert('location', frame=f + 12)

    def mira(s, f, grados):
        g = getattr(s, '_giro_llegada', None)
        if g and g[0] <= f <= g[1]: f = g[1]          # mientras entra andando mira hacia donde va; se gira al llegar
        s.raiz.rotation_euler = (0, 0, math.radians(grados)); s.raiz.keyframe_insert('rotation_euler', frame=f)

    def mano(s, lado=1):
        """(esqueleto, hueso) de la mano: lado>0 = mano de la derecha de la pantalla (su izquierda)."""
        return s.arm, 'wrist.L' if lado > 0 else 'wrist.R'

    # ── manos que agarran de verdad ──────────────────────────────────────────────────────────────────────────────────
    # Antes el objeto se dejaba «cerca» de la muñeca y los dedos seguían con el cierre de la pose: flotaba al lado de
    # la mano, los dedos no lo rodeaban y, si la pose señalaba, el índice salía recto a través del mango.
    # Ahora: el objeto se apoya en la palma con su mango cruzado como en un puño de verdad, y cada dedo se cierra
    # falange a falange hasta tocarlo (cuando una falange toca, se quedan quietas ella y las de detrás; las de delante
    # siguen cerrando: así abraza el mango). Mientras lo sujeta, esa mano no la cambian las poses.
    #
    # Marco de la mano (espacio del esqueleto con la mano en reposo; va rígido con el hueso de la muñeca):
    #   X → hacia el índice (desde el meñique) · Y → hacia los dedos · Z → normal de la palma (hacia donde cierran)
    def marco_mano(s, lado):
        B = s.arm.data.bones
        W = B[f'wrist.{lado}'].head_local
        K = [B[f'finger{d}-1.{lado}'].head_local for d in (2, 3, 4, 5)]
        Y = (K[1] - W).normalized()
        X = K[0] - K[3]; X = (X - Y * X.dot(Y)).normalized()
        z = B[f'finger3-1.{lado}'].matrix_local.col[2].to_3d()        # +giro en X cierra el dedo hacia su eje Z
        Z = (z - Y * z.dot(Y) - X * z.dot(X)).normalized()
        C = W.lerp(sum(K, Vector()) / 4, 0.62)
        return C, X, Y, Z

    def medidas_mano(s, lado):
        """(distancia del plano de los huesos a la piel de la palma, {falange: radio}) medidas en la malla."""
        if not hasattr(s, '_med'): s._med = {}
        if lado in s._med: return s._med[lado]
        C, X, Y, Z = s.marco_mano(lado)
        B = s.arm.data.bones
        idx = {g.index: g.name for g in s.piel.vertex_groups}
        meta = {f'metacarpal{i}.{lado}' for i in range(1, 5)}
        fal = {f'finger{d}-{k}.{lado}' for d in range(1, 6) for k in (1, 2, 3)}
        palma = []; radios = {n: [] for n in fal}
        for v in s.piel.data.vertices:
            pesos = {idx[g.group]: g.weight for g in v.groups if g.group in idx}
            if sum(w for n, w in pesos.items() if n in meta) > 0.6: palma.append((v.co - C).dot(Z))
            for n, w in pesos.items():
                if n in fal and w > 0.6:
                    b = B[n]; a = b.head_local; d = b.tail_local - a
                    t = max(0.0, min(1.0, (v.co - a).dot(d) / d.length_squared)); radios[n].append((v.co - (a + d * t)).length)
        palma = float(np.percentile(palma, 96)) if palma else 0.012 * s.alto
        r = {n: float(np.median(x)) if x else 0.006 * s.alto for n, x in radios.items()}
        s._med[lado] = (palma, r)
        return s._med[lado]

    def _fk_mano(s, lado, rot):
        """Matrices (espacio del esqueleto, muñeca en reposo) de los huesos de la mano con las rotaciones rot."""
        B = s.arm.data.bones; out = {}; raiz = f'wrist.{lado}'
        def m(n):
            if n in out: return out[n]
            b = B[n]
            M = b.matrix_local.copy() if n == raiz else m(b.parent.name) @ b.parent.matrix_local.inverted() @ b.matrix_local
            q = rot.get(n)
            if q is not None: M = M @ q.to_matrix().to_4x4()
            out[n] = M; return M
        return m

    def _cierra(s, lado, distancia, dedos=(1, 2, 3, 4, 5), limites=None, paso=2.0, holgura=0.0, eje_pulgar=None, centro=None):
        """Cierra cada dedo hasta tocar (distancia(p) = distancia con signo al objeto). Devuelve {hueso: Quaternion}.
        eje_pulgar: dirección del mango (espacio del esqueleto, mano en reposo). Si se da, la primera falange del pulgar
        gira alrededor de un eje paralelo al mango (lo rodea por encima de los dedos, como en un puño de verdad) en vez
        de doblarse sin más, que lo dejaba tieso a lo largo del mango. centro: un punto del eje del mango.
        Un dedo que ya roza el objeto con la mano abierta (el pulgar contra el aro de la lupa) no se queda clavado
        ahí: sólo para cuando se acerca más."""
        palma, R = s.medidas_mano(lado); B = s.arm.data.bones
        lim = limites or {1: (40, 55, 65), 2: (88, 100, 75), 3: (90, 100, 75), 4: (90, 100, 75), 5: (90, 100, 75)}
        rot = {}
        X = Vector((1, 0, 0))
        def puntos(m, n):
            M = m(n); h0 = M.translation; t0 = M @ Vector((0, B[n].length, 0))
            return [h0.lerp(t0, k / 4) for k in range(5)]
        for d in dedos:
            nombres = [f'finger{d}-{k}.{lado}' for k in (1, 2, 3)]
            ejes = [X, X, X]; L = lim[d]
            if d == 1 and eje_pulgar is not None:
                continue                      # el pulgar va al final, cuando ya están cerrados los otros dedos
            a = [0.0, 0.0, 0.0]; quieto = [False] * 3
            m0 = s._fk_mano(lado, {}); d0 = [min(distancia(p) for p in puntos(m0, n)) for n in nombres]
            for _ in range(200):
                if all(quieto): break
                prev = list(a)
                for j in range(3):
                    if not quieto[j]: a[j] = min(a[j] + paso, L[j])
                m = s._fk_mano(lado, {n: Quaternion(e, math.radians(x)) for n, e, x in zip(nombres, ejes, a)})
                toca = -1
                for j, n in enumerate(nombres):
                    dj = min(distancia(p) for p in puntos(m, n))
                    if dj < R[n] + holgura and (d0[j] >= R[n] + holgura or dj < d0[j] - 1e-4): toca = j
                if toca >= 0:
                    for j in range(toca + 1):
                        if not quieto[j]: a[j] = prev[j]
                        quieto[j] = True
                for j in range(3):
                    if a[j] >= L[j]: quieto[j] = True
            for n, e, x in zip(nombres, ejes, a): rot[n] = Quaternion(e, math.radians(x))
        if 1 in dedos and eje_pulgar is not None:
            rot.update(s._pulgar_envuelve(lado, distancia, rot, Vector(eje_pulgar), Vector(centro), holgura))
        return rot

    def _pulgar_envuelve(s, lado, distancia, rot, u, c0, holgura=0.0):
        """Pulgar de un puño de verdad: rodea el mango por el lado contrario a los dedos y su yema descansa sobre la
        falange media del índice (o del corazón), sin atravesar el mango. Búsqueda en rejilla sobre la base del pulgar
        (doblar y acercar) y el cierre de sus dos falanges."""
        palma, R = s.medidas_mano(lado); B = s.arm.data.bones
        n1, n2, n3 = (f'finger1-{k}.{lado}' for k in (1, 2, 3))
        m = s._fk_mano(lado, rot)
        def mid(n):
            M = m(n); return (M.translation + M @ Vector((0, B[n].length, 0))) / 2
        # dónde debe quedar la yema: encima de la falange media del índice, por fuera (lejos del eje del mango)
        obj = []
        for dd in (2, 3):
            q = mid(f'finger{dd}-2.{lado}'); w = q - c0; rad = (w - u * w.dot(u)).normalized()
            obj.append(q + rad * (R[f'finger{dd}-2.{lado}'] + R[n3]) * 0.9)
        meta = 0.65 * obj[0] + 0.35 * obj[1]
        mejor = None
        def puntos(mm, n):
            M = mm(n); h0 = M.translation; t0 = M @ Vector((0, B[n].length, 0))
            return [h0.lerp(t0, k / 4) for k in range(5)]
        for fx in range(-20, 61, 5):
            for fz in range(-50, 51, 5):
                q1 = Quaternion((1, 0, 0), math.radians(fx)) @ Quaternion((0, 0, 1), math.radians(fz))
                for f2 in range(0, 56, 5):
                    f3 = min(65, f2 * 1.2)
                    r2 = {n1: q1, n2: Quaternion((1, 0, 0), math.radians(f2)), n3: Quaternion((1, 0, 0), math.radians(f3))}
                    mm = s._fk_mano(lado, {**rot, **r2})
                    M3 = mm(n3); yema = (M3.translation + M3 @ Vector((0, B[n3].length, 0))) / 2
                    coste = (yema - meta).length
                    if mejor is not None and coste >= mejor[0]: continue
                    pen = min(distancia(p) - R[n] - holgura for n in (n1, n2, n3) for p in puntos(mm, n))
                    if pen < -0.004 * s.alto: continue
                    mejor = (coste, r2)
        return mejor[1] if mejor else {}

    def _fija_dedos(s, lado, rot, f0, f1=None, trans=5):
        """Las rotaciones rot mandan en esa mano entre f0 y f1 (se cierra en `trans` fotogramas y se abre al soltar)."""
        if not s.arm.animation_data or not s.arm.animation_data.action:
            for n in rot: s._hueso(n).keyframe_insert('rotation_quaternion', frame=1)
        ac = s.arm.animation_data.action
        for n, q in rot.items():
            pb = s._hueso(n)
            antes = s._valor(n, f0 - trans); despues = s._valor(n, f1 + trans) if f1 else None
            for i in range(4):
                c = ac.fcurves.find(f'pose.bones["{n}"].rotation_quaternion', index=i)
                if not c: continue
                hi = (f1 + trans) if f1 else 1e9
                for i in reversed([i for i, k in enumerate(c.keyframe_points) if f0 - trans < k.co.x < hi]):
                    c.keyframe_points.remove(c.keyframe_points[i], fast=True)
                c.update()
            if f0 - trans >= 1:
                pb.rotation_quaternion = antes; pb.keyframe_insert('rotation_quaternion', frame=f0 - trans)
            pb.rotation_quaternion = q; pb.keyframe_insert('rotation_quaternion', frame=max(1, f0))
            if f1:
                pb.keyframe_insert('rotation_quaternion', frame=f1)
                pb.rotation_quaternion = despues; pb.keyframe_insert('rotation_quaternion', frame=f1 + trans)

    def agarra(s, obj, lado=1, f=1, hasta=None, punto=(0, 0, 0), eje=(0, 0, 1), frente=(0, 1, 0), oblicuo=20.0, giro=0.0,
               dx=0.0, dy=0.0, radio=None, dedos=(1, 2, 3, 4, 5), limites=None, holgura=0.0, cierre_libre=None, A=None):
        """Pone obj en la mano (lado>0: su izquierda = derecha de pantalla) cogido de verdad, desde el fotograma f
        (hasta `hasta`, si lo suelta). Ejes en coordenadas locales de obj:
          punto  → el sitio por donde se coge (centro del mango)       · eje → a lo largo del mango, hacia la cabeza
          frente → la cara del objeto que se apoya en la palma         · oblicuo → grados que cruza el mango en diagonal
          giro   → vuelta del objeto alrededor del mango                · dx, dy → desplazar en la mano (X índice, Y dedos)
        cierre_libre: {dedo: cierre 0..1} para dedos que no tocan el objeto (p. ej. el meñique fuera)."""
        if A is None: A = s.prepara_agarre(obj, lado, punto, eje, frente, oblicuo, giro, dx, dy, radio, dedos, limites, holgura, cierre_libre)
        L, M, rot = A['L'], A['M'], A['rot']
        s._fija_dedos(L, rot, f, hasta)
        # colocar: con la muñeca como esté en el fotograma f, y colgado del hueso
        sc = bpy.context.scene; f_ant = sc.frame_current
        sc.frame_set(f); bpy.context.view_layer.update()
        wb = f'wrist.{L}'; pb = s.arm.pose.bones[wb]
        obj.matrix_world = s.arm.matrix_world @ pb.matrix @ s.arm.data.bones[wb].matrix_local.inverted() @ M
        bpy.context.view_layer.update()
        mw = obj.matrix_world.copy()
        obj.parent = s.arm; obj.parent_type = 'BONE'; obj.parent_bone = wb
        bpy.context.view_layer.update(); obj.matrix_world = mw
        sc.frame_set(f_ant)
        if not hasattr(s, 'agarres'): s.agarres = []
        s.agarres.append(dict(obj=obj, lado=L, f=f, hasta=hasta, rot=rot))
        return obj

    def resuelve_pose(s, nombre, lado, A, punto_obj, objetivo, its=5):
        """Corrige la muñeca del brazo `lado` en la pose `nombre` para que el punto `punto_obj` (coordenadas de obj)
        del objeto cogido con el agarre A caiga en `objetivo` (espacio del esqueleto). Devuelve el error final."""
        L = 'L' if lado > 0 else 'R'; sx = 1 if L == 'L' else -1
        spec = s.POSES[nombre][L] = dict(_spec(s.POSES[nombre][L]))
        e = Vector()
        for _ in range(its):
            s._cache_pose.pop((s.quien, nombre), None)
            Q = s.calcula_pose(nombre)
            for n, q in Q.items(): s._hueso(n).rotation_quaternion = q
            bpy.context.view_layer.update()
            Mw = s.arm.pose.bones[f'wrist.{L}'].matrix
            p = Mw @ s.arm.data.bones[f'wrist.{L}'].matrix_local.inverted() @ A['M'] @ Vector(punto_obj)
            e = Vector(objetivo) - p
            m = list(spec['m']); m[0] += sx * e.x / s.alto; m[1] += e.y / s.alto; m[2] += e.z / s.alto
            spec['m'] = tuple(m)
            s._pose_en_reposo()
            if e.length < 1e-4: break
        s._cache_pose.pop((s.quien, nombre), None)
        return e.length

    def mano_para(s, lado, M_obj, A):
        """(dedos, palma, muñeca) — en el espacio del cuerpo, x hacia fuera, como en POSES — para que esta mano coja con
        el agarre A un objeto colocado en M_obj (espacio del esqueleto). Sirve para pasarse un objeto de una mano a
        otra sin que salte: se calcula la mano que lo recibe justo donde está."""
        L = 'L' if lado > 0 else 'R'; sx = 1 if L == 'L' else -1
        Bw = s.arm.data.bones[f'wrist.{L}'].matrix_local
        Wa = M_obj @ A['M'].inverted() @ Bw
        C, X, Y, Z = s.marco_mano(L)
        R = Wa.to_3x3() @ Bw.to_3x3().inverted()
        Yn = R @ Y; Zn = R @ Z
        hombro = s.arm.data.bones[f'upperarm01.{L}'].head_local
        w = (Wa.translation - hombro) / s.alto
        return (sx * Yn.x, Yn.y, Yn.z), (sx * Zn.x, Zn.y, Zn.z), (sx * w.x, w.y, w.z)

    def prepara_agarre(s, obj, lado=1, punto=(0, 0, 0), eje=(0, 0, 1), frente=(0, 1, 0), oblicuo=20.0, giro=0.0, dx=0.0, dy=0.0,
                       radio=None, dedos=(1, 2, 3, 4, 5), limites=None, holgura=0.0, cierre_libre=None):
        """Dónde queda obj en la mano (matriz M: de obj a la mano en reposo) y cómo se cierran los dedos (rot)."""
        L = 'L' if lado > 0 else 'R'
        C, X, Y, Z = s.marco_mano(L); palma, R = s.medidas_mano(L)
        ob = math.radians(oblicuo)
        u = (X * math.cos(ob) + Y * math.sin(ob)).normalized()
        Zr = Quaternion(u, math.radians(giro)) @ (Z - u * Z.dot(u)).normalized()
        Rm = _orienta(eje, frente, u, -Zr)          # «frente» sale de la palma: mira hacia -Z (hacia la mano)
        # cómo es por dentro: las mallas de obj en sus coordenadas locales
        Vl, Pl = _malla_local(obj)
        p0 = Vector(punto); e = Vector(eje).normalized()
        if radio is None:
            cerca = [Rm @ (v - p0) for v in Vl if abs((v - p0).dot(e)) < 0.06 * s.alto]
            radio = max((-w.dot(Z) for w in cerca), default=0.02 * s.alto)
        destino = C + Z * (palma + radio) + X * dx + Y * dy
        M = Matrix.Translation(destino - Rm @ p0) @ Rm.to_4x4()
        from mathutils.bvhtree import BVHTree
        bvh = BVHTree.FromPolygons([M @ v for v in Vl], Pl)
        def distancia(p):
            loc, nor, i, dist = bvh.find_nearest(p)
            if loc is None: return 1e9
            return dist if (p - loc).dot(nor) >= 0 else -dist
        rot = s._cierra(L, distancia, dedos=dedos, limites=limites, holgura=holgura, eje_pulgar=u, centro=destino)
        for d, c in (cierre_libre or {}).items():
            for k in (1, 2, 3):
                rot[f'finger{d}-{k}.{L}'] = Quaternion((1, 0, 0), math.radians((55 if d > 1 else 30) * c * (1.0 if k > 1 else 0.85)))
        return dict(L=L, M=M, rot=rot, radio=radio, palma=palma)


def _spec(spec):
    """Brazo de una pose: tupla antigua (muñeca, codo, cierre[, índice]) o dict con m, codo, cierre, indice, pulgar,
    dedos y palma (hacia dónde apuntan los dedos y hacia dónde mira la palma; x hacia fuera, como la muñeca)."""
    if isinstance(spec, dict): return spec
    d = dict(m=spec[0], codo=spec[1], cierre=spec[2])
    if len(spec) > 3: d['indice'] = spec[3]
    return d


def _orienta(eje_l, frente_l, eje_w, frente_w):
    """Rotación (3×3) que lleva los ejes locales (eje, frente) a las direcciones (eje_w, frente_w)."""
    def base(a, b):
        a = Vector(a).normalized(); b = Vector(b); b = (b - a * b.dot(a)).normalized(); c = a.cross(b)
        return Matrix((a, b, c)).transposed()
    A = base(eje_l, frente_l); Bm = base(eje_w, frente_w)
    return Bm @ A.transposed()


def _malla_local(obj):
    """Vértices y caras de todas las mallas de obj (y sus hijos) en las coordenadas locales de obj."""
    def rel(o):
        return Matrix.Identity(4) if o is obj else rel(o.parent) @ o.matrix_local
    V, P = [], []
    for o in [obj] + list(obj.children_recursive):
        if o.type != 'MESH': continue
        T = rel(o); b = len(V)
        V += [T @ v.co for v in o.data.vertices]
        P += [[b + i for i in p.vertices] for p in o.data.polygons]
    return V, P


def en_la_mano_h(obj, h, lado=1, off=(0, -0.05, 0), giro=(0, 0, 0), f=None):
    """Pega un objeto a la mano de una persona (sigue al brazo en cada pose)."""
    arm, hueso = h.mano(lado)
    sc = bpy.context.scene; f0 = sc.frame_current
    sc.frame_set(f if f is not None else sc.frame_end); bpy.context.view_layer.update()
    pb = arm.pose.bones[hueso]
    M = arm.matrix_world @ pb.matrix
    p = M @ Vector((0, pb.length, 0))
    obj.location = (p.x + off[0], p.y + off[1], p.z + off[2]); obj.rotation_euler = tuple(math.radians(g) for g in giro)
    bpy.context.view_layer.update()
    mw = obj.matrix_world.copy()
    obj.parent = arm; obj.parent_type = 'BONE'; obj.parent_bone = hueso
    bpy.context.view_layer.update()
    obj.matrix_world = mw
    sc.frame_set(f0)
    return obj


# ── una mano suelta (primeros planos: el dedo que toca la pantalla) ─────────────────────────────────────────────────
def mano_suelta(ficha, punta, direccion=(-0.45, 0.35, 0.82), giro=0.0, largo=2.3, contorno=None, tinta=0.004, nombre='mano'):
    """La mano izquierda de una persona (con su manga) señalando con el índice, sin el resto del cuerpo.
    punta: dónde queda la yema del índice; direccion: hacia dónde apunta el antebrazo→dedo; giro: grados alrededor de
    esa dirección (enseña el dorso o el canto); largo: de la muñeca a la yema, en unidades de la escena.
    Devuelve el vacío que la mueve (animar su location/rotation como un objeto más) y la persona."""
    alto = largo / 0.098
    f = dict(ficha); f['pelo'] = None
    h = Humano(nombre, f, 0, 0, alto=alto, suelo=0.0, contorno=contorno, tinta=tinta)
    # pose: brazo izquierdo estirado al frente, índice estirado, el resto cerrado y el pulgar recogido
    Humano.POSES['toque'] = dict(L=((0.16, -0.24, 0.03), (0.3, 0.6, -1), 0.95, 0.0), R=((0.026, -0.021, -0.262), (0.3, 0.6, -0.4), 0.35),
                                 cara='sonrisa', cejas='normal')
    h.pose(1, 'toque', dur=1)
    # sólo se pinta del codo a la punta de los dedos (piel y manga)
    huesos = ['lowerarm01.L', 'lowerarm02.L', 'wrist.L', 'upperarm02.L', 'upperarm01.L'] + [b.name for b in h.arm.data.bones if b.name.endswith('.L') and (b.name.startswith('finger') or b.name.startswith('metacarpal'))]
    for o in [h.piel] + h.mallas:
        if o is not h.piel and not o.name.startswith(f'{nombre}-ropa0'):
            o.hide_render = True; o.hide_viewport = True; continue
        vg = o.vertex_groups.new(name='mano-visible')
        sel = set()
        for b in huesos:
            g = o.vertex_groups.get(b)
            if not g: continue
            for v in o.data.vertices:
                for e in v.groups:
                    if e.group == g.index and e.weight > (0.35 if o is h.piel else 0.02): sel.add(v.index)
        vg.add(list(sel), 1.0, 'REPLACE')
        mk = o.modifiers.new('mano', 'MASK'); mk.vertex_group = 'mano-visible'
        o.modifiers.move(o.modifiers.find('mano'), 1)
    if getattr(h, 'logo', None): h.logo.hide_render = True
    bpy.context.view_layer.update()
    # dónde queda la yema y hacia dónde apunta, con la pose puesta
    pb_t = h.arm.pose.bones['finger2-3.L']; pb_w = h.arm.pose.bones['wrist.L']
    mw = h.arm.matrix_world
    yema = mw @ pb_t.tail; muneca = mw @ pb_w.head
    actual = (yema - muneca).normalized(); d = Vector(direccion).normalized()
    q = actual.rotation_difference(d)
    q = Quaternion(d, math.radians(giro)) @ q
    piv = bpy.data.objects.new(nombre + '-pivote', None); bpy.context.collection.objects.link(piv)
    piv.location = Vector(punta)
    # la persona cuelga del pivote de forma que la yema cae en el pivote y el brazo apunta en «direccion»
    h.raiz.parent = piv
    h.raiz.matrix_parent_inverse = Matrix()
    rot = q.to_matrix().to_4x4()
    h.raiz.matrix_basis = rot @ Matrix.Translation(-yema)
    h.pivote = piv
    return piv, h


# ── objetos que se cogen con la mano: el modelo y por dónde se coge ─────────────────────────────────────────────────
# Cada función devuelve (objeto, agarre) — agarre son los argumentos de Humano.agarra/prepara_agarre — y, si hace
# falta, puntos útiles del objeto (en sus coordenadas locales) para colocarlo donde se quiere en la pose.
def objeto_lupa(alto=0.65, nombre='lupa'):
    """Lupa de Poly Haven (magnifying_glass_01) con el cristal transparente (en el modelo es un disco azul opaco
    que tapaba la cara entera). Se coge por el centro del mango, con el aro hacia el lado del pulgar."""
    from opus_poly import modelo
    from opus_lib import luz_mat
    o = modelo('magnifying_glass_01', (0, 0, 0), alto=alto, sombra=False, nombre=nombre)
    c = Vector((0, 0, 0.75 * alto)); r = 0.205 * alto        # centro del cristal y radio por dentro del aro
    cristal = luz_mat('#eaf8ff', 1.0, alpha=0.16)
    for m in o.children_recursive:
        if m.type != 'MESH': continue
        me = m.data
        if cristal.name not in [x.name for x in me.materials if x]: me.materials.append(cristal)
        i = [x.name for x in me.materials if x].index(cristal.name)
        T = m.matrix_local
        for p in me.polygons:
            if all(math.hypot(*(((T @ me.vertices[v].co) - c).xz)) < r for v in p.vertices): p.material_index = i
    return o, dict(punto=(0, 0, 0.233 * alto), eje=(0, 0, 1), frente=(1, 0, 0), oblicuo=20), dict(lente=(0, 0, 0.75 * alto))


def objeto_llave(alto=1.0, nombre='llave'):
    """Llave grifa de Poly Haven (pipe_wrench): se coge por el mango (la mitad de abajo), la cabeza hacia el pulgar.
    El mango es una barra plana: la palma se apoya en su canto y la cara de la llave queda de perfil a la palma."""
    from opus_poly import modelo
    o = modelo('pipe_wrench', (0, 0, 0), alto=alto, giro=90, sombra=False, nombre=nombre)
    k = alto / 1.1
    return o, dict(punto=(0, 0.053 * k, 0.24 * alto), eje=(0, 0, 1), frente=(0, 1, 0), oblicuo=15), dict(cabeza=(0, 0, 0.8 * alto))
