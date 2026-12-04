# EL RITMO DE LA MÚSICA (librosa): los golpes de la pista, en segundos del reel, para que la cámara lata con ellos.
#   .venv-voz/bin/python motor/ritmo.py <pista.mp3> <desde_segundos> <duración> → JSON {"bpm":…, "golpes":[…], "fuertes":[…]}
import sys, json, librosa, numpy as np
pista, desde, dur = sys.argv[1], float(sys.argv[2]), float(sys.argv[3])
y, sr = librosa.load(pista, sr=22050, offset=desde, duration=dur)
tempo, golpes = librosa.beat.beat_track(y=y, sr=sr, units='time')
env = librosa.onset.onset_strength(y=y, sr=sr)
fuerza = [float(env[min(len(env) - 1, librosa.time_to_frames(g, sr=sr))]) for g in golpes]
corte = float(np.percentile(fuerza, 70)) if fuerza else 0
print(json.dumps({"bpm": round(float(np.atleast_1d(tempo)[0]), 1), "golpes": [round(float(g), 3) for g in golpes],
                  "fuertes": [round(float(g), 3) for g, f in zip(golpes, fuerza) if f >= corte]}))
