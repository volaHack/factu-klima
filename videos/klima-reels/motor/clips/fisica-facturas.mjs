// FÍSICA (Rapier, el motor de React Three Rapier): facturas que caen y se amontonan. Solo calcula: guarda la posición
// y el giro de cada factura en cada fotograma (30 fps) para que Blender las dibuje (motor/clips/render-facturas.py).
//   node motor/clips/fisica-facturas.mjs <salida.json> [n=36] [segundos=4.5]
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const require = createRequire('/home/user/herramientas/rapier/');
const RAPIER = require('@dimforge/rapier3d-compat');
await RAPIER.init();
const [salida, n = 36, seg = 4.5] = [process.argv[2], Number(process.argv[3] ?? 36), Number(process.argv[4] ?? 4.5)];
let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647); // azar con semilla: siempre igual
const mundo = new RAPIER.World({ x: 0, y: 0, z: -9.81 });
mundo.timestep = 1 / 120;
mundo.createCollider(RAPIER.ColliderDesc.cuboid(6, 6, 0.1).setTranslation(0, 0, -0.1).setFriction(0.9));
const cuerpos = [];
for (let i = 0; i < n; i++) {
  const b = mundo.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
    .setTranslation((r() - 0.5) * 1.6, (r() - 0.5) * 1.2, 2.5 + i * 0.22)
    .setRotation(new RAPIER.Quaternion(...(() => { const a = r() * Math.PI, ax = [r() - 0.5, r() - 0.5, r() - 0.5]; const l = Math.hypot(...ax); const k = Math.sin(a / 2) / l; return [ax[0] * k, ax[1] * k, ax[2] * k, Math.cos(a / 2)]; })()))
    .setAngvel({ x: (r() - 0.5) * 6, y: (r() - 0.5) * 6, z: (r() - 0.5) * 3 }).setLinearDamping(0.9).setAngularDamping(0.6));
  mundo.createCollider(RAPIER.ColliderDesc.cuboid(0.42, 0.6, 0.012).setFriction(0.8).setRestitution(0.1).setDensity(0.4), b);
  cuerpos.push(b);
}
const fotogramas = [];
for (let f = 0; f < Math.round(seg * 30); f++) {
  for (let k = 0; k < 4; k++) mundo.step();
  fotogramas.push(cuerpos.map((b) => { const t = b.translation(), q = b.rotation(); return [t.x, t.y, t.z, q.w, q.x, q.y, q.z].map((v) => +v.toFixed(4)); }));
}
writeFileSync(salida, JSON.stringify({ n, fps: 30, fotogramas }));
console.log(`✓ física: ${n} facturas, ${fotogramas.length} fotogramas → ${salida}`);
