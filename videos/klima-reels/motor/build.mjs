#!/usr/bin/env node
// Construye un reel de KlimaFacturas a partir de su guion (reels/NN-nombre.json).
//
//   node motor/build.mjs reels/01-verifactu-nueva-fecha.json            → monta el proyecto en .build/<id>/
//   node motor/build.mjs reels/*.json --comprobar --fotos --render       → y además lo comprueba, lo fotografía y lo renderiza
//
// Pasos: 1) mide los titulares con las fuentes reales y los ajusta a la columna segura; 2) escribe el HTML con la línea de
// tiempo de GSAP; 3) mezcla la música y los efectos; 4) con --comprobar pasa `hyperframes check --strict` (desbordes,
// contraste y zona segura: cualquier aviso es un fallo); 5) con --fotos saca los fotogramas clave y la hoja de contactos con
// la zona segura dibujada; 6) con --render saca el MP4 final y lo verifica con ffprobe.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FPS, FUENTES, TEMAS } from './tokens.mjs';
import { cerrar, envolver, medir, tamanoParaAncho } from './medir.mjs';
import { CSS_ESCENAS, ESCENAS as ESCENAS_BASE, envolverEscena } from './escenas.mjs';
import { CSS_TOON, toon } from './toon.mjs';
import { carpetaVoz, generarVoz, tokensDeGuion } from './voz.mjs';
import { parsear, repartir } from './habla.mjs';

const ESCENAS = { ...ESCENAS_BASE, toon };

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const HF = 'hyperframes@0.10.10';
const ENTORNO = { ...process.env, HYPERFRAMES_SKIP_SKILLS: '1' };

const vars = (t) => `--tx:${t.tx};--acento:${t.acento};--fuerte:${t.fuerte};--tarjeta:${t.tarjeta};--tarjetaTx:${t.tarjetaTx};--sombra:${t.sombra}`;
const redondea = (n) => Math.round(n * 1000) / 1000;

export async function construir(rutaGuion) {
  const spec = JSON.parse(readFileSync(rutaGuion, 'utf8'));
  const id = spec.id;
  const dir = resolve(RAIZ, '.build', id);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(resolve(dir, 'assets'), { recursive: true });
  for (const f of FUENTES) cpSync(resolve(RAIZ, 'fonts', f.file), resolve(dir, 'assets', f.file));
  cpSync(resolve(RAIZ, 'vendor/gsap.min.js'), resolve(dir, 'assets/gsap.min.js'));
  for (const extra of spec.recursos ?? []) cpSync(resolve(RAIZ, extra), resolve(dir, 'assets', basename(extra)));

  // el personaje: una imagen por pose, con el nombre del personaje delante (assets/yeray-hola.png)
  let poses = [];
  const personaje = spec.personaje ? basename(spec.personaje) : null;
  if (personaje) {
    poses = JSON.parse(readFileSync(resolve(RAIZ, spec.personaje, 'poses.json'), 'utf8'));
    for (const q of poses) cpSync(resolve(RAIZ, spec.personaje, q.nombre + '.png'), resolve(dir, 'assets', `${personaje}-${q.nombre}.png`));
  }

  // la voz: del guion (`habla`) sale el audio y el segundo de cada palabra; con eso se fijan cuándo empieza y acaba cada escena
  let voz = null;
  if (spec.voz) {
    const dirVoz = await generarVoz(spec);
    const tiempos = JSON.parse(readFileSync(resolve(dirVoz, 'voz.tiempos.json'), 'utf8'));
    const retraso = spec.voz.retraso ?? 0.25;
    const todos = repartir(tokensDeGuion(spec), tiempos.palabras.map((p) => ({ ini: p.ini + retraso, fin: p.fin + retraso })));
    let p = 0;
    for (const e of spec.escenas) {
      const n = parsear(e.habla ?? '').length;
      e._tokens = todos.slice(p, p + n);
      p += n;
    }
    voz = { dir: dirVoz, retraso, dur: tiempos.duracion + retraso };
  }
  const arranques = [];
  const finales = [];
  {
    let previo = 0;
    spec.escenas.forEach((e, i) => {
      const tk = e._tokens ?? [];
      const ini = i === 0 ? 0 : tk.length ? Math.max(previo + 0.8, tk[0].ini - (e.antes ?? 0.18)) : previo;
      arranques.push(redondea(ini));
      previo = ini;
    });
    spec.escenas.forEach((e, i) => {
      const tk = e._tokens ?? [];
      const ult = spec.escenas[spec.escenas.length - 1]._tokens ?? [];
      if (i < spec.escenas.length - 1) finales.push(arranques[i + 1]);
      else finales.push(redondea(voz ? (ult.length ? ult[ult.length - 1].fin : voz.dur) + (spec.cola ?? 1.6) : arranques[i] + e.d));
      if (!voz && e.d != null && i < spec.escenas.length - 1) finales[i] = redondea(arranques[i] + e.d);
    });
  }

  const sfx = [];
  const escenas = [];
  let hosts = '';
  mkdirSync(resolve(dir, 'compositions'), { recursive: true });
  // librosa: los golpes de la música (en segundos del reel) para que la cámara lata con ellos
  let RITMO = { golpes: [], fuertes: [] };
  if (spec.musica && spec.camara !== 'quieta') {
    const biblio = process.env.KLIMA_AUDIO ?? resolve(RAIZ, '..', 'klima-historia-animada', 'public');
    const pista = resolve(biblio, 'musica', spec.musica.pista);
    const rr = spawnSync(resolve(RAIZ, '.venv-voz/bin/python'), [resolve(RAIZ, 'motor/ritmo.py'), pista, String(spec.musica.desde ?? 0), '120'], { encoding: 'utf8' });
    try { RITMO = JSON.parse(rr.stdout.trim().split('\n').pop()); console.log(`  ritmo: ${RITMO.bpm} BPM, ${RITMO.golpes.length} golpes (librosa)`); } catch { console.log('  ritmo: sin golpes (librosa no respondió)'); }
  }
  let t = 0;
  for (let i = 0; i < spec.escenas.length; i++) {
    const e = spec.escenas[i];
    if (voz) {
      // con voz, el reparto lo manda la voz: arranque y duración salen de las palabras
      e.d = redondea(finales[i] - arranques[i]);
      t = arranques[i];
    } else if (e.d == null) throw new Error(`La escena ${i + 1} no dice cuánto dura (campo «d»)`);
    const fondo = e.fondo ?? spec.fondo ?? 'rosa';
    const tema = TEMAS[fondo];
    if (!tema) throw new Error(`Fondo desconocido «${fondo}» en la escena ${i + 1}`);
    if (!ESCENAS[e.tipo]) throw new Error(`Tipo de escena desconocido «${e.tipo}» en la escena ${i + 1}`);
    const t0 = t;
    const tweens = [];
    const c = {
      id: `e${i + 1}`,
      t0,
      d: e.d,
      tema,
      tipo: e.tipo,
      // subtítulos y golpes de imagen: las palabras de la escena con sus segundos LOCALES (0 = arranque de la escena)
      tokens: (e._tokens ?? []).map((k) => ({ mostrar: k.mostrar, emph: k.emph, ini: redondea(k.ini - t0), fin: redondea(k.fin - t0) })),
      poses,
      personaje,
      raiz: RAIZ,
      dir,
      instantes: [], // momentos «asentados» (todo ha entrado ya) para comprobar y fotografiar
      primera: i === 0, // la primera escena ya está entera en el fotograma 0
      conFuente: Boolean(e.fuente),
      envolver,
      fin: 0, // cuándo termina la última entrada: a partir de ahí la escena está «asentada»
      medir,
      tamano: tamanoParaAncho,
      A: (sel, desde, hasta, cuando) => {
        tweens.push(`tl.fromTo(${JSON.stringify(sel)},${JSON.stringify(desde)},${JSON.stringify(hasta)},${redondea(cuando)});`);
        c.fin = Math.max(c.fin, cuando + (hasta.duration ?? 0));
      },
      sfx: (n, cuando, v = 1) => sfx.push({ t: redondea(Math.max(0, t0 + cuando)), n, v }),
    };
    const r = await ESCENAS[e.tipo](e, c);
    let cuerpo = envolverEscena(e, c, r);
    // CAPAS: vídeos con transparencia por encima de la escena (monedas 3D de Blender + Rapier, efectos de pixelfx)
    (e.capas ?? []).forEach((k, j) => {
      const nombre = basename(k.archivo);
      cpSync(resolve(RAIZ, k.archivo), resolve(dir, 'assets', nombre));
      const pr = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', resolve(RAIZ, k.archivo)], { encoding: 'utf8' });
      const ini = k.en != null && c.tokens[k.en] ? Math.max(0, c.tokens[k.en].ini + (k.adelanto ?? -0.1)) : (k.t ?? 0);
      const d = Math.min(Number(pr.stdout) || e.d, e.d - ini);
      if (d <= 0.1) return;
      cuerpo += `<video class="capa" id="${c.id}-capa${j}" src="assets/${nombre}" muted playsinline data-start="${redondea(ini)}" data-duration="${redondea(d)}" data-layout-ignore data-hold style="opacity:${k.opacidad ?? 1}"></video>`;
      if (k.sonido) c.sfx(k.sonido, ini + 0.05, k.vol ?? 0.6);
    });
    // CÁMARA VIVA: acercamiento lento durante toda la escena y un latido en cada golpe fuerte de la música (librosa);
    // BARRIDO: cada escena entra deslizándose con un golpe, como los cortes de ShotCraft
    if (spec.camara !== 'quieta' && e.camara !== 'quieta') {
      c.A(`#${c.id}-vivo`, { scale: 1 }, { scale: 1.035, duration: e.d, ease: 'none' }, 0);
      const fuertes = (RITMO.fuertes ?? []).map((g) => g - t0).filter((g) => g > 0.35 && g < e.d - 0.2);
      fuertes.forEach((g) => c.A(`#${c.id}-vivo-l`, { scale: 1 }, { scale: 1.018, duration: 0.09, ease: 'power2.out', yoyo: true, repeat: 1, immediateRender: false }, g));
      if (i > 0) c.A(`#${c.id}-vivo-l`, { x: 150, rotation: 1.2 }, { x: 0, rotation: 0, duration: 0.2, ease: 'expo.out' }, 0);
    }
    cuerpo = `<div class="vivo" id="${c.id}-vivo"><div class="vivo" id="${c.id}-vivo-l">${cuerpo}</div></div>`;
    const asentada = redondea(Math.min(e.d - 0.15, c.fin + 0.08));
    // una subcomposición por escena: el anfitrión, la raíz de la escena y la clave de la línea de tiempo comparten id
    writeFileSync(
      resolve(dir, 'compositions', `${c.id}.html`),
      `<template>
<div id="${c.id}" class="esc" data-composition-id="${c.id}" data-width="1080" data-height="1920" style="background:${tema.bg};${vars(tema)}">
${cuerpo}
</div>
<script>
(function () {
  const tl = gsap.timeline({ paused: true });
${tweens.join('\n')}
  window.__timelines["${c.id}"] = tl;
})();
</script>
</template>
`,
    );
    hosts += `<div id="${c.id}" data-composition-id="${c.id}" data-composition-src="compositions/${c.id}.html" data-start="${t0}" data-duration="${e.d}" data-track-index="1" data-width="1080" data-height="1920"></div>\n`;
    if (i > 0) sfx.push({ t: redondea(Math.max(0, t0 - 0.06)), n: 'whoosh', v: 0.8 });
    escenas.push({
      n: i + 1, tipo: e.tipo, t0, d: e.d, fondo, asentada: redondea(t0 + asentada), fin: redondea(t0 + e.d - 0.1),
      habla: e.habla ?? null,
      palabras: (e._tokens ?? []).map((k) => ({ t: k.mostrar, ini: redondea(k.ini), fin: redondea(k.fin), emph: k.emph })),
      instantes: [...new Set(c.instantes.map((x) => redondea(t0 + Math.min(e.d - 0.1, Math.max(0.1, x)))))],
    });
    t = redondea(t + e.d);
  }
  const dur = t;

  // el audio
  const ev = { dur, musica: spec.musica ?? null, voz: voz ? { archivo: resolve(voz.dir, 'voz.wav'), t0: voz.retraso, vol: spec.voz.vol ?? 1 } : null, sfx };
  writeFileSync(resolve(dir, 'eventos.json'), JSON.stringify(ev, null, 1));
  let audio = '';
  if (spec.musica || sfx.length || voz) {
    const r = spawnSync('python3', [resolve(RAIZ, 'motor/mezcla.py'), resolve(dir, 'eventos.json'), resolve(dir, 'assets/audio.m4a')], { stdio: 'inherit' });
    if (r.status !== 0) throw new Error('Falló la mezcla de audio');
    audio = `<audio id="aud" src="assets/audio.m4a" data-start="0" data-duration="${dur}" data-volume="1"></audio>`;
  }

  const fontFaces = FUENTES.map((f) => `@font-face{font-family:'${f.fam}';src:url('assets/${f.file}') format('woff2');font-weight:${f.w}}`).join('');
  const pagina = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=1080, height=1920" />
<script src="assets/gsap.min.js"></script>
<style>
${fontFaces}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:1080px;height:1920px;overflow:hidden;background:#000}
#root{position:relative;width:1080px;height:1920px;overflow:hidden}
[data-composition-src]{position:absolute;inset:0}
.vivo{position:absolute;inset:0;transform-origin:50% 45%}
.capa{position:absolute;left:0;top:0;width:1080px;height:1920px;object-fit:cover;z-index:20;pointer-events:none}
${CSS_ESCENAS}
${CSS_TOON}
</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${dur}" data-width="1080" data-height="1920" data-fps="${FPS}">
${hosts}${audio}
</div>
<script>
window.__timelines = window.__timelines || {};
const tl = gsap.timeline({ paused: true });
window.__timelines["main"] = tl;
</script>
</body>
</html>
`;
  writeFileSync(resolve(dir, 'index.html'), pagina);
  writeFileSync(resolve(dir, 'meta.json'), JSON.stringify({ id, name: spec.titulo ?? id }, null, 2));
  writeFileSync(resolve(dir, 'hyperframes.json'), JSON.stringify({ $schema: 'https://hyperframes.heygen.com/schema/hyperframes.json', paths: { blocks: 'compositions', components: 'compositions/components', assets: 'assets' }, media: { autoProxy: true } }, null, 2));

  // instantes que se fotografían: el primer fotograma (es la portada), la mitad de cada escena y su final ya asentado
  const asentados = [...new Set(escenas.flatMap((s) => [s.asentada, s.fin, ...s.instantes]))].sort((a, b) => a - b);
  const tiempos = spec.fotos ?? [0, ...asentados];
  writeFileSync(resolve(dir, 'plan.json'), JSON.stringify({ id, titulo: spec.titulo, dur, escenas, tiempos, comprobar: asentados, publicacion: spec.publicacion ?? null, musica: spec.musica ?? null, voz: voz ? { retraso: voz.retraso, dur: voz.dur } : null, fuentes: spec.fuentes ?? [] }, null, 1));
  console.log(`✓ ${id}: ${escenas.length} escenas, ${dur} s → ${dir}`);
  return { dir, id, dur, escenas, tiempos };
}

const hf = (args, opts = {}) => spawnSync('npx', ['--yes', HF, ...args], { env: ENTORNO, encoding: 'utf8', ...opts });

export function comprobar(dir) {
  const plan = JSON.parse(readFileSync(resolve(dir, 'plan.json'), 'utf8'));
  const instantes = plan.comprobar ?? [...new Set(plan.escenas.flatMap((s) => [s.asentada, s.fin]))].sort((a, b) => a - b);
  const r = hf(['check', dir, '--strict', '--at', instantes.join(',')], { maxBuffer: 1 << 26 });
  const salida = (r.stdout ?? '') + (r.stderr ?? '');
  writeFileSync(resolve(dir, 'comprobacion.txt'), `exit=${r.status}\n` + salida);
  // lo importante: avisos y errores (✗/⚠) con su arreglo; lo informativo (ℹ) queda en comprobacion.txt
  const lineas = salida.split('\n').filter((l) => /^\s*(✗|⚠)/.test(l) || /error\(s\), \d+ warning/.test(l));
  console.log(lineas.slice(0, 60).map((l) => l.slice(0, 280)).join('\n') || '  (sin avisos)');
  return r.status === 0;
}

export function fotos(dir, tiempos) {
  const out = resolve(dir, 'fotos');
  rmSync(out, { recursive: true, force: true });
  const r = hf(['snapshot', dir, '--at', tiempos.join(','), '-o', out, '--no-end'], { maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error('Falló snapshot:\n' + (r.stdout ?? '') + (r.stderr ?? ''));
  return out;
}

export function render(dir, salida) {
  mkdirSync(dirname(salida), { recursive: true });
  const r = hf(['render', dir, '-o', salida, '-q', 'standard'], { maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error('Falló el render:\n' + (r.stdout ?? '').slice(-1500) + (r.stderr ?? '').slice(-1500));
  const p = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,codec_type,width,height,r_frame_rate,pix_fmt', '-show_entries', 'format=duration,size', '-of', 'json', salida], { encoding: 'utf8' });
  return JSON.parse(p.stdout);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const bandera = (n) => args.includes(n);
  const guiones = args.filter((a) => !a.startsWith('--'));
  if (!guiones.length) {
    console.error('Uso: node motor/build.mjs reels/NN-nombre.json [...] [--comprobar] [--fotos] [--render]');
    process.exit(2);
  }
  let fallos = 0;
  try {
    for (const g of guiones) {
      const r = await construir(resolve(g));
      if (bandera('--comprobar')) {
        const ok = comprobar(r.dir);
        console.log(ok ? `  ✓ comprobación superada (${r.id})` : `  ✗ la comprobación ha fallado (${r.id})`);
        if (!ok) fallos++;
      }
      if (bandera('--fotos')) console.log('  fotos →', fotos(r.dir, r.tiempos));
      if (bandera('--render')) {
        const info = render(r.dir, resolve(RAIZ, 'salida', `${r.id}.mp4`));
        const v = info.streams.find((s) => s.codec_type === 'video');
        const a = info.streams.find((s) => s.codec_type === 'audio');
        console.log(`  ▶ salida/${r.id}.mp4 · ${v.width}x${v.height} ${v.codec_name} ${v.pix_fmt} · ${a ? 'audio ' + a.codec_name : 'SIN AUDIO'} · ${Number(info.format.duration).toFixed(1)} s · ${(info.format.size / 1e6).toFixed(1)} MB`);
      }
    }
  } finally {
    await cerrar();
  }
  process.exit(fallos ? 1 : 0);
}
