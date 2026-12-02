/**
 * BORRADO FINO DEL CALCO
 *
 * El calco es la página del PDF subido con los datos de muestra tapados. La
 * forma sencilla de taparlos —un rectángulo del color del papel sobre la caja
 * de cada dato— tiene tres defectos que se ven a la primera:
 *
 *   1. Se come lo que hay pegado. El rectángulo lleva una holgura alrededor
 *      del texto y, si al lado hay otro texto que se queda (la «:» de «N.I.F.
 *      / C.I.F.:», la primera línea del aviso legal…), le muerde las letras.
 *   2. Se come las rayas del impreso. Tapar la tabla entera de un golpe
 *      borra su caja, los divisores entre columnas y la sombra del marco: en
 *      el papel eran parte del diseño, no de la factura de muestra.
 *   3. No distingue qué es de quién: un texto que el PDF trae en UNA pieza
 *      («NIF: A12345678») y del que sólo es dato la cola.
 *
 * Aquí se borra sólo lo que es del dato:
 *
 *   - Los textos que se quedan impresos (`protegidas`) no se tocan, aunque
 *     caigan dentro de la holgura de una zona.
 *   - Una raya que cruza la zona —casi toda de tinta y que además sigue fuera
 *     de ella— se conserva. Un trazo de letra, aunque sea alto, no sigue
 *     fuera de la caja de su texto; una raya del impreso, sí.
 *
 * Todo es puro sobre un buffer RGBA, sin DOM: se prueba en Node.
 */

import type { Zona } from './tipos';

/** La forma mínima de un `ImageData`, para poder probarlo sin navegador. */
export interface PixelesRgba {
  width: number;
  height: number;
  data: Uint8ClampedArray | Uint8Array;
}

/** Una zona a borrar con el color con el que se tapa. */
export interface ZonaConRelleno {
  zona: Zona;
  relleno: [number, number, number];
}

/** Por debajo de esta luz media un píxel es tinta (el antialias de una raya fina llega a ~150). */
const LUZ_TINTA = 160;
/** Qué parte de una fila o columna de la zona tiene que ser tinta para ser una raya. */
const COBERTURA_RAYA = 0.85;
/** Píxeles que se miran fuera de la zona para ver si la raya sigue. */
const MIRADA_FUERA = 3;

/** Una zona cubre «del todo» a un texto si tapa al menos esta parte de su caja. */
const CUBIERTO_DEL_TODO = 0.9;
/** Y es un trozo de línea (el dato es la cola de un texto) si cubre al menos esta parte de su ALTO. */
const CUBIERTO_EN_ALTO = 0.8;
/** Un resto más estrecho que esto (mm) no merece protegerse. */
const RESTO_MINIMO_MM = 0.3;

function solape(a: Zona, b: Zona): { ancho: number; alto: number } {
  const ancho = Math.min(a.x + a.ancho, b.x + b.ancho) - Math.max(a.x, b.x);
  const alto = Math.min(a.y + a.alto, b.y + b.alto) - Math.max(a.y, b.y);
  return { ancho: Math.max(0, ancho), alto: Math.max(0, alto) };
}

/**
 * Qué parte de los textos del PDF hay que dejar intacta.
 *
 * Cada texto cae en uno de cuatro casos respecto a las zonas que se borran:
 *
 *   - Ninguna lo toca: se protege entero.
 *   - Una lo cubre casi del todo: es su dato, se borra (no se protege nada).
 *   - Una cubre casi todo su ALTO pero sólo parte de su ANCHO: el dato es un
 *     trozo de la línea («NIF: A12345678» y el dato es la cola).
 *     Se protegen los restos de izquierda y derecha.
 *   - Una lo roza sólo un poco (la holgura de un campo vecino, el borde de una
 *     zona grande): no es suyo, se protege entero.
 *
 * Es lo que evita morder la «:» de la etiqueta, y que desaparezca el borde
 * superior de la primera línea del aviso legal.
 */
export function textosProtegidos(textos: Zona[], zonas: Zona[]): Zona[] {
  const protegidas: Zona[] = [];

  for (const texto of textos) {
    if (texto.ancho <= 0 || texto.alto <= 0) continue;
    const area = texto.ancho * texto.alto;

    let mejor: { zona: Zona; ancho: number; alto: number } | null = null;
    for (const zona of zonas) {
      const s = solape(texto, zona);
      if (s.ancho <= 0 || s.alto <= 0) continue;
      if (!mejor || s.ancho * s.alto > mejor.ancho * mejor.alto) mejor = { zona, ...s };
    }

    if (!mejor) {
      protegidas.push(texto);
      continue;
    }

    if ((mejor.ancho * mejor.alto) / area >= CUBIERTO_DEL_TODO) continue;

    if (mejor.alto / texto.alto >= CUBIERTO_EN_ALTO) {
      // El dato es un trozo de la línea: se protege lo que queda a los lados.
      const izqFin = mejor.zona.x;
      const derIni = mejor.zona.x + mejor.zona.ancho;
      if (izqFin - texto.x >= RESTO_MINIMO_MM) {
        protegidas.push({ x: texto.x, y: texto.y, ancho: izqFin - texto.x, alto: texto.alto });
      }
      if (texto.x + texto.ancho - derIni >= RESTO_MINIMO_MM) {
        protegidas.push({ x: derIni, y: texto.y, ancho: texto.x + texto.ancho - derIni, alto: texto.alto });
      }
      continue;
    }

    protegidas.push(texto);
  }

  return protegidas;
}

/** `#rrggbb` → [r, g, b]. Un valor raro cae al blanco, que es el papel. */
export function hexARgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!m) return [255, 255, 255];
  return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
}

function esTinta(p: PixelesRgba, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= p.width || y >= p.height) return false;
  const i = (y * p.width + x) * 4;
  return (p.data[i] + p.data[i + 1] + p.data[i + 2]) / 3 < LUZ_TINTA;
}

/**
 * Borra, dentro de cada zona, los trazos del dato, y sólo ésos.
 *
 * `origen` son los píxeles tal cual vienen del PDF: de ahí se leen las rayas
 * (una zona pegada a otra no puede ver como raya lo que acaba de borrarse) y
 * en `destino` se pinta. Pueden ser el mismo buffer si no importa el orden.
 * Devuelve cuántas rayas ha conservado, que es lo que enseñan las pruebas.
 */
export function borrarTextoFino(
  destino: PixelesRgba,
  origen: PixelesRgba,
  zonas: ZonaConRelleno[],
  protegidas: Zona[],
  pxPorMm: number,
): { rayasVerticales: number; rayasHorizontales: number } {
  const W = destino.width;
  const H = destino.height;
  let rayasVerticales = 0;
  let rayasHorizontales = 0;

  const aPx = (z: Zona) => ({
    x0: Math.max(0, Math.floor(z.x * pxPorMm)),
    y0: Math.max(0, Math.floor(z.y * pxPorMm)),
    x1: Math.min(W, Math.ceil((z.x + z.ancho) * pxPorMm)),
    y1: Math.min(H, Math.ceil((z.y + z.alto) * pxPorMm)),
  });
  const cajasProtegidas = protegidas.map(aPx);

  for (const { zona, relleno } of zonas) {
    const { x0, y0, x1, y1 } = aPx(zona);
    const ancho = x1 - x0;
    const alto = y1 - y0;
    if (ancho <= 0 || alto <= 0) continue;

    // ¿Qué columnas y filas de la zona son una raya del impreso?
    const columnaRaya = new Uint8Array(ancho);
    const filaRaya = new Uint8Array(alto);

    for (let cx = 0; cx < ancho; cx++) {
      const gx = x0 + cx;
      let tinta = 0;
      for (let y = y0; y < y1; y++) if (esTinta(origen, gx, y)) tinta++;
      if (tinta / alto < COBERTURA_RAYA) continue;
      let sigue = false;
      for (let d = 1; d <= MIRADA_FUERA && !sigue; d++) {
        for (let dx = -1; dx <= 1 && !sigue; dx++) {
          if (esTinta(origen, gx + dx, y0 - d) || esTinta(origen, gx + dx, y1 - 1 + d)) sigue = true;
        }
      }
      if (sigue) { columnaRaya[cx] = 1; rayasVerticales++; }
    }

    for (let cy = 0; cy < alto; cy++) {
      const gy = y0 + cy;
      let tinta = 0;
      for (let x = x0; x < x1; x++) if (esTinta(origen, x, gy)) tinta++;
      if (tinta / ancho < COBERTURA_RAYA) continue;
      let sigue = false;
      for (let d = 1; d <= MIRADA_FUERA && !sigue; d++) {
        for (let dy = -1; dy <= 1 && !sigue; dy++) {
          if (esTinta(origen, x0 - d, gy + dy) || esTinta(origen, x1 - 1 + d, gy + dy)) sigue = true;
        }
      }
      if (sigue) { filaRaya[cy] = 1; rayasHorizontales++; }
    }

    // Las cajas protegidas que tocan esta zona, ya recortadas a ella.
    const cercanas = cajasProtegidas.filter(c => c.x0 < x1 && c.x1 > x0 && c.y0 < y1 && c.y1 > y0);

    for (let y = y0; y < y1; y++) {
      if (filaRaya[y - y0]) continue;
      for (let x = x0; x < x1; x++) {
        if (columnaRaya[x - x0]) continue;
        let protegido = false;
        for (const c of cercanas) {
          if (x >= c.x0 && x < c.x1 && y >= c.y0 && y < c.y1) { protegido = true; break; }
        }
        if (protegido) continue;
        const i = (y * W + x) * 4;
        destino.data[i] = relleno[0];
        destino.data[i + 1] = relleno[1];
        destino.data[i + 2] = relleno[2];
        destino.data[i + 3] = 255;
      }
    }
  }

  return { rayasVerticales, rayasHorizontales };
}
