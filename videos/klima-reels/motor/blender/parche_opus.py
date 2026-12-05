# Retoques de encuadre sobre el .blend ya montado (sin volver a construir la escena, que tarda media hora).
#   ~/herramientas/venv-bpy/bin/python parche_opus.py -- <entrada.blend> <salida.blend>
import bpy, sys
from mathutils import Matrix, Vector
a = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.open_mainfile(filepath=a[0])
ESC = 60
cerca = lambda v, w, t=0.06: (Vector(v) - Vector(w)).length < t
cambios = 0
for o in bpy.data.objects:
    p = tuple(o.location)
    if o.name.startswith('texto') and o.type == 'MESH':
        for antes, despues, escala in (
            ((5 * ESC - 1.5, -1.7, 2.6), (5 * ESC - 1.0, -1.7, 2.6), 1.0),     # «1»
            ((6 * ESC - 1.5, -1.7, 2.6), (6 * ESC - 0.2, -1.7, 2.75), 1.0),    # «2»
            ((7 * ESC - 1.5, -1.7, 2.6), (7 * ESC - 0.9, -1.7, 2.45), 1.0),    # «3»
            ((8 * ESC, -1.7, 2.0), (8 * ESC, -1.9, 2.35), 1.25 / 0.92),         # «+2.100 €»
        ):
            if cerca(p, antes):
                o.location = despues
                if escala != 1.0: o.data.transform(Matrix.Scale(escala, 4))
                cambios += 1; print('movido', o.name, antes, '→', despues)
    if o.type == 'EMPTY' and o.name.startswith('prota') and '-' not in o.name and cerca(p, (9 * ESC - 1.8, 0.6, -3.4), 0.1):
        o.location = (9 * ESC - 1.2, 0.6, -3.4); cambios += 1; print('movido', o.name)
print('cambios', cambios)
bpy.ops.wm.save_as_mainfile(filepath=a[1])
