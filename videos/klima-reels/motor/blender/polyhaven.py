#!/usr/bin/env python3
# Baja modelos de Poly Haven (CC0) en glTF a 1k, con sus texturas, a <carpeta>/<id>/.
#   python3 polyhaven.py <carpeta> id1 id2 ...
# Después «toonifica» la textura de color de cada uno (ver toonificar en opus_poly.py): filtro de mediana +
# 8-12 colores, para que dentro del sombreado de dibujo salgan manchas planas y no una foto.
import json, os, sys, urllib.request as u

UA = {'User-Agent': 'klima-reels/1.0'}
def baja(url, ruta):
    if os.path.exists(ruta) and os.path.getsize(ruta) > 0: return
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with u.urlopen(u.Request(url, headers=UA), timeout=120) as r, open(ruta + '.tmp', 'wb') as f: f.write(r.read())
    os.replace(ruta + '.tmp', ruta)

def modelo(carpeta, ident, res='1k'):
    info = json.load(u.urlopen(u.Request(f'https://api.polyhaven.com/files/{ident}', headers=UA), timeout=60))
    g = info['gltf'].get(res) or info['gltf'][sorted(info['gltf'])[0]]
    g = g['gltf']; dest = os.path.join(carpeta, ident)
    baja(g['url'], os.path.join(dest, os.path.basename(g['url'])))
    for rel, d in (g.get('include') or {}).items(): baja(d['url'], os.path.join(dest, rel))
    return os.path.join(dest, os.path.basename(g['url']))

if __name__ == '__main__':
    carpeta = sys.argv[1]
    for ident in sys.argv[2:]:
        try: print('✓', modelo(carpeta, ident), flush=True)
        except Exception as e: print('✗', ident, e, flush=True)
