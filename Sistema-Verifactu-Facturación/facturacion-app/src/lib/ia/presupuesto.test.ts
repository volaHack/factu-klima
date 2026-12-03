import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { almacenEnMemoria, type AlmacenDePrueba } from './almacenEnMemoria';
import { costeReservado, esGratuita, generarTexto, respuestaDeFallo, type ConfiguracionIA } from './cliente';
import { generarTextoEnVivo } from './enVivo';
import { FalloIA } from './fallo';
import {
  creditosDeUso, estimarEntrada, fijarAlmacen, iaApagada, liquidarGasto, MAXIMO_CREDITOS_POR_PETICION, medidorDe,
  mensajeDeCuota, PESO_SALIDA, reservarGasto, reservaDe, topesPara, usoDeRespuesta, type ControlGasto,
} from './presupuesto';

/**
 * EL GASTO DE IA TIENE TECHO
 *
 * Lo que se comprueba aquí es lo que el dueño del negocio necesita saber:
 * que ningún usuario puede gastar sin límite, ni a base de pulsar muchas
 * veces, ni lanzando varias peticiones a la vez, ni con una enorme, ni
 * cuando falla la infraestructura que lo cuenta.
 */

const CONTROL: ControlGasto = { usuario: 'u1', funcion: 'plantilla' };

let almacen: AlmacenDePrueba;
const VARIABLES = ['IA_BASE_URL', 'IA_MODELO', 'IA_API_KEY', 'GEMINI_API_KEY', 'IA_APAGADA', 'IA_FACTOR_TOPES', 'IA_TOPE_GLOBAL_DIA', 'IA_PRESUPUESTO_DESACTIVADO'];
let entorno: Record<string, string | undefined>;

beforeEach(() => {
  entorno = Object.fromEntries(VARIABLES.map(v => [v, process.env[v]]));
  for (const v of VARIABLES) delete process.env[v];
  almacen = almacenEnMemoria();
  fijarAlmacen(almacen);
});

afterEach(() => {
  fijarAlmacen(null);
  vi.unstubAllEnvs();
  for (const v of VARIABLES) {
    if (entorno[v] === undefined) delete process.env[v];
    else process.env[v] = entorno[v];
  }
});

// ------------------------------------------------------------
// Los topes
// ------------------------------------------------------------

describe('topesPara', () => {
  it('crecen con el plan, y sin suscripción activa son sólo para probar', () => {
    const sin = topesPara({ activa: false, planId: null });
    const tpv = topesPara({ activa: true, planId: 'tpv' });
    const basico = topesPara({ activa: true, planId: 'basico' });
    const pro = topesPara({ activa: true, planId: 'pro' });
    const sinLimite = topesPara({ activa: true, planId: 'sin_limite' });
    expect(sin.mes).toBeLessThan(tpv.mes);
    expect(tpv.mes).toBeLessThan(basico.mes);
    expect(basico.mes).toBeLessThan(pro.mes);
    expect(pro.mes).toBeLessThan(sinLimite.mes);
  });

  it('un plan cancelado cuenta como sin plan, aunque la fila diga «pro»', () => {
    expect(topesPara({ activa: false, planId: 'pro' })).toEqual(topesPara({ activa: false, planId: null }));
  });

  it('el tope del día nunca supera al del mes', () => {
    for (const planId of ['tpv', 'basico', 'pro', 'sin_limite'] as const) {
      const t = topesPara({ activa: true, planId });
      expect(t.dia).toBeLessThanOrEqual(t.mes);
    }
  });

  it('todas las funciones tienen tope diario de peticiones', () => {
    const t = topesPara({ activa: true, planId: 'basico' });
    expect(Object.keys(t.peticionesFuncionDia).sort()).toEqual(['ayuda', 'plantilla', 'plantilla_ajuste', 'ticket', 'voz']);
    for (const n of Object.values(t.peticionesFuncionDia)) expect(n).toBeGreaterThan(0);
  });

  it('IA_FACTOR_TOPES escala todo a la vez; un valor roto se ignora', () => {
    const normal = topesPara({ activa: true, planId: 'basico' }, {});
    expect(topesPara({ activa: true, planId: 'basico' }, { IA_FACTOR_TOPES: '0.5' }).mes).toBe(normal.mes / 2);
    expect(topesPara({ activa: true, planId: 'basico' }, { IA_FACTOR_TOPES: 'mucho' }).mes).toBe(normal.mes);
    expect(topesPara({ activa: true, planId: 'basico' }, { IA_FACTOR_TOPES: '-3' }).mes).toBe(normal.mes);
  });

  it('IA_TOPE_GLOBAL_DIA cambia el cortafuegos', () => {
    expect(topesPara({ activa: true, planId: 'basico' }, { IA_TOPE_GLOBAL_DIA: '1000' }).global).toBe(1000);
  });
});

// ------------------------------------------------------------
// Cuánto cuesta una petición
// ------------------------------------------------------------

describe('estimar el coste', () => {
  it('el texto se estima por lo bajo en caracteres por token (pesimista)', () => {
    expect(estimarEntrada({ instrucciones: 'x'.repeat(1000) })).toBe(500);
  });

  it('una imagen cuenta entre 800 y 4.000 tokens según lo que pese', () => {
    expect(estimarEntrada({ imagenes: [{ base64: 'A'.repeat(10) }] })).toBe(800);
    expect(estimarEntrada({ imagenes: [{ base64: 'A'.repeat(600_000) }] })).toBe(2000);
    expect(estimarEntrada({ imagenes: [{ base64: 'A'.repeat(50_000_000) }] })).toBe(4000);
  });

  it('el audio cuenta por su tamaño', () => {
    expect(estimarEntrada({ audioBase64: 'A'.repeat(1300 * 100) })).toBe(100);
  });

  it('un token de salida cuesta cuatro veces uno de entrada', () => {
    expect(PESO_SALIDA).toBe(4);
    expect(reservaDe(1000, 500)).toBe(1000 + 4 * 500);
    expect(creditosDeUso({ entrada: 1000, salida: 500 })).toBe(3000);
  });

  it('Gemini reserva lo que de verdad pide: el tope de salida con su holgura', () => {
    const gemini: ConfiguracionIA = { proveedor: 'gemini', baseUrl: 'x', modelo: 'g' };
    const local: ConfiguracionIA = { proveedor: 'local', baseUrl: 'http://x/v1', modelo: 'l' };
    const p = { instrucciones: '', maximoTokens: 600 };
    // Gemini nunca baja de 2.048 de salida (cuenta lo que piensa).
    expect(costeReservado(p, gemini)).toBe(4 * 2048);
    expect(costeReservado(p, local)).toBe(4 * 600);
  });
});

describe('el consumo real que dice cada proveedor', () => {
  it('Gemini: lo que PIENSA se cobra como salida', () => {
    expect(usoDeRespuesta({ usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 200, thoughtsTokenCount: 300 } }, 'gemini'))
      .toEqual({ entrada: 1000, salida: 500 });
  });

  it('compatibles con OpenAI: prompt y completion', () => {
    expect(usoDeRespuesta({ usage: { prompt_tokens: 900, completion_tokens: 80 } }, 'local')).toEqual({ entrada: 900, salida: 80 });
  });

  it('si no lo dice, null (y se liquida con lo estimado, no con cero)', () => {
    expect(usoDeRespuesta({}, 'gemini')).toBeNull();
    expect(usoDeRespuesta({ usage: { prompt_tokens: 'mucho' } }, 'local')).toBeNull();
    expect(usoDeRespuesta(null, 'local')).toBeNull();
  });

  it('un número negativo o absurdo no cuela', () => {
    expect(usoDeRespuesta({ usage: { prompt_tokens: -5, completion_tokens: 10 } }, 'local')).toBeNull();
    expect(usoDeRespuesta({ usageMetadata: { promptTokenCount: Number.NaN } }, 'gemini')).toBeNull();
  });
});

// ------------------------------------------------------------
// Reservar y liquidar
// ------------------------------------------------------------

describe('reservarGasto', () => {
  it('reserva lo pedido y lo apunta al usuario', async () => {
    const r = await reservarGasto(CONTROL, 5_000);
    expect(r.reservado).toBe(5_000);
    expect(almacen.gastadoHoy('u1')).toBe(5_000);
    expect(almacen.peticionesHoy('u1', 'plantilla')).toBe(1);
  });

  it('el gasto de cada usuario es suyo', async () => {
    await reservarGasto({ usuario: 'a', funcion: 'ayuda' }, 1_000);
    await reservarGasto({ usuario: 'b', funcion: 'ayuda' }, 2_000);
    expect(almacen.gastadoHoy('a')).toBe(1_000);
    expect(almacen.gastadoHoy('b')).toBe(2_000);
  });

  it('rechaza lo que pasa del tope del DÍA, con cuándo se renueva', async () => {
    fijarAlmacen(almacenEnMemoria({ topes: { dia: 10_000, mes: 1_000_000, global: 1e9 } }));
    await reservarGasto(CONTROL, 8_000);
    const fallo = await reservarGasto(CONTROL, 3_000).catch(e => e);
    expect(fallo).toBeInstanceOf(FalloIA);
    expect(fallo.motivo).toBe('limite-usuario');
    expect(fallo.cuota.motivo).toBe('dia');
  });

  it('rechaza lo que pasa del tope del MES aunque el día esté libre', async () => {
    fijarAlmacen(almacenEnMemoria({ topes: { dia: 1_000_000, mes: 10_000, global: 1e9 } }));
    await reservarGasto(CONTROL, 8_000);
    const fallo = await reservarGasto(CONTROL, 3_000).catch(e => e);
    expect(fallo.motivo).toBe('limite-usuario');
    expect(fallo.cuota.motivo).toBe('mes');
  });

  it('rechaza la petición número N+1 de una función aunque sobren créditos (frena un bucle)', async () => {
    fijarAlmacen(almacenEnMemoria({ topes: { peticionesFuncionDia: { plantilla: 3 } as never } }));
    for (let i = 0; i < 3; i++) await reservarGasto(CONTROL, 1);
    const fallo = await reservarGasto(CONTROL, 1).catch(e => e);
    expect(fallo.motivo).toBe('limite-usuario');
    expect(fallo.cuota.motivo).toBe('funcion');
    // Otra función del mismo usuario sigue disponible.
    await expect(reservarGasto({ usuario: 'u1', funcion: 'ayuda' }, 1)).resolves.toBeDefined();
  });

  it('el cortafuegos global apaga la IA para todos, no sólo para el que se pasa', async () => {
    fijarAlmacen(almacenEnMemoria({ topes: { dia: 1e9, mes: 1e9, global: 10_000 } }));
    await reservarGasto({ usuario: 'a', funcion: 'ayuda' }, 9_000);
    const fallo = await reservarGasto({ usuario: 'b', funcion: 'ayuda' }, 2_000).catch(e => e);
    expect(fallo.motivo).toBe('ia-apagada');
  });

  it('IA_APAGADA=1 la apaga al instante, sin tocar nada más', async () => {
    process.env.IA_APAGADA = '1';
    expect(iaApagada()).toBe(true);
    await expect(reservarGasto(CONTROL, 1)).rejects.toMatchObject({ motivo: 'ia-apagada' });
    expect(almacen.reservas()).toBe(0);
  });

  it('una sola petición enorme no se acepta, aunque haya cupo', async () => {
    const fallo = await reservarGasto(CONTROL, MAXIMO_CREDITOS_POR_PETICION + 1).catch(e => e);
    expect(fallo.motivo).toBe('peticion-excesiva');
    expect(almacen.reservas()).toBe(0);
  });

  it('un coste que no es un número válido se rechaza', async () => {
    await expect(reservarGasto(CONTROL, Number.NaN)).rejects.toMatchObject({ motivo: 'peticion-excesiva' });
    await expect(reservarGasto(CONTROL, -1)).rejects.toMatchObject({ motivo: 'peticion-excesiva' });
  });

  it('sin usuario no se reserva: el gasto tiene que ser de alguien', async () => {
    await expect(reservarGasto({ usuario: '', funcion: 'ayuda' }, 1)).rejects.toMatchObject({ motivo: 'presupuesto-no-disponible' });
  });

  it('FALLA CERRADO: si no se puede contar, un modelo de pago no se llama', async () => {
    almacen.romper();
    await expect(reservarGasto(CONTROL, 1_000)).rejects.toMatchObject({ motivo: 'presupuesto-no-disponible' });
  });

  it('…pero un modelo local, que no cuesta nada, sigue funcionando', async () => {
    almacen.romper();
    const r = await reservarGasto(CONTROL, 1_000, { gratuito: true });
    expect(r.dia).toBeNull();
  });

  it('el atajo de desarrollo se ignora en producción', async () => {
    almacen.romper();
    vi.stubEnv('IA_PRESUPUESTO_DESACTIVADO', '1');
    vi.stubEnv('NODE_ENV', 'production');
    await expect(reservarGasto(CONTROL, 1_000)).rejects.toMatchObject({ motivo: 'presupuesto-no-disponible' });
    vi.stubEnv('NODE_ENV', 'development');
    await expect(reservarGasto(CONTROL, 1_000)).resolves.toMatchObject({ dia: null });
  });

  it('CONCURRENCIA: treinta peticiones a la vez no se pasan del tope', async () => {
    fijarAlmacen(almacenEnMemoria({ topes: { dia: 100, mes: 1e9, global: 1e9, peticionesFuncionDia: { plantilla: 1000 } as never } }));
    const resultados = await Promise.allSettled(Array.from({ length: 30 }, () => reservarGasto(CONTROL, 10)));
    expect(resultados.filter(r => r.status === 'fulfilled')).toHaveLength(10);
    expect(resultados.filter(r => r.status === 'rejected')).toHaveLength(20);
  });
});

describe('liquidarGasto', () => {
  it('devuelve lo que no se gastó', async () => {
    const r = await reservarGasto(CONTROL, 10_000);
    await liquidarGasto(r, 3_000);
    expect(almacen.gastadoHoy('u1')).toBe(3_000);
  });

  it('cobra de más si se gastó más de lo reservado', async () => {
    const r = await reservarGasto(CONTROL, 1_000);
    await liquidarGasto(r, 1_500);
    expect(almacen.gastadoHoy('u1')).toBe(1_500);
  });

  it('con real = 0 devuelve todo, pero la petición sigue contada', async () => {
    const r = await reservarGasto(CONTROL, 10_000);
    await liquidarGasto(r, 0);
    expect(almacen.gastadoHoy('u1')).toBe(0);
    expect(almacen.peticionesHoy('u1', 'plantilla')).toBe(1);
  });

  it('con real = null deja lo reservado entero', async () => {
    const r = await reservarGasto(CONTROL, 10_000);
    await liquidarGasto(r, null);
    expect(almacen.gastadoHoy('u1')).toBe(10_000);
  });

  it('no lanza si no se puede liquidar: queda cobrado el peor caso', async () => {
    const r = await reservarGasto(CONTROL, 10_000);
    almacen.romper();
    await expect(liquidarGasto(r, 1)).resolves.toBeUndefined();
    almacen.romper(false);
    expect(almacen.gastadoHoy('u1')).toBe(10_000);
  });

  it('una reserva que no apuntó nada (modelo local sin contar) no liquida nada', async () => {
    almacen.romper();
    const r = await reservarGasto(CONTROL, 1_000, { gratuito: true });
    await expect(liquidarGasto(r, 0)).resolves.toBeUndefined();
  });

  it('se carga en el día de la reserva aunque se liquide después de medianoche', async () => {
    let ahora = new Date('2026-12-02T22:30:00Z'); // 23:30 en Madrid
    const a = almacenEnMemoria({ ahora: () => ahora });
    fijarAlmacen(a);
    const r = await reservarGasto(CONTROL, 5_000);
    ahora = new Date('2026-12-02T23:30:00Z'); // 00:30 del día siguiente
    await liquidarGasto(r, 1_000);
    expect(a.gastadoHoy('u1')).toBe(0); // hoy (el nuevo día) no se ha tocado
    ahora = new Date('2026-12-02T22:30:00Z');
    expect(a.gastadoHoy('u1')).toBe(1_000); // el día de la reserva sí
  });
});

describe('los días y los meses', () => {
  it('el tope del día se renueva a medianoche de Madrid; el del mes, no', async () => {
    let ahora = new Date('2026-12-02T12:00:00Z');
    fijarAlmacen(almacenEnMemoria({ ahora: () => ahora, topes: { dia: 10_000, mes: 15_000, global: 1e9 } }));
    await reservarGasto(CONTROL, 9_000);
    await expect(reservarGasto(CONTROL, 2_000)).rejects.toMatchObject({ cuota: { motivo: 'dia' } });
    ahora = new Date('2026-12-03T12:00:00Z');
    await expect(reservarGasto(CONTROL, 2_000)).resolves.toBeDefined();
    // Ya van 11.000 en el mes: otros 5.000 pasan del mes aunque el día esté libre.
    await expect(reservarGasto(CONTROL, 5_000)).rejects.toMatchObject({ cuota: { motivo: 'mes' } });
  });

  it('el mes siguiente empieza de cero', async () => {
    let ahora = new Date('2026-12-31T12:00:00Z');
    fijarAlmacen(almacenEnMemoria({ ahora: () => ahora, topes: { dia: 1e9, mes: 10_000, global: 1e9 } }));
    await reservarGasto(CONTROL, 9_000);
    await expect(reservarGasto(CONTROL, 5_000)).rejects.toMatchObject({ cuota: { motivo: 'mes' } });
    ahora = new Date('2027-01-02T12:00:00Z');
    await expect(reservarGasto(CONTROL, 5_000)).resolves.toBeDefined();
  });
});

describe('lo que se le dice al usuario', () => {
  it('cada tope dice cuál es y cuándo vuelve', () => {
    expect(mensajeDeCuota({ motivo: 'dia' })).toMatch(/hoy.*mañana/i);
    expect(mensajeDeCuota({ motivo: 'mes', reinicio: '2027-01-01T00:00:00+01:00' })).toMatch(/este mes.*enero/i);
    expect(mensajeDeCuota({ motivo: 'mes', reinicio: '2027-01-01T00:00:00+01:00' })).toMatch(/plan superior/i);
    expect(mensajeDeCuota({ motivo: 'funcion', funcion: 'plantilla' })).toMatch(/reconocimiento de plantillas/);
  });

  it('un reinicio ilegible no rompe el mensaje', () => {
    expect(mensajeDeCuota({ motivo: 'mes', reinicio: 'no es una fecha' })).toMatch(/mes que viene/);
    expect(mensajeDeCuota(undefined)).toMatch(/hoy/);
  });

  it('cada fallo tiene su código HTTP', () => {
    expect(respuestaDeFallo(new FalloIA('limite-usuario', 'x', { motivo: 'dia' }), '').estado).toBe(429);
    expect(respuestaDeFallo(new FalloIA('ia-apagada'), '').estado).toBe(503);
    expect(respuestaDeFallo(new FalloIA('peticion-excesiva'), '').estado).toBe(413);
    expect(respuestaDeFallo(new FalloIA('presupuesto-no-disponible'), '').estado).toBe(503);
  });

  it('el medidor da porcentajes y no pasa de 100', async () => {
    fijarAlmacen(almacenEnMemoria({ topes: { dia: 1_000, mes: 4_000, global: 1e9 } }));
    await reservarGasto(CONTROL, 500);
    const m = await medidorDe('u1');
    expect(m.usadoDia).toBe(500);
    expect(m.porcentajeDia).toBe(50);
    expect(m.porcentajeMes).toBe(13);
    expect(m.apagada).toBe(false);
  });
});

// ------------------------------------------------------------
// De punta a punta: la llamada de verdad al modelo
// ------------------------------------------------------------

describe('generarTexto con presupuesto', () => {
  const respuestaOpenAI = (texto: string, uso?: { prompt: number; salida: number }) =>
    new Response(JSON.stringify({
      choices: [{ message: { content: texto } }],
      ...(uso ? { usage: { prompt_tokens: uso.prompt, completion_tokens: uso.salida } } : {}),
    }), { status: 200 });

  let fetchOriginal: typeof fetch;
  beforeEach(() => {
    process.env.IA_BASE_URL = 'https://modelo.de.pago/v1';
    fetchOriginal = globalThis.fetch;
  });
  afterEach(() => { globalThis.fetch = fetchOriginal; });

  it('cobra lo que el proveedor dice que ha gastado, no el peor caso', async () => {
    globalThis.fetch = (async () => respuestaOpenAI('hola', { prompt: 700, salida: 50 })) as typeof fetch;
    await generarTexto({ control: CONTROL, instrucciones: 'x'.repeat(4000), maximoTokens: 1000 });
    expect(almacen.gastadoHoy('u1')).toBe(700 + 4 * 50);
  });

  it('si no lo dice, cobra lo estimado por lo que entró y salió (nunca cero)', async () => {
    globalThis.fetch = (async () => respuestaOpenAI('a'.repeat(200))) as typeof fetch;
    await generarTexto({ control: CONTROL, instrucciones: 'x'.repeat(4000), maximoTokens: 1000 });
    expect(almacen.gastadoHoy('u1')).toBe(2000 + 4 * 100);
  });

  it('si no hay cupo, NO llama al modelo', async () => {
    fijarAlmacen(almacenEnMemoria({ topes: { dia: 100, mes: 1e9, global: 1e9 } }));
    const llamada = vi.fn();
    globalThis.fetch = llamada as unknown as typeof fetch;
    await expect(generarTexto({ control: CONTROL, instrucciones: 'x'.repeat(4000), maximoTokens: 1000 }))
      .rejects.toMatchObject({ motivo: 'limite-usuario' });
    expect(llamada).not.toHaveBeenCalled();
  });

  it('si el proveedor rechaza la petición, se devuelve lo reservado', async () => {
    globalThis.fetch = (async () => new Response('{"error":"clave mala"}', { status: 401 })) as typeof fetch;
    await expect(generarTexto({ control: CONTROL, instrucciones: 'hola' })).rejects.toMatchObject({ motivo: 'rechazado' });
    expect(almacen.gastadoHoy('u1')).toBe(0);
    // …pero la petición queda contada, para que un bucle de reintentos tenga tope.
    expect(almacen.peticionesHoy('u1', 'plantilla')).toBe(1);
  });

  it('una respuesta VACÍA se cobra: los tokens ya se gastaron pensando', async () => {
    globalThis.fetch = (async () => respuestaOpenAI('', { prompt: 500, salida: 400 })) as typeof fetch;
    await expect(generarTexto({ control: CONTROL, instrucciones: 'hola' })).rejects.toMatchObject({ motivo: 'vacio' });
    expect(almacen.gastadoHoy('u1')).toBe(500 + 4 * 400);
  });

  it('con un modelo local no hace falta poder contar', async () => {
    process.env.IA_BASE_URL = 'http://127.0.0.1:8080/v1';
    almacen.romper();
    globalThis.fetch = (async () => respuestaOpenAI('hola')) as typeof fetch;
    await expect(generarTexto({ control: CONTROL, instrucciones: 'hola' })).resolves.toBe('hola');
  });

  it('con un modelo de pago y la base de datos caída, no se llama', async () => {
    almacen.romper();
    const llamada = vi.fn();
    globalThis.fetch = llamada as unknown as typeof fetch;
    await expect(generarTexto({ control: CONTROL, instrucciones: 'hola' })).rejects.toMatchObject({ motivo: 'presupuesto-no-disponible' });
    expect(llamada).not.toHaveBeenCalled();
  });

  it('esGratuita sólo reconoce una dirección de esta máquina', () => {
    const c = (baseUrl: string): ConfiguracionIA => ({ proveedor: 'local', baseUrl, modelo: 'm' });
    expect(esGratuita(c('http://127.0.0.1:8080/v1'))).toBe(true);
    expect(esGratuita(c('http://localhost:11434/v1'))).toBe(true);
    // Un dominio que SE PARECE a localhost no lo es.
    expect(esGratuita(c('https://localhost.evil.com/v1'))).toBe(false);
    expect(esGratuita(c('https://127.0.0.1.evil.com/v1'))).toBe(false);
    expect(esGratuita(c('https://openrouter.ai/api/v1'))).toBe(false);
    expect(esGratuita({ proveedor: 'gemini', baseUrl: 'http://127.0.0.1', modelo: 'g' })).toBe(false);
  });
});

describe('generarTextoEnVivo con presupuesto', () => {
  let fetchOriginal: typeof fetch;
  beforeEach(() => {
    process.env.IA_BASE_URL = 'https://modelo.de.pago/v1';
    fetchOriginal = globalThis.fetch;
  });
  afterEach(() => { globalThis.fetch = fetchOriginal; });

  const flujo = (trozos: string[]) => new Response(
    new ReadableStream<Uint8Array>({
      start(c) {
        const e = new TextEncoder();
        for (const t of trozos) c.enqueue(e.encode(t));
        c.close();
      },
    }),
    { status: 200, headers: { 'content-type': 'text/event-stream' } },
  );

  it('cobra el consumo que informa el servidor al final del flujo', async () => {
    globalThis.fetch = (async () => flujo([
      'data: {"choices":[{"delta":{"content":"Ho"}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"la"}}]}\n\n',
      'data: {"choices":[],"usage":{"prompt_tokens":300,"completion_tokens":20}}\n\n',
      'data: [DONE]\n\n',
    ])) as typeof fetch;
    const vistos: string[] = [];
    const texto = await generarTextoEnVivo({ control: CONTROL, instrucciones: 'x'.repeat(2000), maximoTokens: 500 }, t => vistos.push(t));
    expect(texto).toBe('Hola');
    expect(almacen.gastadoHoy('u1')).toBe(300 + 4 * 20);
    expect(almacen.peticionesHoy('u1', 'plantilla')).toBe(1);
  });

  it('si el servidor no informa, cobra lo estimado, no cero', async () => {
    globalThis.fetch = (async () => flujo([
      `data: {"choices":[{"delta":{"content":"${'a'.repeat(100)}"}}]}\n\n`,
      'data: [DONE]\n\n',
    ])) as typeof fetch;
    await generarTextoEnVivo({ control: CONTROL, instrucciones: 'x'.repeat(2000), maximoTokens: 500 }, () => {});
    expect(almacen.gastadoHoy('u1')).toBe(1000 + 4 * 50);
  });

  it('si el flujo no se puede abrir y se cae a la de siempre, NO se cuenta dos veces', async () => {
    let llamadas = 0;
    globalThis.fetch = (async () => {
      llamadas++;
      // La primera (por trozos) falla; la segunda (normal) contesta.
      if (llamadas === 1) return new Response('no', { status: 400 });
      return new Response(JSON.stringify({
        choices: [{ message: { content: 'Hola' } }],
        usage: { prompt_tokens: 100, completion_tokens: 10 },
      }), { status: 200 });
    }) as typeof fetch;
    await generarTextoEnVivo({ control: CONTROL, instrucciones: 'hola' }, () => {});
    expect(almacen.gastadoHoy('u1')).toBe(100 + 4 * 10);
    expect(almacen.peticionesHoy('u1', 'plantilla')).toBe(2); // la devuelta y la real: 2 peticiones apuntadas, un solo cobro
  });

  it('sin cupo, ni siquiera abre el flujo', async () => {
    fijarAlmacen(almacenEnMemoria({ topes: { dia: 10, mes: 1e9, global: 1e9 } }));
    const llamada = vi.fn();
    globalThis.fetch = llamada as unknown as typeof fetch;
    await expect(generarTextoEnVivo({ control: CONTROL, instrucciones: 'x'.repeat(4000) }, () => {}))
      .rejects.toMatchObject({ motivo: 'limite-usuario' });
    expect(llamada).not.toHaveBeenCalled();
  });
});

// ------------------------------------------------------------
// Que nadie se lo pueda saltar
// ------------------------------------------------------------

describe('toda llamada a un modelo pasa por el presupuesto', () => {
  const raiz = join(process.cwd(), 'src');

  function ficheros(dir: string): string[] {
    return readdirSync(dir).flatMap(nombre => {
      const ruta = join(dir, nombre);
      if (statSync(ruta).isDirectory()) return ficheros(ruta);
      return /\.(ts|tsx)$/.test(nombre) && !/\.test\.tsx?$/.test(nombre) ? [ruta] : [];
    });
  }

  it('el código que habla con un proveedor de modelos reserva antes de llamar', () => {
    // Quien escriba a `/chat/completions` o a `:generateContent` está gastando
    // dinero. Si añade una llamada nueva sin pasar por `reservarGasto`, este
    // test falla: es lo que hace que «siempre» sea de verdad siempre.
    const sinControl = ficheros(raiz).filter(ruta => {
      const codigo = readFileSync(ruta, 'utf8');
      const llamaAUnModelo = /chat\/completions|:generateContent/.test(codigo);
      const dejaConstancia = /reservarGasto/.test(codigo);
      return llamaAUnModelo && !dejaConstancia;
    });
    expect(sinControl.map(r => r.replace(raiz, 'src'))).toEqual([]);
  });

  it('los sitios que ya lo hacen siguen siendo los esperados', () => {
    const conControl = ficheros(raiz)
      .filter(ruta => /chat\/completions|:generateContent/.test(readFileSync(ruta, 'utf8')))
      .map(ruta => ruta.replace(raiz, 'src').replace(/\\/g, '/'))
      .sort();
    expect(conControl).toEqual(expect.arrayContaining(['src/lib/ia/cliente.ts', 'src/lib/ia/enVivo.ts', 'src/lib/ia/voz.ts']));
  });
});
