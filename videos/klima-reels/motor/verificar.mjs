#!/usr/bin/env node
// Puerta de calidad de un reel ya renderizado: nada se publica si falla una de estas comprobaciones.
//
//   node motor/verificar.mjs 03-igic-canarias            → imprime una tabla ✓ / ✗ / ⚠ y sale con 1 si algo FALLA
//
// ✗ = falla (no se publica). ⚠ = hay que mirarlo a mano antes de publicar (no bloquea). Lo que mira:
//   · formato del MP4 (1080×1920, H.264/yuv420p, 30 fps, AAC 48 kHz, duración y tamaño que admite Instagram)
//   · comprobación de diseño de HyperFrames sin errores ni avisos (zona segura, desbordes, contraste, tiempo de lectura)
//   · audio a −14 LUFS (±1,5) y pico real ≤ −1 dBFS; que haya voz
//   · fotogramas = duración × 30
//   · texto de publicación: ≤ 2.200 caracteres, ≤ 30 etiquetas, crédito de la música (CC BY), aviso de contenido hecho con IA
//   · fuentes legales: cada dato con fecha de verificación reciente y, si hay aviso (p. ej. real decreto-ley pendiente de
//     convalidación), una marca ⚠ que obliga a comprobar el BOE el día de publicar
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const id = process.argv[2];
if (!id) {
  console.error('Uso: node motor/verificar.mjs <id-del-reel>   (p. ej. 03-igic-canarias)');
  process.exit(2);
}
const guion = resolve(RAIZ, 'reels', id + '.json');
const mp4 = resolve(RAIZ, 'salida', id + '.mp4');
const dirBuild = resolve(RAIZ, '.build', id);
const spec = JSON.parse(readFileSync(guion, 'utf8'));
const filas = [];
const ok = (n, t) => filas.push(['✓', n, t]);
const mal = (n, t) => filas.push(['✗', n, t]);
const ojo = (n, t) => filas.push(['⚠', n, t]);

if (!existsSync(mp4)) {
  mal('MP4', `no existe ${mp4}: renderiza primero (node motor/build.mjs reels/${id}.json --render)`);
} else {
  const p = JSON.parse(spawnSync('ffprobe', ['-v', 'error', '-count_frames', '-show_entries', 'stream=codec_name,codec_type,width,height,r_frame_rate,pix_fmt,sample_rate,channels,nb_read_frames', '-show_entries', 'format=duration,size', '-of', 'json', mp4], { encoding: 'utf8' }).stdout);
  const v = p.streams.find((s) => s.codec_type === 'video');
  const a = p.streams.find((s) => s.codec_type === 'audio');
  const dur = Number(p.format.duration);
  const mb = Number(p.format.size) / 1e6;
  if (v.width === 1080 && v.height === 1920 && v.codec_name === 'h264' && v.pix_fmt === 'yuv420p' && v.r_frame_rate === '30/1') ok('Formato de vídeo', `${v.width}×${v.height} ${v.codec_name} ${v.pix_fmt} ${v.r_frame_rate} fps`);
  else mal('Formato de vídeo', `esperado 1080×1920 h264 yuv420p 30 fps y es ${v.width}×${v.height} ${v.codec_name} ${v.pix_fmt} ${v.r_frame_rate}`);
  if (a && a.codec_name === 'aac' && Number(a.sample_rate) === 48000) ok('Formato de audio', `aac ${a.sample_rate} Hz ${a.channels} can.`);
  else mal('Formato de audio', a ? `${a.codec_name} ${a.sample_rate}` : 'sin audio');
  if (dur >= 15 && dur <= 90) ok('Duración', `${dur.toFixed(1)} s (Reels admite hasta 90 s; entre 15 y 45 s retiene mejor)`);
  else mal('Duración', `${dur.toFixed(1)} s fuera de 15–90 s`);
  if (mb <= 100) ok('Tamaño', `${mb.toFixed(1)} MB`);
  else mal('Tamaño', `${mb.toFixed(1)} MB (máximo recomendado 100 MB)`);
  const esperados = Math.round(dur * 30);
  if (Math.abs(Number(v.nb_read_frames) - esperados) <= 1) ok('Fotogramas', `${v.nb_read_frames} = ${dur.toFixed(2)} s × 30`);
  else mal('Fotogramas', `${v.nb_read_frames} y debería haber ${esperados}`);
  // sonoridad
  const e = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', mp4, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
  const resumen = e.slice(e.lastIndexOf('Summary:'));
  const lufs = Number((resumen.match(/I:\s+(-?[\d.]+) LUFS/) ?? [])[1]);
  const pico = Number((resumen.match(/Peak:\s+(-?[\d.]+) dBFS/) ?? [])[1]);
  if (Number.isFinite(lufs) && Math.abs(lufs + 14) <= 1.5) ok('Sonoridad', `${lufs} LUFS (objetivo −14 ±1,5)`);
  else mal('Sonoridad', `${lufs} LUFS (objetivo −14 ±1,5)`);
  if (Number.isFinite(pico) && pico <= -1) ok('Pico real', `${pico} dBFS (tope −1)`);
  else mal('Pico real', `${pico} dBFS (tope −1)`);
}

// comprobación de diseño
const comp = resolve(dirBuild, 'comprobacion.txt');
if (!existsSync(comp)) mal('Comprobación de diseño', `falta ${comp}: ejecuta node motor/build.mjs reels/${id}.json --comprobar`);
else {
  const t = readFileSync(comp, 'utf8');
  const salida = Number((t.match(/^exit=(\d+)/) ?? [])[1]);
  const cuenta = [...t.matchAll(/(\d+) error\(s\), (\d+) warning\(s\)/g)].reduce((a, m) => [a[0] + Number(m[1]), a[1] + Number(m[2])], [0, 0]);
  if (salida === 0 && cuenta[0] === 0 && cuenta[1] === 0) ok('Comprobación de diseño', 'hyperframes check --strict: 0 errores, 0 avisos (zona segura de Reels/TikTok/Shorts, desbordes, contraste, lectura, tapados)');
  else mal('Comprobación de diseño', `${cuenta[0]} errores y ${cuenta[1]} avisos (salida ${salida}): mira ${comp}`);
}

// la voz: la de Piper suena robótica y con acento mexicano, y es lo primero que hace pasar de largo (70 % de saltos en el
// primer reel). Solo se publica con una voz humana (Voicebox) o grabada.
if (spec.voz) {
  const prov = resolve(RAIZ, '.voz', id, 'proveedor.txt');
  const p = existsSync(prov) ? readFileSync(prov, 'utf8').trim() : 'piper';
  if (p === 'piper') mal('Voz humana', 'la voz es la de Piper (robótica): genera la buena con node motor/voz.mjs reels/' + id + '.json --voicebox');
  else ok('Voz humana', 'voz natural (Voicebox o grabada)');
}

// el oído: Whisper transcribe el MP4 y lo compara con el guion; librosa mide silencios, saturación y ritmo (motor/oir.py)
if (spec.voz && existsSync(mp4)) {
  const { parsear, vozLimpia } = await import('./habla.mjs');
  const { writeFileSync: wf } = await import('node:fs');
  const txt = resolve(dirBuild, 'dicho.txt');
  wf(txt, spec.escenas.map((e) => vozLimpia(parsear(e.habla ?? ''))).join(' '));
  const plan = JSON.parse(readFileSync(resolve(dirBuild, 'plan.json'), 'utf8'));
  const tj = resolve(dirBuild, 'cortes.json');
  wf(tj, JSON.stringify(plan.escenas.map((e) => e.t0)));
  const r = spawnSync(resolve(RAIZ, '.venv-voz/bin/python'), [resolve(RAIZ, 'motor/oir.py'), mp4, txt, tj], { encoding: 'utf8' });
  let o = null; try { o = JSON.parse(r.stdout.trim().split('\n').pop()); } catch { /* se informa abajo */ }
  if (!o) mal('Oído (Whisper)', `no se pudo transcribir: ${(r.stderr || '').slice(-200)}`);
  else {
    wf(resolve(dirBuild, 'oido.json'), JSON.stringify(o, null, 1));
    if (o.prohibidas.length) mal('Voz limpia', `la voz dice «${o.prohibidas.join('», «')}»`);
    else if (o.parecido < 0.85) mal('Voz limpia', `lo que se oye se parece un ${Math.round(o.parecido * 100)} % al guion (mín. 85 %): mira ${resolve(dirBuild, 'oido.json')}`);
    else ok('Voz limpia', `Whisper oye el guion al ${Math.round(o.parecido * 100)} %, sin símbolos leídos`);
    if (o.saturadas > 0) mal('Saturación', `${o.saturadas} muestras saturadas`);
    if (o.huecos?.length) ojo('Silencios', `huecos de más de 1,2 s en ${o.huecos.map((h) => h.join('–') + ' s').join(', ')}`);
    else if (o.huecos) ok('Silencios', 'sin huecos raros en la voz (librosa)');
    if (o.ritmo) ok('Ritmo', `música a ${o.ritmo.bpm} BPM; los cambios de escena caen a ${o.ritmo.cortes_a_golpe_ms} ms de media de un golpe`);
  }
}

// texto de publicación
const pub = spec.publicacion ?? {};
const cap = pub.caption ?? '';
if (!cap) mal('Texto de publicación', 'no hay caption');
else {
  const tags = (cap.match(/#[\p{L}\p{N}_]+/gu) ?? []).length;
  if (cap.length <= 2200) ok('Caption', `${cap.length} caracteres (máx. 2.200)`);
  else mal('Caption', `${cap.length} caracteres (máx. 2.200)`);
  if (tags <= 30) ok('Etiquetas', `${tags} (máx. 30; mejor 3-5)`);
  else mal('Etiquetas', `${tags} (máx. 30)`);
  if (spec.musica && !/Kevin MacLeod|incompetech/i.test(cap)) mal('Crédito de la música', 'la pista es CC BY 4.0: falta el crédito en el caption');
  else if (spec.musica) ok('Crédito de la música', 'presente en el caption');
  if (spec.voz && !(pub.is_ai_generated === true)) mal('Contenido hecho con IA', 'hay voz y personaje sintéticos: publicar con is_ai_generated=true');
  else if (spec.voz) ok('Contenido hecho con IA', 'se publicará con la etiqueta de IA (is_ai_generated=true)');
}

// fuentes legales
const hoy = Date.now();
for (const f of spec.fuentes ?? []) {
  const dias = (hoy - Date.parse(f.verificado)) / 864e5;
  const corto = f.texto.slice(0, 70) + '…';
  if (!(dias >= 0)) mal('Fuente legal', `sin fecha de verificación válida: ${corto}`);
  else if (dias > 3) mal('Fuente legal', `verificada hace ${Math.floor(dias)} días (máx. 3): ${corto}`);
  else ok('Fuente legal', `verificada ${f.verificado}: ${corto}`);
  if (f.aviso) ojo('A comprobar el día de publicar', f.aviso);
}

const ancho = Math.max(...filas.map((f) => f[1].length));
for (const [m, n, t] of filas) console.log(`${m} ${n.padEnd(ancho)}  ${t}`);
const fallos = filas.filter((f) => f[0] === '✗').length;
const avisos = filas.filter((f) => f[0] === '⚠').length;
console.log(`\n${fallos ? '✗ NO SE PUBLICA' : '✓ Pasa la puerta de calidad'}: ${fallos} fallos, ${avisos} cosas a mirar a mano.`);
process.exit(fallos ? 1 : 0);
