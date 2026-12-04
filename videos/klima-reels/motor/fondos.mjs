// FONDOS ILUSTRADOS de los reels (vectores propios, mismo estilo plano que el avatar): los escenarios donde pasa la historia.
// Se dibujan un 10 % más grandes que la pantalla (1188×2112) para que la cámara pueda acercarse y moverse sin ver bordes.
// La franja de arriba queda más oscura y limpia: ahí va el titular fijo del reel.
//
//   node motor/fondos.mjs            → personajes/fondos/<nombre>.png
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(RAIZ, 'personajes/fondos');
const W = 1188, H = 2112, T = '#2b0d18';
let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);

const ventanas = (x0, y0, cols, filas, w, h, gx, gy, on = '#ffd98a', off = '#3a2a4a', p = 0.45) => {
  let o = '';
  for (let i = 0; i < cols; i++) for (let j = 0; j < filas; j++) o += `<rect x="${x0 + i * (w + gx)}" y="${y0 + j * (h + gy)}" width="${w}" height="${h}" rx="3" fill="${r() < p ? on : off}"/>`;
  return o;
};
const skyline = (base, color, alto, semilla, luces = true) => {
  s = semilla; let o = '', x = -20;
  while (x < W + 20) {
    const w = 110 + r() * 150, h = alto * (0.45 + r() * 0.55);
    o += `<rect x="${x}" y="${base - h}" width="${w}" height="${h + 400}" fill="${color}"/>`;
    if (luces) o += ventanas(x + 16, base - h + 26, Math.floor((w - 24) / 34), Math.floor(h / 46), 18, 24, 16, 22);
    if (r() < 0.3) o += `<rect x="${x + w / 2 - 4}" y="${base - h - 60}" width="8" height="60" fill="${color}"/><circle cx="${x + w / 2}" cy="${base - h - 64}" r="7" fill="#ff5a5a"/>`;
    x += w + 6;
  }
  return o;
};
const cieloNoche = (a = '#0d0a24', b = '#3b1748') => `<defs><linearGradient id="cielo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>
  <radialGradient id="luna" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff6d8"/><stop offset=".6" stop-color="#ffe7a8" stop-opacity=".35"/><stop offset="1" stop-color="#ffe7a8" stop-opacity="0"/></radialGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#cielo)"/>
  ${Array.from({ length: 70 }, () => `<circle cx="${r() * W}" cy="${r() * 900}" r="${1 + r() * 2.5}" fill="#fff" opacity="${0.3 + r() * 0.6}"/>`).join('')}`;

const F = {
  // OFICINA DE NOCHE: ventanal con la ciudad, estantería, reloj, lámpara y mesa.
  oficina: () => `${cieloNoche('#120c26', '#2a1640')}
    <rect x="0" y="0" width="${W}" height="${H}" fill="#2a1430"/>
    <rect x="90" y="560" width="1008" height="760" rx="18" fill="#141030" stroke="${T}" stroke-width="16"/>
    <g clip-path="url(#vent)"><clipPath id="vent"><rect x="98" y="568" width="992" height="744" rx="12"/></clipPath>
      <rect x="98" y="568" width="992" height="744" fill="#1a1440"/><circle cx="880" cy="700" r="140" fill="url(#luna)"/><circle cx="880" cy="700" r="46" fill="#fff3cf"/>
      ${skyline(1320, '#241a4a', 520, 3)}${skyline(1320, '#1b1236', 300, 11)}</g>
    <path d="M594,560 V1320 M90,940 H1098" stroke="${T}" stroke-width="14"/>
    <rect x="70" y="1300" width="1048" height="40" rx="10" fill="#4a2440" stroke="${T}" stroke-width="10"/>
    <rect x="0" y="1640" width="${W}" height="${H - 1640}" fill="#3a1c38"/>
    <rect x="-20" y="1600" width="${W + 40}" height="60" rx="14" fill="#7a3d5c" stroke="${T}" stroke-width="12"/>
    <rect x="860" y="1440" width="230" height="160" rx="14" fill="#cfd6e6" stroke="${T}" stroke-width="12"/><rect x="876" y="1456" width="198" height="120" rx="6" fill="#5aa9ff"/>
    <path d="M840,1600 L1110,1600" stroke="${T}" stroke-width="14" stroke-linecap="round"/>
    <path d="M120,1600 L160,1430 L230,1430 L270,1600" fill="#ffd23f" stroke="${T}" stroke-width="10" stroke-linejoin="round" opacity=".9"/>
    <ellipse cx="195" cy="1600" rx="260" ry="80" fill="#ffd23f" opacity=".08"/>`,
  // HACIENDA: edificio con columnas de noche, farolas y escalinata. El rótulo es texto, no un logo.
  hacienda: () => `${cieloNoche('#0b0a22', '#26204a')}
    ${skyline(1180, '#1a1638', 380, 21)}
    <rect x="130" y="760" width="928" height="140" fill="#cfc6b8" stroke="${T}" stroke-width="14"/>
    <path d="M100,770 L594,560 L1088,770 Z" fill="#e6ddcf" stroke="${T}" stroke-width="14" stroke-linejoin="round"/>
    <text x="594" y="860" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-weight="900" font-size="92" letter-spacing="10" fill="#2f3b52">HACIENDA</text>
    <rect x="150" y="900" width="888" height="560" fill="#b9ae9e" stroke="${T}" stroke-width="14"/>
    ${[0, 1, 2, 3, 4, 5].map((i) => `<rect x="${190 + i * 150}" y="910" width="72" height="540" rx="10" fill="#efe7da" stroke="${T}" stroke-width="10"/>`).join('')}
    <rect x="500" y="1150" width="188" height="300" rx="90" fill="#3b2a3a" stroke="${T}" stroke-width="12"/>
    ${[0, 1, 2, 3].map((i) => `<rect x="${110 - i * 30}" y="${1450 + i * 40}" width="${968 + i * 60}" height="40" fill="#d8cfc0" stroke="${T}" stroke-width="8"/>`).join('')}
    <rect x="0" y="1610" width="${W}" height="${H - 1610}" fill="#2b2440"/>
    ${[60, 1100].map((x) => `<rect x="${x}" y="1180" width="22" height="440" fill="#1b1830"/><circle cx="${x + 11}" cy="1170" r="34" fill="#ffd98a" stroke="${T}" stroke-width="8"/><ellipse cx="${x + 11}" cy="1300" rx="200" ry="280" fill="#ffd98a" opacity=".08"/>`).join('')}`,
  // AZOTEA CON LLUVIA: la ciudad de noche, depósito de agua y charcos (la lluvia la pone el motor).
  azotea: () => `${cieloNoche('#070818', '#1f2140')}
    <ellipse cx="594" cy="380" rx="700" ry="260" fill="#2c2e52" opacity=".7"/><ellipse cx="300" cy="300" rx="400" ry="160" fill="#34365e" opacity=".7"/>
    ${skyline(1300, '#1c1d3c', 620, 5)}${skyline(1360, '#14152e', 380, 9)}
    <rect x="0" y="1360" width="${W}" height="${H - 1360}" fill="#2a2a44"/>
    <rect x="-20" y="1340" width="${W + 40}" height="40" fill="#3d3d5e" stroke="${T}" stroke-width="10"/>
    <rect x="820" y="1060" width="240" height="220" rx="20" fill="#4a4a6e" stroke="${T}" stroke-width="12"/><path d="M850,1280 L830,1340 M1030,1280 L1050,1340" stroke="${T}" stroke-width="14"/>
    ${[[300, 1700], [760, 1820], [520, 1560]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="170" ry="26" fill="#5a6aa0" opacity=".45"/>`).join('')}`,
  // RAYOS: el giro bueno de la historia (rayos dorados que giran en el motor).
  rayos: () => `<defs><radialGradient id="g" cx=".5" cy=".46" r=".7"><stop offset="0" stop-color="#fff2b0"/><stop offset=".35" stop-color="#ffcf3f"/><stop offset="1" stop-color="#e8790f"/></radialGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#g)"/>
    ${Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * Math.PI * 2, b = a + Math.PI / 24, R = 2000, cx = 594, cy = 970;
      return `<path d="M${cx},${cy} L${cx + R * Math.cos(a)},${cy + R * Math.sin(a)} L${cx + R * Math.cos(b)},${cy + R * Math.sin(b)} Z" fill="#fff" opacity=".13"/>`; }).join('')}
    <circle cx="594" cy="970" r="260" fill="#fff" opacity=".25"/>`,
  // SALÓN: el final feliz (sofá, lámpara, ventana al atardecer).
  salon: () => `<rect width="${W}" height="${H}" fill="#ffb7a0"/>
    <rect x="0" y="0" width="${W}" height="1520" fill="#f7c9b8"/>
    <rect x="160" y="520" width="520" height="560" rx="18" fill="#ffd9a0" stroke="${T}" stroke-width="16"/>
    <circle cx="420" cy="840" r="110" fill="#ff8a5a"/><rect x="168" y="900" width="504" height="172" fill="#ffb36b"/>
    <path d="M420,520 V1080 M160,800 H680" stroke="${T}" stroke-width="12"/>
    <path d="M900,560 L960,760 L840,760 Z" fill="#ffd23f" stroke="${T}" stroke-width="10" stroke-linejoin="round"/><rect x="893" y="760" width="14" height="560" fill="${T}"/><ellipse cx="900" cy="900" rx="220" ry="300" fill="#fff3b0" opacity=".25"/>
    <rect x="0" y="1520" width="${W}" height="${H - 1520}" fill="#c87a64"/>
    <ellipse cx="594" cy="1860" rx="520" ry="90" fill="#ff5a93" opacity=".35"/>
    <rect x="120" y="1300" width="948" height="260" rx="60" fill="#5aa9ff" stroke="${T}" stroke-width="14"/>
    <rect x="160" y="1210" width="868" height="170" rx="60" fill="#79bbff" stroke="${T}" stroke-width="14"/>
    <rect x="80" y="1260" width="130" height="320" rx="50" fill="#5aa9ff" stroke="${T}" stroke-width="14"/><rect x="978" y="1260" width="130" height="320" rx="50" fill="#5aa9ff" stroke="${T}" stroke-width="14"/>`,
};

mkdirSync(OUT, { recursive: true });
const nav = await chromium.launch();
const pag = await nav.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
for (const [nombre, dib] of Object.entries(F)) {
  // franja superior oscura y suave para que el titular se lea siempre
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${dib()}
    <defs><linearGradient id="arriba" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b0614" stop-opacity=".72"/><stop offset="1" stop-color="#0b0614" stop-opacity="0"/></linearGradient>
    <radialGradient id="vin" cx=".5" cy=".5" r=".75"><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></radialGradient></defs>
    <rect width="${W}" height="620" fill="url(#arriba)"/><rect width="${W}" height="${H}" fill="url(#vin)"/></svg>`;
  await pag.setContent(`<html><body style="margin:0">${svg}</body></html>`);
  await pag.locator('svg').screenshot({ path: resolve(OUT, `${nombre}.png`) });
}
await nav.close();
console.log(`✓ ${Object.keys(F).length} fondos →`, OUT);
