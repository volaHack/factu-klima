// OBJETOS GRANDES de las historias (vectores propios, mismo estilo): factura con sellos, burofax, ley, nube, calendario,
// y el móvil del cierre (perfil con «Seguir» → «Siguiendo» y hoja de compartir con «Enviar» → «Enviado»).
// Los textos van en el JSON de cada objeto; nada de logos dibujados (el de Klima, solo el PNG oficial).
//
//   node motor/props.mjs            → personajes/props/<nombre>.png
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(RAIZ, 'personajes/props');
const ICONO = 'data:image/png;base64,' + readFileSync(resolve(RAIZ, '../../Sistema-Verifactu-Facturación/facturacion-app/public/icon-512.png')).toString('base64');
const T = '#2b0d18', ROSA = '#ff5a93', VERDE = '#2fbf71', ROJO = '#e8344a', AZUL = '#3d8bff', L = 12;
const F = `font-family="Inter, 'Helvetica Neue', Arial, sans-serif"`;

const factura = (sello) => ({ w: 560, h: 700, svg: `
  <rect x="40" y="30" width="480" height="630" rx="26" fill="#fffaf6" stroke="${T}" stroke-width="${L}"/>
  <text x="80" y="110" ${F} font-weight="900" font-size="46" fill="${T}">FACTURA</text><text x="480" y="110" text-anchor="end" ${F} font-weight="700" font-size="28" fill="#9a8590">Nº 27</text>
  <path d="M80,140 H480" stroke="#e6d6dc" stroke-width="6"/>
  <text x="80" y="210" ${F} font-weight="600" font-size="30" fill="#6b5560">Diseño web</text><text x="480" y="210" text-anchor="end" ${F} font-weight="800" font-size="32" fill="${T}">10.000 €</text>
  <text x="80" y="270" ${F} font-weight="600" font-size="30" fill="#6b5560">IVA 21 %</text><text x="480" y="270" text-anchor="end" ${F} font-weight="800" font-size="32" fill="${ROSA}">2.100 €</text>
  <path d="M80,310 H480" stroke="${T}" stroke-width="5"/>
  <text x="80" y="370" ${F} font-weight="900" font-size="36" fill="${T}">TOTAL</text><text x="480" y="370" text-anchor="end" ${F} font-weight="900" font-size="40" fill="${T}">12.100 €</text>
  <path d="M80,430 H380 M80,476 H320 M80,522 H350" stroke="#efe2e7" stroke-width="16" stroke-linecap="round"/>
  ${sello ? `<g transform="translate(290,470) rotate(-14)"><rect x="-210" y="-62" width="420" height="124" rx="18" fill="none" stroke="${sello[1]}" stroke-width="14"/>
    <text x="0" y="24" text-anchor="middle" ${F} font-weight="900" font-size="${sello[2] ?? 72}" letter-spacing="4" fill="${sello[1]}">${sello[0]}</text></g>` : ''}` });

const telefono = (pantalla) => ({ w: 680, h: 1240, svg: `
  <rect x="40" y="20" width="600" height="1200" rx="80" fill="#14111c" stroke="${T}" stroke-width="${L}"/>
  <rect x="64" y="44" width="552" height="1152" rx="60" fill="#fff"/><rect x="270" y="62" width="140" height="34" rx="17" fill="#14111c"/>
  ${pantalla}` });
const perfil = (siguiendo) => telefono(`
  <clipPath id="av"><circle cx="186" cy="250" r="82"/></clipPath><circle cx="186" cy="250" r="92" fill="none" stroke="${ROSA}" stroke-width="10"/>
  <image href="${ICONO}" x="104" y="168" width="164" height="164" clip-path="url(#av)"/>
  <text x="300" y="232" ${F} font-weight="900" font-size="40" fill="${T}">klima.io</text><text x="300" y="282" ${F} font-weight="600" font-size="28" fill="#7a6a72">Facturas sin líos</text>
  <rect x="100" y="380" width="${siguiendo ? 480 : 480}" height="96" rx="24" fill="${siguiendo ? '#eceaf0' : AZUL}"/>
  <text x="340" y="442" text-anchor="middle" ${F} font-weight="800" font-size="38" fill="${siguiendo ? T : '#fff'}">${siguiendo ? 'Siguiendo ✓' : 'Seguir'}</text>
  ${[0, 1, 2].map((i) => `<rect x="${100 + i * 164}" y="530" width="150" height="150" rx="18" fill="${['#ffd23f', '#ff5a93', '#5aa9ff'][i]}"/>`).join('')}
  ${[0, 1, 2].map((i) => `<rect x="${100 + i * 164}" y="694" width="150" height="150" rx="18" fill="${['#2fbf71', '#ff8a3d', '#b56cff'][i]}"/>`).join('')}
  <text x="340" y="930" text-anchor="middle" ${F} font-weight="700" font-size="30" fill="#7a6a72">Trucos de facturas cada día</text>`);
const compartir = (enviados) => telefono(`
  <text x="100" y="190" ${F} font-weight="900" font-size="42" fill="${T}">Enviar a…</text>
  ${['Javi · fontanero', 'Marta · peluquera', 'Luis · electricista', 'Sara · diseñadora'].map((n, i) => {
    const y = 250 + i * 190, ok = i < enviados;
    return `<circle cx="160" cy="${y + 70}" r="56" fill="${['#ffd23f', '#ff5a93', '#5aa9ff', '#2fbf71'][i]}"/><text x="160" y="${y + 86}" text-anchor="middle" ${F} font-weight="900" font-size="44" fill="#fff">${n[0]}</text>
      <text x="240" y="${y + 82}" ${F} font-weight="700" font-size="24" fill="${T}">${n}</text>
      <rect x="470" y="${y + 36}" width="126" height="68" rx="20" fill="${ok ? VERDE : AZUL}"/><text x="533" y="${y + 81}" text-anchor="middle" ${F} font-weight="800" font-size="${ok ? 22 : 26}" fill="#fff">${ok ? 'Enviado' : 'Enviar'}</text>`;
  }).join('')}`);

const P = {
  factura: factura(null),
  'factura-impagada': factura(['IMPAGADA', ROJO, 60]),
  'factura-cobrada': factura(['COBRADA', VERDE, 64]),
  'factura-rectificativa': factura(['RECTIFICATIVA', AZUL, 50]),
  burofax: { w: 560, h: 420, svg: `<rect x="40" y="60" width="480" height="320" rx="28" fill="#fffaf6" stroke="${T}" stroke-width="${L}"/>
    <path d="M48,74 L280,240 L512,74" fill="none" stroke="${T}" stroke-width="${L}" stroke-linejoin="round"/>
    <rect x="130" y="270" width="300" height="84" rx="16" fill="${ROSA}" stroke="${T}" stroke-width="8"/><text x="280" y="327" text-anchor="middle" ${F} font-weight="900" font-size="46" fill="#fff">BUROFAX</text>` },
  ley: { w: 600, h: 700, svg: `<rect x="40" y="30" width="520" height="640" rx="24" fill="#fffaf6" stroke="${T}" stroke-width="${L}"/>
    <rect x="40" y="30" width="520" height="130" rx="24" fill="#2f3b52"/><text x="300" y="115" text-anchor="middle" ${F} font-weight="900" font-size="48" fill="#fff">LEY DEL IVA</text>
    <text x="300" y="250" text-anchor="middle" ${F} font-weight="900" font-size="96" fill="${T}">Art. 80</text>
    <text x="300" y="320" text-anchor="middle" ${F} font-weight="700" font-size="34" fill="#6b5560">Créditos incobrables</text>
    <path d="M100,400 H500 M100,450 H460 M100,500 H480 M100,550 H420" stroke="#efe2e7" stroke-width="16" stroke-linecap="round"/>
    <circle cx="470" cy="580" r="62" fill="${VERDE}" stroke="${T}" stroke-width="${L}"/><path d="M440,580 L462,604 L500,560" fill="none" stroke="#fff" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>` },
  'calendario-6': { w: 460, h: 460, svg: `<rect x="40" y="70" width="380" height="350" rx="40" fill="#fffaf6" stroke="${T}" stroke-width="${L}"/>
    <path d="M40,114 Q40,70 84,70 H376 Q420,70 420,114 V160 H40 Z" fill="${ROSA}" stroke="${T}" stroke-width="${L}" stroke-linejoin="round"/>
    <path d="M130,40 V100 M330,40 V100" stroke="${T}" stroke-width="22" stroke-linecap="round"/>
    <text x="230" y="330" text-anchor="middle" ${F} font-weight="900" font-size="150" fill="${T}">6</text><text x="230" y="392" text-anchor="middle" ${F} font-weight="900" font-size="44" fill="${ROSA}">MESES</text>` },
  nube: { w: 640, h: 360, svg: `<path d="M140,300 Q40,300 50,220 Q60,150 140,150 Q150,60 260,60 Q350,60 380,130 Q420,90 480,110 Q600,130 590,230 Q590,300 500,300 Z" fill="#5d6590" stroke="${T}" stroke-width="${L}" stroke-linejoin="round"/>
    <path d="M160,170 Q190,120 250,116" stroke="#8d96c4" stroke-width="16" stroke-linecap="round" fill="none"/>` },
  avion: { w: 300, h: 240, svg: `<path d="M30,120 L270,30 L200,210 L150,150 Z" fill="#fffaf6" stroke="${T}" stroke-width="10" stroke-linejoin="round"/><path d="M150,150 L270,30 L120,170 Z" fill="#dfe6f5" stroke="${T}" stroke-width="10" stroke-linejoin="round"/>` },
  dedo: { w: 220, h: 300, svg: `<path d="M86,40 Q110,14 134,40 V150 Q190,150 196,200 Q200,270 140,284 H90 Q40,280 30,230 L22,170 Q20,150 40,150 Q60,150 66,176 L86,150 Z" fill="#f1c29a" stroke="${T}" stroke-width="10" stroke-linejoin="round"/>` },
  'telefono-seguir': perfil(false),
  'telefono-siguiendo': perfil(true),
  ...Object.fromEntries([0, 1, 2, 3, 4].map((n) => [`telefono-compartir-${n}`, compartir(n)])),
};

mkdirSync(OUT, { recursive: true });
const nav = await chromium.launch();
for (const [nombre, { w, h, svg }] of Object.entries(P)) {
  const pag = await nav.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await pag.setContent(`<html><body style="margin:0;background:transparent"><svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <defs><filter id="peg" x="-10%" y="-10%" width="120%" height="120%"><feMorphology in="SourceAlpha" operator="dilate" radius="9" result="d"/><feFlood flood-color="#fff"/><feComposite in2="d" operator="in" result="b"/>
    <feOffset in="d" dx="6" dy="10" result="o"/><feFlood flood-color="${T}" flood-opacity=".3"/><feComposite in2="o" operator="in" result="s"/><feMerge><feMergeNode in="s"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
    <g filter="url(#peg)"><g transform="translate(${w / 2},${h / 2}) scale(.92) translate(${-w / 2},${-h / 2})">${svg}</g></g></svg></body></html>`);
  await pag.locator('svg').screenshot({ path: resolve(OUT, `${nombre}.png`), omitBackground: true });
  await pag.close();
}
await nav.close();
console.log(`✓ ${Object.keys(P).length} objetos →`, OUT);
