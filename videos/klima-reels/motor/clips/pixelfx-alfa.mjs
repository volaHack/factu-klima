// PIXELFX con transparencia: dibuja un efecto (confeti, monedas, sello…) a 30 fps y lo saca como .webm VP9 con canal
// alfa, ampliado en píxel duro y colocado en un lienzo de 1080×1920 para ponerlo encima de una escena.
//   node motor/clips/pixelfx-alfa.mjs <categoria/efecto> <salida.webm> [escala=6] [x=540] [y=900] [opciones JSON]
import { spawn } from 'node:child_process';
const PFX = '/home/user/herramientas/pixelfx/src';
const core = await import(`${PFX}/core/index.js`);
const [id, salida, k = '6', cx = '540', cy = '900', opts = '{}'] = process.argv.slice(2);
const mod = await import(`${PFX}/fx/${id}.js`);
const meta = mod.meta ?? {};
const W = meta.size?.[0] ?? meta.w ?? 200, H = meta.size?.[1] ?? meta.h ?? 140;
const frame = core.createFrame(W, H);
const [ox, oy] = meta.origin ?? [W / 2, H * 0.75];
const fx = core.createFx(mod, { x: ox, y: oy, ...JSON.parse(opts) });
const K = Number(k), fps = 30, dur = meta.duration ?? 3;
const img = new Uint8ClampedArray(W * H * 4);
const out = Buffer.alloc(1080 * 1920 * 4);
const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', '1080x1920', '-r', '30', '-i', '-', '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', '32', '-row-mt', '1', '-auto-alt-ref', '0', salida], { stdio: ['pipe', 'inherit', 'inherit'] });
let n = 0;
const escribe = (b) => new Promise((ok) => (ff.stdin.write(b) ? ok() : ff.stdin.once('drain', ok)));
const x0 = Math.round(Number(cx) - (W * K) / 2), y0 = Math.round(Number(cy) - (H * K) / 2);
for (let f = 0; f < Math.round(dur * fps); f++) {
  fx.update(1 / fps);
  core.clearFrame(frame);
  fx.draw(frame, 'back'); fx.draw(frame, 'front');
  img.fill(0);
  core.composite(frame, img, null);
  out.fill(0);
  for (let y = 0; y < H * K; y++) {
    const ty = y0 + y; if (ty < 0 || ty >= 1920) continue;
    for (let x = 0; x < W * K; x++) {
      const tx = x0 + x; if (tx < 0 || tx >= 1080) continue;
      const s = ((Math.floor(y / K) * W) + Math.floor(x / K)) * 4, d = (ty * 1080 + tx) * 4;
      out[d] = img[s]; out[d + 1] = img[s + 1]; out[d + 2] = img[s + 2]; out[d + 3] = img[s + 3];
    }
  }
  await escribe(Buffer.from(out)); n++;
  if (fx.done?.()) break;
}
ff.stdin.end();
await new Promise((ok, mal) => ff.on('close', (c) => (c === 0 ? ok() : mal(new Error('ffmpeg ' + c)))));
console.log(`✓ pixelfx ${id}: ${n} fotogramas (${W}×${H} ×${K}) → ${salida}`);
