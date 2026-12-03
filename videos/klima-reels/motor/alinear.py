#!/usr/bin/env python3
"""Pone a cada palabra del guion el segundo en que se dice en el audio (sirve igual para una voz sintética local que para
una grabada o la de ElevenLabs).

Escucha el audio con faster-whisper (palabra a palabra) y lo casa con las palabras del guion; las que no oye con claridad
(números, siglas) las reparte en su hueco, entre la anterior y la siguiente. Así los subtítulos y los golpes de imagen van
atados a la voz real.

Uso: python alinear.py audio.wav guion.txt tiempos.json
El guion son las palabras tal como se DICEN (ya con los números en letras), separadas por espacios.
"""
import difflib
import json
import os
import re
import subprocess
import sys
import unicodedata


def normal(w: str) -> str:
    w = unicodedata.normalize("NFD", w.lower())
    w = "".join(c for c in w if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9ñ]+", "", w)


def duracion(ruta: str) -> float:
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", ruta], capture_output=True, text=True, check=True)
    return float(r.stdout.strip())


def main(audio: str, guion: str, salida: str) -> None:
    from faster_whisper import WhisperModel

    texto = open(guion, encoding="utf-8").read()
    palabras = texto.split()
    total = duracion(audio)
    modelo = WhisperModel(os.environ.get("KLIMA_WHISPER", "small"), device="cpu", compute_type="int8")
    segs, _ = modelo.transcribe(audio, language="es", word_timestamps=True, vad_filter=False, condition_on_previous_text=False, initial_prompt=texto[:400])
    oidas = []
    for s in segs:
        for w in s.words or []:
            if w.word.strip():
                oidas.append((w.word.strip(), float(w.start), float(w.end)))
    if not oidas:
        sys.exit("No se oye ninguna palabra en el audio.")
    a = [normal(w) for w in palabras]
    b = [normal(w) for w, _, _ in oidas]
    tiempos = [None] * len(a)
    for blq in difflib.SequenceMatcher(None, a, b, autojunk=False).get_matching_blocks():
        for k in range(blq.size):
            tiempos[blq.a + k] = (oidas[blq.b + k][1], oidas[blq.b + k][2])
    claras = sum(1 for t in tiempos if t is not None)
    i = 0
    while i < len(a):
        if tiempos[i] is None:
            j = i
            while j < len(a) and tiempos[j] is None:
                j += 1
            t0 = tiempos[i - 1][1] if i > 0 else 0.0
            t1 = tiempos[j][0] if j < len(a) else total
            paso = max(t1 - t0, 0.05) / (j - i)
            for k in range(i, j):
                tiempos[k] = (t0 + paso * (k - i), t0 + paso * (k - i + 1))
            i = j
        else:
            i += 1
    res = {"duracion": round(total, 3), "claras": claras, "total": len(a), "palabras": [{"p": w, "ini": round(t[0], 3), "fin": round(t[1], 3)} for w, t in zip(palabras, tiempos)]}
    json.dump(res, open(salida, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"  voz alineada: {len(a)} palabras ({claras * 100 // max(1, len(a))} % oídas con claridad), {total:.1f} s")
    if claras < 0.7 * len(a):
        print("  aviso: la voz no dice el guion tal cual; los tiempos de las palabras dudosas son un reparto aproximado.", file=sys.stderr)


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    main(*sys.argv[1:])
