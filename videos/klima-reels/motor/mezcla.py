#!/usr/bin/env python3
"""Mezcla de audio de un reel: voz, música (que baja sola cuando habla la voz) y efectos colocados donde ocurre cada golpe
de imagen. La imagen manda: build.mjs apunta en eventos.json cuándo suena cada efecto y cuándo empieza la voz.
Sale en AAC estéreo a 48 kHz y normalizada a -14 LUFS (lo que usa Instagram), con tope de pico a -1,5 dB.

Uso: python mezcla.py eventos.json salida.m4a

Dónde busca el audio (carpeta con musica/ y sfx/): la variable KLIMA_AUDIO o, si no existe, la de la plantilla
«Historia Animada» instalada junto a este proyecto (../klima-historia-animada/public). La música es de Kevin MacLeod
(CC BY 4.0: hay que citarla en el pie del reel) y los efectos de Kenney (CC0, sin crédito).
"""
import json
import os
import subprocess
import sys

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(AQUI)
BIBLIOTECA = os.environ.get("KLIMA_AUDIO") or os.path.normpath(os.path.join(RAIZ, "..", "klima-historia-animada", "public"))

# Volumen base de cada efecto (se multiplica por el que pida el reel).
VOL = {"pop": 0.55, "whoosh": 0.45, "golpe": 0.8, "clic": 0.5, "cifra": 0.55, "brillo": 0.4,
       "campana": 0.5, "monedas": 0.5, "tarjeta": 0.5, "letra": 0.4, "hoja": 0.5, "pergamino": 0.5}


def main(eventos, salida):
    ev = json.load(open(eventos, encoding="utf-8"))
    dur = float(ev["dur"])
    entradas, filtros, etiquetas = [], [], []

    def entrada(ruta):
        entradas.extend(["-i", ruta])
        return len(entradas) // 2 - 1

    voz = ev.get("voz")
    if voz:
        k = entrada(voz["archivo"])
        ms = max(int(round(float(voz.get("t0", 0)) * 1000)), 0)
        v = float(voz.get("vol", 1.0))
        # la voz va a la mezcla y, copiada, al «sidechain» que baja la música cuando se oye hablar
        filtros.append(f"[{k}:a]aformat=sample_rates=48000:channel_layouts=stereo,adelay={ms}|{ms},apad=whole_dur={dur + 0.5},volume={v},asplit=2[vz][vzs]")
        etiquetas.append("[vz]")

    m = ev.get("musica")
    if m:
        ruta = os.path.join(BIBLIOTECA, "musica", m["pista"])
        if not os.path.exists(ruta):
            sys.exit(f"No encuentro la música {ruta}. Instala la plantilla (ver README) o define KLIMA_AUDIO.")
        k = entrada(ruta)
        desde, vol = float(m.get("desde", 0)), float(m.get("vol", 0.32))
        filtros.append(
            f"[{k}:a]atrim=start={desde}:duration={dur + 0.3},asetpts=PTS-STARTPTS,"
            f"aformat=sample_rates=48000:channel_layouts=stereo,volume={vol},"
            f"afade=t=in:st=0:d=0.5,afade=t=out:st={max(dur - 1.3, 0):.2f}:d=1.3[m0]"
        )
        if voz:
            filtros.append("[m0][vzs]sidechaincompress=threshold=0.03:ratio=9:attack=12:release=420:makeup=1[m]")
        else:
            filtros.append("[m0]anull[m]")
        etiquetas.append("[m]")

    faltan = set()
    for s in ev.get("sfx", []):
        ruta = os.path.join(BIBLIOTECA, "sfx", s["n"] + ".mp3")
        if not os.path.exists(ruta):
            faltan.add(s["n"])
            continue
        k = entrada(ruta)
        ms = max(int(round(s["t"] * 1000)), 0)
        v = VOL.get(s["n"], 0.5) * float(s.get("v") or 1.0)
        filtros.append(f"[{k}:a]aformat=sample_rates=48000:channel_layouts=stereo,adelay={ms}|{ms},volume={v:.3f}[s{k}]")
        etiquetas.append(f"[s{k}]")
    if faltan:
        print("  aviso: faltan efectos", ", ".join(sorted(faltan)), file=sys.stderr)
    if not etiquetas:
        print("  (sin audio)")
        return

    mezcla = (
        "".join(etiquetas)
        + f"amix=inputs={len(etiquetas)}:duration=longest:normalize=0:dropout_transition=0,"
        + f"atrim=duration={dur},alimiter=limit=0.93,loudnorm=I=-14:TP=-1.5:LRA=9[out]"
    )
    cmd = ["ffmpeg", "-v", "error", "-y", *entradas, "-filter_complex", ";".join(filtros) + ";" + mezcla,
           "-map", "[out]", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", salida]
    subprocess.run(cmd, check=True)
    print(f"  audio listo: {salida} ({dur:.1f} s, {len(etiquetas)} pistas{', con voz' if voz else ''})")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
