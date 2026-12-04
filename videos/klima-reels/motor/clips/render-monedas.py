# BLENDER: monedas de oro con la «K» de Klima, con fondo TRANSPARENTE, para ponerlas por delante del personaje.
# Workbench con contorno de tinta (estilo pegatina). Sale un .webm VP9 con canal alfa.
#   venv-bpy/bin/python motor/clips/render-monedas.py <fisica.json> <salida.webm> [ancho=1080] [alto=1920]
import bpy, json, sys, math, subprocess, tempfile
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
fis, salida = args[0], args[1]
D = json.load(open(fis))
bpy.ops.wm.read_factory_settings(use_empty=True)
s = bpy.context.scene
s.render.engine = 'BLENDER_WORKBENCH'
sh = s.display.shading
sh.light = 'MATCAP'; sh.studio_light = 'metal_shiny.exr'; s.view_settings.view_transform = 'Standard'; sh.color_type = 'MATERIAL'; sh.show_object_outline = True; sh.object_outline_color = (0.17, 0.05, 0.09)
sh.show_cavity = False
s.render.resolution_x, s.render.resolution_y, s.render.fps = 1080, 1920, 30
s.render.film_transparent = True
s.frame_start, s.frame_end = 1, len(D['fotogramas'])
def mat(n, rgb): m = bpy.data.materials.new(n); m.diffuse_color = (*rgb, 1); m.metallic = 0.0; m.roughness = 0.3; return m
ORO, CANTO, VINO = mat('oro', (1, .7, .12)), mat('canto', (.9, .52, .08)), mat('vino', (.55, .08, .22))
monedas = []
for i in range(D['n']):
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=.42, depth=.1); c = bpy.context.object
    c.data.materials.append(ORO); c.rotation_mode = 'QUATERNION'
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=.43, depth=.06); a = bpy.context.object; a.data.materials.append(CANTO); a.parent = c
    for lado in (1, -1):
        bpy.ops.object.text_add(); t = bpy.context.object; t.data.body = '€'
        t.data.extrude = .015; t.data.align_x = 'CENTER'; t.data.align_y = 'CENTER'; t.scale = (.5, .5, .5)
        t.location = (0, 0, .055 * lado); t.rotation_euler = (0 if lado > 0 else math.pi, 0, 0); t.data.materials.append(VINO); t.parent = c
    monedas.append(c)
for fr, est in enumerate(D['fotogramas'], start=1):
    for c, (x, y, z, w, qx, qy, qz) in zip(monedas, est):
        c.location = (x, y, z); c.rotation_quaternion = (w, qx, qy, qz)
        c.keyframe_insert('location', frame=fr); c.keyframe_insert('rotation_quaternion', frame=fr)
bpy.ops.object.camera_add(location=(0, -9, 1.5), rotation=(math.radians(90), 0, 0)); cam = bpy.context.object
cam.data.lens = 30; s.camera = cam
tmp = tempfile.mkdtemp(); s.render.filepath = tmp + '/f'; s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGBA'
bpy.ops.render.render(animation=True)
subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-framerate', '30', '-i', tmp + '/f%04d.png', '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', '30', '-row-mt', '1', '-auto-alt-ref', '0', salida], check=True)
print('✓ monedas 3D →', salida)
