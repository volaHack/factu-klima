# BLENDER (bpy, la misma API que maneja Blender MCP): dibuja las facturas de la simulación de Rapier.
# Motor Workbench (rápido y sin tarjeta gráfica) con contorno de tinta: casa con el estilo pegatina de los reels.
#   venv-bpy/bin/python motor/clips/render-facturas.py <fisica.json> <salida.mp4>
import bpy, json, sys, math, os, subprocess, tempfile
fis, salida = sys.argv[-2], sys.argv[-1]
D = json.load(open(fis))
bpy.ops.wm.read_factory_settings(use_empty=True)
s = bpy.context.scene
s.render.engine = 'BLENDER_WORKBENCH'
s.display.shading.light = 'STUDIO'; s.display.shading.color_type = 'MATERIAL'
s.display.shading.show_object_outline = True; s.display.shading.object_outline_color = (0.17, 0.05, 0.09)
s.display.shading.show_shadows = True; s.display.shading.shadow_intensity = 0.35
s.display.shading.show_cavity = True
s.render.resolution_x, s.render.resolution_y, s.render.fps = 1080, 1920, 30
s.render.film_transparent = False
s.world = bpy.data.worlds.new('m'); s.world.color = (0.047, 0.006, 0.02)
s.frame_start, s.frame_end = 1, len(D['fotogramas'])
def mat(nombre, rgb):
    m = bpy.data.materials.new(nombre); m.diffuse_color = (*rgb, 1); return m
BLANCO, ROSA, GRIS, AMA, SUELO = mat('b', (1, .98, .95)), mat('r', (1, .2, .45)), mat('g', (.55, .5, .52)), mat('a', (1, .78, .1)), mat('s', (.06, .008, .03))
bpy.ops.mesh.primitive_plane_add(size=30); bpy.context.object.data.materials.append(SUELO)
def caja(nombre, sx, sy, sz, x, y, z, m, padre=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z)); o = bpy.context.object; o.scale = (sx, sy, sz); o.name = nombre
    o.data.materials.append(m)
    if padre: o.parent = padre
    return o
facturas = []
for i in range(D['n']):
    f = caja(f'f{i}', .84, 1.2, .024, 0, 0, 0, BLANCO)
    f.rotation_mode = 'QUATERNION'
    # dibujo de la factura: cabecera de color, renglones y el total resaltado (en coordenadas locales de la caja)
    caja(f'h{i}', 1.0, .14, .6, 0, .38, .6, ROSA if i % 3 else AMA, f)
    for k in range(4): caja(f'l{i}{k}', .7, .025, .6, -.05, .18 - k * .11, .6, GRIS, f)
    caja(f't{i}', .32, .07, .6, .2, -.36, .6, AMA if i % 3 else ROSA, f)
    facturas.append(f)
for fr, estado in enumerate(D['fotogramas'], start=1):
    for f, (x, y, z, w, qx, qy, qz) in zip(facturas, estado):
        f.location = (x, y, z); f.rotation_quaternion = (w, qx, qy, qz)
        f.keyframe_insert('location', frame=fr); f.keyframe_insert('rotation_quaternion', frame=fr)
bpy.ops.object.camera_add(location=(0, -5.2, 6.8)); cam = bpy.context.object
cam.rotation_euler = (math.radians(38), 0, 0); cam.data.lens = 30; cam.location.z = 6.2; s.camera = cam
# el montón queda en la mitad de abajo (la de arriba es para el rótulo): se desplaza el encuadre
cam.data.shift_y = 0.3
tmp = tempfile.mkdtemp(); s.render.filepath = tmp + '/f'
s.render.image_settings.file_format = 'PNG'
bpy.ops.render.render(animation=True)
subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-framerate', '30', '-i', tmp + '/f%04d.png', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', salida], check=True)
print('✓ blender →', salida)
