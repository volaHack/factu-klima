// EL AVATAR DE KLIMA: dibujado aquí, en vectores, sin ningún generador de imágenes (la licencia es nuestra).
// Gramática del estilo «Rhythm Game Show» de Lemo-Opuscar: colores planos, una sola línea de tinta gruesa con
// remates redondos y un contorno blanco de pegatina. Seis poses con la cabeza SIEMPRE en el mismo sitio y del mismo
// tamaño, que es lo que el motor necesita para cambiar de pose sin que salte.
//
//   node motor/avatar.mjs            → personajes/avatar/<pose>.png + poses.json
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(RAIZ, 'personajes/avatar');
const W = 800, H = 860, DY = 100; // lienzo; todo se dibuja en coordenadas «base» y se baja DY
const TINTA = '#2b0d18', AMA = '#ffd23f', MEJ = '#f07a8f';
let PIEL = '#d39a6a', PIEL_S = '#b97c4f', PELO = '#2a1720', SUD = '#ff5a93', SUD_S = '#e2336b';
// REPARTO: el mismo dibujo con otra ropa, pelo y accesorios. «prota» es el avatar de Klima (sudadera rosa con el icono).
const REPARTO = {
  prota:   { piel: '#d39a6a', pielS: '#b97c4f', pelo: '#2a1720', ropa: '#ff5a93', ropaS: '#e2336b', insignia: true, cordones: true, peinado: 'corto' },
  cliente: { piel: '#e8b48a', pielS: '#c98f62', pelo: '#3b2a1a', ropa: '#5b6475', ropaS: '#454c5a', corbata: '#c81e5c', gafas: 'sol', peinado: 'engominado' },
  asesora: { piel: '#c98d5f', pielS: '#a8703f', pelo: '#5a2d1a', ropa: '#1f9e8f', ropaS: '#16786d', camisa: true, gafas: 'normales', peinado: 'mono' },
  hacienda:{ piel: '#f0c39a', pielS: '#d19f74', pelo: '#9aa0a8', ropa: '#2f3b52', ropaS: '#232c3e', corbata: '#e0b020', gafas: 'normales', peinado: 'calvo' },
};
let PERSONA = REPARTO.prota;
const ponPersona = (p) => { PERSONA = p; PIEL = p.piel; PIEL_S = p.pielS; PELO = p.pelo; SUD = p.ropa; SUD_S = p.ropaS; };
const L = 11; // grosor de la tinta
// Insignia de la sudadera: el icono OFICIAL de Klima (public/icon-512.png), nunca un logo dibujado con código
import { readFileSync } from 'node:fs';
const ICONO = 'data:image/png;base64,' + readFileSync(resolve(RAIZ, '../../Sistema-Verifactu-Facturación/facturacion-app/public/icon-512.png')).toString('base64');

const brazo = (d) => `<path d="${d}" fill="none" stroke="${TINTA}" stroke-width="${62 + L}" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="${d}" fill="none" stroke="${SUD}" stroke-width="62" stroke-linecap="round" stroke-linejoin="round"/>`;
const mano = (x, y, tipo = 'puno', rot = 0) => {
  const palma = `<circle cx="0" cy="0" r="34" fill="${PIEL}" stroke="${TINTA}" stroke-width="${L}"/>`;
  const dedo = (dx, alto) => `<rect x="${dx - 10}" y="${-alto - 14}" width="20" height="${alto + 14}" rx="10" fill="${PIEL}" stroke="${TINTA}" stroke-width="${L - 2}"/>`;
  const pliegue = `<path d="M-18,-4 h36 M-16,12 h32" stroke="${PIEL_S}" stroke-width="6" stroke-linecap="round"/>`;
  const dedos = tipo === 'abierta' ? [[-26, 44], [-9, 54], [9, 54], [26, 44]].map(([d, h]) => dedo(d, h)).join('') : tipo === 'indice' ? dedo(0, 62) : '';
  return `<g transform="translate(${x},${y}) rotate(${rot})">${dedos}${palma}${tipo !== 'abierta' ? pliegue : ''}</g>`;
};

const cuerpo = () => `
  <path d="M170,860 L198,470 Q210,392 300,380 L500,380 Q590,392 602,470 L630,860 Z" fill="${SUD}" stroke="${TINTA}" stroke-width="${L}" stroke-linejoin="round"/>
  <path d="M300,384 Q400,470 500,384" fill="${SUD_S}" stroke="${TINTA}" stroke-width="${L}" stroke-linejoin="round"/>
  ${PERSONA.cordones ? `<path d="M372,440 L362,560 M428,440 L438,560" stroke="${AMA}" stroke-width="12" stroke-linecap="round"/>
  <circle cx="362" cy="566" r="11" fill="${AMA}" stroke="${TINTA}" stroke-width="6"/><circle cx="438" cy="566" r="11" fill="${AMA}" stroke="${TINTA}" stroke-width="6"/>` : ''}
  ${PERSONA.corbata || PERSONA.camisa ? `<path d="M330,384 L400,520 L470,384 Z" fill="#fff" stroke="${TINTA}" stroke-width="${L - 3}" stroke-linejoin="round"/>` : ''}
  ${PERSONA.corbata ? `<path d="M386,404 L414,404 L422,440 L408,560 L400,574 L392,560 L378,440 Z" fill="${PERSONA.corbata}" stroke="${TINTA}" stroke-width="7" stroke-linejoin="round"/>` : ''}
  <path d="M250,700 Q400,730 550,700" fill="none" stroke="${SUD_S}" stroke-width="10" stroke-linecap="round"/>
  ${PERSONA.insignia ? '' : '<!--'}<g transform="translate(505,470) rotate(8)"><clipPath id="ic"><rect x="-34" y="-34" width="68" height="68" rx="16"/></clipPath>
    <image href="${ICONO}" x="-34" y="-34" width="68" height="68" clip-path="url(#ic)"/>
    <rect x="-34" y="-34" width="68" height="68" rx="16" fill="none" stroke="#fff" stroke-width="5"/></g>${PERSONA.insignia ? '' : '-->'}`;

const CARAS = {
  feliz:    { ceja: 'M318,205 Q350,188 380,202 M420,202 Q450,188 482,205', boca: `<path d="M352,300 Q400,350 448,300 Z" fill="#7a1b33" stroke="${TINTA}" stroke-width="${L}" stroke-linejoin="round"/><path d="M372,322 Q400,340 428,322" fill="none" stroke="${MEJ}" stroke-width="10" stroke-linecap="round"/>`, ojos: 'normal' },
  seguro:   { ceja: 'M318,200 Q350,186 380,196 M420,196 Q450,186 482,200', boca: `<path d="M360,305 Q400,335 440,302" fill="none" stroke="${TINTA}" stroke-width="${L}" stroke-linecap="round"/>`, ojos: 'normal' },
  piensa:   { ceja: 'M318,196 Q350,184 380,196 M420,206 Q450,200 482,204', boca: `<path d="M370,312 Q392,304 412,312 T440,310" fill="none" stroke="${TINTA}" stroke-width="${L}" stroke-linecap="round"/>`, ojos: 'arriba' },
  agobio:   { ceja: 'M318,214 Q350,202 382,186 M418,186 Q450,202 482,214', boca: `<path d="M356,318 q11,-12 22,0 t22,0 t22,0 t22,0" fill="none" stroke="${TINTA}" stroke-width="${L}" stroke-linecap="round"/>`, ojos: 'normal', sudor: true },
  sorpresa: { ceja: 'M318,184 Q350,164 380,180 M420,180 Q450,164 482,184', boca: `<ellipse cx="400" cy="318" rx="26" ry="34" fill="#7a1b33" stroke="${TINTA}" stroke-width="${L}"/>`, ojos: 'grande' },
  euforia:  { ceja: 'M318,190 Q350,172 380,186 M420,186 Q450,172 482,190', boca: `<path d="M340,292 Q400,372 460,292 Z" fill="#7a1b33" stroke="${TINTA}" stroke-width="${L}" stroke-linejoin="round"/><path d="M366,326 Q400,350 434,326" fill="none" stroke="${MEJ}" stroke-width="12" stroke-linecap="round"/>`, ojos: 'cerrados' },
};
const ojos = (tipo) => {
  if (tipo === 'cerrados') return `<path d="M326,246 Q350,222 374,246 M426,246 Q450,222 474,246" fill="none" stroke="${TINTA}" stroke-width="${L + 2}" stroke-linecap="round"/>`;
  const ry = tipo === 'grande' ? 36 : 30, py = tipo === 'arriba' ? -12 : 2, r = tipo === 'grande' ? 11 : 14;
  return [350, 450].map((x) => `<ellipse cx="${x}" cy="245" rx="26" ry="${ry}" fill="#fff" stroke="${TINTA}" stroke-width="${L - 2}"/><circle cx="${x + 3}" cy="${245 + py}" r="${r}" fill="${TINTA}"/><circle cx="${x + 8}" cy="${238 + py}" r="5" fill="#fff"/>`).join('');
};
const BOCAS = {
  m: `<ellipse cx="400" cy="314" rx="24" ry="14" fill="#7a1b33" stroke="${TINTA}" stroke-width="${L}"/>`,
  a: `<path d="M362,298 Q400,292 438,298 Q446,350 400,356 Q354,350 362,298 Z" fill="#7a1b33" stroke="${TINTA}" stroke-width="${L}" stroke-linejoin="round"/><path d="M378,340 Q400,326 422,340" fill="${MEJ}" stroke="none"/>`,
};
const PELOS = {
  corto: () => `<path d="M258,232 Q246,96 380,78 Q470,64 520,110 Q552,140 546,232 Q528,170 488,150 Q452,186 392,168 Q350,190 300,170 Q272,190 258,232 Z" fill="${PELO}" stroke="${TINTA}" stroke-width="${L}" stroke-linejoin="round"/>
  <path d="M392,80 Q420,30 466,52 Q436,58 430,84" fill="${PELO}" stroke="${TINTA}" stroke-width="${L}" stroke-linejoin="round"/>`,
  engominado: () => `<path d="M256,236 Q240,92 400,80 Q548,86 546,236 Q530,150 470,128 Q420,118 330,134 Q276,150 256,236 Z" fill="${PELO}" stroke="${TINTA}" stroke-width="${L}" stroke-linejoin="round"/><path d="M330,110 Q400,96 480,112" stroke="#fff" stroke-width="8" opacity=".35" fill="none" stroke-linecap="round"/>`,
  mono: () => `<circle cx="400" cy="62" r="52" fill="${PELO}" stroke="${TINTA}" stroke-width="${L}"/><path d="M252,300 Q226,104 400,84 Q574,104 548,300 Q540,190 500,150 Q440,176 400,140 Q360,176 300,150 Q260,190 252,300 Z" fill="${PELO}" stroke="${TINTA}" stroke-width="${L}" stroke-linejoin="round"/>`,
  calvo: () => `<path d="M262,250 Q250,170 290,150 M538,250 Q550,170 510,150" fill="none" stroke="${PELO}" stroke-width="34" stroke-linecap="round"/><path d="M262,250 Q250,170 290,150 M538,250 Q550,170 510,150" fill="none" stroke="${TINTA}" stroke-width="6" stroke-linecap="round" opacity=".5"/>`,
};
const GAFAS = {
  sol: `<rect x="312" y="222" width="76" height="50" rx="20" fill="#1b1b22" stroke="${TINTA}" stroke-width="${L - 3}"/><rect x="412" y="222" width="76" height="50" rx="20" fill="#1b1b22" stroke="${TINTA}" stroke-width="${L - 3}"/><path d="M388,240 H412 M312,236 L262,226 M488,236 L538,226" stroke="${TINTA}" stroke-width="8"/><path d="M326,236 L352,232" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".6"/><path d="M426,236 L452,232" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".6"/>`,
  normales: `<circle cx="350" cy="245" r="40" fill="none" stroke="${TINTA}" stroke-width="9"/><circle cx="450" cy="245" r="40" fill="none" stroke="${TINTA}" stroke-width="9"/><path d="M390,242 H410 M310,240 L264,228 M490,240 L536,228" stroke="${TINTA}" stroke-width="8"/>`,
};
const cabeza = (cara, boca = null, parpadeo = false) => {
  const c = { ...CARAS[cara], ...(boca ? { boca: BOCAS[boca] } : {}), ...(parpadeo ? { ojos: 'cerrados' } : {}) };
  return `
  <rect x="360" y="330" width="80" height="70" fill="${PIEL_S}" stroke="${TINTA}" stroke-width="${L}"/>
  <circle cx="262" cy="258" r="28" fill="${PIEL}" stroke="${TINTA}" stroke-width="${L}"/><circle cx="538" cy="258" r="28" fill="${PIEL}" stroke="${TINTA}" stroke-width="${L}"/>
  <ellipse cx="400" cy="235" rx="140" ry="148" fill="${PIEL}" stroke="${TINTA}" stroke-width="${L}"/>
  ${PELOS[PERSONA.peinado]()}
  <circle cx="320" cy="292" r="22" fill="${MEJ}" opacity=".55"/><circle cx="480" cy="292" r="22" fill="${MEJ}" opacity=".55"/>
  ${ojos(c.ojos)}
  ${PERSONA.gafas ? GAFAS[PERSONA.gafas] : ''}
  <path d="${c.ceja}" fill="none" stroke="${TINTA}" stroke-width="${L + 1}" stroke-linecap="round"/>
  <path d="M394,262 Q404,282 390,288" fill="none" stroke="${PIEL_S}" stroke-width="8" stroke-linecap="round"/>
  ${c.boca}
  ${c.sudor ? `<path d="M548,150 Q566,184 552,200 Q534,206 532,186 Q534,170 548,150 Z" fill="#8fd3ff" stroke="${TINTA}" stroke-width="7"/>` : ''}`;
};

// Cada pose: la cara y los brazos. Los hombros están en (235,410) y (565,410).
const POSES = {
  hola:     { cara: 'feliz',    brazos: [['M240,420 Q190,560 210,760', null], ['M560,420 Q680,360 652,190', ['abierta', 652, 176, 12]]] },
  senala:   { cara: 'seguro',   brazos: [['M240,420 Q190,560 210,760', null], ['M560,420 Q672,330 626,150', ['indice', 626, 150, -14]]] },
  piensa:   { cara: 'piensa',   brazos: [['M240,420 Q190,560 210,760', null], ['M560,430 Q640,560 520,470 Q470,420 438,386', ['puno', 438, 380, 0]]] },
  agobio:   { cara: 'agobio',   brazos: [['M240,420 Q130,330 232,170', ['abierta', 232, 160, -28]], ['M560,420 Q670,330 568,170', ['abierta', 568, 160, 28]]] },
  sorpresa: { cara: 'sorpresa', brazos: [['M240,430 Q150,430 292,300', ['abierta', 296, 292, -12]], ['M560,430 Q650,430 508,300', ['abierta', 504, 292, 12]]] },
  celebra:  { cara: 'euforia',  brazos: [['M240,420 Q120,300 178,70', ['puno', 178, 58, 0]], ['M560,420 Q680,300 622,70', ['puno', 622, 58, 0]]] },
};

const svgPose = (p, boca = null, parpadeo = false) => {
  const capas = cuerpo() + cabeza(p.cara, boca, parpadeo) + p.brazos.map(([d, m]) => brazo(d) + (m ? mano(m[1], m[2], m[0], m[3]) : '')).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs><filter id="peg" x="-10%" y="-10%" width="120%" height="120%">
    <feMorphology in="SourceAlpha" operator="dilate" radius="10" result="d"/><feFlood flood-color="#fff"/><feComposite in2="d" operator="in" result="b"/>
    <feOffset in="d" dx="7" dy="9" result="o"/><feFlood flood-color="${TINTA}" flood-opacity=".28"/><feComposite in2="o" operator="in" result="s"/>
    <feMerge><feMergeNode in="s"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
  <g filter="url(#peg)"><g transform="translate(0,${DY})">${capas}</g></g></svg>`;
};

mkdirSync(OUT, { recursive: true });
const nav = await chromium.launch();
const pag = await nav.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const meta = [];
for (const [nombre, p] of Object.entries(POSES)) {
  await pag.setContent(`<html><body style="margin:0;background:transparent">${svgPose(p)}</body></html>`);
  await pag.locator('svg').screenshot({ path: resolve(OUT, `${nombre}.png`), omitBackground: true });
  // la cabeza (óvalo de la cara): centro x 400, ancho 280; el pelo empieza en y≈62 (más DY del lienzo)
  meta.push({ nombre, ancho: W, alto: H, cabeza: { cx: 400, top: 62 + DY, w: 345 } });
}
// HABLA: cada pose con tres bocas (c = la suya, m = media, a = abierta) y con los ojos abiertos (o) o en parpadeo (x).
// Con esto motor/clips/animar-capa.py mueve la boca con la voz real y parpadea.
mkdirSync(resolve(OUT, 'habla'), { recursive: true });
for (const [nombre, p] of Object.entries(POSES)) for (const boca of ['c', 'm', 'a']) for (const ojo of ['o', 'x']) {
  await pag.setContent(`<html><body style="margin:0;background:transparent">${svgPose(p, boca === 'c' ? null : boca, ojo === 'x')}</body></html>`);
  await pag.locator('svg').screenshot({ path: resolve(OUT, 'habla', `${nombre}-${boca}-${ojo}.png`), omitBackground: true });
}
// REPARTO: cada personaje en todas las poses (boca propia de la pose, ojos abiertos) → personajes/reparto/<quien>-<pose>.png
mkdirSync(resolve(RAIZ, 'personajes/reparto'), { recursive: true });
for (const [quien, per] of Object.entries(REPARTO)) {
  ponPersona(per);
  for (const [nombre, p] of Object.entries(POSES)) {
    await pag.setContent(`<html><body style="margin:0;background:transparent">${svgPose(p)}</body></html>`);
    await pag.locator('svg').screenshot({ path: resolve(RAIZ, 'personajes/reparto', `${quien}-${nombre}.png`), omitBackground: true });
  }
}
ponPersona(REPARTO.prota);
await nav.close();
writeFileSync(resolve(OUT, 'poses.json'), JSON.stringify(meta, null, 1));
writeFileSync(resolve(OUT, 'LICENCIA.md'), '# Avatar de Klima: licencia\n\nDibujado en vectores en `motor/avatar.mjs`, sin generadores de imágenes ni recursos de terceros. Es obra propia de KlimaFacturas: uso comercial sin restricciones.\n');
console.log('✓ avatar →', OUT);
