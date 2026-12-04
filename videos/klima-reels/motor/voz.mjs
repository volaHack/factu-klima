#!/usr/bin/env node
// La voz de un reel: del guion (`habla` de cada escena) sale el audio y el segundo de cada palabra.
//
//   node motor/voz.mjs reels/03-igic-canarias.json                       → voz local (Piper) + tiempos
//   node motor/voz.mjs reels/03-igic-canarias.json --audio mi-voz.mp3    → usa una voz ya grabada (p. ej. ElevenLabs) y solo la alinea
//   node motor/voz.mjs reels/02-….json --rehacer                           → no reutiliza lo que ya había
//
// Resultado en .voz/<id>/: voz.wav (mono 48 kHz), voz.tiempos.json y texto.txt (lo que se le da a la voz).
// La voz local (Piper, modelo es_MX-claude-high, licencia Apache-2.0) vale para probar y para publicar sin coste. Para la
// voz definitiva basta con generar el MISMO texto.txt en ElevenLabs y pasar el audio con --audio: todo lo demás se rehace solo.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsear, vozLimpia as textoVoz } from './habla.mjs';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PY = resolve(RAIZ, '.venv-voz/bin/python');
const PIPER = resolve(RAIZ, '.venv-voz/bin/piper');

export function tokensDeGuion(spec) {
  return spec.escenas.flatMap((e) => parsear(e.habla ?? ''));
}

export function carpetaVoz(spec) {
  return resolve(RAIZ, '.voz', spec.id);
}

function ejecuta(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', ...opts });
  if (r.status !== 0) throw new Error(`Falló ${cmd}: ${(r.stderr || r.stdout || '').slice(-800)}`);
  return r;
}

export async function generarVoz(spec, { audio = null, rehacer = false } = {}) {
  const dir = carpetaVoz(spec);
  mkdirSync(dir, { recursive: true });
  const tokens = tokensDeGuion(spec);
  const texto = textoVoz(tokens);
  const v = spec.voz ?? {};
  const huella = createHash('sha1').update(JSON.stringify({ texto, v, audio: audio ? readFileSync(audio).length : null })).digest('hex').slice(0, 12);
  const marca = resolve(dir, 'huella.txt');
  const listo = existsSync(resolve(dir, 'voz.wav')) && existsSync(resolve(dir, 'voz.tiempos.json')) && existsSync(marca) && readFileSync(marca, 'utf8') === huella;
  if (listo && !rehacer) {
    console.log(`  voz: reutilizo .voz/${spec.id}/ (el guion no ha cambiado)`);
    return dir;
  }
  writeFileSync(resolve(dir, 'texto.txt'), texto + '\n');
  const crudo = resolve(dir, 'crudo' + (audio ? '.' + audio.split('.').pop() : '.wav'));
  if (audio) {
    ejecuta('ffmpeg', ['-v', 'error', '-y', '-i', audio, '-c', 'copy', crudo]);
  } else {
    if (!existsSync(PIPER)) throw new Error('Falta Piper (.venv-voz). Instálalo con: python3 -m venv .venv-voz && .venv-voz/bin/pip install piper-tts faster-whisper');
    const modelo = resolve(RAIZ, v.modelo ?? 'voces/es_MX-claude-high.onnx');
    if (!existsSync(modelo)) throw new Error(`No encuentro el modelo de voz ${modelo}`);
    // una síntesis por escena (así cada escena arranca limpia) y un silencio entre ellas: ese respiro es lo que deja
    // que el último subtítulo de cada escena se pueda leer antes del corte
    const piezas = [];
    spec.escenas.forEach((e, i) => {
      const t = textoVoz(parsear(e.habla ?? ''));
      if (!t) return;
      const salida = resolve(dir, `escena-${i + 1}.wav`);
      const frases = t.split(/(?<=[.!?…])\s+/).join('\n');
      const r = spawnSync(PIPER, ['-m', modelo, '-f', salida, '--length-scale', String(v.velocidad ?? 1.0), '--sentence-silence', String(v.pausa ?? 0.42)], { input: frases + '\n', encoding: 'utf8' });
      if (r.status !== 0) throw new Error(`Falló Piper en la escena ${i + 1}: ` + (r.stderr || '').slice(-600));
      piezas.push(salida);
    });
    const silencio = resolve(dir, 'silencio.wav');
    ejecuta('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'anullsrc=r=22050:cl=mono', '-t', String(v.pausaEscena ?? 0.6), silencio]);
    const lista = piezas.flatMap((q, k) => (k ? [silencio, q] : [q])).map((q) => `file '${q}'`).join('\n');
    writeFileSync(resolve(dir, 'lista.txt'), lista + '\n');
    ejecuta('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', resolve(dir, 'lista.txt'), '-c', 'copy', crudo]);
  }
  // limpieza ligera: filtro de graves, compresión suave y nivel parejo (la mezcla final lo lleva a -14 LUFS)
  ejecuta('ffmpeg', ['-v', 'error', '-y', '-i', crudo, '-af', 'highpass=f=70,acompressor=threshold=-20dB:ratio=2.5:attack=8:release=140:makeup=2,loudnorm=I=-16:TP=-2:LRA=7', '-ar', '48000', '-ac', '1', resolve(dir, 'voz.wav')]);
  const r = spawnSync(PY, [resolve(RAIZ, 'motor/alinear.py'), resolve(dir, 'voz.wav'), resolve(dir, 'texto.txt'), resolve(dir, 'voz.tiempos.json')], { encoding: 'utf8', stdio: ['ignore', 'inherit', 'inherit'] });
  if (r.status !== 0) throw new Error('Falló la alineación de la voz');
  writeFileSync(marca, huella);
  return dir;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const ia = args.indexOf('--audio');
  const audio = ia >= 0 ? resolve(args[ia + 1]) : null;
  const guiones = args.filter((a, i) => !a.startsWith('--') && (ia < 0 || i !== ia + 1));
  if (!guiones.length) {
    console.error('Uso: node motor/voz.mjs reels/NN-nombre.json [--audio voz.mp3] [--rehacer]');
    process.exit(2);
  }
  for (const g of guiones) {
    const spec = JSON.parse(readFileSync(resolve(g), 'utf8'));
    const dir = await generarVoz(spec, { audio, rehacer: args.includes('--rehacer') });
    console.log(`✓ voz de ${spec.id} → ${dir}`);
  }
}
