// FÍSICA (Rapier): monedas que caen por delante de la cámara, de arriba abajo, girando. Vista frontal: el eje z es
// «arriba» en la pantalla y la cámara mira por el eje y. Guarda posición y giro por fotograma para Blender.
//   node motor/clips/fisica-monedas.mjs <salida.json> [n=46] [segundos=3.2] [semilla=3]
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const RAPIER = createRequire('/home/user/herramientas/rapier/')('@dimforge/rapier3d-compat');
await RAPIER.init();
const [salida, n, seg, semilla] = [process.argv[2], Number(process.argv[3] ?? 46), Number(process.argv[4] ?? 3.2), Number(process.argv[5] ?? 3)];
let s = semilla * 7919 + 13; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
const mundo = new RAPIER.World({ x: 0, y: 0, z: -7 });
mundo.timestep = 1 / 120;
const cuerpos = [];
for (let i = 0; i < n; i++) {
  const b = mundo.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
    .setTranslation((r() - 0.5) * 5.6, (r() - 0.5) * 2.4, 4.6 + r() * 11)
    .setLinvel((r() - 0.5) * 1.5, 0, -r() * 3)
    .setAngvel({ x: (r() - 0.5) * 18, y: (r() - 0.5) * 18, z: (r() - 0.5) * 8 }));
  mundo.createCollider(RAPIER.ColliderDesc.cylinder(0.05, 0.42).setDensity(2), b);
  cuerpos.push(b);
}
const fotogramas = [];
for (let f = 0; f < Math.round(seg * 30); f++) {
  for (let k = 0; k < 4; k++) mundo.step();
  fotogramas.push(cuerpos.map((b) => { const t = b.translation(), q = b.rotation(); return [t.x, t.y, t.z, q.w, q.x, q.y, q.z].map((v) => +v.toFixed(4)); }));
}
writeFileSync(salida, JSON.stringify({ n, fps: 30, fotogramas }));
console.log(`✓ física: ${n} monedas, ${fotogramas.length} fotogramas → ${salida}`);
