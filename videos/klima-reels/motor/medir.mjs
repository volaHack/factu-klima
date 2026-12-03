// Mide el ancho real de un texto con las tipografías de la marca, en un Chrome de verdad. Sirve para que cada línea de
// un titular salga del tamaño justo para llenar la columna segura, sea cual sea el texto. Sin esto habría que probar a
// mano cada reel nuevo, y los reels se van a hacer sin que nadie los pruebe a mano.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { FUENTES } from './tokens.mjs';

const require = createRequire(import.meta.url);
const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');

let navegador = null;
let pagina = null;

async function abrir() {
  if (pagina) return pagina;
  const { chromium } = require('playwright');
  navegador = await chromium.launch();
  const css = FUENTES.map(
    (f) => `@font-face{font-family:'${f.fam}';src:url('${pathToFileURL(resolve(RAIZ, 'fonts', f.file))}') format('woff2');font-weight:${f.w}}`,
  ).join('');
  const dir = resolve(RAIZ, '.build');
  mkdirSync(dir, { recursive: true });
  const fichero = resolve(dir, '_medir.html');
  writeFileSync(fichero, `<!doctype html><meta charset="utf-8"><style>${css}body{margin:0}span{position:absolute;white-space:pre;visibility:hidden}</style><body></body>`);
  pagina = await navegador.newPage();
  await pagina.goto(pathToFileURL(fichero).href);
  await pagina.evaluate(async () => {
    const pedir = ['800 100px Bric', '700 100px Bric', '400 40px Plex', '500 40px Plex', '600 40px Plex', '700 40px Plex', '400 40px PlexMono', '600 40px PlexMono', '700 40px Mano', '400 100px Lilita'];
    await Promise.all(pedir.map((s) => document.fonts.load(s)));
  });
  return pagina;
}

/** Ancho en px de cada texto. Cada elemento: { fam, peso, px, ls (em), texto }. */
export async function medir(lista) {
  if (!lista.length) return [];
  const p = await abrir();
  return p.evaluate(
    (items) =>
      items.map((it) => {
        const s = document.createElement('span');
        s.style.cssText = `font-family:${it.fam};font-weight:${it.peso};font-size:${it.px}px;letter-spacing:${it.ls || 0}em`;
        s.textContent = it.texto;
        document.body.appendChild(s);
        const w = s.getBoundingClientRect().width;
        s.remove();
        return w;
      }),
    lista,
  );
}

/**
 * Tamaño de letra (px, entero) con el que `texto` llena `ancho` sin pasarse; entre `min` y `max`. Se mide primero a 100 px y
 * luego se COMPRUEBA al tamaño elegido (en Linux cada letra se redondea a píxel entero y a 100 px el error no escala igual):
 * si aun así se pasa, se baja hasta que cabe.
 */
export async function tamanoParaAncho(texto, ancho, { fam = 'Bric', peso = 800, ls = -0.035, max = 150, min = 56, margen = 0.975 } = {}) {
  ancho = ancho * margen; // el Chrome del render redondea las letras algo distinto al de medir: un colchón del 2,5 %
  const [w100] = await medir([{ fam, peso, px: 100, ls, texto }]);
  let px = Math.max(min, Math.min(max, Math.floor((ancho / w100) * 100)));
  for (let k = 0; k < 12 && px > min; k++) {
    const [w] = await medir([{ fam, peso, px, ls, texto }]);
    if (w <= ancho) break;
    px = Math.max(min, Math.min(px - 1, Math.floor(px * (ancho / w))));
  }
  return px;
}

/**
 * Parte un texto en líneas de como mucho `ancho` px, palabra a palabra con las medidas reales (no por número de letras).
 * Así se sabe cuántas líneas ocupa ANTES de dibujarlo y se puede centrar el bloque en la zona segura.
 */
export async function envolver(texto, { fam = 'Plex', peso = 600, px = 46, ls = 0 } = {}, ancho) {
  const palabras = texto.split(' ').filter(Boolean);
  const medidas = await medir([...palabras.map((p) => ({ fam, peso, px, ls, texto: p })), { fam, peso, px, ls, texto: 'a a' }, { fam, peso, px, ls, texto: 'aa' }]);
  const espacio = medidas[palabras.length] - medidas[palabras.length + 1];
  const lineas = [];
  let actual = '';
  let w = 0;
  palabras.forEach((p, i) => {
    if (!actual) { actual = p; w = medidas[i]; }
    else if (w + espacio + medidas[i] <= ancho) { actual += ' ' + p; w += espacio + medidas[i]; }
    else { lineas.push(actual); actual = p; w = medidas[i]; }
  });
  if (actual) lineas.push(actual);
  return lineas;
}

export async function cerrar() {
  if (navegador) await navegador.close();
  navegador = null;
  pagina = null;
}
