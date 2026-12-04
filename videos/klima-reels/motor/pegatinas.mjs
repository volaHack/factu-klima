// PEGATINAS DE KLIMA: iconos propios (vectores dibujados aquí, licencia nuestra) con la misma gramática que el avatar:
// colores planos, una línea de tinta gruesa y contorno blanco de pegatina con sombra. Las anima motor/clips/animar-capa.py.
// Ninguna es un logo: el de Klima solo aparece como PNG oficial.
//
//   node motor/pegatinas.mjs            → personajes/pegatinas/<nombre>.png (360×360, fondo transparente)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(RAIZ, 'personajes/pegatinas');
const T = '#2b0d18', ROSA = '#ff5a93', ROSA_S = '#e2336b', AMA = '#ffd23f', AMA_S = '#f5b700', VERDE = '#2fbf71', AZUL = '#5aa9ff', BLANCO = '#fffaf6', GRIS = '#f1e4e9', ROJO = '#ff4d4d', ORO = '#ffc83d', ORO_S = '#e09b12';
const L = 12;
const F = `font-family="Inter, 'Helvetica Neue', Arial, sans-serif" font-weight="800"`;

const P = {
  factura: `<path d="M86,40 H232 L284,92 V320 H86 Z" fill="${BLANCO}" stroke="${T}" stroke-width="${L}" stroke-linejoin="round"/>
    <path d="M232,40 V92 H284" fill="${GRIS}" stroke="${T}" stroke-width="${L}" stroke-linejoin="round"/>
    <path d="M118,118 H210 M118,160 H250 M118,200 H250 M118,240 H200" stroke="${T}" stroke-width="12" stroke-linecap="round" opacity=".8"/>
    <circle cx="250" cy="282" r="46" fill="${ROSA}" stroke="${T}" stroke-width="${L}"/><text x="250" y="301" text-anchor="middle" font-size="56" fill="#fff" ${F}>€</text>`,
  reloj: `<path d="M92,96 L64,68 M268,96 L296,68" stroke="${T}" stroke-width="22" stroke-linecap="round"/>
    <circle cx="96" cy="86" r="34" fill="${ROSA}" stroke="${T}" stroke-width="${L}"/><circle cx="264" cy="86" r="34" fill="${ROSA}" stroke="${T}" stroke-width="${L}"/>
    <circle cx="180" cy="196" r="124" fill="${BLANCO}" stroke="${T}" stroke-width="${L}"/><circle cx="180" cy="196" r="96" fill="none" stroke="${GRIS}" stroke-width="10"/>
    <path d="M180,196 V122 M180,196 L232,226" stroke="${T}" stroke-width="16" stroke-linecap="round"/><circle cx="180" cy="196" r="14" fill="${ROSA_S}" stroke="${T}" stroke-width="6"/>
    <path d="M120,320 L104,340 M240,320 L256,340" stroke="${T}" stroke-width="18" stroke-linecap="round"/>`,
  calendario: `<rect x="56" y="70" width="248" height="246" rx="34" fill="${BLANCO}" stroke="${T}" stroke-width="${L}"/>
    <path d="M56,104 Q56,70 90,70 H270 Q304,70 304,104 V138 H56 Z" fill="${ROSA}" stroke="${T}" stroke-width="${L}" stroke-linejoin="round"/>
    <path d="M118,44 V96 M242,44 V96" stroke="${T}" stroke-width="20" stroke-linecap="round"/>
    <text x="180" y="248" text-anchor="middle" font-size="112" fill="${T}" ${F}>60</text><text x="180" y="294" text-anchor="middle" font-size="36" fill="${ROSA_S}" ${F}>DÍAS</text>`,
  balanza: `<path d="M180,64 V300 M120,310 H240" stroke="${T}" stroke-width="18" stroke-linecap="round"/>
    <path d="M70,110 H290" stroke="${T}" stroke-width="16" stroke-linecap="round"/><circle cx="180" cy="62" r="20" fill="${AMA}" stroke="${T}" stroke-width="${L}"/>
    <path d="M70,110 L36,200 M70,110 L104,200 M290,110 L256,200 M290,110 L324,200" stroke="${T}" stroke-width="7"/>
    <path d="M26,200 H114 Q114,246 70,246 Q26,246 26,200 Z" fill="${AMA}" stroke="${T}" stroke-width="${L}" stroke-linejoin="round"/>
    <path d="M246,200 H334 Q334,246 290,246 Q246,246 246,200 Z" fill="${AMA}" stroke="${T}" stroke-width="${L}" stroke-linejoin="round"/>
    <rect x="110" y="296" width="140" height="34" rx="12" fill="${ROSA}" stroke="${T}" stroke-width="${L}"/>`,
  calculadora: `<rect x="74" y="36" width="212" height="290" rx="34" fill="${ROSA}" stroke="${T}" stroke-width="${L}"/>
    <rect x="102" y="66" width="156" height="66" rx="14" fill="#d9ffe9" stroke="${T}" stroke-width="10"/><text x="246" y="118" text-anchor="end" font-size="48" fill="${T}" ${F}>480</text>
    ${[0, 1, 2].map((r) => [0, 1, 2].map((c) => `<rect x="${102 + c * 56}" y="${152 + r * 56}" width="44" height="44" rx="12" fill="${r === 2 && c === 2 ? AMA : BLANCO}" stroke="${T}" stroke-width="8"/>`).join('')).join('')}
    <text x="236" y="296" text-anchor="middle" font-size="34" fill="${T}" ${F}>=</text><text x="180" y="240" text-anchor="middle" font-size="34" fill="${T}" ${F}>×</text>`,
  sobre: `<rect x="40" y="96" width="280" height="190" rx="22" fill="${BLANCO}" stroke="${T}" stroke-width="${L}"/>
    <path d="M46,108 L180,206 L314,108" fill="none" stroke="${T}" stroke-width="${L}" stroke-linejoin="round"/>
    <circle cx="276" cy="264" r="50" fill="${VERDE}" stroke="${T}" stroke-width="${L}"/><path d="M252,264 L270,284 L302,246" fill="none" stroke="#fff" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>`,
  campana: `<path d="M180,52 Q262,52 268,150 L276,236 Q280,262 306,278 H54 Q80,262 84,236 L92,150 Q98,52 180,52 Z" fill="${AMA}" stroke="${T}" stroke-width="${L}" stroke-linejoin="round"/>
    <path d="M142,284 Q148,330 180,330 Q212,330 218,284" fill="${AMA_S}" stroke="${T}" stroke-width="${L}"/><circle cx="180" cy="44" r="18" fill="${AMA}" stroke="${T}" stroke-width="${L}"/>
    <path d="M120,110 Q128,84 152,76" stroke="#fff" stroke-width="12" stroke-linecap="round" fill="none" opacity=".8"/>
    <circle cx="276" cy="88" r="44" fill="${ROJO}" stroke="${T}" stroke-width="${L}"/><text x="276" y="106" text-anchor="middle" font-size="50" fill="#fff" ${F}>1</text>`,
  bolsa: `<path d="M136,92 Q118,52 150,40 Q180,58 210,40 Q242,52 224,92 Z" fill="${ORO}" stroke="${T}" stroke-width="${L}" stroke-linejoin="round"/>
    <path d="M136,96 Q40,170 58,262 Q72,322 180,322 Q288,322 302,262 Q320,170 224,96 Z" fill="${ORO}" stroke="${T}" stroke-width="${L}" stroke-linejoin="round"/>
    <path d="M132,98 H228" stroke="${T}" stroke-width="18" stroke-linecap="round"/><path d="M96,190 Q100,150 126,128" stroke="#fff" stroke-width="12" stroke-linecap="round" fill="none" opacity=".7"/>
    <text x="180" y="262" text-anchor="middle" font-size="120" fill="${T}" ${F}>€</text>`,
  moneda: `<circle cx="188" cy="190" r="132" fill="${ORO_S}" stroke="${T}" stroke-width="${L}"/><circle cx="174" cy="178" r="132" fill="${ORO}" stroke="${T}" stroke-width="${L}"/>
    <circle cx="174" cy="178" r="100" fill="none" stroke="${ORO_S}" stroke-width="12"/><text x="174" y="222" text-anchor="middle" font-size="130" fill="${T}" ${F}>€</text>
    <path d="M104,118 Q120,90 150,80" stroke="#fff" stroke-width="12" stroke-linecap="round" fill="none" opacity=".8"/>`,
  alerta: `<path d="M180,40 L330,300 Q336,316 318,316 H42 Q24,316 30,300 Z" fill="${AMA}" stroke="${T}" stroke-width="${L}" stroke-linejoin="round"/>
    <path d="M180,120 V218" stroke="${T}" stroke-width="30" stroke-linecap="round"/><circle cx="180" cy="266" r="18" fill="${T}"/>`,
  check: `<circle cx="180" cy="180" r="136" fill="${VERDE}" stroke="${T}" stroke-width="${L}"/>
    <path d="M110,186 L160,236 L254,132" fill="none" stroke="#fff" stroke-width="34" stroke-linecap="round" stroke-linejoin="round"/>`,
  interrogacion: `<path d="M60,70 Q60,40 90,40 H270 Q300,40 300,70 V234 Q300,264 270,264 H170 L110,320 L120,264 H90 Q60,264 60,234 Z" fill="${AZUL}" stroke="${T}" stroke-width="${L}" stroke-linejoin="round"/>
    <text x="180" y="226" text-anchor="middle" font-size="190" fill="#fff" ${F}>?</text>`,
  destello: `<path d="M180,20 Q196,150 340,180 Q196,210 180,340 Q164,210 20,180 Q164,150 180,20 Z" fill="${AMA}" stroke="${T}" stroke-width="${L}" stroke-linejoin="round"/>`,
  flecha: `<path d="M70,290 Q60,120 230,104" fill="none" stroke="${T}" stroke-width="${48 + L}" stroke-linecap="round"/><path d="M70,290 Q60,120 230,104" fill="none" stroke="${ROSA}" stroke-width="48" stroke-linecap="round"/>
    <path d="M212,40 L316,104 L212,172 Z" fill="${ROSA}" stroke="${T}" stroke-width="${L}" stroke-linejoin="round"/>`,
  corazon: `<path d="M180,314 Q36,220 40,130 Q44,52 116,48 Q160,48 180,94 Q200,48 244,48 Q316,52 320,130 Q324,220 180,314 Z" fill="${ROJO}" stroke="${T}" stroke-width="${L}" stroke-linejoin="round"/>
    <path d="M88,128 Q92,92 124,86" stroke="#fff" stroke-width="14" stroke-linecap="round" fill="none" opacity=".8"/>`,
  porcentaje: `<rect x="44" y="44" width="272" height="272" rx="60" fill="${AMA}" stroke="${T}" stroke-width="${L}"/>
    <text x="180" y="236" text-anchor="middle" font-size="170" fill="${T}" ${F}>%</text>`,
  movil: `<rect x="96" y="26" width="168" height="308" rx="34" fill="${T}" stroke="${T}" stroke-width="${L}"/><rect x="112" y="60" width="136" height="236" rx="14" fill="${BLANCO}"/>
    <rect x="124" y="92" width="112" height="56" rx="14" fill="${ROSA}" stroke="${T}" stroke-width="6"/><path d="M138,112 H200 M138,130 H180" stroke="#fff" stroke-width="8" stroke-linecap="round"/>
    <rect x="124" y="162" width="112" height="40" rx="12" fill="${GRIS}"/><rect x="124" y="214" width="112" height="40" rx="12" fill="${GRIS}"/>
    <circle cx="258" cy="70" r="36" fill="${ROJO}" stroke="${T}" stroke-width="${L}"/><text x="258" y="86" text-anchor="middle" font-size="42" fill="#fff" ${F}>!</text>`,
  dinero: `<g transform="rotate(-10 180 180)"><rect x="40" y="110" width="280" height="150" rx="20" fill="#7fd99c" stroke="${T}" stroke-width="${L}"/>
    <circle cx="180" cy="185" r="44" fill="#4cbf74" stroke="${T}" stroke-width="10"/><text x="180" y="206" text-anchor="middle" font-size="58" fill="${T}" ${F}>€</text>
    <circle cx="82" cy="185" r="12" fill="#4cbf74"/><circle cx="278" cy="185" r="12" fill="#4cbf74"/></g>`,
};

const svg = (cuerpo) => `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="360" viewBox="0 0 360 360">
  <defs><filter id="peg" x="-15%" y="-15%" width="130%" height="130%">
    <feMorphology in="SourceAlpha" operator="dilate" radius="9" result="d"/><feFlood flood-color="#fff"/><feComposite in2="d" operator="in" result="b"/>
    <feOffset in="d" dx="6" dy="9" result="o"/><feFlood flood-color="${T}" flood-opacity=".28"/><feComposite in2="o" operator="in" result="s"/>
    <feMerge><feMergeNode in="s"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
  <g filter="url(#peg)"><g transform="translate(180,180) scale(.86) translate(-180,-180)">${cuerpo}</g></g></svg>`;

mkdirSync(OUT, { recursive: true });
const nav = await chromium.launch();
const pag = await nav.newPage({ viewport: { width: 360, height: 360 }, deviceScaleFactor: 1 });
for (const [nombre, cuerpo] of Object.entries(P)) {
  await pag.setContent(`<html><body style="margin:0;background:transparent">${svg(cuerpo)}</body></html>`);
  await pag.locator('svg').screenshot({ path: resolve(OUT, `${nombre}.png`), omitBackground: true });
}
await nav.close();
writeFileSync(resolve(OUT, 'LICENCIA.md'), '# Pegatinas de Klima: licencia\n\nDibujadas en vectores en `motor/pegatinas.mjs`, sin generadores de imágenes ni recursos de terceros. Obra propia de KlimaFacturas.\n');
console.log(`✓ ${Object.keys(P).length} pegatinas →`, OUT);
