#!/usr/bin/env python3
"""TONO: comprueba que la voz del reel es de hombre (regla del 4/12: siempre voz de hombre, no tan grave).
  .venv-voz/bin/python motor/tono.py <audio.wav> [--min 105] [--max 150]
Mide el tono medio (F0, pyin) de todo el audio. Sale con error si queda fuera del rango: por encima de 150 Hz suena a mujer
(el modelo de diseño de voz a veces cambia de género con textos largos), por debajo de 105 Hz suena demasiado grave."""
import sys
import numpy as np, librosa
a = sys.argv[1:]; f = a[0]
lo = float(a[a.index("--min") + 1]) if "--min" in a else 105.0
hi = float(a[a.index("--max") + 1]) if "--max" in a else 150.0
y, sr = librosa.load(f, sr=16000)
f0, v, _ = librosa.pyin(y, fmin=60, fmax=400, sr=sr)
m = float(np.nanmedian(f0))
print(f"tono medio {m:.0f} Hz (rango {lo:.0f}–{hi:.0f})")
sys.exit(0 if lo <= m <= hi else f"✗ la voz no vale: {m:.0f} Hz fuera de {lo:.0f}–{hi:.0f} Hz")
