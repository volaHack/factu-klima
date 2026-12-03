import { describe, expect, it } from 'vitest';
import type { PixelesRgba } from './borradoFino';
import { datosDelOriginal, lineasDelOriginal, medirFidelidad, peoresZonas, renglonesDeRejilla, valorCrudo } from './fidelidad';
import type { CampoDetectado, ItemTexto, RejillaDetectada, TablaDetectada } from './tipos';

const PX = 4; // píxeles por mm

function papel(anchoMm = 100, altoMm = 100): PixelesRgba {
  const width = anchoMm * PX, height = altoMm * PX;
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
const con = (...rects: [number, number, number, number][]) => { const p = papel(); rects.forEach(r => rect(p, ...r)); return p; };

describe('medirFidelidad', () => {
  it('dos páginas iguales puntúan 100', () => {
    const f = medirFidelidad(con([10, 10, 50, 14]), con([10, 10, 50, 14]), PX);
    expect(f.puntuacion).toBe(100);
    expect(f.faltan).toBe(0);
    expect(f.sobran).toBe(0);
  });

  it('un corrimiento dentro de la tolerancia (un píxel) cuenta como lo mismo', () => {
    const a = con([10, 10, 50, 14]);
    const b = con([10 + 1 / PX, 10, 50 + 1 / PX, 14]);
    expect(medirFidelidad(a, b, PX).puntuacion).toBe(100);
  });

  it('un corrimiento de un milímetro ya se nota', () => {
    const f = medirFidelidad(con([10, 10, 50, 14]), con([10, 11.5, 50, 15.5]), PX);
    expect(f.puntuacion).toBeLessThan(100);
    expect(f.faltan).toBeGreaterThan(0);
    expect(f.sobran).toBeGreaterThan(0);
  });

  it('falta lo que está en el original y no en lo generado; sobra al revés', () => {
    const soloOriginal = medirFidelidad(con([10, 10, 50, 14]), papel(), PX);
    expect(soloOriginal.sobran).toBe(0);
    expect(soloOriginal.faltan).toBeGreaterThan(0);
    expect(soloOriginal.puntuacion).toBe(0);
    const soloGenerado = medirFidelidad(papel(), con([10, 10, 50, 14]), PX);
    expect(soloGenerado.faltan).toBe(0);
    expect(soloGenerado.sobran).toBeGreaterThan(0);
  });

  it('dos hojas en blanco son idénticas', () => {
    expect(medirFidelidad(papel(), papel(), PX).puntuacion).toBe(100);
  });

  it('puntúa más alto lo que se parece más', () => {
    const original = con([10, 10, 50, 14], [10, 30, 50, 34], [10, 50, 50, 54]);
    const casi = con([10, 10, 50, 14], [10, 30, 50, 34]);                       // falta una línea
    const poco = con([10, 70, 50, 74]);                                          // nada que ver
    expect(medirFidelidad(original, casi, PX).puntuacion).toBeGreaterThan(medirFidelidad(original, poco, PX).puntuacion);
  });

  it('dice DÓNDE falla: la peor zona es la del fallo', () => {
    // Todo igual salvo un bloque abajo a la derecha.
    const original = con([10, 10, 30, 14], [70, 80, 95, 90]);
    const generado = con([10, 10, 30, 14]);
    const f = medirFidelidad(original, generado, PX);
    const peor = peoresZonas(f, 1)[0];
    expect(peor.columna).toBe(3);
    expect(peor.fila).toBe(5);
    expect(peor.x).toBeGreaterThan(60);
    expect(peor.y).toBeGreaterThan(70);
    // Las zonas sin diferencias no salen entre las peores.
    expect(peoresZonas(f, 10).every(z => z.faltan + z.sobran > 0)).toBe(true);
  });

  it('el mapa pinta en gris lo que coincide, en azul lo que falta y en rojo lo que sobra', () => {
    const f = medirFidelidad(con([10, 10, 20, 14], [40, 10, 50, 14]), con([10, 10, 20, 14], [70, 10, 80, 14]), PX, { mapa: true });
    const color = (xMm: number, yMm: number) => {
      const i = (Math.round(yMm * PX) * f.ancho + Math.round(xMm * PX)) * 4;
      return [f.mapa![i], f.mapa![i + 1], f.mapa![i + 2]];
    };
    expect(color(15, 12)).toEqual([170, 170, 170]);  // coincide
    expect(color(45, 12)).toEqual([50, 100, 255]);   // falta
    expect(color(75, 12)).toEqual([255, 60, 60]);    // sobra
    expect(color(60, 60)).toEqual([255, 255, 255]);  // papel
  });

  it('sin pedirlo no se gasta memoria en el mapa', () => {
    expect(medirFidelidad(papel(), papel(), PX).mapa).toBeUndefined();
  });

  it('si miden distinto (un píxel de redondeo) compara lo común sin romperse', () => {
    const a = papel(100, 100);
    const b = { ...papel(101, 100) };
    expect(() => medirFidelidad(a, b, PX)).not.toThrow();
  });

  it('la cuadrícula se puede cambiar', () => {
    expect(medirFidelidad(papel(), papel(), PX, { cuadricula: { columnas: 2, filas: 3 } }).zonas).toHaveLength(6);
    expect(medirFidelidad(papel(), papel(), PX).zonas).toHaveLength(24);
  });
});

// ------------------------------------------------------------
// Los datos del original
// ------------------------------------------------------------

const item = (texto: string, x: number, y: number, ancho = 10, alto = 3.5): ItemTexto => ({
  texto, x, y, ancho, alto, tamano: 9, fuente: 'Arial', negrita: false, cursiva: false, serif: false, monoespaciada: false, color: '#000000',
});

describe('valorCrudo', () => {
  it('quita lo que pone el formato alrededor del dato', () => {
    expect(valorCrudo({ clave: 'doc_tipo', formato: '{doc_tipo} VENTA', valorOriginal: 'FACTURA VENTA' })).toBe('FACTURA');
    expect(valorCrudo({ clave: 'doc_numero', formato: 'Nº {doc_numero}', valorOriginal: 'Nº 26/001' })).toBe('26/001');
  });

  it('sin formato, o si no encaja, el valor tal cual', () => {
    expect(valorCrudo({ clave: 'doc_tipo', valorOriginal: 'FACTURA' })).toBe('FACTURA');
    expect(valorCrudo({ clave: 'doc_tipo', formato: '{doc_tipo} VENTA', valorOriginal: 'ALBARÁN' })).toBe('ALBARÁN');
    expect(valorCrudo({ clave: null, formato: '{x}', valorOriginal: 'a' })).toBe('a');
  });

  it('un formato con caracteres especiales no rompe la expresión', () => {
    expect(valorCrudo({ clave: 'a', formato: '({a}) [x]+', valorOriginal: '(hola) [x]+' })).toBe('hola');
  });
});

describe('lineasDelOriginal', () => {
  const tabla = {
    x: 10, ancho: 100, y: 50, altoCabecera: 8, altoFila: 5, altoTotal: 60, filasOriginales: 4, estilo: {},
    columnas: [
      { clave: 'ref', cabecera: 'REF', x: 10, ancho: 30, alineacion: 'left' },
      { clave: 'descripcion', cabecera: 'DESC', x: 40, ancho: 40, alineacion: 'left' },
      { clave: 'importe_total', cabecera: 'TOTAL', x: 80, ancho: 30, alineacion: 'right' },
    ],
  } as unknown as TablaDetectada;

  it('lee cada fila con el texto de cada columna', () => {
    const filas = lineasDelOriginal(tabla, [
      item('REF', 12, 52), item('DESC', 45, 52), item('TOTAL', 90, 52),               // cabecera: no es una fila
      item('A-1', 12, 60), item('Tornillo', 45, 60), item('13,20', 95, 60, 8),
      item('A-2', 12, 65), item('Tuerca', 45, 65), item('7,32', 95, 65, 6),
    ]);
    expect(filas).toEqual([
      { ref: 'A-1', descripcion: 'Tornillo', importe_total: '13,20' },
      { ref: 'A-2', descripcion: 'Tuerca', importe_total: '7,32' },
    ]);
  });

  it('une la continuación de una descripción que envolvió con su fila', () => {
    const filas = lineasDelOriginal(tabla, [
      item('A-1', 12, 60), item('Tornillo de acero', 45, 60, 30), item('13,20', 95, 60, 8),
      item('inoxidable', 45, 63.1, 15),
      item('A-2', 12, 69), item('Tuerca', 45, 69), item('7,32', 95, 69, 6),
    ]);
    expect(filas).toHaveLength(2);
    expect(filas[0].descripcion).toBe('Tornillo de acero inoxidable');
  });

  it('una descripción que envuelve en tres renglones también se encadena', () => {
    const filas = lineasDelOriginal(tabla, [
      item('A-1', 12, 60), item('uno', 45, 60), item('1,00', 95, 60, 6),
      item('dos', 45, 63.1), item('tres', 45, 66.2),
    ]);
    expect(filas).toHaveLength(1);
    expect(filas[0].descripcion).toBe('uno dos tres');
  });

  it('un título de grupo suelto es una fila con una sola columna', () => {
    const filas = lineasDelOriginal(tabla, [
      item('PEDIDO 26/2396', 45, 60, 30),
      item('A-1', 12, 65), item('Tornillo', 45, 65), item('13,20', 95, 65, 8),
    ]);
    expect(filas).toEqual([
      { descripcion: 'PEDIDO 26/2396' },
      { ref: 'A-1', descripcion: 'Tornillo', importe_total: '13,20' },
    ]);
  });

  it('reproduce el hueco que deja el original tras un título de grupo, con renglones en blanco', () => {
    // El título («PEDIDO…») está a 8 mm de la primera línea en vez de a 5: hay un renglón en blanco en medio.
    const filas = lineasDelOriginal(tabla, [
      item('PEDIDO 26/2396', 45, 60, 30),
      item('A-1', 12, 68), item('Tornillo', 45, 68), item('13,20', 95, 68, 8),
      item('A-2', 12, 73), item('Tuerca', 45, 73), item('7,32', 95, 73, 6),
    ]);
    expect(filas[0].descripcion).toBe('PEDIDO 26/2396\n');
    // Las filas a paso normal no llevan nada de más.
    expect(filas[1].descripcion).toBe('Tornillo');
  });

  it('no inventa huecos donde el paso es el normal', () => {
    const filas = lineasDelOriginal(tabla, [
      item('A-1', 12, 60), item('Tornillo', 45, 60), item('13,20', 95, 60, 8),
      item('A-2', 12, 65), item('Tuerca', 45, 65), item('7,32', 95, 65, 6),
      item('A-3', 12, 70), item('Clavo', 45, 70), item('1,00', 95, 70, 6),
    ]);
    expect(filas.map(f => f.descripcion)).toEqual(['Tornillo', 'Tuerca', 'Clavo']);
  });

  it('no coge lo que está fuera de la tabla', () => {
    expect(lineasDelOriginal(tabla, [item('Pie de página', 12, 200), item('Encima', 12, 20)])).toEqual([]);
  });

  it('con el marco medido empieza donde empieza el cuerpo del marco', () => {
    const conMarco = { ...tabla, marco: { divisores: [], cuerpoY: 62, cuerpoYFin: 105, huella: '' } } as TablaDetectada;
    const filas = lineasDelOriginal(conMarco, [item('A-1', 12, 60), item('B-2', 12, 66)]);
    expect(filas).toEqual([{ ref: 'B-2' }]);
  });
});

describe('renglonesDeRejilla y datosDelOriginal', () => {
  const rejilla = {
    id: 'rejilla-impuestos', fuente: 'impuestos',
    columnas: [
      { clave: 'nombre', cabecera: 'IMPUESTO', x: 10, ancho: 30, alineacion: 'left' },
      { clave: 'base', cabecera: 'BASE', x: 40, ancho: 30, alineacion: 'right' },
    ],
    celdasMuestra: [
      { x: 11, y: 200, ancho: 10, alto: 3.5 }, { x: 55, y: 200, ancho: 12, alto: 3.5 },
      { x: 11, y: 205, ancho: 10, alto: 3.5 }, { x: 55, y: 205, ancho: 12, alto: 3.5 },
    ],
  } as unknown as RejillaDetectada;

  const textos = [item('I.G.I.C.', 11, 200), item('109,03', 55, 200, 12), item('I.G.I.C.', 11, 205), item('14,93', 55, 205, 12)];

  it('lee cada renglón del desglose', () => {
    expect(renglonesDeRejilla(rejilla, textos)).toEqual([
      { nombre: 'I.G.I.C.', base: '109,03' },
      { nombre: 'I.G.I.C.', base: '14,93' },
    ]);
  });

  it('una rejilla sin celdas de muestra no da renglones', () => {
    expect(renglonesDeRejilla({ ...rejilla, celdasMuestra: [] }, textos)).toEqual([]);
  });

  it('datosDelOriginal junta campos, líneas y desglose; deja fuera los fijos y las imágenes', () => {
    const campo = (cambios: Partial<CampoDetectado>) => ({
      id: 'x', clave: null, tipo: 'texto', fijo: false, valorOriginal: '', ...cambios,
    }) as CampoDetectado;
    const datos = datosDelOriginal({
      campos: [
        campo({ clave: 'cliente_nombre', valorOriginal: 'Bar Paco' }),
        campo({ clave: 'doc_tipo', formato: '{doc_tipo} VENTA', valorOriginal: 'FACTURA VENTA' }),
        campo({ clave: 'doc_aviso_legal', fijo: true, valorOriginal: 'texto legal' }),
        campo({ clave: 'empresa_logo', tipo: 'imagen', valorOriginal: '' }),
        campo({ clave: null, valorOriginal: 'sin asignar' }),
      ],
      tabla: null,
      rejillas: [rejilla],
      pagina: { items: textos } as never,
    });
    expect(datos.campos).toEqual({ cliente_nombre: 'Bar Paco', doc_tipo: 'FACTURA' });
    expect(datos.lineas).toEqual([]);
    expect(datos.impuestos).toHaveLength(2);
    expect(datos.vencimientos).toEqual([]);
  });
});
