/**
 * TIPOS DE LAS PLANTILLAS DE DOCUMENTO
 *
 * Vocabulario común entre el analizador de PDF (`extraccion.ts` +
 * `deteccion.ts`), el constructor de plantillas (`plantilla.ts`), el
 * almacén (`almacen.ts`) y la interfaz.
 *
 * Una unidad de medida para todo: **milímetros desde la esquina superior
 * izquierda de la página**. Es la de pdfme. El PDF original mide en puntos
 * desde abajo a la izquierda, así que la conversión se hace una sola vez, al
 * extraer, y a partir de ahí nadie más tiene que pensar en ello.
 */

import type { Template } from '@pdfme/common';
import type { TipoDocumentoPlantilla } from './tiposDocumento';
import type { Presentacion } from './presentacion';

// ============================================================
// EXTRACCIÓN
// ============================================================

/** Un trozo de texto del PDF con su geometría y su estilo. */
export interface ItemTexto {
  texto: string;
  /** mm desde el borde izquierdo. */
  x: number;
  /** mm desde el borde superior, al alto de la línea base del texto. */
  y: number;
  ancho: number;
  alto: number;
  /** Tamaño de fuente en puntos. */
  tamano: number;
  /** Nombre bruto de la fuente tal cual viene en el PDF (p. ej. `g_d0_f2`). */
  fuente: string;
  negrita: boolean;
  cursiva: boolean;
  serif: boolean;
  monoespaciada: boolean;
  /** Color del texto en formato `#rrggbb`. */
  color: string;
}

/**
 * Varios items pegados entre sí a la misma altura: una frase suelta como
 * «Nº factura: FAC-2026-0001» o una celda de la tabla.
 */
export interface SegmentoTexto {
  items: ItemTexto[];
  texto: string;
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

/**
 * Todo lo que hay a una misma altura de la página, de margen a margen.
 *
 * Hacen falta los dos niveles. La fila completa es lo que permite reconocer
 * la tabla, porque sus columnas están muy separadas y aun así forman una
 * unidad. Los segmentos son lo que permite leer el resto de la página, donde
 * dos textos a la misma altura («Calle Mayor 1» a la izquierda y «Fecha:
 * 12/01/2026» a la derecha) no tienen nada que ver entre sí.
 */
export interface LineaTexto extends SegmentoTexto {
  segmentos: SegmentoTexto[];
}

/** Resultado de leer la primera página de un PDF subido. */
export interface PaginaExtraida {
  /** Ancho de página en mm. */
  ancho: number;
  /** Alto de página en mm. */
  alto: number;
  items: ItemTexto[];
  lineas: LineaTexto[];
  /** Número total de páginas del PDF original. */
  totalPaginas: number;
  /** Página pintada a mapa de bits, para calcar el estilo y previsualizar. */
  bitmap: {
    dataUrl: string;
    anchoPx: number;
    altoPx: number;
    /** Píxeles por mm del bitmap: convierte mm ↔ px sin recalcular escalas. */
    pxPorMm: number;
  };
}

// ============================================================
// DETECCIÓN
// ============================================================

export type Alineacion = 'left' | 'center' | 'right';

/**
 * Un texto del PDF que el detector considera un DATO (algo que cambia en
 * cada factura) y no una etiqueta fija del diseño.
 */
export interface CampoDetectado {
  /** Identificador estable dentro del análisis. */
  id: string;
  /** Clave del contrato a la que se asigna, o null si aún no se sabe. */
  clave: string | null;
  /** Texto o imagen (logo, QR). */
  tipo: 'texto' | 'imagen';
  /**
   * true = el usuario ha dicho que ese texto no es un dato sino parte del
   * diseño, así que se vuelve a imprimir siempre igual en vez de rellenarse
   * con el valor de cada factura.
   */
  fijo: boolean;
  /** Campos añadidos a mano en el revisor, para distinguirlos de los detectados. */
  manual?: boolean;
  /**
   * Texto literal a imprimir. Sólo lo usan los campos `fijo` añadidos a mano:
   * un rótulo nuevo que el diseño original no traía («Condiciones de entrega»,
   * un aviso propio…). Los campos fijos detectados no lo necesitan, porque su
   * texto sigue impreso en el calco.
   */
  texto?: string;
  /**
   * Cómo se imprime el valor, con marcadores: «{doc_tipo} VENTA». Lo usa el
   * rótulo del tipo de documento, que conserva lo que lo acompañaba en el
   * PDF y sólo cambia la palabra del tipo (ver `rotuloTipo.ts`). Sin él se
   * imprime el valor de la clave a secas.
   */
  formato?: string;
  /** El texto que traía el PDF de muestra en esa posición. */
  valorOriginal: string;
  /** La etiqueta impresa que hay al lado, si se encontró («Nº factura:»). */
  etiquetaCercana: string;
  x: number;
  y: number;
  ancho: number;
  alto: number;
  tamano: number;
  alineacion: Alineacion;
  /**
   * El usuario ha elegido esta alineación a mano.
   *
   * La detección automática adivina bien casi siempre —una columna de
   * importes va a la derecha aunque el texto sea corto— pero cuando se
   * equivoca hay que poder llevarle la contraria. Sin esta marca, al
   * compilar volvía a imponer la suya y la elección del usuario se perdía
   * al guardar.
   */
  alineacionManual?: boolean;
  color: string;
  negrita: boolean;
  cursiva: boolean;
  serif: boolean;
  /** Alto de línea detectado, en múltiplos del tamaño de fuente. */
  interlineado: number;
  /** 0 a 1. Por debajo de 0,6 la interfaz pide confirmación al usuario. */
  confianza: number;
  /**
   * Cómo se presenta el dato: formato de fecha, decimales, símbolo,
   * mayúsculas, prefijo… (ver `presentacion.ts`). Ausente = tal cual llega.
   */
  presentacion?: Presentacion;
  /**
   * Qué hace un texto que no cabe en su caja.
   *
   * `reducir` encoge la letra hasta que cabe en una línea (lo normal en un
   * nombre o un NIF); `varias` lo parte en renglones y la caja crece hacia
   * abajo (unas observaciones). Sin elegir, se decide por la forma que
   * tenía en el PDF.
   */
  ajuste?: 'auto' | 'reducir' | 'varias';
  /** Dónde se apoya el texto dentro de su caja, de arriba abajo. */
  alineacionVertical?: 'top' | 'middle' | 'bottom';
  /** Espacio extra entre letras, en puntos (0 = normal). */
  interletraje?: number;
  /** Por qué se decidió así. Se enseña al usuario en el revisor. */
  motivo: string;
}

export interface ColumnaDetectada {
  /** Clave de COLUMNAS_LINEAS, o null si la columna no se supo interpretar. */
  clave: string | null;
  /** Texto de cabecera tal cual venía en el PDF. */
  cabecera: string;
  x: number;
  ancho: number;
  alineacion: Alineacion;
  /**
   * Cómo se presenta el dato de esta columna: sin «€» y con dos decimales
   * donde el impreso escribe «1,10», el IGIC como «3,0» y no «3%»… (ver
   * `presentacion.ts`). Ausente = tal cual llega.
   */
  presentacion?: Presentacion;
  /**
   * Cómo coloca el impreso el texto dentro de la casilla de esta columna
   * (mm), medido sobre el papel. Un relleno general no sirve: el texto
   * sangra sólo por el lado al que se alinea, las centradas pueden no estar
   * exactamente en medio y a veces una columna va más alta que el resto de
   * su fila (el código, en algunos programas).
   *
   * `desvioY` es cuánto más abajo (+) o más arriba (−) que el resto de la
   * fila cae el texto de esta columna.
   */
  relleno?: { izquierda: number; derecha: number; desvioY: number };
}

/**
 * Lo que se ha medido sobre el PAPEL del marco de la tabla.
 *
 * Hay impresos —los de casi todo programa de gestión— que traen la tabla
 * pintada de antemano: la caja de la cabecera, un marco para el cuerpo y las
 * rayas que separan las columnas están ahí aunque la factura tenga tres
 * líneas o treinta. Eso es diseño, no datos de muestra, y hay que conservarlo
 * en el calco en vez de volver a dibujarlo (mal) con pdfme.
 */
export interface MarcoTabla {
  /**
   * Rayas verticales del cuerpo, de izquierda a derecha, en mm (el centro de
   * cada una; el borde izquierdo en la sombra gruesa del final). Entre dos
   * seguidas hay una columna.
   */
  divisores: number[];
  /** Dónde cae la primera línea de datos: la fila empieza aquí (mm desde arriba). */
  cuerpoY: number;
  /** Hasta dónde llega el cuerpo: lo que se pasa de aquí sale en otra hoja. */
  cuerpoYFin: number;
  /**
   * Huella de la geometría de las columnas en el momento de medir. Si el
   * usuario las mueve después, el marco pintado en el calco deja de coincidir
   * y la tabla vuelve a dibujarse entera (ver `plantilla.ts`).
   */
  huella: string;
}

/** Medidas de las filas del cuerpo, tomadas del PDF de muestra. */
export interface MedidasFilas {
  /** Lo que mide una fila de una sola línea (mm). */
  alto: number;
  /** Lo que mide una fila que envuelve a dos líneas, si la muestra traía alguna. */
  altoDosLineas?: number;
  /** Dónde cae el texto de la primera fila respecto a su borde superior (mm). */
  sangriaTexto: number;
  /** Lo que mide la caja de un texto de las filas (mm). */
  altoTexto: number;
}

export interface EstiloTabla {
  cabeceraFondo: string;
  cabeceraTexto: string;
  cabeceraNegrita: boolean;
  mostrarCabecera?: boolean;
  cuerpoFondo?: string;
  cuerpoTexto: string;
  bordeColor: string;
  bordeAncho: number;
  /** Bordes internos entre filas, en mm (0 = sin líneas). */
  bordeFilas: number;
  tamanoCabecera: number;
  tamanoCuerpo: number;
  /** Relleno interior de cada celda en mm: [arriba, derecha, abajo, izquierda]. */
  relleno: [number, number, number, number];
  filaAlterna: string;
}

export interface TablaDetectada {
  x: number;
  ancho: number;
  /** Y de la cabecera de la tabla (mm desde arriba). */
  y: number;
  /** Alto de la fila de cabecera. */
  altoCabecera: number;
  /** Alto medio de una fila del cuerpo. */
  altoFila: number;
  /** Alto total que ocupaba la tabla en el PDF de muestra (cabecera + filas). */
  altoTotal: number;
  columnas: ColumnaDetectada[];
  estilo: EstiloTabla;
  /** Cuántas filas de datos traía el PDF de muestra. */
  filasOriginales: number;
  /**
   * El diseño de la tabla —cabecera, marco y rayas entre columnas— se queda
   * en el calco tal cual; pdfme sólo pinta las filas de datos, sin bordes ni
   * cabecera propios. Ausente (lo de siempre): se borra la tabla entera y la
   * vuelve a dibujar pdfme.
   */
  conservarDiseno?: boolean;
  /** Lo medido sobre el papel. Sólo con `conservarDiseno`. */
  marco?: MarcoTabla;
  /** Alto de fila medido en la muestra. Sin él, el de siempre (`altoFila`). */
  filas?: MedidasFilas;
}

// ============================================================
// REJILLAS
// ============================================================

/** De dónde saca sus renglones un cuadro. */
export type FuenteRejilla = 'impuestos' | 'vencimientos';

/** Qué rayas pinta una rejilla, cada una por su lado. */
export interface ContornoRejilla {
  /** El marco de fuera. */
  marco: boolean;
  /** Las horizontales que separan un renglón del siguiente. */
  renglones: boolean;
  /** Las verticales que separan una columna de la siguiente. */
  columnas: boolean;
  /** Grosor de todas ellas, en milímetros. */
  grosor: number;
}

/** Una columna de una rejilla: dónde cae y qué dato imprime. */
export interface ColumnaRejilla {
  /** Clave de `COLUMNAS_IMPUESTOS`, o null mientras nadie haya dicho cuál es. */
  clave: string | null;
  /** Cómo la titula el impreso. Es lo que el usuario reconoce en el editor. */
  cabecera: string;
  /** Milímetros desde el borde izquierdo de la hoja. */
  x: number;
  ancho: number;
  alineacion: 'left' | 'center' | 'right';
  /**
   * Lo que separa el impreso el texto de las rayas de esta columna (mm),
   * medido sobre el papel. Sin él se usa el respiro de siempre, que es
   * proporcional a la letra y no a lo que trae cada impreso.
   */
  relleno?: { izquierda: number; derecha: number };
  /**
   * Cómo escribe el impreso el dato de esta columna: «109,03» sin el euro,
   * el tipo como «3,0» y no «3%»… Se deduce de la muestra (ver
   * `presentacionDeColumna`). Ausente: tal cual llega.
   */
  presentacion?: Presentacion;
}

/**
 * UN RECUADRO QUE SE RELLENA POR RENGLONES
 *
 * El cuadro de desglose que casi toda factura lleva al pie —«IMPUESTO / BASE
 * IMP. / % / CUOTA», o «BASE / IVA / RETENCIONES / TOTAL»— no es un puñado de
 * casillas sueltas: es una tabla, y cuántos renglones lleva depende de la
 * factura, no del impreso.
 *
 * Antes eran cuatro campos anclados por renglón, con el cuatro clavado en el
 * código. Una factura con cinco tipos no cabía, y un impreso con las columnas
 * puestas de otra manera no se reconocía.
 *
 * No puede ser una tabla de pdfme. En pdfme sólo crece lo que vive en
 * `schemas`, y ahí todo lo que va detrás de una tabla que crece se desplaza
 * hacia abajo (`processDynamicPage`: cada elemento arranca en `baseY +
 * totalYOffset`); además sólo hay una banda de contenido por hoja, así que no
 * hay manera de darle a dos tablas dos huecos independientes. Metida en el
 * flujo, esta rejilla se despegaría de su recuadro impreso en cuanto la
 * factura trajera unas cuantas líneas.
 *
 * Tampoco hace falta: los renglones se saben ANTES de generar, porque salen
 * del desglose de la propia factura. Así que la expandimos nosotros a
 * casillas ancladas, y crece hacia abajo dentro de su recuadro sin que nada
 * la empuje.
 */
export interface RejillaDetectada {
  id: string;
  /**
   * Qué cuadro imprime.
   *
   * `impuestos` es el desglose por tipo impositivo. `vencimientos` es la
   * relación de pagos del pie —cuándo hay que pagar, cuánto y cómo—, que casi
   * todos los impresos traen y que hasta ahora se quedaba en blanco.
   */
  fuente: FuenteRejilla;
  /** El recuadro entero, tal y como está pintado en el papel. */
  x: number;
  y: number;
  ancho: number;
  alto: number;
  /** Dónde cae el primer renglón, ya por debajo de la cabecera impresa. */
  yPrimerRenglon: number;
  /** Lo que mide un renglón en el impreso de muestra. */
  altoRenglon: number;
  columnas: ColumnaRejilla[];
  /**
   * Dónde estaban escritas las cifras en el PDF de muestra.
   *
   * Hay que taparlas una a una. Tapar la banda entera de renglones —que es lo
   * que se hacía— se lleva por delante las rayas del recuadro impreso: el
   * cuadro sale partido por un pegote blanco, con el marco roto y las
   * separaciones de columna comidas.
   *
   * Vacío en las rejillas dibujadas a mano: sobre el papel no había nada
   * escrito, así que no hay nada que tapar.
   */
  celdasMuestra: Zona[];
  /**
   * Qué se dibuja del cuadro, cada cosa por su lado.
   *
   * No vale un sí/no. Los impresos vienen de todas las maneras: uno trae el
   * marco pintado pero no separa los renglones, otro tiene rayadas las
   * columnas y el marco abierto por abajo, y sobre papel en blanco no hay
   * nada de nada. Con un solo interruptor, encenderlo dobla las rayas que ya
   * están y apagarlo deja sin las que faltan.
   *
   * Todo apagado cuando la rejilla sale de un PDF —el recuadro ya está en el
   * calco— y todo encendido en las que se dibujan a mano.
   */
  contorno: ContornoRejilla;
  /**
   * Si el cuadro imprime sus propios títulos de columna.
   *
   * Apagado sobre un impreso que ya los trae pintados; encendido sobre papel
   * en blanco, donde si no el cuadro sale con las cifras y sin decir qué es
   * cada una.
   */
  cabecera: boolean;
  /** Estilo del texto de los renglones, copiado del que traía la muestra. */
  tamano: number;
  negrita: boolean;
  cursiva: boolean;
  serif: boolean;
  color: string;
}

export interface AvisoAnalisis {
  nivel: 'info' | 'aviso' | 'error';
  texto: string;
}

/** Rectángulo en milímetros sobre la página. */
export interface Zona {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

/**
 * Rectángulo que el usuario ha añadido a mano para tapar algo del diseño
 * original: un sello, una nota de la factura de muestra, un resto que la
 * detección no vio. Es la goma de borrar del editor.
 */
export interface ZonaBorrado extends Zona {
  id: string;
}

/**
 * Una guía del editor: una raya fija a una distancia exacta del borde, que
 * se saca de la regla y a la que se pegan las cajas al moverlas. Es como se
 * clava algo al milímetro en Crystal Reports: «el NIF del cliente, a 120 mm
 * del borde izquierdo». No se imprime.
 */
export interface GuiaUsuario {
  id: string;
  eje: 'x' | 'y';
  /** Milímetros desde el borde izquierdo (x) o superior (y). */
  valor: number;
}

export type TipoForma = 'linea' | 'rectangulo' | 'elipse';

/**
 * Una raya, un recuadro o un óvalo dibujado encima del diseño: subrayar el
 * total, enmarcar las condiciones, poner un fondo de color a una zona. Se
 * imprime en todas las páginas, como el resto del membrete.
 */
export interface FormaDibujo extends Zona {
  id: string;
  tipo: TipoForma;
  /** Color del trazo (y de la línea). */
  color: string;
  /** Grosor del trazo en mm. En una línea, su grueso. */
  grosor: number;
  /** Color de relleno de rectángulos y óvalos; vacío = sin relleno. */
  relleno: string;
  /** Esquinas redondeadas del rectángulo, en mm. */
  radio: number;
}

export interface AnalisisPdf {
  pagina: PaginaExtraida;
  campos: CampoDetectado[];
  tabla: TablaDetectada | null;
  /** Recuadros que se rellenan por renglones (el desglose de impuestos). */
  rejillas: RejillaDetectada[];
  avisos: AvisoAnalisis[];
  /** Zonas que el usuario ha decidido tapar además de las automáticas. */
  zonasExtra: ZonaBorrado[];
  /** Familia dominante del documento, para elegir la fuente del PDF final. */
  familia: 'sans' | 'serif';
  /** Guías del editor. Ausentes en las plantillas anteriores a ellas. */
  guias?: GuiaUsuario[];
  /** Rayas, recuadros y óvalos dibujados encima del diseño. */
  formas?: FormaDibujo[];
}

// ============================================================
// PLANTILLA GUARDADA
// ============================================================

// Los tipos y su personalidad —cómo se llaman, si llevan QR, por qué
// palabras se les reconoce— viven en `tiposDocumento.ts`. Se reexporta
// desde aquí para no obligar a cambiar todos los imports que ya existen.
export type { TipoDocumentoPlantilla };

export interface DiagnosticoPlantilla {
  avisos: AvisoAnalisis[];
  /** Confianza de la detección por cada campo, indexada por nombre. */
  confianza: Record<string, number>;
  /** Nombre del PDF del que salió la plantilla. */
  archivoOrigen: string;
  /**
   * El oficio con el que se montó, si se hizo desde cero.
   *
   * Sirve para avisar cuando una empresa acaba usando la factura de otro
   * gremio: un despacho de abogados con la plantilla de un distribuidor
   * termina con una columna de cajas pidiéndole el formato de cada minuta,
   * y hasta ahora nada lo decía. Ausente en las plantillas que salieron de
   * un PDF subido y en las guardadas antes de que esto existiera.
   */
  oficio?: string;
}

/**
 * Todo lo necesario para volver a abrir una plantilla en el editor.
 *
 * La plantilla compilada no sirve para editar: en ella el diseño ya es un
 * calco con los datos borrados y los campos han perdido de dónde salieron.
 * Aquí se guarda el análisis tal cual quedó —el mapa de bits ORIGINAL, los
 * textos leídos, los campos, la tabla y las zonas tapadas— para que «Editar»
 * devuelva al usuario exactamente donde lo dejó, sin volver a subir el PDF.
 *
 * `lineas` no se guarda: se recalcula agrupando `items`, y guardarla
 * triplicaría el tamaño porque cada item aparecería además dentro de su
 * segmento y de su línea.
 */
export interface OrigenPlantilla {
  /** Versión del formato, para poder migrar sin romper lo ya guardado. */
  version: 1;
  pagina: Omit<PaginaExtraida, 'lineas'>;
  campos: CampoDetectado[];
  tabla: TablaDetectada | null;
  /** Ausente en las plantillas guardadas antes de que existieran. */
  rejillas?: RejillaDetectada[];
  zonasExtra: ZonaBorrado[];
  avisos: AvisoAnalisis[];
  familia: 'sans' | 'serif';
  guias?: GuiaUsuario[];
  formas?: FormaDibujo[];
}

export interface PlantillaDocumento {
  id: string;
  nombre: string;
  /** Tipos de documento que puede imprimir esta plantilla. */
  aplicaA: TipoDocumentoPlantilla[];
  /** Plantilla pdfme lista para `generate()`. */
  plantilla: Template;
  diagnostico: DiagnosticoPlantilla;
  /**
   * Análisis del que salió, para poder reeditarla. Las plantillas guardadas
   * antes de que existiera esta pieza no lo tienen: se avisa al usuario y se
   * le ofrece volver a subir el PDF.
   */
  origen?: OrigenPlantilla | null;
  /** La plantilla que se usa por defecto al descargar un PDF. */
  predeterminada: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Miniatura y datos de cabecera para el listado, sin cargar la plantilla entera. */
export interface ResumenPlantilla {
  id: string;
  nombre: string;
  aplicaA: TipoDocumentoPlantilla[];
  predeterminada: boolean;
  updatedAt: string;
}
