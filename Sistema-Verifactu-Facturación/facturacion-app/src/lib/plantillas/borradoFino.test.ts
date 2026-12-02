import { describe, expect, it } from 'vitest';
import { borrarTextoFino, hexARgb, textosProtegidos, type PixelesRgba } from './borradoFino';

/**
 * EL BORRADO FINO: SE VA EL DATO, SE QUEDA EL DISEÑO
 *
 * Tapar la zona del dato con un rectángulo del color del papel se llevaba por
 * delante lo que había debajo: la raya de columna que cruzaba la casilla, el
 * marco, la «:» de una etiqueta pegada al dato. Aquí se comprueba el
 * contrato de `borrarTextoFino` sobre píxeles sintéticos.
 */

const PX = 4; // píxeles por mm

function papel(anchoMm: number, altoMm: number): PixelesRgba {
  const width = Math.round(anchoMm * PX);
  const height = Math.round(altoMm * PX);
  return { width, height, data: new Uint8ClampedArray(width * height * 4).fill(255) };
}

function rect(p: PixelesRgba, x0: number, y0: number, x1: number, y1: number, valor = 0) {
  for (let y = Math.round(y0 * PX); y < Math.round(y1 * PX); y++) {
    for (let x = Math.round(x0 * PX); x < Math.round(x1 * PX); x++) {
      const i = (y * p.width + x) * 4;
      p.data[i] = p.data[i + 1] = p.data[i + 2] = valor;
    }
  }
}

const tinta = (p: PixelesRgba, xMm: number, yMm: number) => p.data[(Math.round(yMm * PX) * p.width + Math.round(xMm * PX)) * 4] < 100;
const copia = (p: PixelesRgba): PixelesRgba => ({ ...p, data: new Uint8ClampedArray(p.data) });

describe('borrarTextoFino', () => {
  it('borra el dato y conserva la raya de columna que cruza la casilla', () => {
    const origen = papel(100, 60);
    // Una raya vertical que cruza la casilla de arriba abajo y sigue por fuera.
    rect(origen, 49.5, 5, 50, 55);
    // El dato: un trazo de «texto» a la izquierda de la raya, dentro de la zona.
    rect(origen, 40, 28, 47, 31);
    const destino = copia(origen);

    const res = borrarTextoFino(
      destino, origen,
      [{ zona: { x: 38, y: 20, ancho: 20, alto: 20 }, relleno: [255, 255, 255] }],
      [], PX,
    );

    expect(tinta(destino, 43, 29.5)).toBe(false); // el dato se fue
    expect(tinta(destino, 49.75, 30)).toBe(true); // la raya se quedó
    expect(res.rayasVerticales).toBeGreaterThan(0);
  });

  it('una raya que NO sigue fuera de la zona es un trazo del dato y se borra', () => {
    const origen = papel(100, 60);
    // Un trazo vertical que ocupa la zona entera pero acaba en sus bordes.
    rect(origen, 45, 20, 45.5, 40);
    const destino = copia(origen);
    borrarTextoFino(
      destino, origen,
      [{ zona: { x: 38, y: 20, ancho: 20, alto: 20 }, relleno: [255, 255, 255] }],
      [], PX,
    );
    expect(tinta(destino, 45.25, 30)).toBe(false);
  });

  it('respeta los textos protegidos que caen dentro de la zona', () => {
    const origen = papel(100, 60);
    rect(origen, 40, 28, 47, 31); // el dato
    rect(origen, 50, 28, 53, 31); // la «:» de la etiqueta pegada al dato
    const destino = copia(origen);
    borrarTextoFino(
      destino, origen,
      [{ zona: { x: 38, y: 20, ancho: 20, alto: 20 }, relleno: [255, 255, 255] }],
      [{ x: 49.5, y: 27, ancho: 4.5, alto: 5 }], PX,
    );
    expect(tinta(destino, 43, 29.5)).toBe(false);
    expect(tinta(destino, 51.5, 29.5)).toBe(true);
  });

  it('pinta con el color de relleno que se le da, no con blanco fijo', () => {
    const origen = papel(100, 60);
    rect(origen, 40, 28, 47, 31);
    const destino = copia(origen);
    borrarTextoFino(
      destino, origen,
      [{ zona: { x: 38, y: 20, ancho: 20, alto: 20 }, relleno: [200, 210, 220] }],
      [], PX,
    );
    const i = (Math.round(29.5 * PX) * destino.width + Math.round(43 * PX)) * 4;
    expect([destino.data[i], destino.data[i + 1], destino.data[i + 2]]).toEqual([200, 210, 220]);
  });
});

describe('textosProtegidos', () => {
  const zona = { x: 30, y: 10, ancho: 20, alto: 5 };

  it('un texto que ninguna zona toca se protege entero', () => {
    const texto = { x: 60, y: 10, ancho: 10, alto: 5 };
    expect(textosProtegidos([texto], [zona])).toEqual([texto]);
  });

  it('un texto que la zona cubre casi del todo es el dato: no se protege', () => {
    expect(textosProtegidos([{ x: 31, y: 10.2, ancho: 18, alto: 4.6 }], [zona])).toEqual([]);
  });

  it('un dato que es la cola de una línea deja protegida la etiqueta de la izquierda', () => {
    // «NIF: A12345678»: la línea empieza en 10 y el dato desde 30.
    const linea = { x: 10, y: 10, ancho: 40, alto: 5 };
    const protegidas = textosProtegidos([linea], [zona]);
    expect(protegidas).toHaveLength(1);
    expect(protegidas[0].x).toBe(10);
    expect(protegidas[0].x + protegidas[0].ancho).toBeCloseTo(30, 5);
  });

  it('un roce de la holgura de un campo vecino no es del campo: se protege entero', () => {
    // La zona acaba en y=15 y el texto de abajo empieza en 14: lo roza un
    // milímetro de sus cinco de alto. No es su dato.
    const texto = { x: 35, y: 14, ancho: 10, alto: 5 };
    expect(textosProtegidos([texto], [zona])).toEqual([texto]);
  });

  it('un texto que la zona sólo muerde por un lado, a lo ancho, conserva el resto', () => {
    // Cubre toda la altura del texto pero sólo uno de los diez milímetros
    // de su ancho: es un trozo de la línea, y el resto de la línea se queda.
    const texto = { x: 49, y: 10, ancho: 10, alto: 5 };
    const protegidas = textosProtegidos([texto], [zona]);
    expect(protegidas).toHaveLength(1);
    expect(protegidas[0].x).toBeCloseTo(50, 5);
  });
});

describe('hexARgb', () => {
  it('lee #rrggbb y cae al blanco si el valor es raro', () => {
    expect(hexARgb('#ff8000')).toEqual([255, 128, 0]);
    expect(hexARgb('ff8000')).toEqual([255, 128, 0]);
    expect(hexARgb('rojo')).toEqual([255, 255, 255]);
  });
});
