# BLENDER: la moneda de Klima, grande, girando y brillando, con fondo transparente (para el cierre de los reels).
#   venv-bpy/bin/python motor/clips/render-moneda-klima.py <salida.webm> [segundos=3]
import bpy, sys, math, subprocess, tempfile
args = sys.argv[1:]; salida = args[0]; seg = float(args[1]) if len(args) > 1 else 3.0
bpy.ops.wm.read_factory_settings(use_empty=True)
s = bpy.context.scene; s.render.engine = 'BLENDER_WORKBENCH'
sh = s.display.shading; sh.light = 'MATCAP'; sh.studio_light = 'metal_shiny.exr'; s.view_settings.view_transform = 'Standard'; sh.color_type = 'TEXTURE'; sh.show_object_outline = True
sh.object_outline_color = (0.17, 0.05, 0.09); sh.show_specular_highlight = True; sh.show_cavity = True
s.render.resolution_x, s.render.resolution_y, s.render.fps = 1080, 1920, 30; s.render.film_transparent = True
n = int(seg * 30); s.frame_start, s.frame_end = 1, n
def mat(nm, rgb): m = bpy.data.materials.new(nm); m.diffuse_color = (*rgb, 1); m.metallic = 0.0; m.roughness = .3; return m
bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=1, depth=.2); c = bpy.context.object
c.data.materials.append(mat('oro', (1, .7, .12)))
for zz in (.1, -.1):
    bpy.ops.mesh.primitive_torus_add(major_radius=.86, minor_radius=.045); t0 = bpy.context.object
    t0.data.materials.append(mat('aro', (.86, .55, .08))); t0.parent = c; t0.location = (0, 0, zz)
# Cara de la moneda: el icono OFICIAL de Klima (public/icon-512.png), nunca un logo dibujado con código
import bmesh, os
ICONO = os.path.normpath(os.path.join(os.path.dirname(__file__), '../../../../Sistema-Verifactu-Facturación/facturacion-app/public/icon-512.png'))
img = bpy.data.images.load(ICONO)
def cara(lado):
    me = bpy.data.meshes.new('cara'); bm = bmesh.new(); N = 96; R = .8
    vs = [bm.verts.new((R * math.cos(2 * math.pi * i / N), R * math.sin(2 * math.pi * i / N), 0)) for i in range(N)]
    f = bm.faces.new(vs if lado > 0 else vs[::-1]); uv = bm.loops.layers.uv.new()
    for l in f.loops:
        x, y = l.vert.co.x / R, l.vert.co.y / R
        l[uv].uv = (.5 + .5 * x * (1 if lado > 0 else -1) * .92, .5 + .5 * y * .92)
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new('cara', me); bpy.context.collection.objects.link(ob)
    m = bpy.data.materials.new('icono'); m.use_nodes = True; tex = m.node_tree.nodes.new('ShaderNodeTexImage'); tex.image = img
    bsdf = m.node_tree.nodes['Principled BSDF']; m.node_tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    m.node_tree.nodes.active = tex; me.materials.append(m); ob.parent = c; ob.location = (0, 0, .102 * lado)
for lado in (1, -1): cara(lado)
c.rotation_mode = 'XYZ'
for f in range(1, n + 1):
    k = (f - 1) / (n - 1)
    c.rotation_euler = (math.radians(90), 0, math.radians(360 * 1.5 * (1 - (1 - k) ** 2)))
    c.location = (0, 0, .25 * math.sin(k * math.pi * 2))
    c.keyframe_insert('rotation_euler', frame=f); c.keyframe_insert('location', frame=f)
bpy.ops.object.camera_add(location=(0, -7.5, 0.6), rotation=(math.radians(90), 0, 0)); s.camera = bpy.context.object; s.camera.data.lens = 50
tmp = tempfile.mkdtemp(); s.render.filepath = tmp + '/f'; s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGBA'
bpy.ops.render.render(animation=True)
subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-framerate', '30', '-i', tmp + '/f%04d.png', '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', '30', '-row-mt', '1', '-auto-alt-ref', '0', salida], check=True)
print('✓ moneda Klima 3D →', salida)
