import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Template } from '@pdfme/common';
import type { PixelesRgba } from './borradoFino';
import { cargarFuentes } from './fuentes';
import { normalizarPlantilla, rellenosDeColumnas } from './plantilla';
import { leerPorcentaje, presentar } from './presentacion';
import { afinarRejilla } from './rejillaFiel';
import {
  afinarTabla, alineacionDeColumna, estiloDeFilas, medirFilas, medirMarcoTabla, presentacionDeColumna, rellenoDeColumna, tablaConservada,
} from './tablaFiel';
import type { ItemTexto, RejillaDetectada, TablaDetectada } from './tipos';

/**
 * LA TABLA Y LAS REJILLAS, FIELES AL PAPEL
 *
 * Todo lo que aquí se comprueba se MIDE sobre el impreso de muestra en vez de
 * suponerse: dónde están las rayas de columna, cómo alinea cada una, cuánto
 * sangra el texto de la raya, cada cuántos milímetros cae una fila. Las
 * pruebas dibujan un papel sintético con medidas conocidas y exigen que salgan.
 */

const PX = 4; // píxeles por mm

function papel(anchoMm = 210, altoMm = 297): PixelesRgba {
  const width = anchoMm * PX;
  const height = altoMm * PX;
  return { width, height, data: new Uint8ClampedArray(width * height * 4).fill(255) };
}

function rect(p: PixelesRgba, x0: number, y0: number, x1: number, y1: number) {
  for (let y = Math.round(y0 * PX); y < Math.round(y1 * PX); y++) {
    for (let x = Math.round(x0 * PX); x < Math.round(x1 * PX); x++) {
      const i = (y * p.width + x) * 4;
      p.data[i] = p.data[i + 1] = p.data[i + 2] = 0;
    }
  }
}
const rayaV = (p: PixelesRgba, x: number, y0: number, y1: number) => rect(p, x, y0, x + 0.5, y1);
const rayaH = (p: PixelesRgba, y: number, x0: number, x1: number) => rect(p, x0, y, x1, y + 0.5);

const item = (texto: string, x: number, y: number, ancho: number, alto = 3.5): ItemTexto => ({
  texto, x, y, ancho, alto, tamano: 9, fuente: 'Arial', negrita: false, cursiva: false, serif: false, monoespaciada: false, color: '#000000',
});

// ------------------------------------------------------------
// Una tabla con marco: cabecera, tres columnas y seis filas.
// Rayas de columna en x = 10 · 40 · 80 · 110 (centros 10,25 · 40,25 · 80,25 · 110,25).
// ------------------------------------------------------------

const RAYAS = [10.25, 40.25, 80.25, 110.25];
const ESTILO = { tamanoCuerpo: 9, tamanoCabecera: 9, relleno: [1, 1, 1, 1] } as unknown as TablaDetectada['estilo'];

function tablaDetectada(): TablaDetectada {
  return {
    x: 10, y: 50, ancho: 100, altoCabecera: 8, altoFila: 5.2, altoTotal: 100, filasOriginales: 6,
    estilo: ESTILO,
    columnas: [
      { clave: 'ref', cabecera: 'REF', x: 10, ancho: 30, alineacion: 'left' },
      { clave: 'importe', cabecera: 'IMPORTE', x: 40, ancho: 40, alineacion: 'left' },
      { clave: 'uds', cabecera: 'UDS', x: 80, ancho: 30, alineacion: 'left' },
    ],
  };
}

function papelConMarco(): PixelesRgba {
  const p = papel();
  [50, 58, 60, 150].forEach(y => rayaH(p, y, 10, 110.5));
  [10, 40, 80, 110].forEach(x => rayaV(p, x, 50, 150.5));
  return p;
}

function textosDeLaTabla(): ItemTexto[] {
  const items = [item('REF', 15, 52, 6), item('IMPORTE', 52, 52, 14), item('UDS', 92, 52, 7)];
  for (let i = 0; i < 6; i++) {
    const y = 61.1 + i * 5.2;
    const anchoImporte = 8 + (i % 3);
    const anchoUds = 4 + (i % 2) * 2;
    items.push(item(`A-00${i}`, 11.2, y, 9 + (i % 2)));       // izquierda: empieza siempre en 11,2
    items.push(item('9'.repeat(anchoImporte), 79.5 - anchoImporte, y, anchoImporte)); // derecha: acaba en 79,5
    items.push(item('1'.repeat(anchoUds), 95.25 - anchoUds / 2, y, anchoUds));         // centro: 95,25
  }
  return items;
}

describe('medirMarcoTabla', () => {
  it('encuentra el cuerpo y las rayas de columna impresas', () => {
    const marco = medirMarcoTabla(papelConMarco(), PX, tablaDetectada(), textosDeLaTabla());
    expect(marco).not.toBeNull();
    expect(marco!.divisores).toHaveLength(4);
    marco!.divisores.forEach((d, i) => expect(d).toBeCloseTo(RAYAS[i], 0));
    expect(marco!.cuerpoY).toBeCloseTo(60.5, 0);
    expect(marco!.cuerpoYFin).toBeCloseTo(150, 0);
  });

  it('sin marco pintado (lo corriente) no conserva nada: devuelve null', () => {
    expect(medirMarcoTabla(papel(), PX, tablaDetectada(), textosDeLaTabla())).toBeNull();
  });

  it('con una raya por fila dentro del cuerpo no es un marco conservable', () => {
    const p = papelConMarco();
    rayaH(p, 90, 10, 110.5);
    expect(medirMarcoTabla(p, PX, tablaDetectada(), textosDeLaTabla())).toBeNull();
  });
});

describe('afinarTabla', () => {
  const items = textosDeLaTabla();
  const analisis = { pagina: { items }, campos: [] } as never;

  it('con marco: columnas entre rayas, alineación medida y diseño conservado', () => {
    const marco = medirMarcoTabla(papelConMarco(), PX, tablaDetectada(), items);
    const tabla = afinarTabla(analisis, marco, tablaDetectada())!;

    expect(tablaConservada(tabla)).toBe(true);
    expect(tabla.estilo.mostrarCabecera).toBe(false);
    expect(tabla.estilo.bordeAncho).toBe(0);
    expect(tabla.columnas.map(c => c.alineacion)).toEqual(['left', 'right', 'center']);
    expect(tabla.columnas.map(c => c.clave)).toEqual(['ref', 'importe', 'uds']);
    // Cada columna ocupa la casilla entre sus dos rayas.
    expect(tabla.columnas[0].x).toBeCloseTo(10.25, 0);
    expect(tabla.columnas[0].ancho).toBeCloseTo(30, 0);
  });

  it('mide cuánto sangra el texto, por el lado al que se alinea cada columna', () => {
    const marco = medirMarcoTabla(papelConMarco(), PX, tablaDetectada(), items);
    const [ref, importe, uds] = afinarTabla(analisis, marco, tablaDetectada())!.columnas;
    // Izquierda: el texto arranca en 11,2 y la casilla en 10,25 → 0,95; nada por la derecha.
    expect(ref.relleno!.izquierda).toBeCloseTo(0.95, 1);
    expect(ref.relleno!.derecha).toBe(0);
    // Derecha: acaba en 79,5 y la casilla en 80,25 → 0,75; nada por la izquierda.
    expect(importe.relleno!.derecha).toBeCloseTo(0.75, 1);
    expect(importe.relleno!.izquierda).toBe(0);
    // Centrada justo en medio: sin relleno.
    expect(uds.relleno!.izquierda).toBe(0);
    expect(uds.relleno!.derecha).toBe(0);
  });

  it('mide el paso de las filas', () => {
    const marco = medirMarcoTabla(papelConMarco(), PX, tablaDetectada(), items);
    const tabla = afinarTabla(analisis, marco, tablaDetectada())!;
    expect(tabla.filas!.alto).toBeCloseTo(5.2, 2);
  });

  it('descubre la columna sin título que la detección ignoraba (un descuento «5,0 %»)', () => {
    const conDescuento = [
      ...items,
      ...[0, 1, 2].map(i => item('5,0 %', 96, 61.1 + i * 5.2, 8)),
    ];
    // Una raya más: la columna «UDS» se parte en dos casillas.
    const p = papelConMarco();
    rayaV(p, 90, 60.5, 150);
    const tabla0 = { ...tablaDetectada() };
    const marco = medirMarcoTabla(p, PX, tabla0, conDescuento);
    const tabla = afinarTabla({ pagina: { items: conDescuento }, campos: [] } as never, marco, tablaDetectada());
    // Salvo que no cuadre: entonces no se toca. Lo que no puede pasar es
    // inventarse una columna con una clave que no es.
    for (const c of tabla!.columnas) {
      expect(c.clave === null || ['ref', 'importe', 'uds', 'descuento_pct'].includes(c.clave)).toBe(true);
    }
  });

  it('sin marco devuelve la tabla sin conservar el diseño (como siempre)', () => {
    const tabla = afinarTabla(analisis, null, tablaDetectada())!;
    expect(tablaConservada(tabla)).toBe(false);
    expect(tabla.columnas).toHaveLength(3);
  });

  it('sin tabla devuelve null', () => {
    expect(afinarTabla(analisis, null, null)).toBeNull();
  });
});

describe('alineacionDeColumna', () => {
  const caja = { desde: 40, hasta: 80 };

  it('izquierda: arrancan todos en el mismo sitio aunque midan distinto', () => {
    expect(alineacionDeColumna([{ x: 41, ancho: 10 }, { x: 41, ancho: 5 }, { x: 41, ancho: 20 }], caja)).toBe('left');
  });

  it('derecha: acaban todos en el mismo sitio', () => {
    expect(alineacionDeColumna([{ x: 70, ancho: 9 }, { x: 74, ancho: 5 }, { x: 60, ancho: 19 }], caja)).toBe('right');
  });

  it('centro: comparten el centro', () => {
    expect(alineacionDeColumna([{ x: 55, ancho: 10 }, { x: 57, ancho: 6 }, { x: 52, ancho: 16 }], caja)).toBe('center');
  });

  it('un texto que se mueve más de medio milímetro por fila no está alineado a ningún borde: izquierda', () => {
    expect(alineacionDeColumna([{ x: 41, ancho: 10 }, { x: 60, ancho: 5 }, { x: 47, ancho: 17 }], caja)).toBe('left');
  });

  it('sin textos, izquierda', () => {
    expect(alineacionDeColumna([], caja)).toBe('left');
  });
});

describe('rellenoDeColumna', () => {
  const caja = { desde: 40, hasta: 80 };

  it('izquierda: sangra por la izquierda; derecha: por la derecha', () => {
    expect(rellenoDeColumna([{ x: 40.8, ancho: 10 }], caja, 'left', 0)).toMatchObject({ izquierda: 0.8, derecha: 0 });
    expect(rellenoDeColumna([{ x: 68, ancho: 10.9 }], caja, 'right', 0)).toMatchObject({ izquierda: 0, derecha: 1.1 });
  });

  it('centrada fuera de su sitio: el relleno la corre hacia el lado que le falta', () => {
    // Centro del texto en 61 y de la casilla en 60 → un milímetro a la derecha:
    // 2 mm de relleno a la izquierda lo reproducen.
    expect(rellenoDeColumna([{ x: 58, ancho: 6 }], caja, 'center', 0)).toMatchObject({ izquierda: 2, derecha: 0 });
    expect(rellenoDeColumna([{ x: 56, ancho: 6 }], caja, 'center', 0)).toMatchObject({ izquierda: 0, derecha: 2 });
  });

  it('nunca quita el sitio que necesita el texto más ancho (se partiría en dos líneas)', () => {
    // Casilla de 7 mm, texto de 6,17: caben 0,68 de relleno y no más, por
    // mucho que el impreso corra el texto 1,2 mm.
    const estrecha = { desde: 168.63, hasta: 175.68 };
    const r = rellenoDeColumna([{ x: 169.8, ancho: 6.17 }, { x: 171.3, ancho: 3.3 }], estrecha, 'center', 0)!;
    expect(estrecha.hasta - estrecha.desde - (r.izquierda + r.derecha)).toBeGreaterThanOrEqual(6.17);
  });

  it('el desvío vertical despreciable se queda en cero', () => {
    expect(rellenoDeColumna([{ x: 41, ancho: 5 }], caja, 'left', 0.02)!.desvioY).toBe(0);
    expect(rellenoDeColumna([{ x: 41, ancho: 5 }], caja, 'left', -0.26)!.desvioY).toBe(-0.26);
  });
});

describe('el paso de fila', () => {
  const columnaDe = (i: ItemTexto) => (i.x < 40 ? 0 : i.x < 80 ? 1 : 2);

  /** Filas cuyo paso alterna 5,16 · 5,16 · 5,25 (como un programa que redondea en su unidad). */
  function muestra() {
    const items: ItemTexto[] = [];
    const posiciones: number[] = [];
    const dobles: number[] = []; // índices de filas con una continuación debajo
    let y = 61;
    for (let i = 0; i < 13; i++) {
      posiciones.push(y);
      items.push(item('A', 11, y, 8), item('9,99', 70, y, 9), item('1', 95, y, 2));
      if (i === 4 || i === 8) {
        items.push(item('continuación', 11, y + 3.05, 20)); // sólo una columna: no es fila de datos
        dobles.push(i);
        y += 8.24;
      } else {
        y += i % 3 === 2 ? 5.25 : 5.16;
      }
    }
    return { items, posiciones, dobles };
  }

  it('el paso medio de las simples cuadra con el largo total de la tabla, no con el valor más repetido', () => {
    const { items, posiciones } = muestra();
    const m = medirFilas(items, columnaDe, 60.5)!;
    // La mediana daría 5,16: veinte filas más abajo ya son 0,4 mm de error.
    expect(m.alto).toBeGreaterThan(5.165);
    expect(m.alto).toBeLessThan(5.2);
    expect(m.altoDosLineas).toBeGreaterThan(8.2);
    expect(m.altoDosLineas).toBeLessThan(8.28);

    // Reproducir la tabla con esos pasos deja la última fila donde está.
    let predicha = posiciones[0];
    const dobles = new Set([4, 8]);
    for (let i = 0; i + 1 < posiciones.length; i++) predicha += dobles.has(i) ? m.altoDosLineas! : m.alto;
    expect(Math.abs(predicha - posiciones[posiciones.length - 1])).toBeLessThan(0.05);
  });

  it('un salto atípico (una fila de título entre dos de datos) no arrastra el paso', () => {
    const items: ItemTexto[] = [];
    let y = 61;
    for (let i = 0; i < 8; i++) {
      items.push(item('A', 11, y, 8), item('9,99', 70, y, 9), item('1', 95, y, 2));
      y += i === 3 ? 12 : 5.2; // un salto de 12 mm
    }
    const m = medirFilas(items, columnaDe, 60.5)!;
    expect(m.alto).toBeCloseTo(5.2, 1);
  });

  it('con menos de dos filas de datos no se puede medir', () => {
    expect(medirFilas([item('A', 11, 61, 8), item('9', 70, 61, 2)], columnaDe, 60.5)).toBeNull();
  });

  it('estiloDeFilas: una fila de una línea y la de dos dan interlineado y relleno coherentes', () => {
    const { lineHeight, arriba, abajo } = estiloDeFilas(
      { alto: 5.185, altoDosLineas: 8.248, sangriaTexto: 0.566, altoTexto: 3.594 }, 9.12,
    );
    const cuerpoMm = 9.12 * 25.4 / 72;
    const linea = lineHeight * cuerpoMm;
    // Una línea = interlineado + relleno; dos = 2 interlineados + relleno.
    expect(linea + arriba + abajo).toBeCloseTo(5.185, 2);
    expect(2 * linea + arriba + abajo).toBeCloseTo(8.248, 2);
  });
});

// ------------------------------------------------------------
// Rejillas
// ------------------------------------------------------------

describe('afinarRejilla', () => {
  /** Un desglose de tres columnas con las rayas en 12 · 45 · 72 y tres renglones. */
  function rejilla(): RejillaDetectada {
    return {
      id: 'rejilla-impuestos', fuente: 'impuestos',
      x: 12, y: 210, ancho: 60, alto: 30, yPrimerRenglon: 218, altoRenglon: 5,
      // Cortadas por la mitad del hueco entre títulos, como las deja la detección:
      // la frontera de en medio cae en 42, no en la raya de 45,25.
      columnas: [
        { clave: 'nombre', cabecera: 'IMPUESTO', x: 12, ancho: 30, alineacion: 'left' },
        { clave: 'base', cabecera: 'BASE', x: 42, ancho: 30, alineacion: 'right' },
      ],
      celdasMuestra: [0, 1, 2].flatMap(i => [
        { x: 12.9, y: 218 + i * 5, ancho: 9, alto: 3.6 },
        { x: 72 - 0.8 - 7, y: 218 + i * 5, ancho: 7, alto: 3.6 },
      ]),
      contorno: { marco: false, renglones: false, columnas: false, grosor: 0.2 },
      cabecera: false, tamano: 9, negrita: false, cursiva: false, serif: false, color: '#000000',
    } as unknown as RejillaDetectada;
  }

  function papelConRayas(): PixelesRgba {
    const p = papel();
    [12, 45, 72].forEach(x => rayaV(p, x, 215, 237));
    return p;
  }

  it('lleva las fronteras de columna a las rayas impresas', () => {
    const r = afinarRejilla(rejilla(), papelConRayas(), PX);
    expect(r.columnas[0].x).toBeCloseTo(12.25, 0);
    expect(r.columnas[1].x).toBeCloseTo(45.25, 0);
    expect(r.columnas[1].x + r.columnas[1].ancho).toBeCloseTo(72.25, 0);
  });

  it('mide el relleno de cada columna con las cifras de la muestra', () => {
    const r = afinarRejilla(rejilla(), papelConRayas(), PX);
    expect(r.columnas[0].relleno!.izquierda).toBeCloseTo(0.65, 1);
    expect(r.columnas[0].relleno!.derecha).toBe(0);
    // El texto acaba en 71,2 y la raya está en 72,25.
    expect(r.columnas[1].relleno!.derecha).toBeCloseTo(1.05, 1);
    expect(r.columnas[1].relleno!.izquierda).toBe(0);
  });

  it('la cima del primer renglón sube lo que sobra del renglón sobre el texto', () => {
    const r = afinarRejilla(rejilla(), papelConRayas(), PX);
    // (5 − 3,6) / 2 = 0,7 mm por encima de donde empieza el texto.
    expect(r.yPrimerRenglon).toBeCloseTo(218 - 0.7, 2);
  });

  it('sin rayas en el papel deja las columnas donde estaban', () => {
    const r = afinarRejilla(rejilla(), papel(), PX);
    expect(r.columnas[1].x).toBe(42);
    expect(r.columnas[0].ancho).toBe(30);
  });

  it('si dos fronteras cayeran en la misma raya, no se toca ninguna', () => {
    const p = papel();
    rayaV(p, 45, 215, 237); // una sola raya para tres fronteras que caen a menos de 4 mm de ella
    const r = rejilla();
    r.columnas = [
      { clave: 'a', cabecera: 'A', x: 43, ancho: 1.5, alineacion: 'left' },
      { clave: 'b', cabecera: 'B', x: 44.5, ancho: 1.5, alineacion: 'right' },
    ];
    const afinada = afinarRejilla(r, p, PX);
    expect(afinada.columnas.map(c => [c.x, c.ancho])).toEqual([[43, 1.5], [44.5, 1.5]]);
  });

  it('una rejilla dibujada a mano (sin cifras de muestra) no se toca', () => {
    const r = { ...rejilla(), celdasMuestra: [] };
    expect(afinarRejilla(r, papelConRayas(), PX)).toBe(r);
  });
});

// ------------------------------------------------------------
// El relleno por columna: saneado y llegada al PDF
// ------------------------------------------------------------

describe('rellenosDeColumnas', () => {
  it('conserva las entradas válidas de columnas que existen', () => {
    const r = rellenosDeColumnas({ alignment: {}, padding: { 0: { top: 1, right: 0, bottom: 1, left: 0.6 }, 1: { top: 1, right: 0.5, bottom: 1, left: 0 } } }, 2);
    expect(r).toEqual({ 0: { top: 1, right: 0, bottom: 1, left: 0.6 }, 1: { top: 1, right: 0.5, bottom: 1, left: 0 } });
  });

  it('descarta lo roto: negativos, no numéricos, columnas que no existen', () => {
    const r = rellenosDeColumnas({
      padding: {
        0: { top: 1, right: -1, bottom: 1, left: 0 },
        1: { top: 'x', right: 0, bottom: 0, left: 0 },
        2: { top: 1, right: 1, bottom: 1, left: 1 },
        7: { top: 1, right: 1, bottom: 1, left: 1 },
        '-1': { top: 1, right: 1, bottom: 1, left: 1 },
      },
    }, 3);
    expect(r).toEqual({ 2: { top: 1, right: 1, bottom: 1, left: 1 } });
  });

  it('sin relleno por columna, undefined', () => {
    expect(rellenosDeColumnas({ alignment: { 0: 'left' } }, 2)).toBeUndefined();
    expect(rellenosDeColumnas(undefined, 2)).toBeUndefined();
    expect(rellenosDeColumnas({ padding: [] }, 2)).toBeUndefined();
  });

  it('normalizarPlantilla no se lo lleva por delante', () => {
    const cuadro = { top: 1, right: 0, bottom: 1, left: 0.6 };
    const plantilla = {
      basePdf: { width: 210, height: 297, padding: [0, 0, 0, 0] },
      schemas: [[{
        name: 'lineas', type: 'table', position: { x: 10, y: 60 }, width: 100, height: 40,
        head: ['A', 'B'], headWidthPercentages: [50, 50], showHead: false, content: '[]',
        columnStyles: { alignment: { 0: 'left', 1: 'right' }, padding: { 0: cuadro } },
      }]],
    } as unknown as Template;
    const tabla = normalizarPlantilla(plantilla).schemas[0][0] as unknown as { columnStyles: { padding?: Record<string, unknown>; alignment: Record<string, string> } };
    expect(tabla.columnStyles.padding).toEqual({ 0: cuadro });
    expect(tabla.columnStyles.alignment).toEqual({ 0: 'left', 1: 'right' });
  });
});

describe('el relleno de cada columna llega al PDF', () => {
  beforeAll(() => {
    globalThis.fetch = (async (entrada: RequestInfo | URL) => {
      const archivo = readFileSync(join(process.cwd(), 'public', String(entrada).replace(/^\//, '')));
      return new Response(new Uint8Array(archivo), { status: 200 });
    }) as typeof fetch;
  });

  // pdfme sólo conoce un relleno para toda la tabla. `scripts/parchear-pdfme-tabla.mjs`
  // le enseña el de cada columna; si alguien instala sin el parche (o una
  // versión nueva de pdfme cambia el código que se parchea), esta prueba lo
  // dice en vez de dejar que las plantillas salgan con el texto corrido.
  it('el texto cae a la distancia de la raya que dice cada columna', async () => {
    const [{ generate }, esquemas, fuentes] = await Promise.all([
      import('@pdfme/generator'), import('@pdfme/schemas'), cargarFuentes('roboto'),
    ]);
    const estilo = {
      fontName: 'sans', alignment: 'left', verticalAlignment: 'top', fontSize: 10, lineHeight: 1, characterSpacing: 0,
      fontColor: '#000000', backgroundColor: '', borderColor: '#000000',
      borderWidth: { top: 0, right: 0, bottom: 0, left: 0 }, padding: { top: 0, right: 0, bottom: 0, left: 0 },
      alternateBackgroundColor: '',
    };
    const plantilla = {
      basePdf: { width: 210, height: 297, padding: [0, 0, 0, 0] },
      schemas: [[{
        name: 'lineas', type: 'table', position: { x: 20, y: 20 }, width: 100, height: 40,
        content: '[]', showHead: false, repeatHead: false, head: ['A', 'B'], headWidthPercentages: [50, 50],
        tableStyles: { borderColor: '#000000', borderWidth: 0 }, headStyles: estilo, bodyStyles: estilo,
        columnStyles: {
          alignment: { 0: 'left', 1: 'right' },
          padding: { 0: { top: 0, right: 0, bottom: 0, left: 5 }, 1: { top: 0, right: 7, bottom: 0, left: 0 } },
        },
      }]],
    } as unknown as Template;

    const bytes = await generate({
      template: plantilla,
      inputs: [{ lineas: JSON.stringify([['Izq', 'Der']]) }],
      plugins: { text: esquemas.text, table: esquemas.table },
      options: { font: fuentes },
    });

    /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
    const pdfjs: any = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: false, isEvalSupported: false }).promise;
    const contenido = await (await doc.getPage(1)).getTextContent();
    const MM = 25.4 / 72;
    const textos = contenido.items as { str: string; transform: number[]; width: number }[];
    const izq = textos.find(t => t.str === 'Izq')!;
    const der = textos.find(t => t.str === 'Der')!;

    // Columna izquierda: 20 mm de la tabla + 5 de relleno.
    expect(izq.transform[4] * MM).toBeCloseTo(25, 0);
    // Columna derecha: la tabla acaba en 120 y el relleno de la derecha es 7.
    expect((der.transform[4] + der.width) * MM).toBeCloseTo(113, 0);
  });
});

// ------------------------------------------------------------
// Porcentajes
// ------------------------------------------------------------

describe('leerPorcentaje y presentar sobre porcentajes', () => {
  it('lee el valor y cuántos decimales traía', () => {
    expect(leerPorcentaje('3%')).toEqual({ valor: 3, decimales: 0 });
    expect(leerPorcentaje('5,0 %')).toEqual({ valor: 5, decimales: 1 });
    expect(leerPorcentaje('-2,5%')).toEqual({ valor: -2.5, decimales: 1 });
    expect(leerPorcentaje('3,0')).toBeNull();
    expect(leerPorcentaje('21 euros')).toBeNull();
  });

  it('el IGIC «3%» se escribe como «3,0», que es lo que imprime el impreso', () => {
    expect(presentar('3%', { decimales: 1, simbolo: 'sin' })).toBe('3,0');
    expect(presentar('7%', { decimales: 1, simbolo: 'sin' })).toBe('7,0');
    expect(presentar('15%', { decimales: 1, simbolo: 'sin' })).toBe('15,0');
  });

  it('un descuento «5,0 %» conserva el símbolo si no se pide quitarlo', () => {
    expect(presentar('5,0 %', { decimales: 1 })).toBe('5,0%');
  });

  it('«—» y el cero cuentan como «sin descuento» cuando se oculta el cero', () => {
    expect(presentar('—', { ocultarSiCero: true, decimales: 1 })).toBe('');
    expect(presentar('0%', { ocultarSiCero: true, decimales: 1 })).toBe('');
    expect(presentar('5%', { ocultarSiCero: true, decimales: 1 })).toBe('5,0%');
  });

  it('sin formato activo, el dato tal cual', () => {
    expect(presentar('3%', undefined)).toBe('3%');
  });
});

// ------------------------------------------------------------
// El formato de los datos, deducido del impreso
// ------------------------------------------------------------

describe('presentacionDeColumna', () => {
  // Lo que entrega el programa → lo que escribe ese impreso.
  const escribe = (clave: string, muestra: string[], hayVacios: boolean, dato: string) =>
    presentar(dato, presentacionDeColumna(clave, muestra, hayVacios));

  it('un importe sin el euro en la muestra se imprime sin el euro y con sus decimales', () => {
    expect(escribe('precio', ['1,10', '1,22', '0,96'], false, '1,10 €')).toBe('1,10');
    expect(escribe('importe_total', ['13,20', '7,32'], false, '13,20 €')).toBe('13,20');
  });

  it('un importe con el euro en la muestra no se toca: el programa ya lo escribe igual', () => {
    expect(presentacionDeColumna('precio', ['1,10 €', '1,22 €'], false)).toBeNull();
  });

  it('el tipo de impuesto «3,0» (sin el signo) se escribe así, no «3%»', () => {
    expect(escribe('impuesto_pct', ['3,0', '7,0', '15,0', '0,0'], false, '3%')).toBe('3,0');
    expect(escribe('impuesto_pct', ['3,0', '7,0', '15,0', '0,0'], false, '15%')).toBe('15,0');
    expect(escribe('impuesto_pct', ['3,0', '7,0', '15,0', '0,0'], false, '0%')).toBe('0,0');
  });

  it('un descuento «5,0 %» con espacio se escribe con espacio, y sin descuento no se imprime nada', () => {
    const muestra = ['5,0 %', '5,0 %'];
    expect(escribe('descuento_pct', muestra, true, '5%')).toBe('5,0 %');
    expect(escribe('descuento_pct', muestra, true, '—')).toBe('');
    expect(escribe('descuento_pct', muestra, true, '12,5%')).toBe('12,5 %');
  });

  it('un porcentaje «5%» sin decimales y sin huecos ya es como lo entrega el programa', () => {
    expect(presentacionDeColumna('descuento_pct', ['5%', '10%'], false)).toBeNull();
  });

  it('unas unidades «12,00» llevan decimales aunque el programa entregue «12»', () => {
    expect(escribe('uds_linea', ['12,00', '6,00', '4,00'], false, '12')).toBe('12,00');
    expect(escribe('uds_linea', ['12,00', '6,00', '4,00'], false, '4,5')).toBe('4,50');
  });

  it('unas cantidades enteras no se tocan', () => {
    expect(presentacionDeColumna('cajas', ['1', '0', '2'], false)).toBeNull();
  });

  it('las columnas de las que no se sabe qué dato llevan no se tocan', () => {
    expect(presentacionDeColumna('ref', ['13009-8436048965278'], false)).toBeNull();
    expect(presentacionDeColumna('descripcion', ['ART. FIL. BLANCO'], false)).toBeNull();
    expect(presentacionDeColumna(null, ['1,10'], false)).toBeNull();
    expect(presentacionDeColumna('precio', [], false)).toBeNull();
  });

  it('el desglose de impuestos: base y cuota sin euro, tipo sin signo', () => {
    expect(escribe('base', ['109,03', '15,00'], false, '109,03 €')).toBe('109,03');
    expect(escribe('cuota', ['3,27', '0,00'], false, '3,27 €')).toBe('3,27');
    expect(escribe('tipo', ['0,0', '3,0', '15,0'], false, '3%')).toBe('3,0');
  });
});

describe('afinarRejilla: el formato de cada columna', () => {
  it('lo deduce de los textos que había en las casillas de muestra', () => {
    const celdas = [0, 1, 2].flatMap(i => [
      { x: 12.9, y: 218 + i * 5, ancho: 9, alto: 3.6 },
      { x: 60, y: 218 + i * 5, ancho: 10, alto: 3.6 },
    ]);
    const rejilla = {
      id: 'rejilla-impuestos', fuente: 'impuestos',
      x: 12, y: 210, ancho: 60, alto: 30, yPrimerRenglon: 218, altoRenglon: 5,
      columnas: [
        { clave: 'nombre', cabecera: 'IMPUESTO', x: 12, ancho: 30, alineacion: 'left' },
        { clave: 'base', cabecera: 'BASE', x: 42, ancho: 30, alineacion: 'right' },
      ],
      celdasMuestra: celdas,
      contorno: { marco: false, renglones: false, columnas: false, grosor: 0.2 },
      cabecera: false, tamano: 9, negrita: false, cursiva: false, serif: false, color: '#000000',
    } as unknown as RejillaDetectada;
    const textos = [
      ...[0, 1, 2].map(i => item('I.G.I.C.', 12.9, 218 + i * 5, 9, 3.6)),
      ...[['15,00', 0], ['109,03', 1], ['14,93', 2]].map(([t, i]) => item(String(t), 60, 218 + Number(i) * 5, 10, 3.6)),
    ];
    const p = papel();
    [12, 45, 72].forEach(x => rayaV(p, x, 215, 237));

    const r = afinarRejilla(rejilla, p, PX, textos);
    expect(r.columnas[0].presentacion).toBeUndefined();      // «I.G.I.C.» es texto: no se toca
    expect(r.columnas[1].presentacion).toEqual({ simbolo: 'sin', decimales: 2 });
    expect(presentar('109,03 €', r.columnas[1].presentacion)).toBe('109,03');
  });
});
