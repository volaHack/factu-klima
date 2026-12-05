#!/usr/bin/env python3
# Se corre con /home/user/herramientas/venv-media/bin/python (Pillow + numpy).
"""POST del estudio 3D: los fotogramas de Blender (720×1280) pasan a 1080×1920 con enfoque, grano de película y viñeta;
encima va el titular fijo (a resolución completa, nítido); se mezcla voz + música (que se aparta cuando habla) + un efecto
en cada acción, a −14 LUFS; y sale el MP4 de publicación.

  post.py <proyecto>                         → <proyecto>/final/<proyecto>-estudio.mp4
  post.py <proyecto> --prueba 20,250,470     → revision/estudio-post.jpg (esos fotogramas, ya acabados, en una hoja)
  post.py <proyecto> --json estudio-opus-post.json   → la versión «opus» (carpeta y salida las dice el JSON)
Lee <proyecto>/estudio-post.json (lo escribe estudio.py) y voz.wav. Si el JSON trae `cortes` (fotogramas donde cambia
de escena), cada corte se tapa con un barrido de rayas de colores con tinta, por debajo del titular."""
import json, math, subprocess, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

MOTOR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(MOTOR))
import escenario as ES   # titular(), fuentes y rutas de sonido compartidas con el motor 2D

W, H = 1080, 1920

def _vineta():
    y, x = np.mgrid[0:H, 0:W]; d = np.sqrt(((x - W / 2) / (W * 0.62)) ** 2 + ((y - H * 0.52) / (H * 0.62)) ** 2)
    return np.clip(1 - 0.38 * np.clip(d - 0.55, 0, 1) ** 1.6, 0, 1)[..., None].astype(np.float32)
VIN = None

# ── barrido de rayas entre escenas (estilo Opuscar: bandas planas con tinta, entran por la derecha y salen por la izquierda)
RAYAS = ('#ff4f93', '#ffd23f', '#5cc8ff', '#25214a', '#5edfb0', '#ff9c6b')
TINTA = '#25214a'
MEDIO = 7            # fotogramas a cada lado del corte

def _suave(q): return 4 * q ** 3 if q < 0.5 else 1 - (-2 * q + 2) ** 3 / 2

def rayas(im, t):
    """t ∈ [-1, 1]: -1 nada, 0 pantalla tapada, 1 nada otra vez. Seis bandas inclinadas, cada una con su retraso."""
    n, d = len(RAYAS), 0.09; sesgo = int(0.2 * H); ancho = (W + sesgo) / n
    capa = Image.new('RGBA', (W, H), (0, 0, 0, 0)); g = ImageDraw.Draw(capa)
    for i, c in enumerate(RAYAS):
        if t <= 0:
            q = min(1, max(0, (t + 1) * (1 + (n - 1) * d) - (n - 1 - i) * d)); dx = (1 - _suave(q)) * (W + sesgo) * 1.15
        else:
            q = min(1, max(0, t * (1 + (n - 1) * d) - (n - 1 - i) * d)); dx = -_suave(q) * (W + sesgo) * 1.15
        x0 = -sesgo + i * ancho + dx; x1 = x0 + ancho + 3
        pol = [(x0 + sesgo, 0), (x1 + sesgo, 0), (x1, H), (x0, H)]
        g.polygon(pol, fill=c)
        g.line(pol + [pol[0]], fill=TINTA, width=6, joint='curve')
    im.alpha_composite(capa)
    return im

def acaba(im, t, tits, fr, cortes=()):
    global VIN
    if VIN is None: VIN = _vineta()
    im = im.convert('RGB').resize((W, H), Image.LANCZOS).filter(ImageFilter.UnsharpMask(radius=1.6, percent=55, threshold=2))
    a = np.asarray(im).astype(np.float32) * VIN
    rng = np.random.default_rng(fr); a += rng.normal(0, 3.2, (H // 2, W // 2, 1)).repeat(2, 0).repeat(2, 1)
    im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).convert('RGBA')
    for c in cortes:
        if abs(fr - c) <= MEDIO:
            # el fotograma del corte (c) es el primero de la escena nueva: tapado justo entre c-1 y c
            im = rayas(im, (fr - c + 0.5) / (MEDIO + 0.5))
    cur = None
    for x in tits:
        if x['desde'] <= t: cur = x
    if cur:
        ui = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        ES.titular(ui, cur.get('l1'), cur.get('l2'), cur.get('c2', '#ffd23f'), (t - cur['desde']) / 0.35 if cur['desde'] > 0.05 else 1)
        im.alpha_composite(ui)
    return im.convert('RGB')

def main():
    a = sys.argv[1:]; proy = Path(a[0]).resolve()
    nombre_json = a[a.index('--json') + 1] if '--json' in a else 'estudio-post.json'
    E = json.loads((proy / nombre_json).read_text(encoding='utf-8')); fps = E['fps']; tits = E['titular']
    cortes = E.get('cortes', []); carpeta = E.get('carpeta', 'frames3d'); sufijo = '' if carpeta == 'frames3d' else '-' + carpeta
    if '--prueba' in a:
        frs = [int(x) for x in a[a.index('--prueba') + 1].split(',')]
        pref = 'opus' if carpeta != 'frames3d' else 'estudio'
        fotos = [acaba(Image.open(proy / 'revision' / f'{pref}-{f:04d}.png'), (f - 1) / fps, tits, f, cortes).resize((360, 640), Image.LANCZOS) for f in frs]
        hoja = Image.new('RGB', (360 * len(fotos), 640));
        for k, f in enumerate(fotos): hoja.paste(f, (360 * k, 0))
        hoja.save(proy / 'revision' / 'estudio-post.jpg', quality=88); print('✓', proy / 'revision' / 'estudio-post.jpg'); return
    frames = sorted((proy / 'final' / carpeta).glob('*.png')); n = len(frames)
    if n < E['frames']: print(f'aviso: hay {n} de {E["frames"]} fotogramas')
    mudo = proy / 'final' / f'estudio{sufijo}-mudo.mp4'
    ff = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(fps), '-i', '-',
                           '-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-pix_fmt', 'yuv420p', str(mudo)], stdin=subprocess.PIPE)
    for k, p in enumerate(frames):
        ff.stdin.write(acaba(Image.open(p), k / fps, tits, k + 1, cortes).tobytes())
        if k % 150 == 0: print(f'  {k}/{n}', flush=True)
    ff.stdin.close(); ff.wait()
    dur = n / fps
    ev = [(round(max(0, t), 3), s, v) for t, s, v in E['sonidos'] if (ES.SFX / f'{s}.mp3').exists()]
    ins = ['-i', str(proy / 'voz.wav'), '-stream_loop', '-1', '-i', str(ES.MUS / E['musica'])]
    for _, s, _ in ev: ins += ['-i', str(ES.SFX / f'{s}.mp3')]
    fl = ['[0:a]aresample=48000,asplit=2[voz][llave]', f"[1:a]aresample=48000,atrim=0:{dur:.2f},volume={E.get('vol_musica', 0.14)}[m0]",
          '[m0][llave]sidechaincompress=threshold=0.03:ratio=6:attack=20:release=400[mus]']
    mez = ['[voz]', '[mus]']
    for k, (t, s, v) in enumerate(ev):
        fl.append(f'[{2 + k}:a]aresample=48000,atrim=0:1.4,afade=t=out:st=1.0:d=0.4,adelay={int(t * 1000)}:all=1,volume={v}[e{k}]'); mez.append(f'[e{k}]')
    fl.append(f"{''.join(mez)}amix=inputs={len(mez)}:duration=first:normalize=0,apad,atrim=0:{dur:.2f},loudnorm=I=-14:TP=-1.5:LRA=11,volume=1.6dB,alimiter=limit=0.8:level=false[a]")
    aud = proy / 'final' / f'estudio{sufijo}-audio.m4a'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *ins, '-filter_complex', ';'.join(fl), '-map', '[a]', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', str(aud)], check=True)
    out = proy / 'final' / E.get('salida', f'{proy.name}-estudio.mp4')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(mudo), '-i', str(aud), '-c:v', 'copy', '-c:a', 'copy', '-shortest', '-movflags', '+faststart', str(out)], check=True)
    print(f'✓ {out} · {dur:.1f} s · {len(ev)} efectos')

if __name__ == '__main__':
    main()
