/**
 * EL PROCESO COMPLETO: DE UN PDF SUBIDO A UNA PLANTILLA UTILIZABLE
 *
 *   PDF → extraer (texto + calco) → detectar (qué es dato) → [el usuario
 *   revisa] → compilar (calco limpio + campos) → plantilla pdfme
 *
 * La revisión del usuario está en medio a propósito: la detección acierta la
 * mayor parte, pero es la persona que conoce su factura quien confirma qué
 * es cada cosa. Por eso `analizar` y `compilar` son dos pasos separados y se
 * puede volver a compilar tantas veces como haga falta sin releer el PDF.
 */

import type { CompanySettings } from '../types';
import { detectar } from './deteccion';
import {
  agruparEnLineas, extraerPagina, lineasHorizontales, muestrearColor,
  rehidratarLienzo, type PaginaConLienzo,
} from './extraccion';
import { textosProtegidos } from './borradoFino';
import { construirCalcoConPlan, type PlanBorrado, type Zona } from './limpieza';
import { afinarRejilla } from './rejillaFiel';
import { afinarTabla, medirMarcoTabla, tablaConservada } from './tablaFiel';
import { compilarPlantilla, type ResultadoCompilacion } from './plantilla';
import type { AnalisisPdf, OrigenPlantilla, PlantillaDocumento } from './tipos';

export { ErrorPdf } from './extraccion';

/** Tamaño máximo del PDF de muestra. Una factura pesa muy por debajo. */
export const LIMITE_PDF_BYTES = 12 * 1024 * 1024;

export class ErrorArchivo extends Error {}

export interface SesionAnalisis {
  analisis: AnalisisPdf;
  /** La página con su lienzo, para poder recompilar cuando el usuario edite. */
  pagina: PaginaConLienzo;
  nombreArchivo: string;
  /** Oficio con el que se montó, si la sesión salió de «empezar desde cero». */
  oficio?: string;
}

export async function analizarPdf(
  archivo: File,
  ajustes?: CompanySettings | null,
): Promise<SesionAnalisis> {
  if (archivo.size > LIMITE_PDF_BYTES) {
    throw new ErrorArchivo('El PDF ocupa más de 12 MB. Sube una factura de una sola página.');
  }
  if (archivo.size === 0) {
    throw new ErrorArchivo('El archivo está vacío.');
  }

  const datos = await archivo.arrayBuffer();
  const pagina = await extraerPagina(datos);

  const { pxPorMm } = pagina.bitmap;
  const analisis = detectar(pagina, {
    ajustes,
    muestrear: (x, y, ancho, alto) =>
      muestrearColor(pagina.pixeles, x * pxPorMm, y * pxPorMm, ancho * pxPorMm, alto * pxPorMm),
    buscarLineas: (x, ancho, y, alto) =>
      lineasHorizontales(
        pagina.pixeles,
        x * pxPorMm, (x + ancho) * pxPorMm,
        y * pxPorMm, (y + alto) * pxPorMm,
      ).map(pxY => pxY / pxPorMm),
  });

  // Con la tabla ya detectada, se mide sobre el papel lo que la detección no
  // ve: el marco pintado, las rayas de columna, cómo alinea cada columna y el
  // paso de las filas. Si el impreso no trae marco, queda como estaba.
  if (analisis.tabla) {
    const marco = medirMarcoTabla(pagina.pixeles, pxPorMm, analisis.tabla, pagina.items);
    analisis.tabla = afinarTabla({ pagina, campos: analisis.campos }, marco, analisis.tabla);
  }
  // Y lo mismo con los cuadros de desglose: columnas a las rayas impresas.
  analisis.rejillas = analisis.rejillas.map(r => afinarRejilla(r, pagina.pixeles, pxPorMm, pagina.items));

  return { analisis, pagina, nombreArchivo: archivo.name };
}

// ============================================================
// REABRIR UNA PLANTILLA YA GUARDADA
// ============================================================

/** Lo que hay que guardar junto a la plantilla para poder reeditarla. */
export function origenDeSesion(sesion: SesionAnalisis): OrigenPlantilla {
  const { pagina, campos, tabla, rejillas, zonasExtra, avisos, familia, guias, formas } = sesion.analisis;
  return {
    version: 1,
    pagina: {
      ancho: pagina.ancho,
      alto: pagina.alto,
      items: pagina.items,
      totalPaginas: pagina.totalPaginas,
      bitmap: pagina.bitmap,
    },
    campos,
    tabla,
    rejillas,
    zonasExtra,
    avisos,
    familia,
    guias: guias ?? [],
    formas: formas ?? [],
  };
}

/**
 * Sesión de edición para una factura empezada desde cero.
 *
 * El papel es una imagen de un píxel blanco estirada al A4, y hay que
 * rehidratarla igual que el calco de un PDF subido: `compilar` construye el
 * fondo leyendo los PÍXELES de la página para muestrear colores y tapar
 * zonas, y con una página sin lienzo reventaba con «Cannot read properties of
 * undefined (reading 'width')» en cuanto se pedía la vista previa.
 */
export async function sesionDesdeCero(analisis: AnalisisPdf, oficio?: string): Promise<SesionAnalisis> {
  const { lienzo, pixeles } = await rehidratarLienzo(analisis.pagina.bitmap);
  const pagina: PaginaConLienzo = { ...analisis.pagina, lienzo, pixeles };
  return { analisis: { ...analisis, pagina }, pagina, nombreArchivo: '', oficio };
}

export class PlantillaNoEditable extends Error {}

/**
 * Devuelve una sesión de edición a partir de una plantilla guardada.
 *
 * El mapa de bits se vuelve a pintar en un lienzo para recuperar los píxeles
 * (hacen falta para tapar zonas y muestrear colores) y las líneas de texto se
 * recalculan agrupando los items, igual que al leer el PDF por primera vez.
 */
export async function abrirPlantillaGuardada(
  plantilla: PlantillaDocumento,
): Promise<SesionAnalisis> {
  const origen = plantilla.origen;
  if (!origen || !origen.pagina?.bitmap?.dataUrl) {
    throw new PlantillaNoEditable(
      'Esta plantilla se guardó antes de que existiera el editor y no conserva el PDF original. Vuelve a subir la factura para poder ajustarla.',
    );
  }

  const { lienzo, pixeles } = await rehidratarLienzo(origen.pagina.bitmap);
  const pagina: PaginaConLienzo = {
    ...origen.pagina,
    lineas: agruparEnLineas(origen.pagina.items),
    lienzo,
    pixeles,
  };

  return {
    analisis: {
      pagina,
      campos: origen.campos,
      tabla: origen.tabla,
      rejillas: origen.rejillas ?? [],
      avisos: origen.avisos ?? [],
      zonasExtra: origen.zonasExtra ?? [],
      familia: origen.familia ?? 'sans',
      guias: origen.guias ?? [],
      formas: origen.formas ?? [],
    },
    pagina,
    nombreArchivo: plantilla.diagnostico?.archivoOrigen ?? '',
    oficio: plantilla.diagnostico?.oficio,
  };
}

/**
 * Zonas del calco que hay que tapar: cada campo que se va a rellenar con
 * datos, la tabla entera y lo que el usuario haya tapado a mano. Se
 * recalcula en cada compilación porque el usuario puede haber marcado
 * campos como fijos, movido cajas o añadido campos nuevos desde el revisor.
 */
function zonasClasificadas(analisis: AnalisisPdf): ZonaClasificada[] {
  // Se borra TODO campo que no esté marcado como fijo, tenga clave asignada o
  // no.
  //
  // Un campo sin clave es un dato de la factura de muestra que no hemos
  // sabido a qué corresponde: el código del cliente anterior, su ciudad, un
  // desglose. Nadie lo va a rellenar, así que si no se borra queda impreso
  // en todas las facturas que se emitan con esta plantilla. Con los datos de
  // la empresa sólo queda feo; con los del cliente de la muestra es enseñarle
  // a un cliente los datos de otro.
  //
  // Dejar un hueco en blanco es peor de ver pero mejor de todas las demás
  // maneras, y tiene arreglo: en el revisor se marca el campo como fijo y
  // vuelve a salir impreso tal cual estaba.
  const camposABorrar = analisis.campos.filter(c => !c.fijo);
  const deCampos = camposABorrar.length;
  const zonas: ZonaClasificada[] = camposABorrar.map(c => ({
    zona: { x: c.x, y: c.y, ancho: c.ancho, alto: c.alto },
    // Un logotipo o un QR es una mancha entera, no un texto: se tapa de un golpe.
    clase: c.tipo === 'imagen' ? 'imagen' as const : 'campo' as const,
  }));

  if (analisis.tabla && tablaConservada(analisis.tabla)) {
    // El diseño de la tabla —la caja de la cabecera, el marco del cuerpo, las
    // rayas entre columnas y la sombra— viene pintado en el papel y se queda
    // tal cual. Sólo desaparece el TEXTO de las filas de muestra, caja a caja.
    for (const zona of zonasDelTextoDelCuerpo(analisis, analisis.tabla)) {
      zonas.push({ zona, clase: 'tablaTexto' });
    }
  } else if (analisis.tabla) {
    // La tabla se borra entera, cabecera incluida: la vuelve a pintar pdfme
    // para que los títulos de columna se repitan en las páginas siguientes.
    // Se deja un pequeño margen bajo la última fila para llevarse la última
    // línea partida de una descripción que envuelve a dos líneas.
    zonas.push({
      zona: {
        x: analisis.tabla.x,
        y: analisis.tabla.y,
        ancho: analisis.tabla.ancho,
        alto: analisis.tabla.altoTotal + analisis.tabla.altoFila * 0.6,
      },
      clase: 'tabla',
    });
  }

  // Las cifras que el cuadro de desglose traía escritas, UNA A UNA.
  //
  // Sus casillas ya no son campos sueltos, así que nadie las taparía: se
  // quedarían impresos los tipos impositivos de la factura de muestra debajo
  // de los de la factura de verdad.
  //
  // Pero no vale taparlas de una pasada. Un rectángulo blanco del ancho del
  // cuadro se lleva por delante las rayas que lo dividen —las verticales
  // entre columnas, las horizontales entre renglones y el propio marco de
  // abajo— y el recuadro sale partido por un pegote blanco. Es lo que se veía
  // en el PDF: el cuadro de impuestos cortado y el de «Detalle de Pagos»
  // comido por arriba.
  //
  // Tapando cifra a cifra, el impreso queda intacto y sólo desaparece lo que
  // había escrito, que es exactamente lo que hace falta.
  for (const rejilla of analisis.rejillas) {
    zonas.push(...rejilla.celdasMuestra.map(c => ({
      zona: { x: c.x, y: c.y, ancho: c.ancho, alto: c.alto },
      clase: 'celda' as const,
    })));
  }

  zonas.push(...analisis.zonasExtra.map(z => ({
    zona: { x: z.x, y: z.y, ancho: z.ancho, alto: z.alto },
    clase: 'extra' as const,
  })));

  // Un poco de holgura alrededor de cada campo, y AL FINAL.
  //
  // La caja de un campo se calcula a partir de dónde dice el PDF que empieza
  // el texto, y el trazo de la primera letra suele asomar una pizca por
  // delante: sin holgura queda un pellizco de la «B» del NIF anterior pegado
  // al NIF nuevo, o el punto de una cifra del cuadro de impuestos.
  //
  // Se aplica después de `ajustarAlTexto` a propósito. Estirando primero, una
  // zona ensanchada llega a contener por completo el texto de al lado y el
  // ajuste se lo lleva por delante: bastaba ese milímetro para que borrara un
  // campo marcado como fijo, que es justo lo que el usuario pidió conservar.
  //
  // Y sólo a los campos: el marco de la tabla y las zonas que el usuario tapa
  // a mano se borran exactamente donde dicen.
  // La holgura va POR CAMPO, a la medida de su letra.
  //
  // Antes era un milímetro fijo a cada lado. Un milímetro es poco al lado de
  // un titular de 18 puntos y muchísimo al lado de una cifra de 7 en una
  // casilla estrecha: el blanco sobresalía del recuadro impreso y se comía el
  // filete de la casilla de al lado. En el editor se veía como un pegote
  // blanco más grande que el propio recuadro del campo.
  //
  // Con la letra de 9 puntos que llevan casi todos los impresos sale medio
  // milímetro, que es lo que asoma el trazo, y no dos.
  const ajustadas = ajustarAlTexto(
    zonas.map(z => z.zona), analisis,
    // El texto de una tabla conservada ya viene medido a la caja de cada
    // dato: estirarlo sólo lo acercaría a lo que hay en la fila de al lado.
    zonas.map(z => z.clase !== 'tablaTexto'),
  );
  return zonas.map((z, indice) => {
    const zona = ajustadas[indice];
    if (indice >= deCampos) return { zona, clase: z.clase };
    const cuerpo = (camposABorrar[indice].tamano || 9) * PT_A_MM;
    const lateral = Math.max(0.35, cuerpo * 0.15);
    const vertical = Math.max(0.15, cuerpo * 0.06);
    return {
      zona: {
        x: zona.x - lateral,
        y: zona.y - vertical,
        ancho: zona.ancho + lateral * 2,
        alto: zona.alto + vertical * 2,
      },
      clase: z.clase,
    };
  });
}

type ClaseZona = 'campo' | 'imagen' | 'tabla' | 'tablaTexto' | 'celda' | 'extra';
interface ZonaClasificada { zona: Zona; clase: ClaseZona }

/**
 * Los textos de las filas de muestra de una tabla cuyo diseño se conserva.
 *
 * Se toman del propio PDF —cada texto con su caja— y no de un rectángulo del
 * tamaño de la tabla: así sobreviven el marco, los divisores y la sombra, que
 * es justo lo que el rectángulo se llevaba por delante.
 */
function zonasDelTextoDelCuerpo(analisis: AnalisisPdf, tabla: NonNullable<AnalisisPdf['tabla']>): Zona[] {
  const marco = tabla.marco;
  if (!marco) return [];
  return analisis.pagina.items
    .filter(i =>
      i.texto.trim() !== ''
      && i.y >= marco.cuerpoY - 0.5
      && i.y + i.alto <= marco.cuerpoYFin + 0.5
      && i.x >= tabla.x - 1
      && i.x + i.ancho <= tabla.x + tabla.ancho + 3)
    .map(i => ({ x: i.x - 0.25, y: i.y - 0.12, ancho: i.ancho + 0.5, alto: i.alto + 0.24 }));
}

/**
 * Qué se borra del calco y de qué manera. `zonasABorrar` es lo mismo en plano.
 *
 * Los campos, el texto de una tabla conservada y las cifras de las rejillas se
 * borran «finos»: sólo su trazo, respetando las rayas que los cruzan y los
 * textos de alrededor. Lo que el usuario tapa a mano, una imagen y la tabla
 * que se rehace entera se tapan de un golpe, como siempre.
 */
export function planDeBorrado(analisis: AnalisisPdf): PlanBorrado {
  const clasificadas = zonasClasificadas(analisis);
  const enteras = clasificadas.filter(c => c.clase === 'tabla' || c.clase === 'extra' || c.clase === 'imagen').map(c => c.zona);
  const finas = clasificadas.filter(c => c.clase === 'campo' || c.clase === 'tablaTexto' || c.clase === 'celda').map(c => c.zona);
  const textos = analisis.pagina.items.map(i => ({ x: i.x, y: i.y, ancho: i.ancho, alto: i.alto }));
  return { enteras, finas, protegidas: textosProtegidos(textos, clasificadas.map(c => c.zona)) };
}

export function zonasABorrar(analisis: AnalisisPdf): Zona[] {
  return zonasClasificadas(analisis).map(c => c.zona);
}

/** Un punto tipográfico en milímetros. */
const PT_A_MM = 25.4 / 72;

/**
 * Estira cada zona hasta cubrir por completo los textos que sólo tapa a
 * medias.
 *
 * Sin esto se ven letras cortadas por la mitad: el rectángulo de la tabla
 * termina donde la heurística cree que acaba el cuerpo, y si justo ahí hay
 * una fila de desglose, queda la mitad superior borrada y la inferior
 * impresa. Es el defecto que más delata que la factura está «parcheada».
 */
function ajustarAlTexto(zonas: Zona[], analisis: AnalisisPdf, ajustar?: boolean[]): Zona[] {
  const segmentos = analisis.pagina.lineas.flatMap(l => l.segmentos);

  return zonas.map((zona, indiceZona) => {
    if (ajustar && !ajustar[indiceZona]) return zona;
    const { x } = zona;
    let { y } = zona;
    const derecha = zona.x + zona.ancho;
    let abajo = zona.y + zona.alto;

    for (const segmento of segmentos) {
      const segDerecha = segmento.x + segmento.ancho;
      const segAbajo = segmento.y + segmento.alto;
      const seCruzan = segmento.x < derecha && segDerecha > x && segmento.y < abajo && segAbajo > y;
      if (!seCruzan) continue;

      // Sólo se estira en vertical y hacia el propio texto: crecer en
      // horizontal se comería los bordes del diseño que hay al lado.
      const cubiertoEnHorizontal = segmento.x >= x - 0.5 && segDerecha <= derecha + 0.5;
      if (!cubiertoEnHorizontal) continue;

      y = Math.min(y, segmento.y);
      abajo = Math.max(abajo, segAbajo);
    }

    return { x, y, ancho: derecha - x, alto: abajo - y };
  });
}

export function compilar(sesion: SesionAnalisis): ResultadoCompilacion {
  const fondo = construirCalcoConPlan(sesion.pagina, planDeBorrado(sesion.analisis));
  return compilarPlantilla(sesion.analisis, { fondo, archivoOrigen: sesion.nombreArchivo, oficio: sesion.oficio });
}
