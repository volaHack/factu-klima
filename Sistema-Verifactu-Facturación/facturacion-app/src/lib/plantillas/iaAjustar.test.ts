import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { almacenEnMemoria, type AlmacenDePrueba } from '@/lib/ia/almacenEnMemoria';
import { fijarAlmacen } from '@/lib/ia/presupuesto';
import { ajustarConIA, EntradaInvalida, SinVision, validarEntradaAjustar } from './iaAjustar';

const cand = (numero: number, extra: Record<string, unknown> = {}) => ({
  id: `campo-${numero}`, numero, clave: 'cliente_direccion', texto: 'C/ Mayor 4', negrita: true, cursiva: false,
  alineacion: 'left', tamano: 9, x: 100, y: 25, ancho: 80, alto: 13, ...extra,
});
const entradaBruta = (extra: Record<string, unknown> = {}) => ({
  imagen: 'data:image/jpeg;base64,QUJD', puntuacion: 94.1,
  zonas: [{ x: 105, y: 0, ancho: 52, alto: 49, faltan: 3000, sobran: 600, tintaOriginal: 5000 }],
  candidatos: [cand(1)], ...extra,
});

describe('validarEntradaAjustar', () => {
  it('acepta una entrada normal', () => {
    const e = validarEntradaAjustar(entradaBruta());
    expect(e.candidatos).toHaveLength(1);
    expect(e.zonas).toHaveLength(1);
    expect(e.puntuacion).toBe(94.1);
    expect(e.imagen).toEqual({ mime: 'image/jpeg', base64: 'QUJD' });
  });

  it('exige imagen válida', () => {
    expect(() => validarEntradaAjustar(entradaBruta({ imagen: undefined }))).toThrow(EntradaInvalida);
    expect(() => validarEntradaAjustar(entradaBruta({ imagen: 'data:text/html;base64,QUJD' }))).toThrow(EntradaInvalida);
    expect(() => validarEntradaAjustar(entradaBruta({ imagen: 'data:image/jpeg;base64,' + 'A'.repeat(4_300_000) }))).toThrow(/grande/);
  });

  it('exige una nota entre 0 y 100', () => {
    for (const puntuacion of [-1, 101, 'alta', null, Number.NaN]) {
      expect(() => validarEntradaAjustar(entradaBruta({ puntuacion }))).toThrow(EntradaInvalida);
    }
  });

  it('descarta los campos mal formados y se queda con los buenos', () => {
    const e = validarEntradaAjustar(entradaBruta({
      candidatos: [cand(1), cand(1, { texto: 'repetido' }), cand(2, { alineacion: 'justify' }), cand(3, { tamano: 'grande' }), cand(4, { id: '' }), cand(99), null, 'x'],
    }));
    expect(e.candidatos.map(c => c.numero)).toEqual([1]);
  });

  it('rechaza sin campos, o con demasiados', () => {
    expect(() => validarEntradaAjustar(entradaBruta({ candidatos: [] }))).toThrow(/No hay campos/);
    expect(() => validarEntradaAjustar(entradaBruta({ candidatos: Array.from({ length: 30 }, (_, i) => cand(i + 1)) }))).toThrow(/Demasiados/);
    expect(() => validarEntradaAjustar(entradaBruta({ candidatos: [cand(1, { alineacion: 'otra' })] }))).toThrow(/no son válidos/);
  });

  it('ignora las zonas absurdas y limita cuántas', () => {
    const e = validarEntradaAjustar(entradaBruta({
      zonas: [{ x: 'a', y: 0, ancho: 1, alto: 1 }, ...Array.from({ length: 20 }, () => ({ x: 1, y: 1, ancho: 5, alto: 5, faltan: 1, sobran: 1 }))],
    }));
    expect(e.zonas.length).toBeLessThanOrEqual(6);
  });

  it('recorta textos', () => {
    const e = validarEntradaAjustar(entradaBruta({ candidatos: [cand(1, { texto: 'x'.repeat(999), clave: 'k'.repeat(999) })] }));
    expect(e.candidatos[0].texto.length).toBe(60);
    expect(e.candidatos[0].clave!.length).toBe(60);
  });
});

describe('ajustarConIA', () => {
  const VARIABLES = ['IA_BASE_URL', 'IA_MODELO', 'IA_MODELO_VISION', 'IA_API_KEY', 'GEMINI_API_KEY'];
  let entorno: Record<string, string | undefined>;
  let almacen: AlmacenDePrueba;
  let fetchOriginal: typeof fetch;

  const responde = (ajustes: unknown[]) => {
    globalThis.fetch = (async () => new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ ajustes }) } }],
      usage: { prompt_tokens: 4000, completion_tokens: 150 },
    }), { status: 200 })) as typeof fetch;
  };

  beforeEach(() => {
    entorno = Object.fromEntries(VARIABLES.map(v => [v, process.env[v]]));
    for (const v of VARIABLES) delete process.env[v];
    process.env.IA_BASE_URL = 'https://modelo.de.pago/v1';
    almacen = almacenEnMemoria();
    fijarAlmacen(almacen);
    fetchOriginal = globalThis.fetch;
  });
  afterEach(() => {
    fijarAlmacen(null);
    globalThis.fetch = fetchOriginal;
    for (const v of VARIABLES) { if (entorno[v] === undefined) delete process.env[v]; else process.env[v] = entorno[v]; }
  });

  it('devuelve los ajustes filtrados y apunta el gasto a «plantilla_ajuste»', async () => {
    responde([
      { campo: 1, propiedad: 'negrita', valor: 'false', motivo: 'en el original es normal' },
      { campo: 1, propiedad: 'clave', valor: 'empresa_nif' },        // no se puede tocar
    ]);
    const r = await ajustarConIA('u1', validarEntradaAjustar(entradaBruta()));
    expect(r.ajustes).toHaveLength(1);
    expect(r.ajustes[0]).toMatchObject({ propiedad: 'negrita', valor: false });
    expect(almacen.gastadoHoy('u1')).toBe(4000 * 2 + 150 * 8); // tokens a la tarifa prudente (2 $ / 8 $ por millón), en micro-$
    expect(almacen.peticionesHoy('u1', 'plantilla_ajuste')).toBe(1);
    expect(almacen.peticionesHoy('u1', 'plantilla')).toBe(0);
  });

  it('con un modelo local de sólo texto, lo dice en vez de inventar', async () => {
    process.env.IA_BASE_URL = 'http://127.0.0.1:8080/v1';
    responde([]);
    await expect(ajustarConIA('u1', validarEntradaAjustar(entradaBruta()))).rejects.toBeInstanceOf(SinVision);
    expect(almacen.reservas()).toBe(0); // ni se ha gastado nada
  });

  it('sin cupo, ni llama al modelo', async () => {
    fijarAlmacen(almacenEnMemoria({ topes: { dia: 100, mes: 1e9, global: 1e9 } }));
    let llamadas = 0;
    globalThis.fetch = (async () => { llamadas++; return new Response('{}'); }) as typeof fetch;
    await expect(ajustarConIA('u1', validarEntradaAjustar(entradaBruta()))).rejects.toMatchObject({ motivo: 'limite-usuario' });
    expect(llamadas).toBe(0);
  });

  it('el tope de ajustes al día frena un bucle', async () => {
    fijarAlmacen(almacenEnMemoria({ topes: { peticionesFuncionDia: { plantilla_ajuste: 1 } as never } }));
    responde([]);
    await ajustarConIA('u1', validarEntradaAjustar(entradaBruta()));
    await expect(ajustarConIA('u1', validarEntradaAjustar(entradaBruta()))).rejects.toMatchObject({ cuota: { motivo: 'funcion' } });
  });

  it('una respuesta basura es una lista vacía, no un fallo', async () => {
    globalThis.fetch = (async () => new Response(JSON.stringify({ choices: [{ message: { content: 'no puedo' } }] }), { status: 200 })) as typeof fetch;
    expect((await ajustarConIA('u1', validarEntradaAjustar(entradaBruta()))).ajustes).toEqual([]);
  });
});
