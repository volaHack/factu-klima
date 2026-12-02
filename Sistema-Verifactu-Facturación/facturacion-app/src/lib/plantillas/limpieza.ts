/**
 * BORRADO DE LOS DATOS DE MUESTRA
 *
 * El PDF que sube el usuario es una factura suya de verdad: trae el nombre
 * de un cliente concreto, unos importes y unas fechas. El diseño hay que
 * conservarlo; esos datos, no. Este módulo produce el «calco»: la misma
 * página con los huecos de los datos tapados con el color que tenían detrás.
 *
 * El color de relleno se toma del contorno de cada hueco en vez de usar
 * blanco fijo. Así funciona igual sobre una franja de color, sobre una caja
 * gris o sobre papel blanco, que es lo que permite aceptar cualquier
 * factura sin que aparezcan parches blancos en mitad del diseño.
 */

import { borrarTextoFino, hexARgb, type ZonaConRelleno } from './borradoFino';
import { aDataUrlOptimo, fondoAlrededor, type PaginaConLienzo } from './extraccion';
import type { Zona } from './tipos';

export type { Zona };
export { aDataUrlOptimo };

/** Milímetros que se añaden a cada lado para llevarse el antialias del texto. */
const HOLGURA_MM = 0.45;

/**
 * Qué se borra del papel y cómo (ver `borradoFino.ts`).
 *
 *   - `enteras`: un rectángulo del color del papel, sin contemplaciones. Es
 *     lo que el usuario tapa a mano y la tabla cuando se rehace entera.
 *   - `finas`: sólo se borran los trazos del dato; las rayas que cruzan la
 *     zona y los textos de alrededor se quedan.
 *   - `protegidas`: las cajas de los textos que siguen impresos.
 */
export interface PlanBorrado {
  enteras: Zona[];
  finas: Zona[];
  protegidas: Zona[];
}

/** Rellena el hueco de una zona con el color del papel, sin pasar por el lienzo. */
function fondoDeZona(pagina: PaginaConLienzo, zona: Zona): [number, number, number] {
  const { pxPorMm } = pagina.bitmap;
  return hexARgb(fondoAlrededor(
    pagina.pixeles,
    zona.x * pxPorMm, zona.y * pxPorMm, zona.ancho * pxPorMm, zona.alto * pxPorMm,
    Math.max(2, Math.round(pxPorMm)),
  ));
}

/**
 * El calco con el plan de borrado fino: los datos desaparecen y el resto del
 * impreso —rayas, marcos, divisores de columna, textos vecinos— queda como
 * estaba.
 */
export function construirCalcoConPlan(pagina: PaginaConLienzo, plan: PlanBorrado): string {
  const { pxPorMm } = pagina.bitmap;
  const lienzo = document.createElement('canvas');
  lienzo.width = pagina.lienzo.width;
  lienzo.height = pagina.lienzo.height;
  const ctx = lienzo.getContext('2d');
  if (!ctx) return pagina.bitmap.dataUrl;

  ctx.drawImage(pagina.lienzo, 0, 0);

  if (plan.finas.length > 0) {
    // Se pinta sobre una copia de los píxeles originales y se lee de los
    // originales: así una zona pegada a otra no ve como raya lo que la
    // anterior acaba de borrar.
    const copia = new Uint8ClampedArray(pagina.pixeles.data);
    const destino = new ImageData(copia, pagina.pixeles.width, pagina.pixeles.height);
    const zonas: ZonaConRelleno[] = plan.finas.map(zona => ({ zona, relleno: fondoDeZona(pagina, zona) }));
    borrarTextoFino(destino, pagina.pixeles, zonas, plan.protegidas, pxPorMm);
    ctx.putImageData(destino, 0, 0);
  }

  for (const zona of plan.enteras) {
    const x = (zona.x - HOLGURA_MM) * pxPorMm;
    const y = (zona.y - HOLGURA_MM) * pxPorMm;
    const ancho = (zona.ancho + HOLGURA_MM * 2) * pxPorMm;
    const alto = (zona.alto + HOLGURA_MM * 2) * pxPorMm;
    if (ancho <= 0 || alto <= 0) continue;
    ctx.fillStyle = fondoAlrededor(pagina.pixeles, x, y, ancho, alto, Math.max(2, Math.round(pxPorMm)));
    ctx.fillRect(Math.floor(x), Math.floor(y), Math.ceil(ancho), Math.ceil(alto));
  }

  return aDataUrlOptimo(lienzo);
}

export function construirCalco(pagina: PaginaConLienzo, zonas: Zona[]): string {
  const { pxPorMm } = pagina.bitmap;
  const lienzo = document.createElement('canvas');
  lienzo.width = pagina.lienzo.width;
  lienzo.height = pagina.lienzo.height;
  const ctx = lienzo.getContext('2d');
  if (!ctx) return pagina.bitmap.dataUrl;

  ctx.drawImage(pagina.lienzo, 0, 0);

  for (const zona of zonas) {
    const x = (zona.x - HOLGURA_MM) * pxPorMm;
    const y = (zona.y - HOLGURA_MM) * pxPorMm;
    const ancho = (zona.ancho + HOLGURA_MM * 2) * pxPorMm;
    const alto = (zona.alto + HOLGURA_MM * 2) * pxPorMm;
    if (ancho <= 0 || alto <= 0) continue;

    // El contorno se mide sobre los píxeles originales: si se midiera sobre
    // el lienzo que ya se está borrando, una zona pegada a otra copiaría el
    // relleno de la anterior y el parche se iría extendiendo.
    ctx.fillStyle = fondoAlrededor(pagina.pixeles, x, y, ancho, alto, Math.max(2, Math.round(pxPorMm)));
    ctx.fillRect(Math.floor(x), Math.floor(y), Math.ceil(ancho), Math.ceil(alto));
  }

  return aDataUrlOptimo(lienzo);
}
