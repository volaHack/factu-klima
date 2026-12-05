# Previsualización rápida del reel entero para revisarlo del tirón ANTES del render bueno: mitad de resolución
# (360×640) y una sola muestra. Se puede reanudar (no repite fotogramas hechos).
#   ~/herramientas/venv-bpy/bin/python render_preview.py -- <archivo.blend> <carpeta_salida> [desde] [hasta]
# Luego post.py con un JSON cuya «carpeta» sea esa carpeta (post.py lo escala a 1080×1920, titular y sonido incluidos).
import bpy, os, sys
a = sys.argv[sys.argv.index('--') + 1:]
blend, salida = a[0], a[1]
bpy.ops.wm.open_mainfile(filepath=blend)
s = bpy.context.scene
os.makedirs(salida, exist_ok=True)
s.render.resolution_percentage = 50
s.eevee.taa_render_samples = 1
s.render.image_settings.file_format = 'PNG'
if len(a) > 2: s.frame_start = int(a[2])
if len(a) > 3: s.frame_end = int(a[3])
s.render.filepath = os.path.join(salida, ''); s.render.use_overwrite = False; s.render.use_placeholder = True
bpy.ops.render.render(animation=True)
print('✓ previsualización hecha')
