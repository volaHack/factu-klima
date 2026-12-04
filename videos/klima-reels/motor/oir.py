# OÍR EL REEL ANTES DE PUBLICARLO. Dos oídos:
#  · Whisper (faster-whisper) transcribe el MP4 final y lo compara con lo que dice el guion: si la voz lee un símbolo
#    («asterisco», «llave», «barra»), se come palabras o las cambia, falla.
#  · librosa mide la señal: silencios raros en mitad de la voz, saturación, y si los cambios de escena caen cerca de
#    un golpe de la música (no bloquea: es un consejo de ritmo).
#   .venv-voz/bin/python motor/oir.py <mp4> <texto-del-guion.txt> <tiempos-de-escena.json>   → JSON por stdout
import sys, json, re, difflib, unicodedata, subprocess, tempfile, os
mp4, guion, tiempos = sys.argv[1], sys.argv[2], sys.argv[3]
def norm(t):
    t = unicodedata.normalize('NFD', t.lower()); t = ''.join(c for c in t if unicodedata.category(c) != 'Mn')
    return re.findall(r"[a-zñ0-9]+", t)
wav = tempfile.mktemp(suffix='.wav')
subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', mp4, '-ac', '1', '-ar', '16000', wav], check=True)
from faster_whisper import WhisperModel
m = WhisperModel('small', device='cpu', compute_type='int8')
dicho = open(guion).read()
seg, _ = m.transcribe(wav, language='es', initial_prompt='Klima, IGIC, IVA, VeriFactu, NIF, autónomo.')
oido = ' '.join(s.text for s in seg)
a, b = norm(dicho), norm(oido)
# los números se dicen en letras y Whisper a veces los escribe en cifras: se comparan solo las palabras con letras
a2 = [w for w in a if not w.isdigit()]; b2 = [w for w in b if not w.isdigit()]
parecido = difflib.SequenceMatcher(None, a2, b2).ratio()
prohibidas = [w for w in ('asterisco', 'asteriscos', 'llave', 'llaves', 'barra', 'almohadilla') if w in b]
res = {'parecido': round(parecido, 3), 'prohibidas': prohibidas, 'oido': oido.strip()}
try:
    import librosa, numpy as np
    y, sr = librosa.load(wav, sr=16000)
    res['saturadas'] = int((np.abs(y) > 0.999).sum())
    # silencios de más de 1,2 s entre la primera y la última palabra (la voz ya lleva sus pausas: 0,4–0,6 s)
    rms = librosa.feature.rms(y=y, frame_length=1024, hop_length=256)[0]; t = librosa.frames_to_time(range(len(rms)), sr=sr, hop_length=256)
    umbral = np.percentile(rms, 20) * 0.5; huecos = []; ini = None
    for ti, r in zip(t, rms):
        if r < umbral and ini is None: ini = ti
        elif r >= umbral and ini is not None:
            if ti - ini > 1.2 and ini > 1 and ti < t[-1] - 2.5: huecos.append([round(ini, 2), round(ti, 2)])
            ini = None
    res['huecos'] = huecos
    T = json.load(open(tiempos))
    tempo, golpes = librosa.beat.beat_track(y=y, sr=sr, units='time')
    if len(golpes):
        desv = [min(abs(g - c) for g in golpes) for c in T[1:]]
        res['ritmo'] = {'bpm': round(float(np.atleast_1d(tempo)[0]), 1), 'cortes_a_golpe_ms': round(1000 * float(np.mean(desv)), 0) if desv else None}
except Exception as e:
    res['librosa_error'] = str(e)
os.remove(wav)
print(json.dumps(res, ensure_ascii=False))
