import { describe, it, expect } from 'vitest';
import { cajaDeTinta, centrosDelMosaico, medidasDelMosaico, siluetaDeLogo } from './marcaFondo';

/** Una imagen RGBA de ancho × alto, con cada píxel dado por `pintar(x, y)`. */
function imagen(
  ancho: number,
  alto: number,
  pintar: (x: number, y: number) => [number, number, number, number],
): Uint8ClampedArray {
  const d = new Uint8ClampedArray(ancho * alto * 4);
  for (let y = 0; y < alto; y++) {
    for (let x = 0; x < ancho; x++) d.set(pintar(x, y), (y * ancho + x) * 4);
  }
  return d;
}

/** Un cuadrado de 6×6 «de tinta» en el centro de una imagen de 20×20. */
const dentro = (x: number, y: number) => x >= 7 && x < 13 && y >= 7 && y < 13;

describe('siluetaDeLogo', () => {
  it('con transparencia, la silueta es la opacidad, sea cual sea el color de la tinta', () => {
    for (const tinta of [[0, 0, 0], [255, 255, 255], [200, 30, 40]] as const) {
      const rgba = imagen(20, 20, (x, y) => (dentro(x, y) ? [...tinta, 255] : [0, 0, 0, 0]));
      const s = siluetaDeLogo(rgba, 20, 20);
      expect(s.alfa[10 * 20 + 10]).toBe(255);
      expect(s.alfa[2 * 20 + 2]).toBe(0);
    }
  });

  it('sin transparencia, negro sobre blanco: la tinta es lo que se aparta del fondo', () => {
    const rgba = imagen(20, 20, (x, y) => (dentro(x, y) ? [0, 0, 0, 255] : [255, 255, 255, 255]));
    const s = siluetaDeLogo(rgba, 20, 20);
    expect(s.alfa[10 * 20 + 10]).toBe(255);
    expect(s.alfa[2 * 20 + 2]).toBe(0);
  });

  it('sin transparencia, blanco sobre negro: sirve igual', () => {
    const rgba = imagen(20, 20, (x, y) => (dentro(x, y) ? [255, 255, 255, 255] : [0, 0, 0, 255]));
    const s = siluetaDeLogo(rgba, 20, 20);
    expect(s.alfa[10 * 20 + 10]).toBe(255);
    expect(s.alfa[2 * 20 + 2]).toBe(0);
  });

  it('sin transparencia y con un fondo que no es blanco (crema), el fondo es el del marco', () => {
    const rgba = imagen(20, 20, (x, y) => (dentro(x, y) ? [90, 20, 40, 255] : [245, 235, 215, 255]));
    const s = siluetaDeLogo(rgba, 20, 20);
    expect(s.alfa[10 * 20 + 10]).toBeGreaterThan(240);
    expect(s.alfa[2 * 20 + 2]).toBe(0);
  });

  it('el ruido del JPG sobre el fondo no cuenta como dibujo', () => {
    // Un fondo «casi blanco» que varía unos pocos niveles de un píxel a otro.
    const rgba = imagen(20, 20, (x, y) => {
      if (dentro(x, y)) return [0, 0, 0, 255];
      const r = 250 + ((x * 7 + y * 13) % 6);
      return [r, r, r, 255];
    });
    const s = siluetaDeLogo(rgba, 20, 20);
    const ruido = [...s.alfa].filter((_, i) => !dentro(i % 20, Math.floor(i / 20)));
    expect(Math.max(...ruido)).toBe(0);
  });

  it('los bordes suavizados quedan a medias, no escalonados', () => {
    // Un gris medio entre la tinta y el fondo: ni todo ni nada.
    const rgba = imagen(20, 20, (x, y) => {
      if (dentro(x, y)) return [0, 0, 0, 255];
      if (x === 6) return [150, 150, 150, 255];
      return [255, 255, 255, 255];
    });
    const borde = siluetaDeLogo(rgba, 20, 20).alfa[10 * 20 + 6];
    expect(borde).toBeGreaterThan(40);
    expect(borde).toBeLessThan(230);
  });

  it('una imagen vacía o con datos de menos no revienta', () => {
    expect(siluetaDeLogo(new Uint8ClampedArray(0), 0, 0).alfa.length).toBe(0);
    expect(siluetaDeLogo(new Uint8ClampedArray(8), 20, 20).alfa.every(v => v === 0)).toBe(true);
  });
});

describe('cajaDeTinta', () => {
  it('da el rectángulo justo que contiene la tinta', () => {
    const rgba = imagen(20, 20, (x, y) => (dentro(x, y) ? [0, 0, 0, 255] : [0, 0, 0, 0]));
    expect(cajaDeTinta(siluetaDeLogo(rgba, 20, 20))).toEqual({ x: 7, y: 7, ancho: 6, alto: 6 });
  });

  it('sin tinta no hay caja', () => {
    expect(cajaDeTinta(siluetaDeLogo(imagen(8, 8, () => [0, 0, 0, 0]), 8, 8))).toBeNull();
  });
});

describe('medidasDelMosaico', () => {
  it('es dos celdas de ancho por una de alto, con medidas enteras', () => {
    const m = medidasDelMosaico(0.8, 260);
    expect(m.ancho).toBe(m.celdaAncho * 2);
    expect(m.alto).toBe(m.celdaAlto);
    for (const v of Object.values(m)) expect(Number.isInteger(v)).toBe(true);
  });

  it('deja aire entre logotipos, también en horizontal', () => {
    const m = medidasDelMosaico(1.6, 200);
    expect(m.celdaAncho).toBeGreaterThan(m.logoAncho);
    expect(m.celdaAlto).toBeGreaterThan(m.logoAlto);
  });

  it('acota las proporciones disparatadas y los valores que no son números', () => {
    expect(medidasDelMosaico(40, 100).logoAncho).toBe(240);
    expect(medidasDelMosaico(0.001, 100).logoAncho).toBe(40);
    expect(medidasDelMosaico(Number.NaN, 100).logoAncho).toBe(100);
    expect(medidasDelMosaico(-3, 100).logoAncho).toBe(100);
  });
});

describe('centrosDelMosaico', () => {
  it('reparte el logotipo en media caída: la segunda columna va medio paso más abajo', () => {
    const m = medidasDelMosaico(0.8, 260);
    const [a, b1, b2] = centrosDelMosaico(m);
    expect(a).toEqual({ x: m.celdaAncho / 2, y: m.celdaAlto / 2 });
    // La segunda columna, a una celda de la primera y medio paso más arriba
    // o más abajo: justo en el borde, partida entre arriba y abajo.
    expect(b1.x - a.x).toBe(m.celdaAncho);
    expect(Math.abs(b1.y - a.y)).toBe(m.celdaAlto / 2);
    expect(b2.y - b1.y).toBe(m.celdaAlto);
    expect(b1.x).toBe(b2.x);
  });

  it('cabe en el mosaico: nada se sale por los lados', () => {
    const m = medidasDelMosaico(0.8, 260);
    for (const c of centrosDelMosaico(m)) {
      expect(c.x - m.logoAncho / 2).toBeGreaterThanOrEqual(0);
      expect(c.x + m.logoAncho / 2).toBeLessThanOrEqual(m.ancho);
    }
  });
});
