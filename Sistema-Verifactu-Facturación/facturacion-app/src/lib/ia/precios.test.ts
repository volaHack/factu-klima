import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { cuerpoOpenAI, MODELO_RESERVA_OPENROUTER, type ConfiguracionIA } from './cliente';
import {
  leerPrecioPorMillon, maxPriceOpenRouter, microDe, olvidarTarifas, peorTarifa, tarifaDe, tarifaDeEndpoints,
  TARIFA_DESCONOCIDA, toleranciaPrecio,
} from './precios';

/**
 * QUE NO NOS COBREN DE MÁS
 *
 * Los proveedores de Gemini 3.5 Flash Lite tal y como los lista OpenRouter
 * (diciembre de 2026): el mismo modelo a tres precios.
 */
const GEMINI_FLASH_LITE = [
  { pricing: { prompt: '0.00000015', completion: '0.00000125', audio: '0.00000015' } }, // flex
  { pricing: { prompt: '0.0000003', completion: '0.0000025', audio: '0.0000003' } }, // normal
  { pricing: { prompt: '0.00000054', completion: '0.0000045', audio: '0.00000054' } }, // priority
];

let fetchOriginal: typeof fetch;
beforeEach(() => { olvidarTarifas(); fetchOriginal = globalThis.fetch; });
afterEach(() => { globalThis.fetch = fetchOriginal; });

describe('el precio máximo de cada modelo', () => {
  it('la referencia es el proveedor más barato; el tope deja entrar el normal y deja fuera el «priority»', () => {
    const t = tarifaDeEndpoints('google/gemini-3.5-flash-lite', GEMINI_FLASH_LITE, 2)!;
    expect(t.referencia.entrada).toBeCloseTo(0.15e-6, 12);
    expect(t.tope!.entrada).toBeCloseTo(0.30e-6, 12);
    expect(t.tope!.salida).toBeCloseTo(2.5e-6, 12);
    expect(t.proveedores).toBe(3);
    expect(t.dentroDelTope).toBe(2);
  });

  it('el tope en la petición va en dólares por millón y nunca deja fuera al proveedor de referencia', () => {
    const t = tarifaDeEndpoints('m', GEMINI_FLASH_LITE, 2)!;
    const mp = maxPriceOpenRouter(t.tope!);
    expect(mp.prompt).toBeGreaterThanOrEqual(0.3);
    expect(mp.prompt).toBeLessThan(0.31);
    expect(mp.completion).toBeGreaterThanOrEqual(2.5);
    expect(mp.completion).toBeLessThan(2.51);
  });

  it('sin proveedores con precio, no hay tarifa', () => {
    expect(tarifaDeEndpoints('m', [{ pricing: { prompt: 'gratis' } }])).toBeNull();
    expect(tarifaDeEndpoints('m', [])).toBeNull();
  });

  it('la tolerancia se lee del entorno, dentro de lo razonable', () => {
    expect(toleranciaPrecio({})).toBe(2);
    expect(toleranciaPrecio({ IA_TOLERANCIA_PRECIO: '1.5' })).toBe(1.5);
    expect(toleranciaPrecio({ IA_TOLERANCIA_PRECIO: '0.5' })).toBe(2);
    expect(toleranciaPrecio({ IA_TOLERANCIA_PRECIO: '50' })).toBe(2);
  });

  it('el precio a mano manda («entrada/salida» en dólares por millón)', async () => {
    expect(leerPrecioPorMillon('0.30/2.50')).toEqual({ entrada: 0.3e-6, salida: 2.5e-6, peticion: 0 });
    expect(leerPrecioPorMillon('caro')).toBeNull();
    const t = await tarifaDe('cualquiera', { baseUrl: 'https://openrouter.ai/api/v1', proveedor: 'local' }, { IA_PRECIO_MAXIMO_USD_M: '1/4' });
    expect(t.fuente).toBe('entorno');
    expect(t.tope).toEqual({ entrada: 1e-6, salida: 4e-6, peticion: 0 });
  });
});

describe('leer las tarifas de OpenRouter', () => {
  const OR = { baseUrl: 'https://openrouter.ai/api/v1', proveedor: 'local' as const };

  it('pide la lista de proveedores del modelo y la guarda', async () => {
    const pedidas: string[] = [];
    globalThis.fetch = (async (url: string) => {
      pedidas.push(String(url));
      return new Response(JSON.stringify({ data: { endpoints: GEMINI_FLASH_LITE } }), { status: 200 });
    }) as typeof fetch;
    const t = await tarifaDe('google/gemini-3.5-flash-lite', OR, {});
    await tarifaDe('google/gemini-3.5-flash-lite', OR, {});
    expect(pedidas).toEqual(['https://openrouter.ai/api/v1/models/google/gemini-3.5-flash-lite/endpoints']);
    expect(t.fuente).toBe('openrouter');
  });

  it('si OpenRouter no contesta: tarifa prudente para reservar y SIN tope (no se bloquea por un precio inventado)', async () => {
    globalThis.fetch = (async () => { throw new Error('caído'); }) as typeof fetch;
    const t = await tarifaDe('m', OR, {});
    expect(t.referencia).toEqual(TARIFA_DESCONOCIDA);
    expect(t.tope).toBeNull();
  });

  it('un modelo de esta máquina no cuesta nada', async () => {
    const t = await tarifaDe('m', { baseUrl: 'http://127.0.0.1:8080/v1', proveedor: 'local', gratuito: true });
    expect(microDe({ entrada: 1e6, salida: 1e6 }, t.referencia)).toBe(0);
  });
});

describe('la petición a OpenRouter lleva el tope', () => {
  const config: ConfiguracionIA = { proveedor: 'local', baseUrl: 'https://openrouter.ai/api/v1', modelo: 'qwen/qwen3.8-27b' };

  it('max_price y orden por precio, para el modelo y el de reserva', () => {
    const t = tarifaDeEndpoints('m', GEMINI_FLASH_LITE, 2)!;
    const cuerpo = cuerpoOpenAI(config, { instrucciones: 'hola' }, t.tope) as Record<string, unknown>;
    expect(cuerpo.models).toEqual(['qwen/qwen3.8-27b', MODELO_RESERVA_OPENROUTER]);
    expect(cuerpo.provider).toMatchObject({ sort: 'price', max_price: { prompt: expect.any(Number), completion: expect.any(Number) } });
  });

  it('sin tope conocido no se manda (mejor contestar que bloquear por un precio inventado)', () => {
    const cuerpo = cuerpoOpenAI(config, { instrucciones: 'hola' }, null) as Record<string, unknown>;
    expect(cuerpo.provider).toBeUndefined();
  });

  it('fuera de OpenRouter no se manda nada de esto', () => {
    const cuerpo = cuerpoOpenAI({ ...config, baseUrl: 'http://127.0.0.1:8080/v1' }, { instrucciones: 'hola' }, TARIFA_DESCONOCIDA) as Record<string, unknown>;
    expect(cuerpo.provider).toBeUndefined();
    expect(cuerpo.models).toBeUndefined();
  });

  it('con modelo y reserva, se reserva al peor de los dos y el tope no deja fuera a ninguno', () => {
    const barato = tarifaDeEndpoints('a', [{ pricing: { prompt: '0.0000001', completion: '0.0000004' } }], 2)!;
    const caro = tarifaDeEndpoints('b', [{ pricing: { prompt: '0.000001', completion: '0.000002' } }], 2)!;
    const { reserva, tope } = peorTarifa([barato, caro]);
    expect(reserva.entrada).toBeCloseTo(2e-6, 12);
    expect(reserva.salida).toBeCloseTo(4e-6, 12);
    expect(tope!.entrada).toBeCloseTo(2e-6, 12);
  });
});
