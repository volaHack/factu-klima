/**
 * ¿CUÁNTO SE PARECE LO QUE SALE A LO QUE SE SUBIÓ?
 *
 * El objetivo de una plantilla es que, rellena con los datos del PDF original,
 * salga igual que ese PDF. Esto lo mide, por píxeles y sin opinar:
 *
 *   - Se compara la TINTA (lo oscuro) de las dos páginas con una tolerancia de
 *     dos píxeles (≈ 0,25 mm a 200 ppp): un texto corrido una décima de
 *     milímetro es el mismo texto; uno corrido un milímetro, no.
 *   - «Falta» es tinta del original que no está en lo generado; «sobra», la
 *     que está en lo generado y no en el original.
 *   - Se da una nota de 0 a 100, la misma por zonas (para saber DÓNDE falla) y
 *     un mapa de diferencias para verlo.
 *
 * Es el mismo comparador con el que se afinaron la tabla y las rejillas
 * (pasa de una nota ~67 a ~96 en el impreso con el que se probó). Aquí es una
 * función del producto: el usuario ve su nota y la IA sabe qué corregir.
 *
 * `datosDelOriginal` fabrica la factura que hay que imprimir para comparar:
 * la misma que traía el PDF, con sus mismos textos, líneas y desglose.
 */

import type { PixelesRgba } from './borradoFino';
import type { DatosDocumento } from './datos';
import type {
  AnalisisPdf, CampoDetectado, ColumnaDetectada, ItemTexto, RejillaDetectada, TablaDetectada,
} from './tipos';

// ============================================================
// MEDIR
// ============================================================

/** Por debajo de esta luz un píxel es tinta (igual que el comparador con el que se afinó). */
const UMBRAL_TINTA = 150;
/** Píxeles de tolerancia: ≈ 0,25 mm a 200 ppp. */
export const TOLERANCIA_PX = 2;

export interface ZonaFidelidad {
  /** Posición en la cuadrícula de zonas (0 = arriba / izquierda). */
  fila: number;
  columna: number;
  /** En mm desde la esquina superior izquierda de la hoja. */
  x: number;
  y: number;
  ancho: number;
  alto: number;
  /** Cuánta tinta del original cae en la zona. */
  tintaOriginal: number;
  faltan: number;
  sobran: number;
  /** (faltan + sobran) / (tinta de las dos): 0 = igual, 1 = nada en común. */
  desacuerdo: number;
}

export interface Fidelidad {
  /** 0–100. 100 = idéntico dentro de la tolerancia. */
  puntuacion: number;
  tintaOriginal: number;
  tintaGenerada: number;
  faltan: number;
  sobran: number;
  zonas: ZonaFidelidad[];
  /** Mapa de diferencias RGBA (mismo tamaño): gris = coincide, rojo = sobra, azul = falta. */
  mapa?: Uint8ClampedArray;
  ancho: number;
  alto: number;
}

function mascara(p: PixelesRgba, ancho: number, alto: number): Uint8Array {
  const m = new Uint8Array(ancho * alto);
  for (let y = 0; y < alto; y++) {
    const filaOrigen = y * p.width * 4;
    for (let x = 0; x < ancho; x++) {
      const i = filaOrigen + x * 4;
      const luz = (p.data[i] * 299 + p.data[i + 1] * 587 + p.data[i + 2] * 114) / 1000;
      if (luz < UMBRAL_TINTA) m[y * ancho + x] = 1;
    }
  }
  return m;
}

/** Cada píxel de tinta se extiende `r` píxeles en las cuatro direcciones (cuadrado). */
function dilatar(m: Uint8Array, ancho: number, alto: number, r: number): Uint8Array {
  const horizontal = new Uint8Array(m.length);
  const suma = new Int32Array(Math.max(ancho, alto) + 1);
  for (let y = 0; y < alto; y++) {
    const base = y * ancho;
    for (let x = 0; x < ancho; x++) suma[x + 1] = suma[x] + m[base + x];
    for (let x = 0; x < ancho; x++) {
      const desde = Math.max(0, x - r);
      const hasta = Math.min(ancho, x + r + 1);
      horizontal[base + x] = suma[hasta] - suma[desde] > 0 ? 1 : 0;
    }
  }
  const salida = new Uint8Array(m.length);
  for (let x = 0; x < ancho; x++) {
    for (let y = 0; y < alto; y++) suma[y + 1] = suma[y] + horizontal[y * ancho + x];
    for (let y = 0; y < alto; y++) {
      const desde = Math.max(0, y - r);
      const hasta = Math.min(alto, y + r + 1);
      salida[y * ancho + x] = suma[hasta] - suma[desde] > 0 ? 1 : 0;
    }
  }
  return salida;
}

export interface OpcionesFidelidad {
  tolerancia?: number;
  /** Cuántas zonas, en columnas × filas. Por defecto 4 × 6. */
  cuadricula?: { columnas: number; filas: number };
  /** Devolver también el mapa de diferencias. */
  mapa?: boolean;
}

export function medirFidelidad(
  original: PixelesRgba,
  generado: PixelesRgba,
  pxPorMm: number,
  opciones: OpcionesFidelidad = {},
): Fidelidad {
  const tol = opciones.tolerancia ?? TOLERANCIA_PX;
  const { columnas, filas } = opciones.cuadricula ?? { columnas: 4, filas: 6 };
  // Si no miden lo mismo (un redondeo de un píxel), se compara el rectángulo común.
  const ancho = Math.min(original.width, generado.width);
  const alto = Math.min(original.height, generado.height);

  const a = mascara(original, ancho, alto);
  const b = mascara(generado, ancho, alto);
  const cercaDeA = dilatar(a, ancho, alto, tol);
  const cercaDeB = dilatar(b, ancho, alto, tol);

  const zonas: ZonaFidelidad[] = [];
  const zona = Array.from({ length: columnas * filas }, () => ({ tinta: 0, faltan: 0, sobran: 0, tintaB: 0 }));
  const mapa = opciones.mapa ? new Uint8ClampedArray(ancho * alto * 4).fill(255) : undefined;

  let tintaA = 0, tintaB = 0, faltan = 0, sobran = 0;
  for (let y = 0; y < alto; y++) {
    const fz = Math.min(filas - 1, Math.floor((y / alto) * filas));
    for (let x = 0; x < ancho; x++) {
      const i = y * ancho + x;
      const za = zona[fz * columnas + Math.min(columnas - 1, Math.floor((x / ancho) * columnas))];
      if (a[i]) {
        tintaA++; za.tinta++;
        if (!cercaDeB[i]) { faltan++; za.faltan++; if (mapa) pintar(mapa, i, 50, 100, 255); }
        else if (mapa) pintar(mapa, i, 170, 170, 170);
      }
      if (b[i]) {
        tintaB++; za.tintaB++;
        if (!cercaDeA[i]) { sobran++; za.sobran++; if (mapa) pintar(mapa, i, 255, 60, 60); }
        else if (mapa && !a[i]) pintar(mapa, i, 170, 170, 170);
      }
    }
  }

  for (let f = 0; f < filas; f++) {
    for (let c = 0; c < columnas; c++) {
      const z = zona[f * columnas + c];
      const tinta = z.tinta + z.tintaB;
      zonas.push({
        fila: f, columna: c,
        x: round1(((c * ancho) / columnas) / pxPorMm),
        y: round1(((f * alto) / filas) / pxPorMm),
        ancho: round1(ancho / columnas / pxPorMm),
        alto: round1(alto / filas / pxPorMm),
        tintaOriginal: z.tinta, faltan: z.faltan, sobran: z.sobran,
        desacuerdo: tinta > 0 ? (z.faltan + z.sobran) / tinta : 0,
      });
    }
  }

  const total = tintaA + tintaB;
  const puntuacion = total === 0 ? 100 : Math.max(0, Math.min(100, 100 * (1 - (faltan + sobran) / total)));
  return {
    puntuacion: Math.round(puntuacion * 10) / 10,
    tintaOriginal: tintaA, tintaGenerada: tintaB, faltan, sobran, zonas, mapa, ancho, alto,
  };
}

function pintar(mapa: Uint8ClampedArray, i: number, r: number, g: number, b: number) {
  mapa[i * 4] = r; mapa[i * 4 + 1] = g; mapa[i * 4 + 2] = b; mapa[i * 4 + 3] = 255;
}
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Las zonas donde más se nota la diferencia (en píxeles de tinta), de peor a mejor. */
export function peoresZonas(f: Fidelidad, cuantas = 4): ZonaFidelidad[] {
  const total = f.faltan + f.sobran;
  return [...f.zonas]
    .filter(z => z.faltan + z.sobran > 0 && (z.faltan + z.sobran) >= total * 0.04)
    .sort((a, b) => (b.faltan + b.sobran) - (a.faltan + a.sobran))
    .slice(0, cuantas);
}

// ============================================================
// LOS DATOS DEL ORIGINAL
// ============================================================

const TOLERANCIA_FILA_MM = 0.9;

const escapar = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * El valor «crudo» de un campo con formato. Un rótulo como «FACTURA VENTA»
 * lleva la clave `doc_tipo` y el formato «{doc_tipo} VENTA»: lo que el
 * programa entrega es «FACTURA», y el formato pone el resto. Para imprimir lo
 * mismo que el original hay que dar «FACTURA», no «FACTURA VENTA».
 */
export function valorCrudo(campo: Pick<CampoDetectado, 'formato' | 'clave' | 'valorOriginal'>): string {
  const original = campo.valorOriginal ?? '';
  if (!campo.formato || !campo.clave) return original;
  const marcador = `{${campo.clave}}`;
  if (!campo.formato.includes(marcador)) return original;
  const [antes, despues] = campo.formato.split(marcador);
  const patron = new RegExp(`^${escapar(antes)}(.*?)${escapar(despues ?? '')}$`, 's');
  return patron.exec(original.trim())?.[1]?.trim() || original;
}

interface Casilla { y: number; items: ItemTexto[] }

const centro = (i: ItemTexto) => i.x + i.ancho / 2;
const unir = (items: ItemTexto[]) => [...items].sort((a, b) => a.x - b.x).map(i => i.texto.trim()).join(' ').replace(/\s+/g, ' ').trim();

/** Agrupa textos a la misma altura. */
function filasDe(items: ItemTexto[]): Casilla[] {
  const ordenados = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const filas: Casilla[] = [];
  for (const item of ordenados) {
    const ultima = filas[filas.length - 1];
    if (ultima && Math.abs(ultima.y - item.y) < TOLERANCIA_FILA_MM) ultima.items.push(item);
    else filas.push({ y: item.y, items: [item] });
  }
  return filas;
}

/** Las filas de la tabla de líneas tal y como las traía el PDF. */
export function lineasDelOriginal(tabla: TablaDetectada, items: ItemTexto[]): Record<string, string>[] {
  const yIni = tabla.marco ? tabla.marco.cuerpoY : tabla.y + tabla.altoCabecera;
  const yFin = tabla.marco ? tabla.marco.cuerpoYFin : tabla.y + tabla.altoTotal;
  const cuerpo = items.filter(i => i.texto.trim() !== ''
    && i.y >= yIni - 0.5 && i.y + i.alto <= yFin + 0.5
    && i.x >= tabla.x - 1 && i.x + i.ancho <= tabla.x + tabla.ancho + 3);

  const columnaDe = (i: ItemTexto): number =>
    tabla.columnas.findIndex((c: ColumnaDetectada) => centro(i) >= c.x && centro(i) < c.x + c.ancho);

  const resultado: Record<string, string>[] = [];
  // Dónde empieza cada fila y dónde acaba su última línea, para ver los huecos.
  const inicios: number[] = [];
  const finales: number[] = [];
  let anterior: Casilla | null = null;
  for (const fila of filasDe(cuerpo)) {
    const alto = Math.max(...fila.items.map(i => i.alto));
    const columnasConTexto = new Set(fila.items.map(columnaDe).filter(c => c >= 0));
    // Una línea con texto en una sola columna, pegada a la anterior, es la
    // continuación de una descripción que envolvió: va con la fila de arriba.
    const esContinuacion = anterior !== null && columnasConTexto.size === 1 && fila.y - anterior.y <= alto * 1.2 && resultado.length > 0;
    const celdas = new Map<number, ItemTexto[]>();
    for (const item of fila.items) {
      const c = columnaDe(item);
      if (c >= 0) celdas.set(c, [...(celdas.get(c) ?? []), item]);
    }
    if (esContinuacion) {
      const ultima = resultado[resultado.length - 1];
      for (const [c, textos] of celdas) {
        const clave = tabla.columnas[c].clave;
        if (clave) ultima[clave] = `${ultima[clave] ?? ''} ${unir(textos)}`.trim();
      }
    } else {
      const fila_: Record<string, string> = {};
      for (const [c, textos] of celdas) {
        const clave = tabla.columnas[c].clave;
        if (clave) fila_[clave] = unir(textos);
      }
      resultado.push(fila_);
      inicios.push(fila.y);
      finales.push(fila.y);
    }
    if (esContinuacion) finales[finales.length - 1] = fila.y;
    // La siguiente se compara con ESTA línea, sea fila o continuación: una
    // descripción que envuelve en tres renglones se encadena.
    anterior = fila;
  }

  // EL HUECO QUE DEJA EL ORIGINAL. Un título de grupo («PEDIDO: …») o una
  // línea en blanco entre dos filas separa más que el paso normal de una fila.
  // Si no se reproduce, todas las filas de debajo caen más arriba que en el
  // original y la comparación sale rota por algo que no es de la plantilla.
  // Se rellena con renglones en blanco (un salto de línea al final del texto).
  const alto = tabla.filas?.alto ?? tabla.altoFila;
  const linea = tabla.filas?.altoDosLineas ? tabla.filas.altoDosLineas - tabla.filas.alto : alto * 0.59;
  for (let i = 0; i + 1 < resultado.length; i++) {
    const hueco = inicios[i + 1] - finales[i];
    const extra = Math.round((hueco - alto) / linea);
    if (!(extra >= 1) || hueco < alto + linea * 0.6) continue;
    const claves = Object.keys(resultado[i]);
    if (claves.length === 0) continue;
    const mayor = claves.reduce((a, b) => (resultado[i][b].length > resultado[i][a].length ? b : a));
    resultado[i][mayor] += '\n'.repeat(Math.min(extra, 3));
  }
  return resultado;
}

/** Los renglones de un cuadro de desglose (impuestos, vencimientos) con sus textos. */
export function renglonesDeRejilla(rejilla: RejillaDetectada, items: ItemTexto[]): Record<string, string>[] {
  const dentro = (i: ItemTexto, c: { x: number; y: number; ancho: number; alto: number }) =>
    centro(i) >= c.x && centro(i) <= c.x + c.ancho && i.y + i.alto / 2 >= c.y && i.y + i.alto / 2 <= c.y + c.alto;
  const columnaDe = (x: number) => rejilla.columnas.find(c => x >= c.x && x < c.x + c.ancho);

  const celdas = rejilla.celdasMuestra
    .map(c => ({ celda: c, items: items.filter(i => dentro(i, c)) }))
    .filter(c => c.items.length > 0);
  const resultado: Record<string, string>[] = [];
  let yActual = -Infinity;
  for (const { celda, items: textos } of [...celdas].sort((a, b) => a.celda.y - b.celda.y || a.celda.x - b.celda.x)) {
    if (Math.abs(celda.y - yActual) >= TOLERANCIA_FILA_MM) { resultado.push({}); yActual = celda.y; }
    const columna = columnaDe(celda.x + celda.ancho / 2);
    if (columna?.clave) resultado[resultado.length - 1][columna.clave] = unir(textos);
  }
  return resultado;
}

/**
 * La factura con la que se imprime la plantilla para compararla con el
 * original: los mismos textos, las mismas líneas y el mismo desglose que
 * traía el PDF subido.
 */
export function datosDelOriginal(analisis: Pick<AnalisisPdf, 'campos' | 'tabla' | 'rejillas' | 'pagina'>): DatosDocumento {
  const campos: Record<string, string> = {};
  for (const c of analisis.campos) {
    if (c.clave && !c.fijo && c.tipo === 'texto') campos[c.clave] = valorCrudo(c);
  }
  const items = analisis.pagina.items;
  return {
    campos,
    lineas: analisis.tabla ? lineasDelOriginal(analisis.tabla, items) : [],
    impuestos: renglonesDeRejilla(analisis.rejillas.find(r => r.fuente === 'impuestos') ?? vacia, items),
    vencimientos: renglonesDeRejilla(analisis.rejillas.find(r => r.fuente === 'vencimientos') ?? vacia, items),
  };
}

const vacia = { columnas: [], celdasMuestra: [] } as unknown as RejillaDetectada;
