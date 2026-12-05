import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { almacenEnMemoria, type AlmacenDePrueba } from '@/lib/ia/almacenEnMemoria';
import { fijarAlmacen } from '@/lib/ia/presupuesto';
import { EntradaInvalida, entenderConIA, validarEntrada } from './iaEntender';
import { MAXIMO_CANDIDATOS } from './iaPropuestas';

const candidato = (numero: number, texto = 'B87654321', extra: Record<string, unknown> = {}) =>
  ({ id: `campo-${numero}`, numero, texto, etiqueta: 'N.I.F.', tipo: 'texto', x: 10, y: 20, ancho: 30, alto: 4, ...extra });

describe('validarEntrada: el navegador no es de fiar', () => {
  it('acepta una entrada normal y normaliza los candidatos', () => {
    const e = validarEntrada({ candidatos: [candidato(1)], usadas: ['doc_numero'] });
    expect(e.candidatos).toHaveLength(1);
    expect(e.candidatos[0]).toMatchObject({ id: 'campo-1', numero: 1, clave: null, confianza: 0 });
    expect(e.usadas).toEqual(['doc_numero']);
    expect(e.imagen).toBeUndefined();
  });

  it('rechaza lo que no trae recuadros', () => {
    expect(() => validarEntrada({})).toThrow(EntradaInvalida);
    expect(() => validarEntrada({ candidatos: [] })).toThrow(EntradaInvalida);
    expect(() => validarEntrada(null)).toThrow(EntradaInvalida);
  });

  it('rechaza demasiados recuadros: cada uno son tokens', () => {
    const muchos = Array.from({ length: MAXIMO_CANDIDATOS + 1 }, (_, i) => candidato(i + 1));
    expect(() => validarEntrada({ candidatos: muchos })).toThrow(/Demasiados/);
  });

  it('ignora los candidatos mal formados y se queda con los buenos', () => {
    const e = validarEntrada({
      candidatos: [
        candidato(1),
        candidato(1, 'repetido'),                       // número repetido
        candidato(2, 'x', { tipo: 'otra' }),            // tipo raro
        candidato(3, 'x', { id: '' }),                  // sin id
        { ...candidato(4), numero: 4.5 },               // no entero
        candidato(999),                                 // fuera de rango
        'basura', null, 42,
      ],
    });
    expect(e.candidatos.map(c => c.numero)).toEqual([1]);
  });

  it('si no queda ninguno válido, lo rechaza', () => {
    expect(() => validarEntrada({ candidatos: [candidato(1, 'x', { tipo: 'otra' })] })).toThrow(/no son válidos/);
  });

  it('recorta los textos: nadie manda una novela como «texto del recuadro»', () => {
    const e = validarEntrada({ candidatos: [candidato(1, 'x'.repeat(5000), { etiqueta: 'e'.repeat(5000), id: 'i'.repeat(5000) })] });
    expect(e.candidatos[0].texto.length).toBe(80);
    expect(e.candidatos[0].etiqueta.length).toBe(40);
    expect(e.candidatos[0].id.length).toBe(80);
  });

  it('no se fía de la clave ni de la confianza que diga el navegador', () => {
    const e = validarEntrada({ candidatos: [candidato(1, 'x', { clave: 'empresa_nif', confianza: 1 })] });
    expect(e.candidatos[0].clave).toBeNull();
    expect(e.candidatos[0].confianza).toBe(0);
  });

  it('acepta una imagen JPEG/PNG/WebP y rechaza el resto', () => {
    expect(validarEntrada({ candidatos: [candidato(1)], imagen: 'data:image/jpeg;base64,QUJD' }).imagen).toEqual({ mime: 'image/jpeg', base64: 'QUJD' });
    expect(() => validarEntrada({ candidatos: [candidato(1)], imagen: 'data:text/html;base64,QUJD' })).toThrow(/imagen/);
    expect(() => validarEntrada({ candidatos: [candidato(1)], imagen: 'https://evil.com/x.jpg' })).toThrow(/imagen/);
    expect(() => validarEntrada({ candidatos: [candidato(1)], imagen: 'data:image/jpeg;base64,' + 'A'.repeat(4_300_000) })).toThrow(/grande/);
  });

  it('limita las claves usadas', () => {
    const e = validarEntrada({ candidatos: [candidato(1)], usadas: [...Array.from({ length: 500 }, (_, i) => `k${i}`), 42, 'x'.repeat(100)] });
    expect(e.usadas.length).toBeLessThanOrEqual(300);
    expect(e.usadas.every(u => typeof u === 'string' && u.length <= 60)).toBe(true);
  });
});

describe('entenderConIA', () => {
  const VARIABLES = ['IA_BASE_URL', 'IA_MODELO', 'IA_MODELO_VISION', 'IA_API_KEY', 'GEMINI_API_KEY'];
  let entorno: Record<string, string | undefined>;
  let almacen: AlmacenDePrueba;
  let fetchOriginal: typeof fetch;
  let cuerpos: Record<string, unknown>[];

  const responde = (recuadros: unknown[]) => {
    globalThis.fetch = (async (_u: string, init: RequestInit) => {
      cuerpos.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({
        choices: [{ message: { content: JSON.stringify({ recuadros }) } }],
        usage: { prompt_tokens: 3000, completion_tokens: 120 },
      }), { status: 200 });
    }) as typeof fetch;
  };

  beforeEach(() => {
    entorno = Object.fromEntries(VARIABLES.map(v => [v, process.env[v]]));
    for (const v of VARIABLES) delete process.env[v];
    process.env.IA_BASE_URL = 'https://modelo.de.pago/v1';
    almacen = almacenEnMemoria();
    fijarAlmacen(almacen);
    fetchOriginal = globalThis.fetch;
    cuerpos = [];
  });
  afterEach(() => {
    fijarAlmacen(null);
    globalThis.fetch = fetchOriginal;
    for (const v of VARIABLES) { if (entorno[v] === undefined) delete process.env[v]; else process.env[v] = entorno[v]; }
  });

  const entrada = (imagen = true) => validarEntrada({
    candidatos: [candidato(1), candidato(2, 'Bar Paco', { y: 30 })],
    usadas: ['doc_numero'],
    ...(imagen ? { imagen: 'data:image/jpeg;base64,QUJD' } : {}),
  });

  it('devuelve lo seguro filtrado y apunta el gasto al usuario, en la función «plantilla»', async () => {
    responde([
      { numero: 1, clave: 'cliente_nif', fijo: false, confianza: 0.95, motivo: 'forma de NIF' },
      { numero: 2, clave: 'cliente_telefono', fijo: false, confianza: 0.99, motivo: 'creo que es un teléfono' }, // Bar Paco no lo es
    ]);
    const r = await entenderConIA('u1', entrada());
    expect(r.aplicables.map(p => p.clave)).toEqual(['cliente_nif']);
    expect(r.descartadas.map(d => d.razon)).toEqual(['el texto no tiene la forma de ese dato']);
    expect(r.conImagen).toBe(true);
    expect(almacen.gastadoHoy('u1')).toBe(3000 * 2 + 120 * 8); // tokens a la tarifa prudente (2 $ / 8 $ por millón), en micro-$
    expect(almacen.peticionesHoy('u1', 'plantilla')).toBe(1);
  });

  it('le manda la imagen al modelo, y sólo las claves libres', async () => {
    responde([]);
    await entenderConIA('u1', entrada());
    const mensaje = (cuerpos[0].messages as { content: { type: string; text?: string }[] }[])[0].content;
    expect(Array.isArray(mensaje)).toBe(true);
    const texto = mensaje.find(m => m.type === 'text')!.text!;
    expect(texto).toContain('- cliente_nif:');
    expect(texto).not.toContain('- doc_numero:'); // ya usada
    expect(mensaje.some(m => m.type === 'image_url')).toBe(true);
  });

  it('con un modelo local de sólo texto, decide por el texto y no le manda la imagen', async () => {
    process.env.IA_BASE_URL = 'http://127.0.0.1:8080/v1';
    responde([]);
    const r = await entenderConIA('u1', entrada());
    expect(r.conImagen).toBe(false);
    expect(typeof (cuerpos[0].messages as { content: unknown }[])[0].content).toBe('string');
  });

  it('con IA_MODELO_VISION, el local también ve', async () => {
    process.env.IA_BASE_URL = 'http://127.0.0.1:8080/v1';
    process.env.IA_MODELO_VISION = 'qwen-vl';
    responde([]);
    expect((await entenderConIA('u1', entrada())).conImagen).toBe(true);
    expect(cuerpos[0].model).toBe('qwen-vl');
  });

  it('sin imagen, tampoco la inventa', async () => {
    responde([]);
    expect((await entenderConIA('u1', entrada(false))).conImagen).toBe(false);
  });

  it('sin IA configurada, lo dice', async () => {
    delete process.env.IA_BASE_URL;
    await expect(entenderConIA('u1', entrada())).rejects.toMatchObject({ motivo: 'sin-configurar' });
  });

  it('sin cupo, ni siquiera llama al modelo', async () => {
    fijarAlmacen(almacenEnMemoria({ topes: { dia: 100, mes: 1e9, global: 1e9 } }));
    responde([]);
    await expect(entenderConIA('u1', entrada())).rejects.toMatchObject({ motivo: 'limite-usuario' });
    expect(cuerpos).toHaveLength(0);
  });

  it('el tope de reconocimientos al día frena un bucle', async () => {
    fijarAlmacen(almacenEnMemoria({ topes: { peticionesFuncionDia: { plantilla: 2 } as never } }));
    responde([]);
    await entenderConIA('u1', entrada());
    await entenderConIA('u1', entrada());
    await expect(entenderConIA('u1', entrada())).rejects.toMatchObject({ motivo: 'limite-usuario', cuota: { motivo: 'funcion' } });
  });

  it('una respuesta basura del modelo es una lista vacía, no un fallo', async () => {
    globalThis.fetch = (async () => new Response(JSON.stringify({ choices: [{ message: { content: 'lo siento, no puedo' } }] }), { status: 200 })) as typeof fetch;
    const r = await entenderConIA('u1', entrada());
    expect(r.aplicables).toEqual([]);
    expect(r.sugerencias).toEqual([]);
  });
});
