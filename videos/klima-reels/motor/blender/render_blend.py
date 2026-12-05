# Pinta un tramo de un .blend ya montado (sin volver a construir la escena, que es lo lento).
#   ~/herramientas/venv-bpy/bin/python render_blend.py -- <archivo.blend> <carpeta_salida> <desde> <hasta> [muestras]
#   … --prueba <archivo.blend> <carpeta> 60,250,400 [muestras]   → sólo esos fotogramas, como opus-####.png
#   … --rehacer <archivo.blend> <carpeta> <desde> <hasta> [muestras]  → vuelve a pintar ese tramo aunque ya exista
import bpy, os, sys
a = sys.argv[sys.argv.index('--') + 1:]
prueba = a[0] == '--prueba'
rehacer = a[0] == '--rehacer'
if prueba or rehacer: a = a[1:]
blend, salida = a[0], a[1]
bpy.ops.wm.open_mainfile(filepath=blend)
s = bpy.context.scene
os.makedirs(salida, exist_ok=True)
s.render.image_settings.file_format = 'PNG'
if prueba:
    if len(a) > 3: s.eevee.taa_render_samples = int(a[3])
    for fr in [int(x) for x in a[2].split(',')]:
        s.frame_set(fr); s.render.filepath = os.path.join(salida, f'opus-{fr:04d}.png'); bpy.ops.render.render(write_still=True)
else:
    if len(a) > 4: s.eevee.taa_render_samples = int(a[4])
    s.frame_start, s.frame_end = int(a[2]), int(a[3])
    s.render.filepath = os.path.join(salida, ''); s.render.use_overwrite = rehacer; s.render.use_placeholder = not rehacer
    bpy.ops.render.render(animation=True)
print('✓ hecho')
