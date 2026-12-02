/**
 * DEL ANÁLISIS A UNA PLANTILLA DE PDFME
 *
 * Convierte lo detectado en el PDF subido en una plantilla que pdfme sabe
 * imprimir con los datos de cualquier factura.
 *
 * LA DECISIÓN IMPORTANTE: EL FONDO ES UN CALCO
 * --------------------------------------------
 * El diseño original (logotipo, franjas de color, marcos, rótulos, pie
 * legal) se conserva como una imagen de la página con los datos de muestra
 * borrados. No se intenta reconstruir cada línea y cada recuadro como
 * elementos vectoriales.
 *
 * Es lo que hace que funcione «venga la factura como venga»: da igual que el
 * PDF traiga un degradado, una marca de agua, un logotipo vectorial o una
 * tipografía que no tenemos; el resultado es idéntico al original porque es
 * el original. Reconstruir el diseño elemento a elemento sería más elegante,
 * pero cada PDF raro produciría una factura distinta de la que el cliente
 * espera, y una factura mal presentada es un problema real para quien la
 * manda.
 *
 * POR QUÉ EL FONDO VA COMO PÁGINA EN BLANCO Y NO COMO PDF BASE
 * -----------------------------------------------------------
 * pdfme sólo sabe crear páginas nuevas (una factura con muchas líneas ocupa
 * varias) cuando el `basePdf` es una página en blanco. Si se le pasa el PDF
 * subido como base, el documento queda clavado a las páginas que tuviera ese
 * PDF y las líneas que sobran se pierden. Por eso el calco viaja como imagen
 * dentro de `staticSchema`: al ser estático se repite en todas las páginas,
 * y la tabla puede crecer y saltar de página con el membrete puesto.
 *
 * NINGÚN CAMPO SE MUEVE: TODOS VAN ANCLADOS
 * -----------------------------------------
 * Consecuencia de que el fondo sea un calco: los recuadros del pie
 * («SUBTOTAL», «TOTAL €»), los marcos y los rótulos están *pintados* en la
 * imagen, en un sitio concreto, y no se mueven nunca. Si el importe que va
 * dentro de un recuadro se moviera, quedaría fuera de su recuadro. Así que
 * todos los campos viven en `staticSchema`, que pdfme pinta en coordenadas
 * fijas, y en la página sólo queda la tabla de líneas.
 *
 * Antes los campos de debajo de la tabla iban en la página y el repaginador
 * de pdfme los subía cuando la factura traía menos líneas que la muestra: una
 * factura de una línea imprimía los totales pegados a la tabla, a mitad de
 * hoja, y dejaba vacíos los recuadros del pie. Anclarlos no lo arregla «casi
 * siempre»: lo hace imposible.
 *
 * La tabla, entonces, tiene un hueco fijo —el mismo que ocupaba en el papel,
 * desde donde empieza hasta lo primero que haya debajo— y lo que no cabe pasa
 * a otra hoja, como en un talonario. Ese hueco es el `padding` del `basePdf`.
 */

import type { Schema, Template } from '@pdfme/common';
import { componerBloqueQr, invadenLaReserva } from '../verifactu/qrFactura';
import { COLUMNAS_LINEAS, esColumnaPersonalizada, TABLA_LINEAS } from './contrato';
import { columnasPorDefecto } from './deteccion';
import { recuentosReparados, repararColumnas } from './columnasCajas';
import { formatoVigente } from './rotuloTipo';
import type { FamiliaSans } from './fuentes';
import { estiloDeFilas, tablaConservada } from './tablaFiel';
import { limpiarPresentacion, presentar, type Presentacion } from './presentacion';
import { contenidoParaPdfme, marcadoresDesconocidos } from './textoConDatos';
import type {
  AnalisisPdf,
  FormaDibujo,
  AvisoAnalisis,
  CampoDetectado,
  DiagnosticoPlantilla,
  FuenteRejilla,
  RejillaDetectada,
  TablaDetectada,
} from './tipos';

/** Nombres con los que se registran las fuentes en el generador. */
export const FUENTES = {
  sans: 'sans',
  sansNegrita: 'sans-bold',
  sansCursiva: 'sans-italic',
  serif: 'serif',
  serifNegrita: 'serif-bold',
  serifCursiva: 'serif-italic',
} as const;

/** Un punto tipográfico en milímetros. */
const PT_A_MM = 25.4 / 72;

/** Margen inferior mínimo reservado al pie, en mm. */
const MARGEN_PIE_MINIMO = 12;

export interface ResultadoCompilacion {
  plantilla: Template;
  diagnostico: DiagnosticoPlantilla;
}

export interface OpcionesCompilacion {
  /** Calco de la página con los datos de muestra ya borrados. */
  fondo: string;
  archivoOrigen: string;
  /** Oficio con el que se montó, cuando la plantilla se hizo desde cero. */
  oficio?: string;
}

// ============================================================
// AYUDAS
// ============================================================

function nombreDeFuente(campo: { serif: boolean; negrita: boolean; cursiva: boolean }): string {
  if (campo.serif) {
    if (campo.negrita) return FUENTES.serifNegrita;
    if (campo.cursiva) return FUENTES.serifCursiva;
    return FUENTES.serif;
  }
  if (campo.negrita) return FUENTES.sansNegrita;
  if (campo.cursiva) return FUENTES.sansCursiva;
  return FUENTES.sans;
}

/** Arial y sus gemelas métricas: lo que dice el PDF cuando el impreso va en Arial/Helvetica. */
const RE_FUENTE_ARIAL = /(arial|helvetica|liberation\s?sans|arimo|nimbus\s?sans|swiss)/i;

/**
 * Qué tipografía de palo seco lleva un documento: la de siempre (Roboto) o
 * Liberation Sans, que mide igual que Arial/Helvetica.
 *
 * Casi todos los programas de gestión imprimen en Arial o Helvetica. Con una
 * letra más ancha cada texto ocupa más que en el original, y se nota donde
 * más duele: una descripción salta de renglón donde no saltaba y la tabla se
 * sale de su recuadro. Si la mayoría del texto de palo seco del PDF va en una
 * de esas dos, se usa la que tiene sus mismas medidas.
 *
 * Una factura hecha desde cero (sin PDF) no tiene textos que mirar y se queda
 * con Roboto, que es como se diseñó.
 */
export function familiaSansDeItems(items: { fuente: string; serif: boolean }[]): FamiliaSans {
  const sans = items.filter(i => !i.serif);
  if (sans.length === 0) return 'roboto';
  const arial = sans.filter(i => RE_FUENTE_ARIAL.test(i.fuente)).length;
  return arial / sans.length >= 0.6 ? 'arial' : 'roboto';
}

/** La familia de palo seco que pide una plantilla ya compilada. */
export function familiaSansDePlantilla(plantilla: Template): FamiliaSans {
  return (plantilla as unknown as { __familiaSans?: unknown }).__familiaSans === 'arial' ? 'arial' : 'roboto';
}

/** Nombre único y legible para cada campo dentro de la plantilla. */
function nombreDeCampo(campo: CampoDetectado, usados: Set<string>): string {
  const base = campo.clave ?? `texto_${campo.id}`;
  let nombre = base;
  let n = 2;
  while (usados.has(nombre)) nombre = `${base}_${n++}`;
  usados.add(nombre);
  return nombre;
}

/**
 * Un valor real puede ser más largo que el del PDF de muestra: «Bar Paco» en
 * la muestra y «Comercial Hermanos Rodríguez e Hijos S.L.» en la factura de
 * verdad. La caja se estira hasta lo que haya al lado para que quepa, en la
 * dirección que marque su alineación.
 */
function estirarCaja(
  campo: CampoDetectado,
  vecinos: { x: number; y: number; ancho: number; alto: number }[],
  anchoPagina: number,
): { x: number; ancho: number } {
  const HOLGURA = 2;
  const solapaEnVertical = (otro: { y: number; alto: number }) =>
    otro.y < campo.y + campo.alto - 0.4 && otro.y + otro.alto > campo.y + 0.4;

  const topeIzquierdo = vecinos
    .filter(v => solapaEnVertical(v) && v.x + v.ancho <= campo.x + 0.5)
    .reduce((max, v) => Math.max(max, v.x + v.ancho), 0);
  const topeDerecho = vecinos
    .filter(v => solapaEnVertical(v) && v.x >= campo.x + campo.ancho - 0.5)
    .reduce((min, v) => Math.min(min, v.x), anchoPagina);

  if (campo.alineacion === 'right') {
    const derechaFija = campo.x + campo.ancho;
    const x = Math.min(campo.x, topeIzquierdo + HOLGURA);
    return { x: Math.max(0, x), ancho: Math.max(campo.ancho, derechaFija - Math.max(0, x)) };
  }

  // CENTRADO: LA CAJA CRECE POR LOS DOS LADOS, NO POR UNO
  //
  // Un campo centrado se trataba como uno alineado a la izquierda: la caja
  // se estiraba sólo hacia la derecha y el texto se centraba dentro de la
  // caja YA ESTIRADA, que es otro sitio. Un dato puesto a 80 mm en una caja
  // de 50 acababa impreso a 143 mm —63 mm más a la derecha—, así que desde
  // el editor parecía que al centrarlo desaparecía.
  //
  // Lo que hay que mantener quieto es el CENTRO, que es lo que el usuario
  // ha colocado. Así que crece lo mismo por los dos lados: lo que quepa por
  // el lado más estrecho, porque si creciera más por uno el centro se
  // movería igual que antes.
  if (campo.alineacion === 'center') {
    const centro = campo.x + campo.ancho / 2;
    const holguraIzquierda = centro - (topeIzquierdo + HOLGURA);
    const holguraDerecha = Math.min(topeDerecho - HOLGURA, anchoPagina - 2) - centro;
    const medio = Math.max(campo.ancho / 2, Math.min(holguraIzquierda, holguraDerecha));
    const x = Math.max(0, centro - medio);
    return { x, ancho: Math.min(medio * 2, anchoPagina - x) };
  }

  const ancho = Math.max(campo.ancho, Math.min(topeDerecho - HOLGURA, anchoPagina - 4) - campo.x);
  return { x: campo.x, ancho: Math.max(campo.ancho, ancho) };
}

/**
 * Decide la alineación de cada campo. Los importes de una factura se alinean
 * a la derecha y comparten borde; cuando dos o más campos acaban en la misma
 * vertical es que están alineados a la derecha aunque su texto sea corto.
 *
 * NO TOCA LO QUE EL USUARIO HAYA ELEGIDO A MANO
 *
 * Esto adivinaba bien casi siempre y por eso el fallo tardó en verse: al
 * compilar —o sea, al previsualizar y al guardar— volvía a imponer su
 * criterio ENCIMA de lo que el usuario acabara de elegir en el editor, y
 * como mutaba los mismos objetos que hay en pantalla, lo que se guardaba
 * era la decisión del programa, no la de la persona. De ahí venía el
 * «guardo, vuelvo a entrar y siempre hay algo que no se guardó».
 *
 * Muta los campos que recibe: quien la llame debe pasarle copias si no
 * quiere que le cambien las suyas.
 */
export function decidirAlineaciones(campos: CampoDetectado[], anchoPagina: number): void {
  const porBordeDerecho = new Map<number, CampoDetectado[]>();
  for (const campo of campos) {
    if (campo.alineacionManual) continue;
    const borde = Math.round((campo.x + campo.ancho) * 2) / 2;
    const grupo = porBordeDerecho.get(borde) ?? [];
    grupo.push(campo);
    porBordeDerecho.set(borde, grupo);
  }

  for (const [, grupo] of porBordeDerecho) {
    if (grupo.length < 2) continue;
    // Varios campos con el mismo borde derecho y distinto borde izquierdo:
    // es una columna de importes, no una coincidencia.
    const izquierdas = new Set(grupo.map(c => Math.round(c.x)));
    if (izquierdas.size < 2) continue;
    for (const campo of grupo) {
      if (!campo.alineacionManual) campo.alineacion = 'right';
    }
  }

  // Un importe pegado al margen derecho está alineado a la derecha aunque
  // sea el único de su altura.
  for (const campo of campos) {
    if (campo.alineacionManual || campo.alineacion !== 'left') continue;
    const enElMargen = campo.x + campo.ancho > anchoPagina * 0.72;
    const esImporte = /€|\d,\d{2}$/.test(campo.valorOriginal.trim());
    if (enElMargen && esImporte) campo.alineacion = 'right';
  }
}

// ============================================================
// CAMPOS DE TEXTO
// ============================================================

/** ¿Este texto se parte en renglones o se encoge para caber en uno? */
export function esMultilinea(campo: CampoDetectado): boolean {
  if (campo.ajuste === 'varias') return true;
  if (campo.ajuste === 'reducir') return false;
  return campo.interlineado > 1.05 || /\n/.test(campo.valorOriginal) || campo.alto > campo.tamano * 0.6;
}

function esquemaDeTexto(campo: CampoDetectado, nombre: string, caja: { x: number; ancho: number }): Schema {
  const multilinea = esMultilinea(campo);
  const tamanoMm = campo.tamano * 0.3528;

  const esquema: Record<string, unknown> = {
    name: nombre,
    type: 'text',
    // Vacío a propósito: el valor llega al generar. Si aquí quedara el texto
    // del PDF de muestra, una factura sin ese dato saldría con el del PDF
    // original — el nombre del cliente de la muestra en la factura de otro.
    content: '',
    position: { x: redondear(caja.x), y: redondear(campo.y) },
    width: redondear(caja.ancho),
    height: redondear(Math.max(campo.alto, tamanoMm * 1.2)),
    fontName: nombreDeFuente(campo),
    fontSize: redondear(campo.tamano),
    fontColor: campo.color,
    backgroundColor: '',
    alignment: campo.alineacion,
    verticalAlignment: campo.alineacionVertical ?? 'top',
    lineHeight: redondear(Math.max(1, campo.interlineado)),
    characterSpacing: redondear(campo.interletraje ?? 0),
  };

  if (!multilinea) {
    // Un nombre largo se encoge hasta caber en vez de desbordarse sobre el
    // campo de al lado. Es la diferencia entre una factura correcta y una
    // con el nombre del cliente pisando el NIF.
    esquema.dynamicFontSize = {
      min: redondear(Math.max(5, campo.tamano * 0.62)),
      max: redondear(campo.tamano),
      fit: 'horizontal',
    };
  } else {
    esquema.overflow = 'expand';
  }

  return esquema as unknown as Schema;
}

/**
 * Logotipo o QR. Va anclado como todo lo demás, así que pdfme no lee su valor
 * de la entrada sino del propio `content`: es `generar.ts` quien lo incrusta
 * ahí justo antes de componer (ver `incrustarImagenes`).
 */
function esquemaDeImagen(campo: CampoDetectado, nombre: string): Schema {
  return {
    name: nombre,
    type: 'image',
    content: '',
    position: { x: redondear(campo.x), y: redondear(campo.y) },
    width: redondear(campo.ancho),
    height: redondear(campo.alto),
    readOnly: true,
  } as unknown as Schema;
}

/**
 * Rótulo escrito a mano en el editor: no se rellena con ningún dato, se
 * imprime tal cual. Es lo que permite añadir a la plantilla algo que el PDF
 * de muestra no traía —«Condiciones de entrega», un aviso, una nota— sin
 * tener que retocar el PDF original y volver a subirlo.
 *
 * El nombre lleva `__` delante porque no es una clave del contrato: así el
 * validador lo deja pasar y el generador no intenta rellenarlo.
 */
function esquemaDeRotulo(campo: CampoDetectado, indice: number): Schema {
  const tamanoMm = campo.tamano * 0.3528;
  return {
    name: `__rotulo_${indice}`,
    type: 'text',
    // Puede llevar datos dentro: «Página {pagina} de {paginas}».
    content: contenidoParaPdfme(campo.texto ?? ''),
    position: { x: redondear(campo.x), y: redondear(campo.y) },
    width: redondear(campo.ancho),
    height: redondear(Math.max(campo.alto, tamanoMm * 1.2)),
    fontName: nombreDeFuente(campo),
    fontSize: redondear(campo.tamano),
    fontColor: campo.color,
    backgroundColor: '',
    alignment: campo.alineacion,
    verticalAlignment: campo.alineacionVertical ?? 'top',
    lineHeight: redondear(Math.max(1, campo.interlineado)),
    characterSpacing: redondear(campo.interletraje ?? 0),
    readOnly: true,
  } as unknown as Schema;
}

/**
 * Una forma dibujada en el editor, como elemento fijo de pdfme.
 *
 * La línea se pinta como un rectángulo relleno del grueso pedido: así sale
 * exacta en horizontal y en vertical, sin depender de la rotación de pdfme,
 * y el grueso es el que dice el editor al milímetro.
 */
export function esquemaDeForma(forma: FormaDibujo, indice: number): Schema {
  const base = { name: `__forma_${indice}`, content: '', readOnly: true, rotate: 0, opacity: 1 };
  const grosor = Math.max(0.05, forma.grosor);
  if (forma.tipo === 'linea') {
    const horizontal = forma.ancho >= forma.alto;
    return {
      ...base,
      type: 'rectangle',
      position: horizontal
        ? { x: redondear(forma.x), y: redondear(forma.y + forma.alto / 2 - grosor / 2) }
        : { x: redondear(forma.x + forma.ancho / 2 - grosor / 2), y: redondear(forma.y) },
      width: redondear(horizontal ? forma.ancho : grosor),
      height: redondear(horizontal ? grosor : forma.alto),
      color: forma.color,
      borderWidth: 0,
      borderColor: '',
      radius: 0,
    } as unknown as Schema;
  }
  return {
    ...base,
    type: forma.tipo === 'elipse' ? 'ellipse' : 'rectangle',
    position: { x: redondear(forma.x), y: redondear(forma.y) },
    width: redondear(forma.ancho),
    height: redondear(forma.alto),
    color: forma.relleno || '',
    borderWidth: forma.grosor > 0 ? redondear(forma.grosor) : 0,
    borderColor: forma.grosor > 0 ? forma.color : '',
    ...(forma.tipo === 'rectangulo' ? { radius: redondear(Math.max(0, forma.radio)) } : {}),
  } as unknown as Schema;
}

/** Prefijo de las variables con el dato ya presentado. */
export const PREFIJO_PRESENTADO = '__p_';

export interface CampoPresentado {
  clave: string;
  presentacion: Presentacion;
}

/** Las presentaciones que viajan con una plantilla guardada. */
export function presentacionesDePlantilla(plantilla: Template): Record<string, CampoPresentado> {
  const guardadas = (plantilla as unknown as { __presentaciones?: unknown }).__presentaciones;
  if (!guardadas || typeof guardadas !== 'object') return {};
  const salida: Record<string, CampoPresentado> = {};
  for (const [variable, valor] of Object.entries(guardadas as Record<string, unknown>)) {
    const v = valor as Partial<CampoPresentado>;
    if (!variable.startsWith(PREFIJO_PRESENTADO) || typeof v?.clave !== 'string' || !v.presentacion) continue;
    salida[variable] = { clave: v.clave, presentacion: v.presentacion };
  }
  return salida;
}

function redondear(n: number): number {
  return Math.round(n * 100) / 100;
}

// ============================================================
// TABLA
// ============================================================

/**
 * El hueco de la tabla: cuánto puede crecer antes de pasar a otra hoja.
 *
 * Es el mismo que tenía en el papel. Empieza donde empezaba la tabla de la
 * muestra y acaba en lo primero que haya debajo —el recuadro de los totales,
 * la caja del pie, lo que sea—, porque eso está pintado en el calco y la
 * tabla no puede invadirlo. Se mira tanto lo que quedó impreso en el calco
 * (`pagina.lineas`) como los campos que se rellenan, que van encima de él.
 *
 * Con menos líneas que la muestra la tabla encoge y queda hueco en blanco
 * hasta los totales; con más, se llena el hueco y el resto pasa a la hoja
 * siguiente. Lo que nunca ocurre es que algo se desplace.
 */
function alturaHuecoTabla(analisis: AnalisisPdf, tabla: TablaDetectada): number {
  // Con el diseño conservado el hueco es exactamente el del marco pintado en
  // el calco: de la primera fila a la raya de abajo.
  if (tablaConservada(tabla) && tabla.marco) {
    return redondear(Math.max(tabla.marco.cuerpoYFin - tabla.marco.cuerpoY, 0.1));
  }
  const { pagina } = analisis;
  const finDeLaMuestra = tabla.y + tabla.altoTotal;
  const debajo = [
    ...pagina.lineas.map(l => l.y),
    ...analisis.campos.map(c => c.y),
  ].filter(y => y > finDeLaMuestra - 0.5);

  // Se para un poco ANTES de lo que haya debajo, no justo encima.
  //
  // De lo que hay debajo sólo sabemos dónde empieza su TEXTO: `pagina.lineas`
  // lleva letras, no las rayas del impreso. Y el marco que rodea a ese texto
  // —el cuadro del desglose de impuestos, el recuadro de los totales— está
  // dibujado un par de milímetros más arriba que la primera letra que
  // contiene. Sin este respiro, una factura con muchas líneas llenaba el
  // hueco hasta la última fila posible y la tabla acababa metida dentro del
  // recuadro impreso, pisándole el borde.
  const RESPIRO = 2;
  const tope = debajo.length > 0
    ? Math.min(...debajo) - RESPIRO
    : pagina.alto - MARGEN_PIE_MINIMO;
  const maximo = pagina.alto - MARGEN_PIE_MINIMO - tabla.y;
  // Aunque el diseño esté apretado, tiene que caber la cabecera y una línea:
  // una tabla de altura cero rompe el repaginador.
  const minimo = Math.min(tabla.altoCabecera + tabla.altoFila, maximo);
  return redondear(Math.max(Math.min(tope - tabla.y, maximo), minimo, 0.1));
}

function esquemaDeTabla(tabla: TablaDetectada, familia: 'sans' | 'serif', alturaReserva: number): Schema {
  const columnas = tabla.columnas;
  const anchoTotal = columnas.reduce((s, c) => s + c.ancho, 0) || tabla.ancho;
  const porcentajes = columnas.map(c => (c.ancho / anchoTotal) * 100);
  // Los redondeos no pueden dejar la tabla en 99,97%: el sobrante se le da a
  // la columna más ancha, que es donde menos se nota.
  const suma = porcentajes.reduce((a, b) => a + b, 0);
  const masAncha = porcentajes.indexOf(Math.max(...porcentajes));
  porcentajes[masAncha] += 100 - suma;

  // El formato que lee pdfme 6: UN MAPA POR PROPIEDAD, `{ alignment: { 2: 'right' } }`.
  // Antes se escribía `{ 2: { alignment: 'right' } }`, que pdfme no mira: las
  // columnas de importes salían todas pegadas a la izquierda.
  const stylesColumna: ColumnStylesPdfme = { alignment: {} };
  columnas.forEach((col, idx) => {
    stylesColumna.alignment[idx] = col.alineacion;
  });

  const fuenteBase = familia === 'serif' ? FUENTES.serif : FUENTES.sans;
  const fuenteCabecera = tabla.estilo.cabeceraNegrita
    ? (familia === 'serif' ? FUENTES.serifNegrita : FUENTES.sansNegrita)
    : fuenteBase;

  // CON EL DISEÑO CONSERVADO la tabla no pinta nada suyo: ni cabecera ni
  // bordes. La caja de la cabecera, el marco y las rayas entre columnas ya
  // están en el calco, y volver a dibujarlos los doblaría.
  const conservada = tablaConservada(tabla);

  const bordeCelda = {
    top: 0,
    right: 0,
    bottom: conservada ? 0 : tabla.estilo.bordeFilas,
    left: 0,
  };

  // El ritmo de las filas, si se midió sobre el papel: interlineado y relleno
  // vertical que dan el mismo alto de fila que el impreso.
  const ritmo = tabla.filas ? estiloDeFilas(tabla.filas, tabla.estilo.tamanoCuerpo) : null;
  const rellenoCuerpo = ritmo
    ? { top: ritmo.arriba, right: tabla.estilo.relleno[1], bottom: ritmo.abajo, left: tabla.estilo.relleno[3] }
    : rellenoComoCaja(tabla.estilo.relleno);

  const presentaciones = columnas.map(c => limpiarPresentacion(c.presentacion) ?? null);

  // Con el diseño conservado, el relleno de cada columna es el que mide el
  // impreso: sangrado por el lado al que se alinea, nada por el otro. Un
  // relleno general obliga a quedarse con el menor, que es el que deja caber
  // el código más largo, y el resto del texto sale corrido. (Lo lee pdfme
  // gracias a `scripts/parchear-pdfme-tabla.mjs`; sin el parche se ignora y
  // vale el relleno general de arriba.)
  if (conservada && columnas.some(c => c.relleno !== undefined)) {
    stylesColumna.padding = {};
    const topBase = rellenoCuerpo.top;
    const sumaVertical = rellenoCuerpo.top + rellenoCuerpo.bottom;
    columnas.forEach((col, idx) => {
      const r = col.relleno;
      // Sin medir: el relleno general de la tabla.
      const arriba = Math.max(0, topBase + (r?.desvioY ?? 0));
      stylesColumna.padding![idx] = {
        top: redondear(arriba),
        // El alto de la fila no cambia: lo que sube el texto lo pierde por debajo.
        bottom: redondear(Math.max(0, sumaVertical - arriba)),
        right: r ? r.derecha : tabla.estilo.relleno[1],
        left: r ? r.izquierda : tabla.estilo.relleno[3],
      };
    });
  }

  return {
    name: TABLA_LINEAS,
    type: 'table',
    // Con el diseño conservado las filas arrancan en la primera línea del marco.
    position: { x: redondear(tabla.x), y: redondear(conservada && tabla.marco ? tabla.marco.cuerpoY : tabla.y) },
    width: redondear(tabla.ancho),
    // La altura es de reserva, no la real: la ocupa cada factura según sus
    // líneas. Es la real de la tabla de muestra (ver `alturaReservaTabla`),
    // de modo que una factura con las mismas líneas queda idéntica al diseño.
    // Los campos que van debajo no la siguen: quedan fijos en su posición de
    // diseño, y sólo una tabla más larga que la de la muestra los empuja.
    height: alturaReserva,
    content: '[]',
    showHead: conservada ? false : tabla.estilo.mostrarCabecera !== false,
    // La cabecera se repite en cada página nueva: una factura de tres hojas
    // sin títulos de columna en la segunda no hay quien la lea. (Con el
    // diseño conservado la cabecera está en el calco, que se repite sola.)
    repeatHead: !conservada,
    head: columnas.map(c => c.cabecera || ''),
    headWidthPercentages: porcentajes.map(p => redondear(p)),
    tableStyles: { borderColor: tabla.estilo.bordeColor, borderWidth: conservada ? 0 : tabla.estilo.bordeAncho },
    headStyles: {
      fontName: fuenteCabecera,
      alignment: 'left',
      verticalAlignment: 'middle',
      fontSize: redondear(tabla.estilo.tamanoCabecera),
      lineHeight: 1,
      characterSpacing: 0,
      fontColor: tabla.estilo.cabeceraTexto,
      backgroundColor: (!tabla.estilo.cabeceraFondo || tabla.estilo.cabeceraFondo === 'transparent' || tabla.estilo.cabeceraFondo === '#ffffff') ? '' : tabla.estilo.cabeceraFondo,
      borderColor: tabla.estilo.bordeColor,
      borderWidth: { ...bordeCelda },
      padding: rellenoComoCaja(tabla.estilo.relleno),
    },
    bodyStyles: {
      fontName: fuenteBase,
      alignment: 'left',
      verticalAlignment: 'top',
      fontSize: redondear(tabla.estilo.tamanoCuerpo),
      lineHeight: ritmo ? ritmo.lineHeight : 1.15,
      characterSpacing: 0,
      fontColor: tabla.estilo.cuerpoTexto,
      backgroundColor: (!tabla.estilo.cuerpoFondo || tabla.estilo.cuerpoFondo === 'transparent' || tabla.estilo.cuerpoFondo === '#ffffff') ? '' : tabla.estilo.cuerpoFondo,
      borderColor: tabla.estilo.bordeColor,
      borderWidth: { ...bordeCelda },
      padding: rellenoCuerpo,
      alternateBackgroundColor: (tabla.estilo.filaAlterna && tabla.estilo.filaAlterna !== 'transparent') ? tabla.estilo.filaAlterna : '',
    },
    columnStyles: stylesColumna,
    // Extensión propia: qué dato de la factura va en cada columna. pdfme
    // ignora lo que no conoce, y el generador lo usa para ordenar las celdas.
    __columnas: columnas.map(c => c.clave),
    // Y cómo se presenta cada una (sin «€», con tantos decimales…). Sólo si
    // alguna lleva formato propio.
    ...(presentaciones.some(p => p !== null) ? { __presentacionesColumnas: presentaciones } : {}),
  } as unknown as Schema;
}

function rellenoComoCaja(relleno: [number, number, number, number]) {
  return { top: relleno[0], right: relleno[1], bottom: relleno[2], left: relleno[3] };
}

/** Lo que pdfme 6 lee en `columnStyles`: un mapa por propiedad y columna. */
export interface ColumnStylesPdfme {
  alignment: Record<number, string>;
  /** Relleno propio de cada columna (lo lee pdfme con `parchear-pdfme-tabla.mjs`). */
  padding?: Record<number, { top: number; right: number; bottom: number; left: number }>;
}

const ALINEACIONES_VALIDAS = new Set(['left', 'center', 'right']);

type RellenoColumna = NonNullable<ColumnStylesPdfme['padding']>[number];

/**
 * El relleno propio de cada una de las `numCols` columnas, o `undefined` si la
 * plantilla no lo trae. Sólo pasan las entradas de columnas que existen y con
 * cuatro medidas finitas y no negativas: un valor roto no puede llegar a
 * pdfme, que lo usaría tal cual para colocar el texto.
 */
export function rellenosDeColumnas(columnStyles: unknown, numCols: number): ColumnStylesPdfme['padding'] | undefined {
  const entrada = (columnStyles && typeof columnStyles === 'object' ? columnStyles : {}) as Record<string, unknown>;
  const mapa = entrada.padding;
  if (!mapa || typeof mapa !== 'object' || Array.isArray(mapa)) return undefined;
  const limpio: Record<number, RellenoColumna> = {};
  for (const [clave, valor] of Object.entries(mapa as Record<string, unknown>)) {
    const indice = Number(clave);
    if (!Number.isInteger(indice) || indice < 0 || indice >= numCols) continue;
    const caja = valor as Partial<Record<'top' | 'right' | 'bottom' | 'left', unknown>> | null;
    if (!caja || typeof caja !== 'object') continue;
    const lados = [caja.top, caja.right, caja.bottom, caja.left];
    if (!lados.every(n => typeof n === 'number' && Number.isFinite(n) && n >= 0)) continue;
    limpio[indice] = { top: caja.top as number, right: caja.right as number, bottom: caja.bottom as number, left: caja.left as number };
  }
  return Object.keys(limpio).length > 0 ? limpio : undefined;
}

/**
 * La alineación de cada una de las `numCols` columnas, venga `columnStyles`
 * como venga:
 *   - `{ alignment: { 2: 'right' } }`  (pdfme 6, el que se escribe ahora)
 *   - `{ alignment: ['left', 'right'] }`
 *   - `{ 2: { alignment: 'right' } }`  (el de las plantillas guardadas antes)
 * Lo que falte o no sea una alineación conocida queda a la izquierda.
 */
export function alineacionesDeColumnas(columnStyles: unknown, numCols: number): Record<number, string> {
  const entrada = (columnStyles && typeof columnStyles === 'object' ? columnStyles : {}) as Record<string, unknown>;
  const porPropiedad = entrada.alignment;
  const salida: Record<number, string> = {};
  for (let i = 0; i < numCols; i++) {
    let valor: unknown;
    if (Array.isArray(porPropiedad)) valor = porPropiedad[i];
    else if (porPropiedad && typeof porPropiedad === 'object') valor = (porPropiedad as Record<string, unknown>)[i];
    if (valor === undefined) valor = (entrada[i] as { alignment?: unknown } | undefined)?.alignment;
    salida[i] = typeof valor === 'string' && ALINEACIONES_VALIDAS.has(valor) ? valor : 'left';
  }
  return salida;
}

/** Tabla de reserva cuando el PDF no traía ninguna reconocible. */
export function tablaPorDefecto(anchoPagina: number, altoPagina: number): TablaDetectada {
  const margen = 15;
  const ancho = anchoPagina - margen * 2;
  return {
    x: margen,
    ancho,
    y: altoPagina * 0.42,
    altoCabecera: 7,
    altoFila: 6,
    altoTotal: 7 + 6 * 6,
    columnas: columnasPorDefecto(margen, ancho),
    estilo: {
      cabeceraFondo: 'transparent',
      cabeceraTexto: '#0f172a',
      cabeceraNegrita: true,
      mostrarCabecera: true,
      cuerpoTexto: '#1f2937',
      bordeColor: '#d5dbe3',
      bordeAncho: 0,
      bordeFilas: 0.1,
      tamanoCabecera: 9,
      tamanoCuerpo: 9,
      relleno: [1.4, 1.6, 1.4, 1.6],
      filaAlterna: '',
    },
    filasOriginales: 0,
  };
}

// ============================================================
// EL QR TRIBUTARIO
// ============================================================

/**
 * Lo que hay que decirle al usuario sobre el QR de esta plantilla.
 *
 * Ya no hace falta avisar de que «la factura saldrá sin QR»: no puede salir
 * sin él. El estampado lo pone siempre, y cuando la plantilla no reserva
 * hueco lo coloca donde manda la especificación —arriba, centrado en vertical
 * o a la izquierda en apaisado—. Eso es lo bueno de que no dependa de cada
 * diseño; y es también lo que hay que avisar, porque sobre un membrete
 * calcado ese sitio puede estar ocupado.
 */
function avisosDelQr(
  campos: CampoDetectado[],
  analisis: AnalisisPdf,
  tabla: TablaDetectada,
): AvisoAnalisis[] {
  const { pagina } = analisis;
  const hoja = { ancho: pagina.ancho, alto: pagina.alto };
  const hueco = campos.find(c => c.clave === 'verifactu_qr');

  const bloque = componerBloqueQr({
    hoja,
    tamanoMm: hueco ? Math.max(hueco.ancho, hueco.alto) : undefined,
    ancla: hueco ? { x: hueco.x, y: hueco.y } : undefined,
  });

  const avisos: AvisoAnalisis[] = [];

  if (!hueco) {
    avisos.push({
      nivel: 'aviso',
      texto: 'Esta plantilla no reserva sitio para el QR tributario, así que se estampará donde manda la AEAT: '
        + `arriba, ${bloque.lado} × ${bloque.lado} mm. Si ahí tienes el membrete, dibuja un recuadro donde `
        + 'prefieras que vaya y elige «QR de cotejo» en el panel de la derecha.',
    });
  }

  // Lo que caiga dentro de la zona de reserva quedará tapado por el blanco
  // del código. En el PDF no rompe nada —el QR sale legible igual—, pero el
  // elemento invadido desaparece, y eso hay que decirlo aquí, que es donde
  // todavía se puede mover.
  const estorban = invadenLaReserva(bloque, [
    ...campos.filter(c => c.clave !== 'verifactu_qr' && c.clave !== 'verifactu_leyenda'),
    ...analisis.rejillas,
    { x: tabla.x, y: tabla.y, ancho: tabla.ancho, alto: tabla.altoTotal },
  ]);
  if (estorban.length > 0) {
    avisos.push({
      nivel: 'aviso',
      texto: `Hay ${estorban.length === 1 ? 'un elemento' : `${estorban.length} elementos`} dentro de la zona de reserva del `
        + 'QR tributario. El código se imprime encima y con su espacio en blanco alrededor, así que se leerá bien, '
        + 'pero lo que haya debajo quedará tapado. Muévelo o mueve el QR.',
    });
  }

  return avisos;
}

// ============================================================
// COMPILACIÓN
// ============================================================

export function compilarPlantilla(
  analisis: AnalisisPdf,
  opciones: OpcionesCompilacion,
): ResultadoCompilacion {
  const { pagina } = analisis;
  const tabla = analisis.tabla ?? tablaPorDefecto(pagina.ancho, pagina.alto);

  // Un campo marcado como fijo no genera nada: su texto sigue impreso en el
  // calco, que es exactamente como estaba en el PDF original. Y uno sin
  // clave asignada tampoco, porque no sabríamos con qué rellenarlo.
  //
  // COPIAS, NO LOS ORIGINALES
  //
  // `decidirAlineaciones` muta lo que recibe, y compilar se llama al
  // previsualizar y al guardar. Pasándole los objetos vivos del editor, el
  // programa reescribía la alineación que el usuario acababa de elegir y
  // ESO era lo que acababa guardado. Compilar es una lectura del diseño:
  // no puede cambiarlo.
  const campos = analisis.campos.filter(c => !c.fijo && c.clave).map(c => ({ ...c }));
  // Salvo los rótulos escritos a mano: ésos no están en el calco (nadie los
  // imprimió nunca) y hay que pintarlos.
  const rotulos = analisis.campos.filter(c => c.fijo && (c.texto ?? '').trim() !== '');
  decidirAlineaciones(campos, pagina.ancho);

  // Vecinos con los que puede chocar una caja al estirarse: los demás campos
  // y los textos fijos que se quedan impresos en el calco.
  const textosDelCalco = pagina.lineas
    .filter(l => !campos.some(c => solapan(c, l)))
    .map(l => ({ x: l.x, y: l.y, ancho: l.ancho, alto: l.alto }));

  // Dónde arranca el hueco de la tabla: su cabecera, o la primera fila si la
  // cabecera y el marco se conservan en el calco.
  const limiteTabla = tablaConservada(tabla) && tabla.marco ? tabla.marco.cuerpoY : tabla.y;
  const alturaHueco = alturaHuecoTabla(analisis, tabla);

  const estaticos: Schema[] = [];
  const presentaciones: Record<string, CampoPresentado> = {};
  const confianza: Record<string, number> = {};
  const usados = new Set<string>([TABLA_LINEAS]);

  for (const campo of campos) {
    const nombre = nombreDeCampo(campo, usados);
    confianza[nombre] = campo.confianza;

    const vecinos = [
      ...textosDelCalco,
      ...campos.filter(c => c !== campo).map(c => ({ x: c.x, y: c.y, ancho: c.ancho, alto: c.alto })),
    ];
    const caja = campo.tipo === 'imagen'
      ? { x: campo.x, ancho: campo.ancho }
      : estirarCaja(campo, vecinos, pagina.ancho);

    // Todos anclados, sin excepción: el calco está pintado en coordenadas
    // fijas y un campo desplazado se sale de su recuadro.
    const presentacion = campo.tipo === 'imagen' ? undefined : limpiarPresentacion(campo.presentacion);
    const variable = presentacion ? `${PREFIJO_PRESENTADO}${nombre}` : undefined;
    if (presentacion && variable && campo.clave) presentaciones[variable] = { clave: campo.clave, presentacion };
    estaticos.push(campo.tipo === 'imagen'
      ? esquemaDeImagen(campo, nombre)
      : convertirEnEstatico(esquemaDeTexto(campo, nombre, caja), campo, nombre, variable));
  }

  // Los rótulos escritos a mano son estáticos por definición: no dependen de
  // la factura, así que se repiten en todas las páginas igual que el calco.
  rotulos.forEach((rotulo, indice) => estaticos.push(esquemaDeRotulo(rotulo, indice)));

  const fondo: Schema = {
    name: '__calco',
    type: 'image',
    content: opciones.fondo,
    position: { x: 0, y: 0 },
    width: redondear(pagina.ancho),
    height: redondear(pagina.alto),
    readOnly: true,
  } as unknown as Schema;

  const plantilla: Template = {
    basePdf: {
      width: redondear(pagina.ancho),
      height: redondear(pagina.alto),
      // El margen delimita el hueco de la tabla, y sólo eso: es la zona de la
      // hoja donde pdfme puede repartir líneas. Arriba, donde empieza la
      // tabla en el diseño (y donde vuelve a empezar en la hoja siguiente,
      // debajo del membrete); abajo, lo que queda por debajo del hueco.
      padding: [
        redondear(limiteTabla),
        0,
        redondear(Math.max(pagina.alto - limiteTabla - alturaHueco, 0)),
        0,
      ],
      // Las formas van justo encima del calco y debajo de los textos: un
      // recuadro de color de fondo no puede tapar el dato que enmarca.
      staticSchema: [fondo, ...(analisis.formas ?? []).map(esquemaDeForma), ...estaticos],
    },
    // En la página, sólo la tabla. Todo lo demás está anclado.
    schemas: [[esquemaDeTabla(tabla, analisis.familia, alturaHueco)]],
    // Las rejillas viajan con la plantilla y se expanden al imprimir, cuando
    // ya se sabe cuántos tipos impositivos trae la factura. El `Template` de
    // pdfme es `.passthrough()`, así que esto sobrevive al guardado y a la
    // carga sin que haya que migrar la tabla ni inventar otra columna.
    __rejillas: analisis.rejillas,
    // Cómo se presenta cada campo con formato propio. Se resuelve al
    // imprimir (`construirEntrada`), con el dato de cada factura.
    __presentaciones: presentaciones,
    // La tipografía de palo seco, sólo cuando no es la de siempre: las
    // plantillas en Roboto no llevan marca y siguen igual.
    ...(familiaSansDeItems(pagina.items) === 'arial' ? { __familiaSans: 'arial' } : {}),
  } as Template;

  const avisos = [...analisis.avisos, ...avisosDelQr(campos, analisis, tabla)];
  for (const rotulo of rotulos) {
    const malos = marcadoresDesconocidos(rotulo.texto ?? '');
    if (malos.length) {
      avisos.push({
        nivel: 'aviso',
        texto: `El rótulo «${(rotulo.texto ?? '').slice(0, 40)}» lleva ${malos.map(m => `{${m}}`).join(', ')}, que no es ningún dato: se imprimirá sin eso.`,
      });
    }
  }

  return {
    plantilla,
    diagnostico: {
      avisos,
      confianza,
      archivoOrigen: opciones.archivoOrigen,
      oficio: opciones.oficio,
    },
  };
}

/**
 * Los campos de cabecera y pie viven en `staticSchema`, que pdfme pinta en
 * todas las páginas. Ahí el valor no llega por la entrada sino por un
 * marcador `{clave}` dentro del propio contenido, así que el campo se
 * convierte a esa forma.
 */
function convertirEnEstatico(esquema: Schema, campo: CampoDetectado, nombre: string, variable?: string): Schema {
  if (!campo.clave) return { ...esquema, readOnly: true } as Schema;
  // Con presentación propia el campo no lee la clave a secas sino su
  // versión ya presentada, que se calcula al imprimir.
  const marcador = `{${variable ?? campo.clave}}`;
  const formato = formatoVigente(campo);
  return {
    ...esquema,
    // Con formato, lo que acompañaba al dato en el PDF se imprime con él:
    // «{doc_tipo} VENTA» sale «ALBARÁN VENTA» en un albarán.
    content: formato ? formato.split(`{${campo.clave}}`).join(marcador) : marcador,
    readOnly: true,
    // El nombre sigue siendo único para que el revisor pueda localizarlo.
    name: nombre,
  } as Schema;
}

function solapan(a: { x: number; y: number; ancho: number; alto: number }, b: { x: number; y: number; ancho: number; alto: number }): boolean {
  return a.x < b.x + b.ancho && a.x + a.ancho > b.x && a.y < b.y + b.alto && a.y + a.alto > b.y;
}

/** El calco de una plantilla ya compilada, para enseñarlo como miniatura. */
export function calcoDePlantilla(plantilla: Template): string | null {
  const base = plantilla.basePdf;
  if (!base || typeof base !== 'object' || !('staticSchema' in base)) return null;
  const calco = (base.staticSchema ?? []).find(e => e.name === '__calco');
  return calco?.content ?? null;
}

/**
 * Cómo se presenta cada columna de la tabla de líneas (sin «€», con tantos
 * decimales…), en el orden de las columnas. `null` = tal cual llega.
 */
export function presentacionesDeColumnas(plantilla: Template): (Presentacion | null)[] {
  for (const pagina of plantilla.schemas ?? []) {
    for (const esquema of pagina) {
      if (esquema.name !== TABLA_LINEAS) continue;
      const guardadas = (esquema as unknown as { __presentacionesColumnas?: unknown }).__presentacionesColumnas;
      if (Array.isArray(guardadas)) return guardadas.map(p => (p && typeof p === 'object' ? p as Presentacion : null));
    }
  }
  return [];
}

/** Columnas de la tabla de una plantilla ya compilada. */
export function columnasDePlantilla(plantilla: Template): (string | null)[] {
  for (const pagina of plantilla.schemas) {
    for (const esquema of pagina) {
      if (esquema.name === TABLA_LINEAS) {
        const columnas = (esquema as unknown as { __columnas?: (string | null)[] }).__columnas;
        if (Array.isArray(columnas)) return columnas;
      }
    }
  }
  return COLUMNAS_LINEAS.slice(0, 5).map(c => c.clave);
}

/**
 * Columnas personalizadas (`custom_col_N`) que usa la tabla de líneas de una
 * plantilla compilada, con su cabecera. Es lo que se pide por línea al crear
 * una factura.
 */
export function columnasPersonalizadasDePlantilla(plantilla: Template): { clave: string; cabecera: string }[] {
  for (const pagina of plantilla.schemas) {
    for (const esquema of pagina) {
      if (esquema.name !== TABLA_LINEAS) continue;
      const mesa = esquema as unknown as { __columnas?: (string | null)[]; head?: string[] };
      if (!Array.isArray(mesa.__columnas)) return [];
      // Con las columnas ya reparadas: CAJ. y U/C no se piden como casillas
      // propias, son las cajas y la U/C de la línea.
      const { claves, cabeceras } = repararColumnas(mesa.__columnas, mesa.head ?? []);
      return claves
        .map((clave, i) => ({ clave, cabecera: cabeceras[i] ?? '' }))
        .filter((c): c is { clave: string; cabecera: string } =>
          c.clave !== null && esColumnaPersonalizada(c.clave));
    }
  }
  return [];
}

/** Claves `custom_N` (manuales) que la plantilla usa, únicas y ordenadas. */
export function clavesManualesUsadasPorPlantilla(plantilla: Template): string[] {
  const nombres = new Set<string>();
  const recorrer = (esquema: Schema[]) => {
    for (const campo of esquema ?? []) {
      const m = campo.name?.match(/^custom_([1-5])(_\d+)?$/);
      if (m) nombres.add(m[1]);
    }
  };
  for (const pagina of plantilla.schemas ?? []) recorrer(pagina);
  const base = plantilla.basePdf;
  if (base && typeof base === 'object' && 'staticSchema' in base) recorrer(base.staticSchema ?? []);
  return [...nombres].map(n => `custom_${n}`).sort();
}

/**
 * Ancla los campos de las plantillas guardadas antes de que todos los campos
 * fueran anclados.
 *
 * En aquéllas, lo que caía por debajo de la tabla vivía en la página, y el
 * repaginador de pdfme lo subía cuando la factura traía menos líneas que la
 * muestra: una factura de una línea sacaba los totales pegados a la tabla, a
 * media hoja, y dejaba en blanco los recuadros del pie donde tenían que ir.
 *
 * Se arregla aquí, al leer la plantilla, y no obligando a rehacerla: quien ya
 * tiene su diseño montado no debería tener que volver a subir el PDF porque
 * hayamos cambiado de idea sobre cómo maquetar.
 */
function anclarCamposDePagina(plantilla: Template): void {
  const base = plantilla.basePdf as { staticSchema?: Schema[]; height?: number; padding?: number[] } | undefined;
  if (!base || typeof base !== 'object' || !('staticSchema' in base)) return;

  const estaticos = base.staticSchema ?? [];
  let movidos = 0;

  for (const pagina of plantilla.schemas ?? []) {
    const tablas = pagina.filter(e => e.type === 'table');
    for (const esquema of pagina) {
      if (esquema.type === 'table') continue;
      const campo = esquema as unknown as Record<string, unknown>;
      // En `staticSchema` el valor no llega por la entrada sino por un
      // marcador dentro del contenido. Las imágenes son la excepción: las
      // rellena `incrustarImagenes` al generar.
      if (campo.type === 'text' && typeof campo.name === 'string' && !campo.readOnly) {
        campo.content = `{${campo.name}}`;
      }
      campo.readOnly = true;
      estaticos.push(esquema);
      movidos++;
    }
    pagina.length = 0;
    pagina.push(...tablas);
  }

  base.staticSchema = estaticos;
  if (movidos === 0) return;

  // El hueco de la tabla lo marcaba el pie; ahora lo marca lo primero que
  // haya debajo de ella, que es hasta donde puede crecer sin pisar nada.
  const tabla = (plantilla.schemas ?? [])[0]?.find(e => e.type === 'table');
  const altoPagina = typeof base.height === 'number' ? base.height : 297;
  if (!tabla || !Array.isArray(base.padding)) return;

  const finDeLaMuestra = tabla.position.y + (tabla.height ?? 0);
  const debajo = estaticos
    .filter(e => e.name !== '__calco' && e.position?.y > finDeLaMuestra - 0.5)
    .map(e => e.position.y);
  if (debajo.length === 0) return;

  // El mismo respiro que al compilar: la tabla no debe llegar a tocar lo
  // primero que haya debajo, porque el marco que lo rodea está dibujado más
  // arriba que su texto.
  const margenInferior = altoPagina - Math.min(...debajo) + 2;
  base.padding[2] = Math.round(Math.max(margenInferior, MARGEN_PIE_MINIMO) * 100) / 100;
}

/**
 * La casilla «Total de CAJ.» de un impreso de mayorista sumaba la columna
 * propia de CAJ. Ahora que esa columna lleva las cajas de verdad (ver
 * columnasCajas.ts), la casilla pasa a ser el total de cajas: se le cambia
 * el nombre `total_col_N` por `total_bultos` (con sufijo si ya hay otro),
 * y con él el marcador `{…}` de su contenido y su formato guardado.
 */
function reconectarRecuentos(plantilla: Template, esquemas: Record<string, unknown>[]): void {
  const tabla = esquemas.find(e => e?.name === TABLA_LINEAS && Array.isArray(e.__columnas));
  if (!tabla) return;
  const claves = tabla.__columnas as (string | null)[];
  const cabeceras = Array.isArray(tabla.head) ? (tabla.head as unknown[]).map(h => (h != null ? String(h) : '')) : [];
  const cambios = recuentosReparados(claves, repararColumnas(claves, cabeceras).claves);
  if (cambios.size === 0) return;

  const usados = new Set(esquemas.map(e => e?.name).filter((n): n is string => typeof n === 'string'));
  for (const esq of esquemas) {
    const nombre = typeof esq?.name === 'string' ? esq.name : '';
    const m = nombre.match(/^(total_col_\d+)(?:_\d+)?$/);
    const destino = m ? cambios.get(m[1]) : undefined;
    if (!destino) continue;
    let nuevo = destino;
    for (let n = 2; usados.has(nuevo); n++) nuevo = `${destino}_${n}`;
    usados.add(nuevo);
    esq.name = nuevo;
    if (typeof esq.content === 'string') esq.content = esq.content.split(`{${nombre}}`).join(`{${nuevo}}`);
  }

  const presentaciones = (plantilla as unknown as { __presentaciones?: Record<string, { clave?: string }> }).__presentaciones;
  if (presentaciones && typeof presentaciones === 'object') {
    for (const p of Object.values(presentaciones)) {
      const destino = p?.clave ? cambios.get(p.clave) : undefined;
      if (destino) p.clave = destino;
    }
  }
}

/**
 * Normaliza y sanea cualquier objeto Template (incluso los guardados previamente en BD)
 * para asegurar compatibilidad total con pdfme y evitar errores al componer el PDF.
 */
export function normalizarPlantilla(plantilla: Template): Template {
  if (!plantilla || typeof plantilla !== 'object') return plantilla;
  const copia: Template = JSON.parse(JSON.stringify(plantilla));
  anclarCamposDePagina(copia);
  const paginas = copia.schemas || [];
  const baseStatic = (copia.basePdf && typeof copia.basePdf === 'object' && 'staticSchema' in copia.basePdf)
    ? ((copia.basePdf as { staticSchema?: Schema[] }).staticSchema || [])
    : [];

  const normalizarFont = (nombre?: string, negrita = false) => {
    if (!nombre || nombre === 'Helvetica' || nombre === 'Arial' || nombre === 'sans') {
      return negrita ? 'sans-bold' : 'sans';
    }
    if (nombre === 'Helvetica-Bold' || nombre === 'sans-bold') return 'sans-bold';
    if (nombre === 'Times-Roman' || nombre === 'serif') return negrita ? 'serif-bold' : 'serif';
    return nombre;
  };

  const normalizarCajaDimension = (caja?: Partial<{ top: number; right: number; bottom: number; left: number }>) => ({
    top: typeof caja?.top === 'number' ? caja.top : 0,
    right: typeof caja?.right === 'number' ? caja.right : 0,
    bottom: typeof caja?.bottom === 'number' ? caja.bottom : 0,
    left: typeof caja?.left === 'number' ? caja.left : 0,
  });

  // Contexto para acotar la altura de reserva de la tabla (ver
  // `alturaReservaTabla`): lo que cabe en la página y hasta dónde queda el
  // campo que viene justo debajo. Sólo se miran los esquemas de la primera
  // página, que es donde vive el diseño.
  const baseInfo = (copia.basePdf ?? {}) as { height?: number; padding?: number[] };
  const altoPagina = typeof baseInfo.height === 'number' && baseInfo.height > 0 ? baseInfo.height : 297;
  const padding = Array.isArray(baseInfo.padding) ? baseInfo.padding : [0, 0, 0, 0];
  const paddingTop = typeof padding[0] === 'number' ? padding[0] : 0;
  const paddingBottom = typeof padding[2] === 'number' ? padding[2] : 0;
  const altoContenido = Math.max(altoPagina - paddingTop - paddingBottom, 0.1);
  const primeraPagina = Array.isArray(paginas[0]) ? paginas[0] as unknown[] : [];

  reconectarRecuentos(copia, [...paginas.flat(), ...baseStatic] as unknown as Record<string, unknown>[]);

  for (const esq of [...paginas.flat(), ...baseStatic] as unknown as Record<string, unknown>[]) {
    if (!esq || typeof esq !== 'object') continue;

    if (esq.type === 'table') {
      let headArray = Array.isArray(esq.head) ? (esq.head as unknown[]).map(h => (h != null ? String(h) : '')) : ['Item', 'Total'];
      // CAJ. y U/C conectadas a sus datos y la «RECIO» de vuelta a «PRECIO»
      // en las plantillas ya guardadas (ver columnasCajas.ts).
      if (esq.name === TABLA_LINEAS && Array.isArray(esq.__columnas)) {
        const r = repararColumnas(esq.__columnas as (string | null)[], headArray);
        esq.__columnas = r.claves;
        headArray = r.cabeceras;
      }
      esq.head = headArray;
      const numCols = Math.max(1, headArray.length);

      // 1. La alineación de cada columna, en el formato que lee pdfme 6
      //    (`{ alignment: { 2: 'right' } }`). Se aceptan los tres que ha
      //    habido: el bueno, el de array, y el viejo `{ 2: { alignment } }`
      //    con el que se guardaron las plantillas anteriores. Ese último
      //    pdfme no lo mira, así que sus columnas salían todas a la izquierda;
      //    al leerlo aquí quedan corregidas sin que nadie rehaga nada.
      //    Y el relleno propio de cada columna, si lo trae (ver `rellenosDeColumnas`).
      const rellenos = rellenosDeColumnas(esq.columnStyles, numCols);
      esq.columnStyles = {
        alignment: alineacionesDeColumnas(esq.columnStyles, numCols),
        ...(rellenos ? { padding: rellenos } : {}),
      };

      // 2. Garantizar headWidthPercentages
      if (!Array.isArray(esq.headWidthPercentages) || (esq.headWidthPercentages as number[]).length !== numCols) {
        const pct = Math.round((100 / numCols) * 100) / 100;
        esq.headWidthPercentages = Array.from({ length: numCols }, () => pct);
      }

      // 3. Saneamiento de tableStyles, headStyles y bodyStyles
      const tableStyles = (esq.tableStyles as Record<string, unknown>) ?? {};
      tableStyles.borderWidth = typeof tableStyles.borderWidth === 'number' ? tableStyles.borderWidth : 0;
      tableStyles.borderColor = typeof tableStyles.borderColor === 'string' ? tableStyles.borderColor : '#000000';
      esq.tableStyles = tableStyles;

      const headStyles = (esq.headStyles as Record<string, unknown>) ?? {};
      headStyles.fontName = normalizarFont(headStyles.fontName as string | undefined, true);
      headStyles.fontSize = typeof headStyles.fontSize === 'number' ? headStyles.fontSize : 9;
      headStyles.characterSpacing = typeof headStyles.characterSpacing === 'number' ? headStyles.characterSpacing : 0;
      headStyles.lineHeight = typeof headStyles.lineHeight === 'number' ? headStyles.lineHeight : 1;
      headStyles.fontColor = typeof headStyles.fontColor === 'string' ? headStyles.fontColor : '#0f172a';
      headStyles.backgroundColor = typeof headStyles.backgroundColor === 'string' && headStyles.backgroundColor !== 'transparent' ? headStyles.backgroundColor : '';
      headStyles.borderColor = typeof headStyles.borderColor === 'string' ? headStyles.borderColor : '#d5dbe3';
      headStyles.borderWidth = normalizarCajaDimension(headStyles.borderWidth as Partial<{ top: number; right: number; bottom: number; left: number }>);
      headStyles.padding = normalizarCajaDimension(headStyles.padding as Partial<{ top: number; right: number; bottom: number; left: number }>);
      headStyles.alignment = 'left';
      headStyles.verticalAlignment = 'middle';
      esq.headStyles = headStyles;

      const bodyStyles = (esq.bodyStyles as Record<string, unknown>) ?? {};
      bodyStyles.fontName = normalizarFont(bodyStyles.fontName as string | undefined, false);
      bodyStyles.fontSize = typeof bodyStyles.fontSize === 'number' ? bodyStyles.fontSize : 9;
      bodyStyles.characterSpacing = typeof bodyStyles.characterSpacing === 'number' ? bodyStyles.characterSpacing : 0;
      bodyStyles.lineHeight = typeof bodyStyles.lineHeight === 'number' ? bodyStyles.lineHeight : 1.15;
      bodyStyles.fontColor = typeof bodyStyles.fontColor === 'string' ? bodyStyles.fontColor : '#1f2937';
      bodyStyles.backgroundColor = typeof bodyStyles.backgroundColor === 'string' && bodyStyles.backgroundColor !== 'transparent' ? bodyStyles.backgroundColor : '';
      bodyStyles.alternateBackgroundColor = typeof bodyStyles.alternateBackgroundColor === 'string' && bodyStyles.alternateBackgroundColor !== 'transparent' ? bodyStyles.alternateBackgroundColor : '';
      bodyStyles.borderColor = typeof bodyStyles.borderColor === 'string' ? bodyStyles.borderColor : '#d5dbe3';
      bodyStyles.borderWidth = normalizarCajaDimension(bodyStyles.borderWidth as Partial<{ top: number; right: number; bottom: number; left: number }>);
      bodyStyles.padding = normalizarCajaDimension(bodyStyles.padding as Partial<{ top: number; right: number; bottom: number; left: number }>);
      bodyStyles.alignment = 'left';
      bodyStyles.verticalAlignment = 'top';
      esq.bodyStyles = bodyStyles;

      esq.showHead = esq.showHead !== false;
      esq.repeatHead = esq.repeatHead !== false;
      esq.content = typeof esq.content === 'string' ? esq.content : '[]';

      // La altura de reserva se respeta siempre que quepa en el contenido útil
      // de la página y hasta el campo que viene justo debajo; si se pasa de
      // esos topes se recorta. Plantillas guardadas (o editadas a mano) con
      // una altura desmedida arrastrarían lo que sigue a una coordenada
      // negativa cuando la factura trae pocas líneas y romperían el
      // repaginador con «Cannot read properties of undefined (reading
      // 'push')». Sólo se ajusta la tabla de la primera página, que es la que
      // fluye.
      if (primeraPagina.includes(esq)) {
        const hs = headStyles as { fontSize?: number; lineHeight?: number; padding?: { top?: number; bottom?: number } };
        const alturaMinima = ((hs.fontSize ?? 9) * (hs.lineHeight ?? 1) * 1.3) + (hs.padding?.top ?? 0) + (hs.padding?.bottom ?? 0);
        const posicion = esq.position as { y?: number } | undefined;
        const posicionY = typeof posicion?.y === 'number' ? posicion.y : 0;
        const topePagina = altoContenido - (posicionY - paddingTop);
        const masCercanoDebajo = primeraPagina
          .filter(o => o !== esq && typeof o === 'object' && o !== null && (o as { position?: { y?: number } }).position?.y != null && (o as { position: { y: number } }).position.y > posicionY + 0.5)
          .sort((a, b) => ((a as { position: { y: number } }).position.y) - ((b as { position: { y: number } }).position.y))[0] as { position: { y: number } } | undefined;
        const topeCampos = masCercanoDebajo
          ? masCercanoDebajo.position.y - posicionY + alturaMinima
          : Number.POSITIVE_INFINITY;
        const tope = Math.min(topePagina, topeCampos);
        if (typeof esq.height !== 'number' || !Number.isFinite(esq.height) || esq.height <= 0 || esq.height > tope) {
          esq.height = Math.max(tope, 0.1);
        }
      }
    } else if (esq.type === 'text') {
      esq.fontName = normalizarFont(esq.fontName as string | undefined, Boolean(esq.bold));
    }
  }

  return copia;
}

// ============================================================
// REJILLAS
// ============================================================

/** Delante del nombre de toda casilla de rejilla, para reconocerlas. */
const PREFIJO_REJILLA = '__rej_';

/**
 * Por debajo de esto la letra ya no se lee, así que se deja de encoger y se
 * avisa. Más vale un desglose apretado que uno ilegible.
 */
const TAMANO_MINIMO_PT = 5;

/** Las rejillas guardadas dentro de una plantilla. */
export function rejillasDePlantilla(plantilla: Template): RejillaDetectada[] {
  const guardadas = (plantilla as unknown as { __rejillas?: unknown }).__rejillas;
  return Array.isArray(guardadas) ? guardadas as RejillaDetectada[] : [];
}

/**
 * EXPANDIR UNA REJILLA A CASILLAS ANCLADAS
 *
 * El desglose del pie tiene tantos renglones como tipos impositivos traiga la
 * factura, cosa que no se sabe al montar la plantilla pero sí al imprimir. Se
 * expande aquí, ya con la factura delante.
 *
 * Por qué a mano y no con una tabla de pdfme: en pdfme sólo crece lo que vive
 * en `schemas`, y ahí todo lo que va detrás de una tabla que crece se
 * desplaza hacia abajo; además hay una sola banda de contenido por hoja, así
 * que dos tablas no pueden tener dos huecos independientes. Metida en el
 * flujo, esta rejilla se despegaría de su recuadro impreso en cuanto la
 * factura trajera unas cuantas líneas. Anclada, no se mueve nunca.
 *
 * Si los renglones no caben, se aprieta: el desglose por tipos es obligatorio
 * en una factura, así que salir apretado es mejor que salir incompleto.
 *
 * Muta la plantilla, que a estas alturas ya es una copia.
 */
export function materializarRejillas(
  plantilla: Template,
  // Parcial a propósito: quien sólo tenga impuestos no debería verse
  // obligado a pasar un array vacío de vencimientos para nada.
  filasPorFuente: Partial<Record<FuenteRejilla, Record<string, string>[]>>,
): string[] {
  const base = plantilla.basePdf as { staticSchema?: Schema[] } | undefined;
  const rejillas = rejillasDePlantilla(plantilla);
  if (!base || typeof base !== 'object' || !('staticSchema' in base) || rejillas.length === 0) {
    return [];
  }

  // Fuera lo que dejara una impresión anterior: la misma plantilla se usa
  // para muchas facturas y cada una trae sus renglones.
  const estaticos = (base.staticSchema ?? []).filter(
    s => !String((s as { name?: string }).name ?? '').startsWith(PREFIJO_REJILLA),
  );
  const avisos: string[] = [];

  for (const rejilla of rejillas) {
    const filas = filasPorFuente[rejilla.fuente] ?? [];
    if (filas.length === 0) continue;

    // El hueco es lo que va del primer renglón al fondo del recuadro pintado.
    const hueco = (rejilla.y + rejilla.alto) - rejilla.yPrimerRenglon;
    const cabenAlNatural = Math.max(1, Math.floor(hueco / rejilla.altoRenglon));

    const altoRenglon = filas.length <= cabenAlNatural
      ? rejilla.altoRenglon
      : hueco / filas.length;
    const escala = altoRenglon / rejilla.altoRenglon;
    const tamano = escala < 1
      ? Math.max(TAMANO_MINIMO_PT, rejilla.tamano * escala)
      : rejilla.tamano;

    // Con la letra en su mínimo puede que aun así no quepan. Se imprimen los
    // que entren y se dice, que es lo único honesto: quien emite la factura
    // tiene que saber que ese recuadro se le ha quedado corto.
    const altoMinimo = TAMANO_MINIMO_PT * 0.3528 * 1.15;
    const maximo = Math.max(1, Math.floor(hueco / Math.max(altoRenglon, altoMinimo)));
    const cabidas = Math.min(filas.length, maximo);
    if (cabidas < filas.length) {
      avisos.push(
        `El cuadro de desglose sólo tiene sitio para ${cabidas} de los ${filas.length} tipos impositivos de este documento.`,
      );
    }

    // --- Los títulos de columna, si el cuadro los pone él.
    //
    // Sobre un impreso que ya los trae pintados va apagado. Sobre papel en
    // blanco hace falta: si no, el cuadro sale con las cifras y sin decir
    // cuál es la base y cuál la cuota.
    const altoCabecera = rejilla.cabecera ? altoRenglon : 0;
    const yPrimerDato = rejilla.yPrimerRenglon + altoCabecera;

    if (rejilla.cabecera) {
      for (const columna of rejilla.columnas) {
        if (!columna.cabecera) continue;
        estaticos.push(casillaDeRejilla(
          `${PREFIJO_REJILLA}${rejilla.id}_cab_${columna.clave ?? Math.round(columna.x)}`,
          columna.cabecera, columna, rejilla, rejilla.yPrimerRenglon, altoRenglon, tamano, true,
        ));
      }
    }

    // --- Las rayas, cada una por su lado.
    //
    // No vale un sí/no. Los impresos vienen de todas las maneras: uno trae el
    // marco pintado pero no separa los renglones, otro tiene rayadas las
    // columnas y el marco abierto por abajo, y sobre papel en blanco no hay
    // nada. Con un único interruptor, encenderlo dobla las rayas que ya están
    // y apagarlo deja sin las que faltan.
    const { marco, renglones: rayarRenglones, columnas: rayarColumnas, grosor } = rejilla.contorno;
    if (marco || rayarRenglones || rayarColumnas) {
      // El marco es LA CAJA DEL CUADRO, no el contorno de lo escrito.
      //
      // Antes se dibujaba de la primera columna a la última y del primer
      // renglón al último con cifras: salía un rectángulo apretado alrededor
      // de los números, que se encogía cuando la factura traía un solo tipo
      // impositivo y no se parecía en nada al recuadro que se había colocado.
      // El cuadro es el sitio que ocupa en el papel, y ese sitio no depende
      // de cuántos renglones traiga hoy la factura.
      const izquierda = rejilla.x;
      const derecha = rejilla.x + rejilla.ancho;
      const arriba = rejilla.y;
      const fondo = rejilla.y + rejilla.alto;
      const ancho = rejilla.ancho;
      const alto = rejilla.alto;

      const raya = (x: number, y: number, anchoRaya: number, altoRaya: number, n: string) => {
        estaticos.push({
          name: `${PREFIJO_REJILLA}${rejilla.id}_${n}`,
          type: 'line',
          content: '',
          position: { x: redondear(x), y: redondear(y) },
          width: redondear(anchoRaya),
          height: redondear(altoRaya),
          color: rejilla.color,
          readOnly: true,
        } as unknown as Schema);
      };

      if (marco) {
        raya(izquierda, arriba, ancho, grosor, 'marco-arriba');
        raya(izquierda, fondo, ancho, grosor, 'marco-abajo');
        raya(izquierda, arriba, grosor, alto, 'marco-izq');
        raya(derecha, arriba, grosor, alto, 'marco-der');
      }

      // La raya bajo los títulos va siempre que haya títulos y algo que
      // rayar: es la que separa la cabecera de las cifras, y sin ella no se
      // lee dónde acaba una cosa y empieza la otra.
      if (altoCabecera > 0 && (marco || rayarRenglones)) {
        raya(izquierda, yPrimerDato, ancho, grosor, 'bajo-cabecera');
      }

      if (rayarRenglones) {
        // Sólo las de dentro: las de los extremos las pone el marco, y
        // repetirlas engorda la raya al imprimir.
        for (let i = 1; i < cabidas; i++) {
          raya(izquierda, yPrimerDato + i * altoRenglon, ancho, grosor, `r${i}`);
        }
      }

      if (rayarColumnas) {
        for (let i = 1; i < rejilla.columnas.length; i++) {
          raya(rejilla.columnas[i].x, arriba, grosor, alto, `c${i}`);
        }
      }
    }

    for (let i = 0; i < cabidas; i++) {
      for (const columna of rejilla.columnas) {
        // Una columna sin asignar —las retenciones, un dato del negocio que
        // no es nuestro— se queda en blanco a propósito.
        if (!columna.clave) continue;
        // Con el formato del impreso: «109,03» y no «109,03 €», «3,0» y no «3%».
        const valor = presentar(filas[i][columna.clave] ?? '', columna.presentacion);
        if (!valor) continue;
        estaticos.push(casillaDeRejilla(
          `${PREFIJO_REJILLA}${rejilla.id}_${i}_${columna.clave}`,
          valor, columna, rejilla, yPrimerDato + i * altoRenglon, altoRenglon, tamano, false,
        ));
      }
    }
  }

  base.staticSchema = estaticos;
  return avisos;
}

/**
 * Una casilla del cuadro de desglose: un título de columna o una cifra.
 *
 * Son la misma cosa con distinto peso —el título en negrita y centrado, la
 * cifra con la alineación de su columna—, así que se montan aquí y no en dos
 * sitios que se vayan separando con el tiempo.
 */
function casillaDeRejilla(
  nombre: string,
  valor: string,
  columna: RejillaDetectada['columnas'][number],
  rejilla: RejillaDetectada,
  y: number,
  alto: number,
  tamano: number,
  esTitulo: boolean,
): Schema {
  // Un respiro contra las rayas.
  //
  // La casilla ocupaba su columna entera, así que el texto arrancaba pegado a
  // la raya de la izquierda y las cifras alineadas a la derecha se pegaban a
  // la de la derecha. Se veía todo comprimido, como si no cupiera.
  //
  // El margen se mide con la propia letra —un tercio del cuerpo— para que sea
  // el mismo de ver con letra de 7 puntos que con una de 12, y se limita a un
  // tercio de la columna: en una casilla muy estrecha, un margen fijo se
  // comería el sitio del dato.
  const aire = Math.min(tamano * PT_A_MM * 0.34, columna.ancho / 3);

  // El mismo respiro, pero contra las rayas de arriba y abajo.
  //
  // El texto iba centrado en vertical dentro de un cuadro con la altura
  // exacta del renglón, así que tocaba la raya de arriba y la de abajo sin
  // ningún margen: se veía pegado por los dos lados aunque por los lados
  // izquierdo y derecho ya respirase. Menos proporción que el horizontal
  // —un renglón es bajo, y un margen tan generoso como el de los lados se
  // comería la mitad de la altura disponible.
  const aireV = Math.min(tamano * PT_A_MM * 0.22, alto / 4);

  // Con el relleno medido sobre el papel (ver `rejillaFiel.ts`) la casilla
  // arranca donde arranca el texto del impreso; los títulos no lo usan, van
  // centrados en su casilla.
  const medido = !esTitulo ? columna.relleno : undefined;
  const aireIzquierdo = medido ? medido.izquierda : aire;
  const aireDerecho = medido ? medido.derecha : aire;

  return {
    name: nombre,
    type: 'text',
    content: valor,
    position: { x: redondear(columna.x + aireIzquierdo), y: redondear(y + aireV) },
    width: redondear(Math.max(1, columna.ancho - aireIzquierdo - aireDerecho)),
    height: redondear(Math.max(1, alto - aireV * 2)),
    fontName: nombreDeFuente({ ...rejilla, negrita: esTitulo || rejilla.negrita }),
    fontSize: redondear(tamano),
    fontColor: rejilla.color,
    backgroundColor: '',
    // Los títulos van centrados aunque su columna sea de cifras: es como los
    // titula cualquier impreso.
    alignment: esTitulo ? 'center' : columna.alineacion,
    verticalAlignment: 'middle',
    lineHeight: 1,
    characterSpacing: 0,
    readOnly: true,
    // Se encoge hasta caber en vez de partirse en dos renglones.
    //
    // El renglón de un cuadro tiene la altura que tiene: un valor largo
    // —«Transferencia bancaria» en la casilla de la forma de pago— se partía
    // en dos líneas y, como la casilla está centrada en vertical, la mitad
    // asomaba por encima de la raya de arriba y la otra por debajo de la de
    // abajo. Encogiendo la letra el renglón sigue siendo un renglón.
    dynamicFontSize: {
      min: redondear(Math.max(4.5, tamano * 0.55)),
      max: redondear(tamano),
      fit: 'horizontal',
    },
  } as unknown as Schema;
}
