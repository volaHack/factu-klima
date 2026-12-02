/**
 * LA TABLA DE LÍNEAS, FIEL AL PAPEL
 *
 * Una factura calcada tiene que verse como el original aunque las líneas
 * sean otras. En la tabla eso se rompía por tres sitios:
 *
 *   1. EL MARCO. Muchos impresos de programas de gestión traen la tabla
 *      pintada de antemano —la caja de la cabecera, el marco del cuerpo, las
 *      rayas entre columnas, hasta una sombra—. Se borraba todo y pdfme lo
 *      dibujaba otra vez con bordes grises inventados. Aquí se MIDE sobre el
 *      papel y se deja donde está.
 *   2. LAS COLUMNAS. Salían con el ancho del texto de la cabecera y todas
 *      alineadas igual. En el papel cada columna tiene su caja (la que
 *      marcan las rayas) y su manera de alinear: unas a la izquierda, los
 *      importes a la derecha, otras centradas. Se deduce de dónde caen los
 *      textos de las filas de muestra.
 *   3. LAS FILAS. pdfme da a cada fila su alto natural (interlineado 1,15 +
 *      relleno) y el impreso tiene el suyo: una fila de 5,2 mm salía de 6,1
 *      y la factura se salía de su recuadro a media tabla. Y cuando una
 *      descripción envuelve a dos líneas, el impreso sólo crece lo que ocupa
 *      la línea de más, no otra fila entera: con dos medidas —la fila de una
 *      línea y la de dos— se reproduce el mismo ritmo.
 *
 * Todo es puro sobre píxeles y textos: se prueba sin navegador.
 */

import type { PixelesRgba } from './borradoFino';
import type {
  Alineacion, AnalisisPdf, ColumnaDetectada, ItemTexto, MarcoTabla, MedidasFilas, TablaDetectada,
} from './tipos';
import type { Presentacion } from './presentacion';

/** Un punto tipográfico en milímetros. */
export const PT_A_MM = 25.4 / 72;

// ============================================================
// CUÁNDO SE CONSERVA EL DISEÑO
// ============================================================

/**
 * La geometría de las columnas, para saber si el marco del calco sigue
 * valiendo: si el usuario mueve una columna, las rayas pintadas ya no caen
 * donde cae su texto y la tabla tiene que volver a dibujarse entera.
 */
export function huellaDeColumnas(columnas: { x: number; ancho: number }[]): string {
  return columnas.map(c => `${c.x.toFixed(2)}:${c.ancho.toFixed(2)}`).join('|');
}

/** ¿Se conserva el diseño de esta tabla tal y como está en el calco? */
export function tablaConservada(tabla: TablaDetectada): boolean {
  return tabla.conservarDiseno === true
    && !!tabla.marco
    && tabla.marco.huella === huellaDeColumnas(tabla.columnas);
}

// ============================================================
// MEDIR EL MARCO SOBRE EL PAPEL
// ============================================================

/** Luz media por debajo de la cual un píxel es tinta. */
const LUZ_TINTA = 160;

function luzDe(p: PixelesRgba, x: number, y: number): number {
  const i = (y * p.width + x) * 4;
  return (p.data[i] + p.data[i + 1] + p.data[i + 2]) / 3;
}

interface Banda { desde: number; hasta: number }

/** Rachas seguidas de `true`, como [desde, hasta) sobre el eje de partida. */
function rachas(marcas: boolean[], origen: number): Banda[] {
  const salida: Banda[] = [];
  let inicio = -1;
  for (let i = 0; i <= marcas.length; i++) {
    if (i < marcas.length && marcas[i]) {
      if (inicio < 0) inicio = i;
    } else if (inicio >= 0) {
      salida.push({ desde: origen + inicio, hasta: origen + i });
      inicio = -1;
    }
  }
  return salida;
}

/** Rayas horizontales largas de una franja de la hoja, en mm [desde, hasta). */
function rayasHorizontales(
  p: PixelesRgba, pxPorMm: number,
  xDesde: number, xHasta: number, yDesde: number, yHasta: number,
  cobertura = 0.6,
): Banda[] {
  const x0 = Math.max(0, Math.floor(xDesde * pxPorMm));
  const x1 = Math.min(p.width, Math.ceil(xHasta * pxPorMm));
  const y0 = Math.max(0, Math.floor(yDesde * pxPorMm));
  const y1 = Math.min(p.height, Math.ceil(yHasta * pxPorMm));
  if (x1 - x0 < 10 || y1 <= y0) return [];

  const marcas: boolean[] = [];
  for (let y = y0; y < y1; y++) {
    let oscuros = 0;
    for (let x = x0; x < x1; x++) if (luzDe(p, x, y) < LUZ_TINTA) oscuros++;
    marcas.push(oscuros / (x1 - x0) >= cobertura);
  }
  return rachas(marcas, y0).map(b => ({ desde: b.desde / pxPorMm, hasta: b.hasta / pxPorMm }));
}

/** Rayas verticales largas de una franja de la hoja, en mm [desde, hasta). */
export function rayasVerticales(
  p: PixelesRgba, pxPorMm: number,
  xDesde: number, xHasta: number, yDesde: number, yHasta: number,
  cobertura = 0.8,
): Banda[] {
  const x0 = Math.max(0, Math.floor(xDesde * pxPorMm));
  const x1 = Math.min(p.width, Math.ceil(xHasta * pxPorMm));
  const y0 = Math.max(0, Math.floor(yDesde * pxPorMm));
  const y1 = Math.min(p.height, Math.ceil(yHasta * pxPorMm));
  if (y1 - y0 < 10 || x1 <= x0) return [];

  const marcas: boolean[] = [];
  for (let x = x0; x < x1; x++) {
    let oscuros = 0;
    for (let y = y0; y < y1; y++) if (luzDe(p, x, y) < LUZ_TINTA) oscuros++;
    marcas.push(oscuros / (y1 - y0) >= cobertura);
  }
  return rachas(marcas, x0).map(b => ({ desde: b.desde / pxPorMm, hasta: b.hasta / pxPorMm }));
}

/** Una raya más gruesa que esto (mm) es la sombra del marco y no una raya de columna. */
const GROSOR_SOMBRA_MM = 1.0;
/** Dos rayas horizontales más cerca que esto (mm) son el mismo marco (cabecera + cuerpo). */
const SEPARACION_MARCO_MM = 3;

/**
 * Mide sobre el papel el marco de la tabla: dónde empieza y acaba el cuerpo y
 * qué rayas verticales lo dividen en columnas.
 *
 * Devuelve `null` cuando el impreso NO trae la tabla pintada de antemano (una
 * cabecera con su subrayado y filas sueltas, que es lo corriente). En ese caso
 * se queda como siempre: se borra la tabla y la dibuja pdfme.
 */
export function medirMarcoTabla(
  pixeles: PixelesRgba,
  pxPorMm: number,
  tabla: TablaDetectada,
  items: ItemTexto[],
): Omit<MarcoTabla, 'huella'> | null {
  const xDesde = tabla.x - 2;
  const xHasta = tabla.x + tabla.ancho + 6;
  const yFinMuestra = tabla.y + tabla.altoTotal;

  // El texto de la cabecera acaba aquí.
  const cabecera = items.filter(i => i.y >= tabla.y - 1 && i.y + i.alto <= tabla.y + tabla.altoCabecera + 0.5
    && i.x >= tabla.x - 1 && i.x <= tabla.x + tabla.ancho);
  const finTextoCabecera = cabecera.length > 0 ? Math.max(...cabecera.map(i => i.y + i.alto)) : tabla.y + tabla.altoCabecera * 0.7;

  const horizontales = rayasHorizontales(pixeles, pxPorMm, tabla.x, tabla.x + tabla.ancho, tabla.y - 1, yFinMuestra + 14);

  // Dónde empiezan las filas: el borde de abajo del último grupo de rayas
  // pegadas que hay bajo el texto de la cabecera (la raya de la cabecera y la
  // de arriba del cuerpo cuentan como un mismo marco).
  const bajoCabecera = horizontales.filter(b => b.desde >= finTextoCabecera - 0.2);
  let cuerpoY = tabla.y + tabla.altoCabecera;
  if (bajoCabecera.length > 0) {
    let fin = bajoCabecera[0].hasta;
    for (let i = 1; i < bajoCabecera.length; i++) {
      if (bajoCabecera[i].desde - fin <= SEPARACION_MARCO_MM) fin = bajoCabecera[i].hasta;
      else break;
    }
    cuerpoY = fin;
  }

  // Hasta dónde llega: la primera raya larga por debajo de todo el texto del cuerpo.
  const cuerpo = items.filter(i => i.y >= cuerpoY - 0.5 && i.y <= yFinMuestra + 0.5 && i.x >= tabla.x - 1 && i.x <= tabla.x + tabla.ancho);
  const finTextoCuerpo = cuerpo.length > 0 ? Math.max(...cuerpo.map(i => i.y + i.alto)) : cuerpoY;
  const base = horizontales.find(b => b.desde >= Math.max(finTextoCuerpo - 0.3, cuerpoY + 10));
  const cuerpoYFin = base ? base.desde : yFinMuestra;
  if (cuerpoYFin - cuerpoY < 10) return null;

  // Si hay rayas horizontales DENTRO del cuerpo (una por fila), están pintadas
  // a la altura de las filas de la muestra: con otras líneas no caerían donde
  // las filas. No es un marco conservable.
  const interiores = horizontales.filter(b => b.desde > cuerpoY + 1 && b.hasta < cuerpoYFin - 1);
  if (interiores.length > 0) return null;

  // Las rayas verticales del cuerpo.
  const verticales = rayasVerticales(pixeles, pxPorMm, xDesde, xHasta, cuerpoY + 1, cuerpoYFin - 1);
  const divisores = verticales.map((b, indice) => {
    const grueso = b.hasta - b.desde > GROSOR_SOMBRA_MM;
    // La sombra gruesa del final: el borde interior es su comienzo.
    if (grueso && indice === verticales.length - 1) return b.desde;
    return (b.desde + b.hasta) / 2;
  });
  // Hacen falta al menos dos columnas con sus rayas.
  if (divisores.length < 3) return null;

  return { divisores: divisores.map(d => Math.round(d * 100) / 100), cuerpoY: Math.round(cuerpoY * 100) / 100, cuerpoYFin: Math.round(cuerpoYFin * 100) / 100 };
}

// ============================================================
// COLUMNAS: CAJA, DATO Y ALINEACIÓN
// ============================================================

/** Lo que hay que mirar de un texto para decidir cómo se alinea su columna. */
function desviacion(valores: number[]): number {
  if (valores.length === 0) return Infinity;
  const media = valores.reduce((a, b) => a + b, 0) / valores.length;
  return Math.sqrt(valores.reduce((a, v) => a + (v - media) ** 2, 0) / valores.length);
}

const media = (v: number[]) => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);

/**
 * Cómo alinea una columna, deducido de dónde caen sus textos.
 *
 * Un texto alineado a la izquierda empieza siempre en el mismo sitio aunque
 * mida distinto; uno a la derecha acaba siempre en el mismo; uno centrado
 * siempre tiene el mismo centro. Se escoge el borde que menos se mueve. Si
 * todos los textos miden igual los tres empatan —una columna de 1,10 · 1,22
 * · 1,25— y entonces manda a qué borde de la caja está más pegado el texto.
 */
export function alineacionDeColumna(
  textos: { x: number; ancho: number }[],
  caja: { desde: number; hasta: number },
): Alineacion {
  if (textos.length === 0) return 'left';
  const izq = textos.map(t => t.x);
  const der = textos.map(t => t.x + t.ancho);
  const cen = textos.map(t => t.x + t.ancho / 2);
  const sI = desviacion(izq), sD = desviacion(der), sC = desviacion(cen);

  const minimo = Math.min(sI, sD, sC);
  // Un texto «alineado» que se mueve más de medio milímetro por fila no está
  // alineado a ningún borde (un párrafo justificado): izquierda, como siempre.
  if (minimo > 0.6) return 'left';

  const empatados = [sI, sD, sC].filter(s => s - minimo < 0.05).length;
  if (empatados < 3) {
    if (sI <= sD && sI <= sC) return 'left';
    return sD <= sC ? 'right' : 'center';
  }

  // Empate: al borde de la caja al que esté más pegado el texto.
  const aLaIzquierda = media(izq) - caja.desde;
  const aLaDerecha = caja.hasta - media(der);
  const alCentro = Math.abs(media(cen) - (caja.desde + caja.hasta) / 2);
  const mejor = Math.min(aLaIzquierda, aLaDerecha, alCentro);
  if (mejor === aLaDerecha) return 'right';
  if (mejor === aLaIzquierda) return 'left';
  return 'center';
}

/** ¿Es un dato con pinta de porcentaje de descuento («5,0 %»)? */
function pareceDescuento(valores: string[]): boolean {
  const llenos = valores.filter(v => v.trim() !== '');
  return llenos.length > 0 && llenos.every(v => /^-?\d+(?:[.,]\d+)?\s*%$/.test(v.trim()));
}

// ============================================================
// FILAS: EL RITMO DEL IMPRESO
// ============================================================

interface FilaDeTexto {
  y: number;
  items: ItemTexto[];
  /** Cuántas columnas distintas tienen texto. */
  columnas: number;
}

/** Agrupa los textos del cuerpo en filas (los que están a la misma altura). */
function filasDeTexto(items: ItemTexto[], columnaDe: (i: ItemTexto) => number): FilaDeTexto[] {
  const ordenados = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const filas: FilaDeTexto[] = [];
  for (const item of ordenados) {
    const ultima = filas[filas.length - 1];
    if (ultima && Math.abs(ultima.y - item.y) < 0.9) ultima.items.push(item);
    else filas.push({ y: item.y, items: [item], columnas: 0 });
  }
  for (const f of filas) f.columnas = new Set(f.items.map(columnaDe)).size;
  return filas;
}

export const mediana = (v: number[]): number => {
  if (v.length === 0) return NaN;
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * La media de los valores que no se apartan más de `tolerancia` (en tanto por
 * uno) de la mediana. La mediana sola se queda con el valor más repetido y
 * pierde el redondeo con que el programa alterna 5,17 y 5,25 mm: en 20 filas
 * son 0,4 mm de deriva. La media sola, en cambio, se la lleva un salto
 * atípico (una fila de título de grupo entre dos de datos).
 */
function mediaRecortada(valores: number[], tolerancia = 0.15): number {
  const centro = mediana(valores);
  const buenos = valores.filter(v => Math.abs(v - centro) <= centro * tolerancia);
  return buenos.length > 0 ? media(buenos) : centro;
}

/**
 * El paso de una fila de una línea y el de una de dos, ajustados por mínimos
 * cuadrados a las POSICIONES de las filas de datos y no a cada paso suelto.
 *
 * Los programas que imprimen en una unidad interna redondean la altura de
 * cada fila (5,16 · 5,16 · 5,16 · 5,25…), así que ningún paso suelto es «el»
 * paso. Lo que sí es fijo es dónde cae cada fila: con la mediana el error se
 * acumula fila a fila (0,4 mm en veinte), con el ajuste el largo total de la
 * tabla —que es lo que ancla lo que va debajo— queda en su sitio.
 *
 * `tipos[i]` dice si entre la fila `i` y la `i+1` hay un paso simple o uno de
 * dos líneas. Devuelve `null` si no hay datos suficientes para ajustar.
 */
function ajustarPasos(ys: number[], tipos: ('s' | 'd')[]): { simple: number; doble?: number } | null {
  const n = ys.length;
  if (n < 4 || tipos.length !== n - 1) return null;
  let simples = 0, dobles = 0;
  let ss = 0, sd = 0, dd = 0, sy = 0, dy = 0;
  for (let k = 1; k < n; k++) {
    if (tipos[k - 1] === 's') simples++; else dobles++;
    const delta = ys[k] - ys[0];
    ss += simples * simples; sd += simples * dobles; dd += dobles * dobles;
    sy += simples * delta; dy += dobles * delta;
  }
  if (simples < 3) return null;
  if (dobles >= 2) {
    const det = ss * dd - sd * sd;
    if (Math.abs(det) > 1e-9) return { simple: (sy * dd - dy * sd) / det, doble: (dy * ss - sy * sd) / det };
  }
  // Pocas filas de dos líneas para ajustarlas: sólo el paso simple.
  return { simple: sy / ss };
}

/**
 * El alto de una fila de una línea y el de una de dos, tomados de la muestra.
 *
 * Una fila de datos es la que tiene texto en varias columnas; la que sólo
 * trae texto en una (la continuación de una descripción que envolvió) está
 * pegada a la anterior, a menos de lo que mide una línea. Entre dos filas de
 * datos seguidas hay el alto de una; entre dos con una continuación en medio,
 * el alto de dos.
 */
export function medirFilas(
  items: ItemTexto[],
  columnaDe: (i: ItemTexto) => number,
  cuerpoY: number,
): MedidasFilas | null {
  items = items.filter(i => columnaDe(i) >= 0);
  if (items.length === 0) return null;
  const filas = filasDeTexto(items, columnaDe);
  const altoTexto = mediana(items.map(i => i.alto));
  const altoLinea = altoTexto * 1.2;

  // Qué filas son continuación de la anterior.
  const esContinuacion = (f: FilaDeTexto, anterior?: FilaDeTexto) =>
    !!anterior && f.columnas === 1 && f.y - anterior.y <= altoLinea;

  const datos: { fila: FilaDeTexto; continuaciones: number }[] = [];
  filas.forEach((f, i) => {
    if (esContinuacion(f, filas[i - 1])) {
      if (datos.length > 0) datos[datos.length - 1].continuaciones++;
    } else if (f.columnas >= 2) {
      datos.push({ fila: f, continuaciones: 0 });
    }
  });
  if (datos.length < 2) return null;

  const simples: number[] = [];
  const dobles: number[] = [];
  for (let i = 0; i + 1 < datos.length; i++) {
    const paso = datos[i + 1].fila.y - datos[i].fila.y;
    if (datos[i].continuaciones === 0) simples.push(paso);
    else if (datos[i].continuaciones === 1) dobles.push(paso);
  }
  if (simples.length === 0) return null;

  let alto = mediaRecortada(simples);
  let altoDos = dobles.length > 0 ? mediaRecortada(dobles) : undefined;
  if (!(alto > 1)) return null;

  // Con todos los pasos de una o dos líneas, el ajuste a las posiciones
  // (ver `ajustarPasos`). Se acepta sólo si no se aparta de lo medido paso a
  // paso: un ajuste disparatado es una muestra rara, no un papel distinto.
  const tipos: ('s' | 'd')[] = [];
  for (let i = 0; i + 1 < datos.length; i++) {
    if (datos[i].continuaciones === 0) tipos.push('s');
    else if (datos[i].continuaciones === 1) tipos.push('d');
  }
  if (tipos.length === datos.length - 1) {
    const ajuste = ajustarPasos(datos.map(d => d.fila.y), tipos);
    const cerca = (valor: number, referencia: number) => Math.abs(valor - referencia) <= referencia * 0.1;
    if (ajuste && cerca(ajuste.simple, alto)) {
      alto = ajuste.simple;
      if (ajuste.doble !== undefined && altoDos !== undefined && cerca(ajuste.doble, altoDos)) altoDos = ajuste.doble;
    }
  }

  return {
    alto: Math.round(alto * 1000) / 1000,
    altoDosLineas: altoDos !== undefined ? Math.round(altoDos * 1000) / 1000 : undefined,
    sangriaTexto: Math.max(0, Math.round((filas[0].y - cuerpoY) * 1000) / 1000),
    altoTexto: Math.round(altoTexto * 1000) / 1000,
  };
}

/**
 * El interlineado y el relleno de pdfme que reproducen esas dos medidas.
 *
 * pdfme da a una fila `líneas × interlineado + relleno`. Con las dos medidas
 * del impreso (una línea = `alto`, dos = `altoDosLineas`) sale el interlineado
 * y el relleno exactos. Sin la de dos líneas se usa el interlineado de
 * siempre y el relleno se queda con lo que sobra.
 *
 * La sangría del texto dentro de la fila se reparte entre el relleno de
 * arriba y el de abajo. La constante es la distancia que hay entre el borde
 * del texto que mide el PDF y donde pdfme pinta de verdad el primer renglón.
 * Con Liberation Sans (que mide como Arial) sale cero, dentro de un píxel a
 * 200 ppp: el texto cae donde dice la geometría de la fuente.
 */
const AJUSTE_TEXTO_MM = 0;

export function estiloDeFilas(
  medidas: MedidasFilas,
  cuerpoPt: number,
): { lineHeight: number; arriba: number; abajo: number } {
  const altoDeTexto = medidas.altoTexto;
  const cuerpoMm = cuerpoPt * PT_A_MM;
  let linea = medidas.altoDosLineas !== undefined
    ? medidas.altoDosLineas - medidas.alto
    : cuerpoMm * 1.15;
  // Que dos líneas no se pisen ni se separen de más.
  linea = Math.min(Math.max(linea, cuerpoMm * 0.9), cuerpoMm * 1.6);

  const relleno = Math.max(0, medidas.alto - linea);
  const arriba = Math.min(relleno, Math.max(0, medidas.sangriaTexto - (linea - altoDeTexto) / 2 + AJUSTE_TEXTO_MM));
  return {
    lineHeight: Math.round((linea / cuerpoMm) * 10000) / 10000,
    arriba: Math.round(arriba * 1000) / 1000,
    abajo: Math.round((relleno - arriba) * 1000) / 1000,
  };
}

// ============================================================
// AFINAR LA TABLA
// ============================================================

/** Casilla entre dos rayas. */
interface Caja { desde: number; hasta: number }

function normaliza(t: string): string {
  return t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
}

/**
 * Pone la tabla detectada al paso del papel: columnas entre sus rayas,
 * alineación de cada una, la columna sin título que la detección ignoraba y
 * el alto de las filas. Devuelve la tabla tal cual si no hay nada que medir
 * o si algo no cuadra: nunca la empeora.
 */
export function afinarTabla(
  analisis: Pick<AnalisisPdf, 'pagina' | 'campos'>,
  marco: Omit<MarcoTabla, 'huella'> | null,
  tabla: TablaDetectada | null,
): TablaDetectada | null {
  if (!tabla) return tabla;
  const items = analisis.pagina.items;

  // --- Qué textos son de las filas (los de la cabecera aparte).
  const yCuerpo = marco ? marco.cuerpoY : tabla.y + tabla.altoCabecera;
  const yFin = marco ? marco.cuerpoYFin : tabla.y + tabla.altoTotal;
  const dentroEnX = (i: ItemTexto) => i.x >= tabla.x - 1 && i.x + i.ancho <= tabla.x + tabla.ancho + 3;
  const cuerpo = items.filter(i => i.texto.trim() !== '' && i.y >= yCuerpo - 0.5 && i.y + i.alto <= yFin + 0.5 && dentroEnX(i));
  const cabecera = items.filter(i => i.texto.trim() !== '' && i.y >= tabla.y - 1 && i.y + i.alto <= yCuerpo + 0.5 && dentroEnX(i));

  // --- Medidas de fila (valen con o sin marco).
  const cajasDeColumna: Caja[] = marco
    ? marco.divisores.slice(0, -1).map((d, i) => ({ desde: d, hasta: marco.divisores[i + 1] }))
    : tabla.columnas.map(c => ({ desde: c.x, hasta: c.x + c.ancho }));
  const columnaDeItem = (i: ItemTexto): number => {
    const centro = i.x + i.ancho / 2;
    const k = cajasDeColumna.findIndex(c => centro >= c.desde && centro < c.hasta);
    return k;
  };
  const filas = medirFilas(cuerpo, columnaDeItem, yCuerpo);

  if (!marco) {
    // Sin marco que conservar la tabla queda como estaba, pero el formato de
    // los datos se deduce igual: «1,10 €» no es lo que imprime ese impreso.
    const filasDeDatos = filasDeTexto(cuerpo.filter(i => columnaDeItem(i) >= 0), columnaDeItem).filter(f => f.columnas >= 2).length;
    const columnas = tabla.columnas.map((col, k) => {
      if (col.presentacion) return col;
      const valores = agruparPorFila(cuerpo.filter(i => columnaDeItem(i) === k)).map(v => v.texto);
      const presentacion = presentacionDeColumna(col.clave, valores, valores.length < filasDeDatos);
      return presentacion ? { ...col, presentacion } : col;
    });
    return { ...tabla, columnas, ...(filas ? { filas } : {}) };
  }

  // --- Una columna por casilla entre rayas.
  const casillas = cajasDeColumna;
  // Cada columna ya detectada se asigna a la casilla donde cae el centro de
  // su cabecera (o, sin ella, el suyo).
  const casillaDe = (col: ColumnaDetectada): number => {
    const cab = cabecera.find(i => normaliza(i.texto) === normaliza(col.cabecera) && col.cabecera.trim() !== '');
    const centro = cab ? cab.x + cab.ancho / 2 : col.x + col.ancho / 2;
    return casillas.findIndex(c => centro >= c.desde && centro < c.hasta);
  };
  const asignadas = new Map<number, ColumnaDetectada>();
  for (const col of tabla.columnas) {
    const k = casillaDe(col);
    if (k < 0 || asignadas.has(k)) return filas ? { ...tabla, filas } : tabla; // no cuadra: no se toca
    asignadas.set(k, col);
  }

  const desvioY = desviosVerticales(cuerpo, columnaDeItem, casillas.length);
  const filasDeDatos = filasDeTexto(cuerpo.filter(i => columnaDeItem(i) >= 0), columnaDeItem).filter(f => f.columnas >= 2).length;

  const columnas: ColumnaDetectada[] = casillas.map((caja, k) => {
    const textos = cuerpo.filter(i => columnaDeItem(i) === k);
    const previa = asignadas.get(k);
    // «5,0» y «%» llegan como dos textos pegados: juntos, para ver una sola.
    const valores = agruparPorFila(textos);
    const alineacion = alineacionDeColumna(valores, caja);
    const cabeceraAqui = cabecera.filter(i => columnaDeItem(i) === k).map(i => i.texto).join(' ').trim();
    const clave = previa ? previa.clave : (pareceDescuento(valores.map(v => v.texto)) ? 'descuento_pct' : null);
    const relleno = rellenoDeColumna(valores, caja, alineacion, desvioY[k] ?? 0);
    const presentacion = previa?.presentacion
      ?? presentacionDeColumna(clave, valores.map(v => v.texto), valores.length < filasDeDatos) ?? undefined;
    return {
      clave,
      cabecera: previa ? previa.cabecera : cabeceraAqui,
      x: Math.round(caja.desde * 100) / 100,
      ancho: Math.round((caja.hasta - caja.desde) * 100) / 100,
      alineacion,
      ...(presentacion ? { presentacion } : {}),
      ...(relleno ? { relleno } : {}),
    };
  });

  const desde = casillas[0].desde;
  const hasta = casillas[casillas.length - 1].hasta;

  // El relleno lateral deja sitio al texto más ancho de las columnas que no
  // envuelven (importes): sin esto «15,0» salta de línea en una casilla de 7 mm.
  const lateral = rellenoLateral(columnas, cuerpo, columnaDeItem);

  const estilo = filas ? estiloDeFilas(filas, tabla.estilo.tamanoCuerpo) : null;

  const conservada: TablaDetectada = {
    ...tabla,
    x: Math.round(desde * 100) / 100,
    ancho: Math.round((hasta - desde) * 100) / 100,
    columnas,
    estilo: {
      ...tabla.estilo,
      // Los bordes son los del papel: pdfme no pinta ninguno.
      bordeFilas: 0,
      bordeAncho: 0,
      mostrarCabecera: false,
      relleno: [estilo?.arriba ?? tabla.estilo.relleno[0], lateral, estilo?.abajo ?? tabla.estilo.relleno[2], lateral],
    },
    conservarDiseno: true,
    marco: { ...marco, huella: huellaDeColumnas(columnas) },
    ...(filas ? { filas } : {}),
  };
  return conservada;
}

/** Mayor sangrado que se da por bueno (mm): más es un texto que no es de esa columna. */
const SANGRIA_MAXIMA_MM = 2;
/** Sitio que se deja de más al texto más ancho de una casilla para que no se parta (mm). */
const MARGEN_ENCAJE_MM = 0.15;
/** Por debajo de esto (mm) un desvío es ruido de medida, no diseño. */
const DESVIO_DESPRECIABLE_MM = 0.05;

const redondea2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Cuánto separa el impreso el texto de las rayas de su casilla.
 *
 * Una columna a la izquierda sangra por la izquierda y nada por la derecha, a
 * la derecha al revés; en una centrada se mide cuánto se aparta su centro del
 * de la casilla y se reparte como relleno desigual. Siempre la mediana de las
 * filas: una cifra suelta que se sale no cambia el resultado. `undefined` si
 * no hay texto que medir.
 */
export function rellenoDeColumna(
  valores: { x: number; ancho: number }[],
  caja: Caja,
  alineacion: ColumnaDetectada['alineacion'],
  desvioY: number,
): ColumnaDetectada['relleno'] | undefined {
  if (valores.length === 0) return undefined;
  // El relleno nunca puede quitar el sitio que necesita el texto más ancho de
  // la muestra: pdfme parte en dos líneas lo que no cabe, y una sola fila de
  // dos líneas empuja todas las de debajo. (El impreso original, que no parte
  // nada, recorta o desborda ese texto; aquí se renuncia a unas décimas de
  // milímetro de posición antes que a que salga partido.)
  const masAncho = Math.max(...valores.map(v => v.ancho));
  const holgura = Math.max(0, caja.hasta - caja.desde - masAncho - MARGEN_ENCAJE_MM);
  const limita = (n: number) => redondea2(Math.min(SANGRIA_MAXIMA_MM, holgura, Math.max(0, n)));
  let izquierda = 0;
  let derecha = 0;
  if (alineacion === 'left') {
    izquierda = limita(mediana(valores.map(v => v.x - caja.desde)));
  } else if (alineacion === 'right') {
    derecha = limita(mediana(valores.map(v => caja.hasta - (v.x + v.ancho))));
  } else {
    // Centrada: el texto sube su centro por el lado contrario al relleno.
    const desvio = mediana(valores.map(v => v.x + v.ancho / 2 - (caja.desde + caja.hasta) / 2));
    if (Math.abs(desvio) >= DESVIO_DESPRECIABLE_MM) {
      if (desvio > 0) izquierda = limita(desvio * 2);
      else derecha = limita(-desvio * 2);
    }
  }
  return { izquierda, derecha, desvioY: Math.abs(desvioY) < DESVIO_DESPRECIABLE_MM ? 0 : redondea2(desvioY) };
}

/**
 * Cuánto cae más abajo (+) o más arriba (−) el texto de cada columna que el
 * del resto de su fila, en mm. El resto de la fila lo marca la mediana de las
 * alturas de sus textos: sólo cuentan las filas con texto en varias columnas
 * (las de una sola son continuaciones de una descripción).
 */
function desviosVerticales(
  cuerpo: ItemTexto[],
  columnaDe: (i: ItemTexto) => number,
  numColumnas: number,
): number[] {
  const porColumna: number[][] = Array.from({ length: numColumnas }, () => []);
  for (const fila of filasDeTexto(cuerpo.filter(i => columnaDe(i) >= 0), columnaDe)) {
    if (fila.columnas < 3) continue;
    const referencia = mediana(fila.items.map(i => i.y));
    for (const item of fila.items) porColumna[columnaDe(item)].push(item.y - referencia);
  }
  return porColumna.map(v => (v.length >= 3 ? Math.max(-1, Math.min(1, mediana(v))) : 0));
}

// ============================================================
// FORMATO DE LOS DATOS
// ============================================================

// Las tres últimas son las del desglose de impuestos del pie (`rejillaFiel.ts`).
const COLUMNAS_MONEDA = new Set(['precio', 'importe', 'importe_impuesto', 'importe_total', 'base', 'cuota', 'total']);
const COLUMNAS_PORCENTAJE = new Set(['descuento_pct', 'descuento_1_pct', 'descuento_2_pct', 'descuento_3_pct', 'impuesto_pct', 'tipo']);
const COLUMNAS_CANTIDAD = new Set(['cantidad', 'cajas', 'uds_caja', 'uds_linea']);

/** El número de decimales que más se repite en las cifras de la muestra. */
function decimalesDeLaMuestra(textos: string[]): number | null {
  const cuenta = new Map<number, number>();
  for (const texto of textos) {
    const m = /^-?\d+(?:,(\d+))?/.exec(texto.trim().replace(/\./g, ''));
    if (!m) continue;
    const d = (m[1] ?? '').length;
    cuenta.set(d, (cuenta.get(d) ?? 0) + 1);
  }
  let mejor: number | null = null;
  let veces = 0;
  for (const [d, n] of cuenta) if (n > veces) { mejor = d; veces = n; }
  return mejor;
}

/**
 * Cómo hay que escribir el dato de una columna para que salga como lo
 * imprime el impreso de muestra.
 *
 * El programa entrega «1,10 €», «3%» o «12», y cada impreso los escribe a su
 * manera: «1,10» sin el euro, «3,0» sin el signo, «12,00» con decimales y
 * «5,0 %» con un espacio. Se mira cómo vienen las cifras de la muestra y se
 * deduce; sólo para las columnas de las que se sabe qué dato llevan. `null` si
 * lo que entrega el programa ya coincide con el impreso.
 *
 * `hayVacios`: la columna deja casillas en blanco en la muestra (un descuento
 * que no todas las líneas tienen), así que un «sin descuento» no se imprime.
 */
export function presentacionDeColumna(
  clave: string | null,
  textos: string[],
  hayVacios: boolean,
): Presentacion | null {
  const llenos = textos.map(t => t.trim()).filter(t => t !== '');
  if (!clave || llenos.length === 0) return null;
  const decimales = decimalesDeLaMuestra(llenos);

  if (COLUMNAS_MONEDA.has(clave)) {
    // Con el euro en la muestra, el programa ya lo escribe igual.
    if (llenos.some(t => t.includes('€'))) return null;
    return { simbolo: 'sin', decimales: decimales ?? 2 };
  }

  if (COLUMNAS_PORCENTAJE.has(clave)) {
    const conSigno = llenos.every(t => t.includes('%'));
    const sinSigno = llenos.every(t => !t.includes('%'));
    const d = decimales ?? 0;
    const ocultar = hayVacios ? { ocultarSiCero: true } : {};
    if (sinSigno) return { simbolo: 'sin', decimales: d, ...ocultar };
    if (conSigno) {
      const conEspacio = llenos.every(t => /\d\s+%$/.test(t));
      if (conEspacio) return { simbolo: 'sin', decimales: d, sufijo: ' %', ...ocultar };
      // «5%» sin espacio y sin decimales es lo que ya entrega el programa.
      if (d === 0 && !hayVacios) return null;
      return { decimales: d, ...ocultar };
    }
    return hayVacios ? { ocultarSiCero: true } : null;
  }

  if (COLUMNAS_CANTIDAD.has(clave)) {
    // El programa entrega «12» y el impreso escribe «12,00».
    return decimales !== null && decimales > 0 ? { decimales } : null;
  }

  return null;
}

/** Los textos de una columna, uno por fila (los pegados se juntan). */
function agruparPorFila(items: ItemTexto[]): { x: number; ancho: number; texto: string }[] {
  const porFila = new Map<number, ItemTexto[]>();
  for (const i of items) {
    const clave = [...porFila.keys()].find(y => Math.abs(y - i.y) < 0.9) ?? i.y;
    porFila.set(clave, [...(porFila.get(clave) ?? []), i]);
  }
  return [...porFila.values()].map(g => {
    const orden = [...g].sort((a, b) => a.x - b.x);
    const x = orden[0].x;
    const fin = Math.max(...orden.map(i => i.x + i.ancho));
    return { x, ancho: fin - x, texto: orden.map(i => i.texto).join(' ') };
  });
}

/**
 * El relleno lateral de las celdas (mm): el de siempre, o menos si hace
 * falta para que el texto más ancho de las columnas de cifras quepa sin
 * partirse.
 */
const RELLENO_LATERAL_NORMAL = 0.5;

function rellenoLateral(
  columnas: ColumnaDetectada[],
  cuerpo: ItemTexto[],
  columnaDe: (i: ItemTexto) => number,
): number {
  let lateral = RELLENO_LATERAL_NORMAL;
  columnas.forEach((col, k) => {
    // Las columnas de texto libre (descripción, código) envuelven a gusto.
    if (col.alineacion === 'left') return;
    const anchos = agruparPorFila(cuerpo.filter(i => columnaDe(i) === k)).map(t => t.ancho);
    if (anchos.length === 0) return;
    const holgura = (col.ancho - Math.max(...anchos) - 0.1) / 2;
    lateral = Math.min(lateral, Math.max(0, holgura));
  });
  return Math.round(lateral * 100) / 100;
}
