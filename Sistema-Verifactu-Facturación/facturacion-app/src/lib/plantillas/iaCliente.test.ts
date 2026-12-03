import { createCanvas, ImageData as ImageDataNode, loadImage } from '@napi-rs/canvas';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SesionAnalisis } from './analisis';
import type { Fidelidad } from './fidelidad';
import { consultarUso, entenderRecuadros, ErrorIA, imagenComparativa, imagenConMarcas, mapaAImagen } from './iaCliente';
import type { CampoDetectado } from './tipos';

/**
 * LA PARTE DEL NAVEGADOR, CON UN LIENZO DE MENTIRA
 *
 * Imprimir y medir necesitan pdf.js y un navegador de verdad, y se prueban a
 * mano; lo demás —dibujar las marcas, mandar la petición, enseñar el error del
 * servidor— se puede comprobar aquí.
 */

const G = globalThis as Record<string, unknown>;
let fetchOriginal: typeof fetch;

beforeEach(() => {
  G.document = { createElement: () => createCanvas(1, 1) };
  G.ImageData = ImageDataNode;
  fetchOriginal = globalThis.fetch;
});
afterEach(() => {
  globalThis.fetch = fetchOriginal;
  delete G.document;
  delete G.ImageData;
});

/** Los píxeles RGBA de una imagen en data URL. */
async function pixelesDe(dataUrl: string) {
  const img = await loadImage(Buffer.from(dataUrl.split(',')[1], 'base64'));
  const lienzo = createCanvas(img.width, img.height);
  const ctx = lienzo.getContext('2d');
  ctx.drawImage(img, 0, 0);
  return { ancho: img.width, alto: img.height, dato: (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data) };
}

/** Un rojo, aunque el JPEG lo haya difuminado: mucho más rojo que verde. */
const esRojo = ([r, g]: number[]) => r > 150 && r - g > 80;
const hayRojoCerca = (img: { dato: (x: number, y: number) => number[] }, x: number, y: number) => {
  for (let dy = -3; dy <= 3; dy++) if (esRojo(img.dato(x, y + dy))) return true;
  return false;
};

describe('imagenConMarcas', () => {
  it('dibuja el recuadro en rojo donde está, y la página debajo', async () => {
    const pagina = createCanvas(1000, 1400); // 100 px/mm en una hoja de 10 mm… (sólo importa la proporción)
    const ctx = pagina.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 1000, 1400);
    // Una hoja de 210 mm de ancho dibujada en 1000 px: 4,76 px/mm. El recuadro en (50, 60) mide 40 × 10 mm.
    const url = imagenConMarcas(pagina as unknown as HTMLCanvasElement, 210, [{ numero: 7, x: 50, y: 60, ancho: 40, alto: 10 }], 1000);
    expect(url).toMatch(/^data:image\/jpeg;base64,/);
    const img = await pixelesDe(url);
    expect(img.ancho).toBe(1000);
    const pxPorMm = 1000 / 210;
    // El borde superior del recuadro es rojo…
    expect(hayRojoCerca(img, Math.round((50 + 20) * pxPorMm), Math.round(60 * pxPorMm))).toBe(true);
    // …y el interior y el exterior siguen blancos.
    expect(img.dato(Math.round((50 + 20) * pxPorMm), Math.round(65 * pxPorMm)).every(v => v > 235)).toBe(true);
    expect(img.dato(900, 1300).every(v => v > 235)).toBe(true);
  });

  it('reduce la imagen al ancho pedido, conservando la proporción', async () => {
    const pagina = createCanvas(2000, 2800);
    const url = imagenConMarcas(pagina as unknown as HTMLCanvasElement, 210, [], 800);
    const img = await pixelesDe(url);
    expect([img.ancho, img.alto]).toEqual([800, 1120]);
  });

  it('con varios recuadros, todos se marcan', async () => {
    const pagina = createCanvas(1000, 1400);
    const url = imagenConMarcas(pagina as unknown as HTMLCanvasElement, 210, [
      { numero: 1, x: 10, y: 20, ancho: 30, alto: 8 }, { numero: 2, x: 100, y: 120, ancho: 30, alto: 8 },
    ], 1000);
    const img = await pixelesDe(url);
    const k = 1000 / 210;
    expect(hayRojoCerca(img, Math.round(25 * k), Math.round(20 * k))).toBe(true);
    expect(hayRojoCerca(img, Math.round(115 * k), Math.round(120 * k))).toBe(true);
  });
});

describe('imagenComparativa', () => {
  const pagina = (r: number, g: number, b: number) => {
    const d = new Uint8ClampedArray(100 * 140 * 4);
    for (let i = 0; i < d.length; i += 4) { d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255; }
    return { width: 100, height: 140, data: d };
  };

  it('pone el original a la izquierda y lo generado a la derecha', async () => {
    const url = imagenComparativa(pagina(255, 0, 0), pagina(0, 0, 255), 412);
    const img = await pixelesDe(url);
    expect(img.ancho).toBe(412);
    const [r1, , b1] = img.dato(50, 100);
    const [r2, , b2] = img.dato(350, 100);
    expect(r1).toBeGreaterThan(200); expect(b1).toBeLessThan(80);
    expect(b2).toBeGreaterThan(200); expect(r2).toBeLessThan(80);
  });
});

describe('mapaAImagen', () => {
  it('sin mapa, nada', () => {
    expect(mapaAImagen({ ancho: 1, alto: 1 } as Fidelidad)).toBeNull();
  });

  it('con mapa, una imagen PNG del mismo tamaño', async () => {
    const mapa = new Uint8ClampedArray(4 * 4 * 4).fill(255);
    const url = mapaAImagen({ mapa, ancho: 4, alto: 4 } as Fidelidad)!;
    expect(url).toMatch(/^data:image\/png;base64,/);
    const img = await pixelesDe(url);
    expect([img.ancho, img.alto]).toEqual([4, 4]);
  });
});

describe('entenderRecuadros', () => {
  const campo = (cambios: Partial<CampoDetectado> = {}) => ({
    id: 'c1', clave: null, tipo: 'texto', fijo: false, valorOriginal: 'B87654321', etiquetaCercana: 'N.I.F.',
    x: 10, y: 20, ancho: 30, alto: 4, ...cambios,
  }) as CampoDetectado;
  const sesion = (campos: CampoDetectado[]) => ({
    analisis: { campos, pagina: { ancho: 210 } },
    pagina: { lienzo: createCanvas(400, 560) },
  }) as unknown as SesionAnalisis;

  it('manda la imagen marcada, los recuadros y las claves ya usadas', async () => {
    let cuerpo: Record<string, unknown> = {};
    let url = '';
    globalThis.fetch = (async (u: string, init: RequestInit) => {
      url = u; cuerpo = JSON.parse(String(init.body));
      return new Response(JSON.stringify({ aplicables: [], sugerencias: [], descartadas: [], conImagen: true }), { status: 200 });
    }) as typeof fetch;
    const r = await entenderRecuadros(sesion([campo(), campo({ id: 'c2', clave: 'doc_numero' })]));
    expect(url).toBe('/api/plantillas/ia/entender');
    expect(String(cuerpo.imagen)).toMatch(/^data:image\/jpeg;base64,/);
    expect((cuerpo.candidatos as unknown[]).length).toBe(1);
    expect(cuerpo.usadas).toEqual(['doc_numero']);
    expect(r.preguntados).toBe(1);
  });

  it('sin recuadros sin asignar, ni llama al servidor', async () => {
    let llamado = false;
    globalThis.fetch = (async () => { llamado = true; return new Response('{}'); }) as typeof fetch;
    await expect(entenderRecuadros(sesion([campo({ clave: 'doc_numero' })]))).rejects.toThrow(/No hay recuadros/);
    expect(llamado).toBe(false);
  });

  it('el aviso del servidor llega tal cual, con su código', async () => {
    globalThis.fetch = (async () => new Response(JSON.stringify({ error: 'Has llegado al límite de IA de hoy.' }), { status: 429 })) as typeof fetch;
    const error = await entenderRecuadros(sesion([campo()])).catch(e => e);
    expect(error).toBeInstanceOf(ErrorIA);
    expect(error.message).toBe('Has llegado al límite de IA de hoy.');
    expect(error.estado).toBe(429);
  });

  it('un fallo de red se dice, no se traga', async () => {
    globalThis.fetch = (async () => { throw new TypeError('Failed to fetch'); }) as typeof fetch;
    const error = await entenderRecuadros(sesion([campo()])).catch(e => e);
    expect(error).toBeInstanceOf(ErrorIA);
    expect(error.message).toMatch(/contactar/);
  });

  it('una respuesta de error que no es JSON no rompe el mensaje', async () => {
    globalThis.fetch = (async () => new Response('<html>502</html>', { status: 502 })) as typeof fetch;
    const error = await entenderRecuadros(sesion([campo()])).catch(e => e);
    expect(error.message).toMatch(/no ha podido responder/);
  });
});

describe('consultarUso', () => {
  it('devuelve el medidor, o null si no se puede consultar', async () => {
    globalThis.fetch = (async () => new Response(JSON.stringify({ porcentajeMes: 12, apagada: false }), { status: 200 })) as typeof fetch;
    expect((await consultarUso())?.porcentajeMes).toBe(12);
    globalThis.fetch = (async () => new Response('', { status: 503 })) as typeof fetch;
    expect(await consultarUso()).toBeNull();
    globalThis.fetch = (async () => { throw new Error('sin red'); }) as typeof fetch;
    expect(await consultarUso()).toBeNull();
  });
});
