/**
 * LO QUE CUESTA CADA MODELO, Y LO MÁS QUE SE ACEPTA PAGAR
 *
 * En OpenRouter un mismo modelo lo sirven varios proveedores, y no al mismo
 * precio. Medido con Gemini 3.5 Flash Lite (diciembre de 2026): 0,15 $ por
 * millón de tokens de entrada en el nivel «flex», 0,30 $ en el normal y
 * 0,54 $ en el «priority». Si no se dice nada, OpenRouter elige proveedor
 * por precio, velocidad y fiabilidad, y puede mandar la pregunta al de 3,6
 * veces más caro. Eso es «que te cobren de más por la cara».
 *
 * Por eso aquí:
 *
 *  1. Se lee la tarifa de cada proveedor del modelo
 *     (`GET /models/{modelo}/endpoints`, pública, guardada seis horas).
 *  2. Se toma la más barata como REFERENCIA y se acepta hasta
 *     `IA_TOLERANCIA_PRECIO` veces ese precio (2 por defecto: el nivel
 *     normal entra, el «priority» no). Eso viaja en cada petición como
 *     `provider.max_price`: OpenRouter no puede mandarla a uno más caro.
 *  3. Ese precio máximo es también el que se usa para RESERVAR el peor caso
 *     antes de llamar (ver `presupuesto.ts`). Lo que se cobra al final es
 *     lo que OpenRouter dice que costó (`usage.cost`).
 *
 * Quien administra puede fijar el precio a mano, sin tocar código:
 *   IA_PRECIO_MAXIMO_USD_M="0.30/2.50"   (entrada/salida, $ por millón)
 * y entonces ése manda, para todos los modelos.
 *
 * Sin poder leer la tarifa (OpenRouter no contesta) se usa la última
 * conocida y, si no hay ninguna, una prudente (`TARIFA_DESCONOCIDA`) para
 * reservar; y no se manda `max_price`, para no bloquear la petición por un
 * precio inventado. El coste real sigue llegando en la respuesta.
 */

/** Dólares por token (no por millón) y por petición. */
export interface Tarifa {
  entrada: number;
  salida: number;
  peticion: number;
}

export const SIN_COSTE: Tarifa = { entrada: 0, salida: 0, peticion: 0 };

/** Para reservar cuando no se sabe lo que cuesta: alta a propósito (2 $ / 8 $ por millón). */
export const TARIFA_DESCONOCIDA: Tarifa = { entrada: 2e-6, salida: 8e-6, peticion: 0 };

/** Gemini directo (sin OpenRouter): su tarifa normal publicada, algo por encima. */
const TARIFA_GEMINI: Tarifa = { entrada: 0.5e-6, salida: 3e-6, peticion: 0 };

export const TOLERANCIA_POR_DEFECTO = 2;
const SEIS_HORAS = 6 * 60 * 60 * 1000;

export interface TarifaModelo {
  modelo: string;
  /** La más barata de sus proveedores. */
  referencia: Tarifa;
  /** Lo más que se acepta pagar (`max_price`); `null` si no se sabe. */
  tope: Tarifa | null;
  /** Cuántos proveedores lo sirven y cuántos entran en el tope. */
  proveedores: number;
  dentroDelTope: number;
  fuente: 'openrouter' | 'entorno' | 'gemini' | 'local' | 'desconocida';
}

const numero = (v: unknown): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
};

/** «0.30/2.50» (dólares por millón) → tarifa por token. `null` si no se entiende. */
export function leerPrecioPorMillon(texto: string | undefined): Tarifa | null {
  const m = /^\s*([\d.]+)\s*\/\s*([\d.]+)\s*$/.exec(texto ?? '');
  if (!m) return null;
  const entrada = Number(m[1]); const salida = Number(m[2]);
  if (!Number.isFinite(entrada) || !Number.isFinite(salida) || entrada < 0 || salida < 0) return null;
  return { entrada: entrada / 1e6, salida: salida / 1e6, peticion: 0 };
}

export function toleranciaPrecio(env: Record<string, string | undefined> = process.env): number {
  const n = Number((env.IA_TOLERANCIA_PRECIO ?? '').trim());
  return Number.isFinite(n) && n >= 1 && n <= 10 ? n : TOLERANCIA_POR_DEFECTO;
}

interface EndpointOpenRouter {
  pricing?: { prompt?: unknown; completion?: unknown; request?: unknown; audio?: unknown };
  status?: unknown;
}

/**
 * De la lista de proveedores de un modelo, la tarifa de referencia (el más
 * barato) y el tope que se acepta. El tope nunca deja fuera al más barato.
 */
export function tarifaDeEndpoints(modelo: string, endpoints: EndpointOpenRouter[], tolerancia = TOLERANCIA_POR_DEFECTO): TarifaModelo | null {
  const precios = endpoints
    .map(e => ({
      entrada: numero(e.pricing?.prompt),
      salida: numero(e.pricing?.completion),
      peticion: numero(e.pricing?.request ?? 0),
      audio: numero(e.pricing?.audio ?? 0),
    }))
    .filter(p => !Number.isNaN(p.entrada) && !Number.isNaN(p.salida))
    .map(p => ({
      // El audio entra como tokens de entrada: si es más caro, manda él.
      entrada: Math.max(p.entrada, Number.isNaN(p.audio) ? 0 : p.audio),
      salida: p.salida,
      peticion: Number.isNaN(p.peticion) ? 0 : p.peticion,
    }));
  if (precios.length === 0) return null;
  // «Más barato» pesando una pregunta típica: mucho contexto, respuesta corta.
  const peso = (t: Tarifa) => t.entrada * 6 + t.salida + t.peticion * 1e3;
  const referencia = precios.reduce((a, b) => (peso(b) < peso(a) ? b : a));
  const tope: Tarifa = {
    entrada: referencia.entrada * tolerancia,
    salida: referencia.salida * tolerancia,
    peticion: referencia.peticion * tolerancia,
  };
  const dentroDelTope = precios.filter(p => p.entrada <= tope.entrada + 1e-15 && p.salida <= tope.salida + 1e-15).length;
  return { modelo, referencia, tope, proveedores: precios.length, dentroDelTope, fuente: 'openrouter' };
}

// ------------------------------------------------------------
// La caché (en memoria del proceso: el servidor vive en el VPS)
// ------------------------------------------------------------

const cache = new Map<string, { cuando: number; tarifa: TarifaModelo }>();

/** Para las pruebas. */
export function olvidarTarifas(): void {
  cache.clear();
}

export function esOpenRouter(baseUrl: string): boolean {
  return /openrouter\.ai/.test(baseUrl);
}

/**
 * La tarifa de un modelo en un servidor dado.
 *
 * `gratuito`: el modelo corre en esta máquina y no cuesta nada.
 */
export async function tarifaDe(
  modelo: string,
  servidor: { baseUrl: string; proveedor: 'local' | 'gemini'; gratuito?: boolean },
  env: Record<string, string | undefined> = process.env,
): Promise<TarifaModelo> {
  if (servidor.gratuito) {
    return { modelo, referencia: SIN_COSTE, tope: SIN_COSTE, proveedores: 1, dentroDelTope: 1, fuente: 'local' };
  }
  const manual = leerPrecioPorMillon(env.IA_PRECIO_MAXIMO_USD_M);
  if (manual) return { modelo, referencia: manual, tope: manual, proveedores: 0, dentroDelTope: 0, fuente: 'entorno' };
  if (servidor.proveedor === 'gemini') {
    return { modelo, referencia: TARIFA_GEMINI, tope: null, proveedores: 1, dentroDelTope: 1, fuente: 'gemini' };
  }
  if (!esOpenRouter(servidor.baseUrl)) {
    return { modelo, referencia: TARIFA_DESCONOCIDA, tope: null, proveedores: 0, dentroDelTope: 0, fuente: 'desconocida' };
  }

  const guardada = cache.get(modelo);
  if (guardada && Date.now() - guardada.cuando < SEIS_HORAS) return guardada.tarifa;
  try {
    const r = await fetch(`${servidor.baseUrl.replace(/\/+$/, '')}/models/${modelo.split('/').map(encodeURIComponent).join('/')}/endpoints`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(4_000),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const datos = await r.json() as { data?: { endpoints?: EndpointOpenRouter[] } };
    const tarifa = tarifaDeEndpoints(modelo, datos.data?.endpoints ?? [], toleranciaPrecio(env));
    if (!tarifa) throw new Error('sin precios');
    cache.set(modelo, { cuando: Date.now(), tarifa });
    return tarifa;
  } catch (err) {
    if (guardada) return guardada.tarifa;
    console.error('[ia/precios] no se puede leer la tarifa de', modelo, err instanceof Error ? err.message : err);
    return { modelo, referencia: TARIFA_DESCONOCIDA, tope: null, proveedores: 0, dentroDelTope: 0, fuente: 'desconocida' };
  }
}

/**
 * La tarifa para una petición que puede acabar en cualquiera de estos
 * modelos (el principal y el de reserva): para reservar, el peor de todos;
 * para `max_price`, uno que no deje fuera a ninguno.
 */
export function peorTarifa(tarifas: TarifaModelo[]): { reserva: Tarifa; tope: Tarifa | null } {
  const max = (f: (t: Tarifa) => number, ts: Tarifa[]) => Math.max(0, ...ts.map(f));
  const paraReservar = tarifas.map(t => t.tope ?? t.referencia);
  const reserva: Tarifa = {
    entrada: max(t => t.entrada, paraReservar),
    salida: max(t => t.salida, paraReservar),
    peticion: max(t => t.peticion, paraReservar),
  };
  const conTope = tarifas.map(t => t.tope);
  if (conTope.some(t => t === null)) return { reserva, tope: null };
  const topes = conTope as Tarifa[];
  return {
    reserva,
    tope: { entrada: max(t => t.entrada, topes), salida: max(t => t.salida, topes), peticion: max(t => t.peticion, topes) },
  };
}

/** `provider.max_price` de OpenRouter: dólares por MILLÓN de tokens. */
export function maxPriceOpenRouter(tope: Tarifa): { prompt: number; completion: number; request?: number } {
  const redondea = (n: number) => Math.ceil(n * 1e6 * 1e4) / 1e4;
  return {
    prompt: redondea(tope.entrada),
    completion: redondea(tope.salida),
    ...(tope.peticion > 0 ? { request: Math.ceil(tope.peticion * 1e6) / 1e6 } : {}),
  };
}

/** Micro-dólares (enteros, hacia arriba) de unos tokens a una tarifa. */
export function microDe(tokens: { entrada: number; salida: number }, t: Tarifa): number {
  return Math.ceil((tokens.entrada * t.entrada + tokens.salida * t.salida + t.peticion) * 1e6);
}

/** Dólares → micro-dólares. */
export function microDeDolares(usd: number): number {
  return Math.max(0, Math.ceil(usd * 1e6));
}
