// COMPONER: pone las capas 3D y de efectos (vídeos con canal alfa) encima del MP4 que saca el motor del kit
// «Documental animado», cada una enganchada a la palabra que la dispara, con su sonido en el hueco de antes.
//
//   node motor/clips/componer.mjs <proyecto>            → <proyecto>/final/<proyecto>-reel.mp4
//
// Lee <proyecto>/guion.json → "capas": [
//   { "archivo": "lluvia-monedas.webm", "palabra": "euros", "vez": 1, "adelanto": 0.1, "opacidad": 0.9, "sonido": "monedas", "vol": 0.5 },
//   { "archivo": "moneda-klima.webm", "linea": 17 }                          ← al empezar la línea 17 (1 = la primera)
//   { "archivo": "confeti.webm", "en": 21.4 }                                  ← en un segundo fijo
//   "escala": 0.55, "dx": 0, "dy": -650                                        ← más pequeña y desplazada (px), para no tapar texto
// ]
// "archivo" se busca en el proyecto y, si no está, en videos/klima-reels/clips. Los tiempos salen de palabras.json (la voz real).
// Cada sonido dura como mucho "corta" s (1,6 por defecto, con fundido) para no pisar la voz. Los sonidos (biblioteca de sfx de la plantilla, ver motor/mezcla.py) se mezclan bajos y el resultado vuelve a −14 LUFS / −1 dBTP.
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SFX = resolve(process.env.KLIMA_AUDIO ?? resolve(RAIZ, '../klima-historia-animada/public'), 'sfx');
const proy = resolve(process.argv[2] ?? '.');
const nombre = basename(proy);
const g = JSON.parse(readFileSync(resolve(proy, 'guion.json'), 'utf8'));
const pal = JSON.parse(readFileSync(resolve(proy, 'palabras.json'), 'utf8'));
const base = resolve(proy, 'final', `${nombre}.mp4`);
if (!existsSync(base)) throw new Error(`Falta ${base}: primero «motor.py ${proy} render»`);
const salida = resolve(proy, 'final', `${nombre}-reel.mp4`);

const limpia = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
function cuando(c) {
  if (c.en != null) return c.en;
  if (c.linea != null) { const p = pal.find((w) => w.linea === c.linea); if (!p) throw new Error(`No hay palabras en la línea ${c.linea}`); return p.s; }
  const hits = pal.filter((w) => limpia(w.w) === limpia(c.palabra));
  const p = hits[(c.vez ?? 1) - 1];
  if (!p) throw new Error(`La palabra «${c.palabra}» (vez ${c.vez ?? 1}) no está en palabras.json`);
  return p.s;
}
const archivo = (a) => [resolve(proy, a), resolve(RAIZ, 'clips', a)].find(existsSync) ?? (() => { throw new Error(`No encuentro la capa ${a}`); })();

const capas = (g.capas ?? []).map((c) => ({ ...c, t: Math.max(0, +(cuando(c) - (c.adelanto ?? 0)).toFixed(3)), ruta: archivo(c.archivo) }));
const args = ['-v', 'error', '-y', '-i', base];
for (const c of capas) args.push('-c:v', 'libvpx-vp9', '-i', c.ruta);   // decodificador con alfa
const sonidos = capas.filter((c) => c.sonido);
// una capa puede traer sus propios sonidos (p. ej. los «pop» de las pegatinas que escribe animar-capa.py)
for (const c of capas) if (c.sonidos) for (const s of JSON.parse(readFileSync(resolve(proy, c.sonidos), 'utf8'))) sonidos.push({ t: s.t, sonido: s.sonido, vol: s.vol, corta: s.corta ?? 0.8 });
for (const c of sonidos) args.push('-i', resolve(SFX, `${c.sonido}.mp3`));

let v = '[0:v]', f = [];
capas.forEach((c, i) => {
  const k = i + 1, op = c.opacidad ?? 1;
  const e = c.escala ?? 1, x = Math.round(540 * (1 - e) + (c.dx ?? 0)), y = Math.round(960 * (1 - e) + (c.dy ?? 0));
  f.push(`[${k}:v]format=yuva420p,colorchannelmixer=aa=${op}${e !== 1 ? `,scale=iw*${e}:-2` : ''},setpts=PTS-STARTPTS+${c.t}/TB[c${k}]`);
  f.push(`${v}[c${k}]overlay=x=${x}:y=${y}:eof_action=pass:format=auto[v${k}]`); v = `[v${k}]`;
});
f.push(`${v}format=yuv420p[vout]`);
if (sonidos.length) {
  const n0 = 1 + capas.length;
  sonidos.forEach((c, j) => f.push(`[${n0 + j}:a]atrim=0:${c.corta ?? 1.6},afade=t=out:st=${(c.corta ?? 1.6) - 0.4}:d=0.4,adelay=${Math.round(Math.max(0, c.t - 0.05) * 1000)}:all=1,volume=${c.vol ?? 0.5}[s${j}]`));
  f.push(`[0:a]${sonidos.map((_, j) => `[s${j}]`).join('')}amix=inputs=${sonidos.length + 1}:duration=first:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11[aout]`);
} else f.push('[0:a]anull[aout]');
args.push('-filter_complex', f.join(';'), '-map', '[vout]', '-map', '[aout]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '22',
  '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-r', '30', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', salida);
const r = spawnSync('ffmpeg', args, { stdio: 'inherit' });
if (r.status !== 0) throw new Error('ffmpeg falló al componer las capas');
for (const c of capas) console.log(`  capa ${c.archivo.padEnd(22)} en ${c.t.toFixed(2)} s${c.sonido ? ` + sonido ${c.sonido}` : ''}`);
console.log('✓ reel con capas →', salida);
