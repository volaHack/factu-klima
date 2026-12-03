/**
 * LA IA DE PLANTILLAS, LA PARTE DEL NAVEGADOR
 *
 * Aquí está lo que sólo el navegador puede hacer: dibujar la página con los
 * recuadros numerados para enseñársela al modelo, imprimir la plantilla con los
 * datos del original, volver a leer ese PDF como imagen y medir cuánto se
 * parece. El servidor sólo habla con el modelo y filtra lo que contesta.
 *
 * Nada de esto decide por su cuenta: lo que propone el modelo vuelve por
 * `iaPropuestas` / `iaAjuste`, que lo filtran, y los ajustes sólo se quedan si
 * al medirlos la nota sube (`verificarAjustes`).
 */

import { compilar, type SesionAnalisis } from './analisis';
import type { PixelesRgba } from './borradoFino';
import { cargarPdfJs } from './extraccion';
import { datosDelOriginal, medirFidelidad, peoresZonas, type Fidelidad } from './fidelidad';
import { candidatosDeAjuste, verificarAjustes, type Verificacion } from './iaAjuste';
import { candidatosParaIA, type CandidatoIA, type RespuestaEntender } from './iaPropuestas';
import { generarPdf } from './generar';
import type { CampoDetectado } from './tipos';

export class ErrorIA extends Error {
  constructor(mensaje: string, readonly estado: number) { super(mensaje); }
}

/** POST de JSON con el aviso del servidor como mensaje de error. */
async function llamar<T>(url: string, cuerpo: unknown): Promise<T> {
  let respuesta: Response;
  try {
    respuesta = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
  } catch {
    throw new ErrorIA('No se ha podido contactar con el servidor. Comprueba tu conexión.', 0);
  }
  const datos = await respuesta.json().catch(() => null) as { error?: string } | null;
  if (!respuesta.ok) throw new ErrorIA(datos?.error ?? 'La IA no ha podido responder.', respuesta.status);
  return datos as T;
}

// ============================================================
// IMÁGENES PARA EL MODELO
// ============================================================

/**
 * La página con cada recuadro rodeado en rojo y su número al lado. El modelo
 * contesta con ese número, que es mucho más fiable que pedirle coordenadas.
 */
export function imagenConMarcas(
  lienzo: HTMLCanvasElement,
  anchoPaginaMm: number,
  candidatos: Pick<CandidatoIA, 'numero' | 'x' | 'y' | 'ancho' | 'alto'>[],
  anchoSalida = 1200,
): string {
  const escala = anchoSalida / lienzo.width;
  const salida = document.createElement('canvas');
  salida.width = anchoSalida;
  salida.height = Math.round(lienzo.height * escala);
  const ctx = salida.getContext('2d');
  if (!ctx) throw new ErrorIA('Este navegador no permite dibujar la página.', 0);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, salida.width, salida.height);
  ctx.drawImage(lienzo, 0, 0, salida.width, salida.height);

  const pxPorMm = salida.width / anchoPaginaMm;
  ctx.lineWidth = 2;
  ctx.font = 'bold 12px sans-serif';
  ctx.textBaseline = 'middle';
  for (const c of candidatos) {
    const x = c.x * pxPorMm, y = c.y * pxPorMm, ancho = Math.max(6, c.ancho * pxPorMm), alto = Math.max(6, c.alto * pxPorMm);
    ctx.strokeStyle = '#e11d48';
    ctx.strokeRect(x, y, ancho, alto);
    const etiqueta = String(c.numero);
    const anchoEtiqueta = ctx.measureText(etiqueta).width + 8;
    const yEtiqueta = Math.max(0, y - 15);
    ctx.fillStyle = '#e11d48';
    ctx.fillRect(x, yEtiqueta, anchoEtiqueta, 15);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(etiqueta, x + 4, yEtiqueta + 8);
  }
  return salida.toDataURL('image/jpeg', 0.82);
}

function lienzoDe(p: PixelesRgba): HTMLCanvasElement {
  const lienzo = document.createElement('canvas');
  lienzo.width = p.width;
  lienzo.height = p.height;
  const ctx = lienzo.getContext('2d');
  if (!ctx) throw new ErrorIA('Este navegador no permite dibujar la página.', 0);
  ctx.putImageData(new ImageData(new Uint8ClampedArray(p.data), p.width, p.height), 0, 0);
  return lienzo;
}

/** El original a la izquierda y lo generado a la derecha, para que el modelo los compare. */
export function imagenComparativa(original: PixelesRgba, generado: PixelesRgba, anchoTotal = 1500): string {
  const separacion = 12;
  const anchoMitad = Math.floor((anchoTotal - separacion) / 2);
  const escala = anchoMitad / original.width;
  const alto = Math.round(original.height * escala);
  const salida = document.createElement('canvas');
  salida.width = anchoMitad * 2 + separacion;
  salida.height = alto;
  const ctx = salida.getContext('2d');
  if (!ctx) throw new ErrorIA('Este navegador no permite dibujar la página.', 0);
  ctx.fillStyle = '#9ca3af';
  ctx.fillRect(0, 0, salida.width, salida.height);
  ctx.drawImage(lienzoDe(original), 0, 0, anchoMitad, alto);
  ctx.drawImage(lienzoDe(generado), anchoMitad + separacion, 0, anchoMitad, alto);
  return salida.toDataURL('image/jpeg', 0.8);
}

/** El mapa de diferencias como imagen (para enseñárselo al usuario). */
export function mapaAImagen(f: Fidelidad): string | null {
  if (!f.mapa) return null;
  const lienzo = document.createElement('canvas');
  lienzo.width = f.ancho;
  lienzo.height = f.alto;
  const ctx = lienzo.getContext('2d');
  if (!ctx) return null;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(f.mapa), f.ancho, f.alto), 0, 0);
  return lienzo.toDataURL('image/png');
}

// ============================================================
// IMPRIMIR Y MEDIR
// ============================================================

/** Un PDF → los píxeles de su primera página, a la misma resolución que el original. */
export async function renderizarPdf(bytes: Uint8Array, pxPorMm: number): Promise<PixelesRgba> {
  const pdfjs = await cargarPdfJs();
  const documento = await pdfjs.getDocument({ data: new Uint8Array(bytes).slice(), useSystemFonts: true, isEvalSupported: false }).promise;
  try {
    const pagina = await documento.getPage(1);
    const vista = pagina.getViewport({ scale: (pxPorMm * 25.4) / 72 });
    const lienzo = document.createElement('canvas');
    lienzo.width = Math.round(vista.width);
    lienzo.height = Math.round(vista.height);
    const ctx = lienzo.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new ErrorIA('Este navegador no permite dibujar el PDF.', 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, lienzo.width, lienzo.height);
    await pagina.render({ canvasContext: ctx, viewport: vista, intent: 'print' }).promise;
    const datos = ctx.getImageData(0, 0, lienzo.width, lienzo.height);
    return { width: datos.width, height: datos.height, data: datos.data };
  } finally {
    await documento.destroy();
  }
}

export interface Medida {
  fidelidad: Fidelidad;
  generado: PixelesRgba;
}

/**
 * Imprime la plantilla con los datos del original y mide cuánto se parece.
 * `campos` permite probar unos campos distintos de los de la sesión (es lo
 * que hace la verificación de ajustes) sin tocarla.
 */
export async function medirSesion(sesion: SesionAnalisis, campos?: CampoDetectado[], conMapa = false): Promise<Medida> {
  const probada: SesionAnalisis = campos
    ? { ...sesion, analisis: { ...sesion.analisis, campos } }
    : sesion;
  let bytes: Uint8Array;
  try {
    const { plantilla } = compilar(probada);
    bytes = await generarPdf(plantilla, datosDelOriginal(probada.analisis), {});
  } catch (error) {
    throw new ErrorIA(`No se ha podido imprimir la plantilla para compararla. ${error instanceof Error ? error.message : ''}`.trim(), 0);
  }
  const { pxPorMm } = sesion.pagina.bitmap;
  const generado = await renderizarPdf(bytes, pxPorMm);
  const fidelidad = medirFidelidad(sesion.pagina.pixeles, generado, pxPorMm, { mapa: conMapa });
  return { fidelidad, generado };
}

// ============================================================
// LAS DOS FUNCIONES
// ============================================================

/** IA 1: preguntar qué es cada recuadro sin asignar. */
export async function entenderRecuadros(sesion: SesionAnalisis): Promise<{ respuesta: RespuestaEntender; preguntados: number }> {
  const { campos } = sesion.analisis;
  const candidatos = candidatosParaIA(campos);
  if (candidatos.length === 0) throw new ErrorIA('No hay recuadros sin asignar.', 0);
  const imagen = imagenConMarcas(sesion.pagina.lienzo, sesion.analisis.pagina.ancho, candidatos);
  const respuesta = await llamar<RespuestaEntender>('/api/plantillas/ia/entender', {
    imagen,
    candidatos,
    usadas: campos.map(c => c.clave).filter((c): c is string => !!c),
  });
  return { respuesta, preguntados: candidatos.length };
}

export interface ResultadoAjusteIA {
  /** null si no había nada que proponer. */
  verificacion: Verificacion | null;
  /** Cuántos ajustes propuso el modelo (antes de medirlos). */
  propuestos: number;
}

/**
 * IA 2: el modelo compara original y generado y propone ajustes; cada uno se
 * prueba midiendo y sólo se queda si sube la nota.
 */
export async function ajustarConIA(
  sesion: SesionAnalisis,
  inicial: Medida,
  alProgreso?: (mensaje: string) => void,
): Promise<ResultadoAjusteIA> {
  const zonas = peoresZonas(inicial.fidelidad, 4);
  const candidatos = candidatosDeAjuste(sesion.analisis.campos, zonas);
  if (candidatos.length === 0) return { verificacion: null, propuestos: 0 };

  alProgreso?.('La IA está comparando las dos páginas…');
  const { ajustes } = await llamar<{ ajustes: import('./iaAjuste').Ajuste[] }>('/api/plantillas/ia/ajustar', {
    imagen: imagenComparativa(sesion.pagina.pixeles, inicial.generado),
    puntuacion: inicial.fidelidad.puntuacion,
    zonas: zonas.map(z => ({ x: z.x, y: z.y, ancho: z.ancho, alto: z.alto, faltan: z.faltan, sobran: z.sobran, tintaOriginal: z.tintaOriginal })),
    candidatos,
  });
  if (ajustes.length === 0) return { verificacion: null, propuestos: 0 };

  let pruebas = 0;
  const verificacion = await verificarAjustes({
    campos: sesion.analisis.campos,
    ajustes,
    puntuacionInicial: inicial.fidelidad.puntuacion,
    medir: async campos => {
      pruebas++;
      alProgreso?.(`Comprobando los ajustes midiendo… (${pruebas})`);
      return (await medirSesion(sesion, campos)).fidelidad.puntuacion;
    },
  });
  return { verificacion, propuestos: ajustes.length };
}

/** Cuánto lleva gastado de IA el usuario (para el medidor). */
export async function consultarUso(): Promise<{
  usadoDia: number; topeDia: number; usadoMes: number; topeMes: number;
  porcentajeDia: number; porcentajeMes: number; reinicioDia?: string; reinicioMes?: string; apagada: boolean;
  /** Si el servidor tiene un modelo de IA configurado. */
  disponible: boolean;
} | null> {
  try {
    const r = await fetch('/api/ia/uso', { cache: 'no-store' });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}
