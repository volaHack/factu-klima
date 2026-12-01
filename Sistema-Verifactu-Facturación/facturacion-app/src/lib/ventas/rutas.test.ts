/**
 * Las dos rutas de /info de punta a punta, con la base de datos, Resend y
 * el límite de peticiones simulados: lo que se guarda, qué correos salen
 * y a quién, y qué pasa cuando algo falla.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Fila = Record<string, unknown>;
const e = vi.hoisted(() => ({
  filas: [] as Record<string, unknown>[],
  enviados: [] as { para: string; asunto: string; etiqueta?: string; bajaUrl?: string; texto: string }[],
  fallaInformacion: false,
  permitido: true,
  conCuenta: new Set<string>(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: async () => e.permitido,
  clientIpFromRequest: () => '203.0.113.7',
}));
vi.mock('@/lib/seguridad/secretos', () => ({ cronAutorizado: () => true }));
vi.mock('@/lib/correo/enviar', () => ({
  correoConfigurado: () => true,
  enviarCorreo: async (c: { para: string; asunto: string; etiqueta?: string; bajaUrl?: string; texto: string }) => {
    if (e.fallaInformacion && c.etiqueta === 'venta-informacion') throw new Error('Resend 422');
    e.enviados.push(c);
    return { id: 'x' };
  },
}));
vi.mock('@/lib/supabase/servicio', () => ({
  supabaseServicio: () => ({
    from: () => consulta(),
    rpc: async (_: string, a: { p_correo: string }) => ({ data: e.conCuenta.has(a.p_correo), error: null }),
  }),
}));

/** Lo justo del cliente de Supabase que usan las rutas, sobre `e.filas`. */
function consulta() {
  const filtros: ((f: Fila) => boolean)[] = [];
  let op: 'select' | 'insert' | 'update' | 'delete' = 'select';
  let datos: Fila = {};
  const correr = () => {
    if (op === 'insert') {
      const fila: Fila = {
        id: crypto.randomUUID(), creado_en: new Date().toISOString(), telefono: null, origen: null,
        paso: 0, ultimo_envio_en: null, token_baja: crypto.randomUUID(), baja_en: null, cuenta_en: null, ...datos,
      };
      e.filas.push(fila);
      return { data: [fila], error: null, count: 1 };
    }
    const sel = e.filas.filter(f => filtros.every(fn => fn(f)));
    if (op === 'update') sel.forEach(f => Object.assign(f, datos));
    if (op === 'delete') sel.forEach(f => e.filas.splice(e.filas.indexOf(f), 1));
    return { data: sel, error: null, count: sel.length };
  };
  const q = {
    select: () => q,
    insert: (d: Fila) => { op = 'insert'; datos = d; return q; },
    update: (d: Fila) => { op = 'update'; datos = d; return q; },
    delete: () => { op = 'delete'; return q; },
    eq: (c: string, v: unknown) => { filtros.push(f => f[c] === v); return q; },
    is: (c: string, v: unknown) => { filtros.push(f => f[c] === v); return q; },
    not: (c: string) => { filtros.push(f => f[c] !== null); return q; },
    gte: (c: string, v: string) => { filtros.push(f => String(f[c]) >= v); return q; },
    lt: (c: string, v: string | number) => { filtros.push(f => (f[c] as string | number) < v); return q; },
    order: () => q,
    limit: () => q,
    returns: () => q,
    single: async () => { const r = correr(); return { data: r.data[0] ?? null, error: r.error }; },
    then: (ok: (r: ReturnType<typeof correr>) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(correr()).then(ok, ko),
  };
  return q;
}

import { POST } from '@/app/api/info/route';
import { GET as cron } from '@/app/api/cron/ventas/route';
import { CONSENTIMIENTO } from './solicitudes';
import { TITULAR } from '../legal/datos';

const pedir = (cuerpo: unknown) => POST(new Request('https://klimafacturas.com/api/info', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo),
}));
const formulario = {
  nombre: 'Lucía', negocio: 'Taller Arrecife', correo: 'Lucia@Ejemplo.es', telefono: '600112233',
  tipo: 'sociedad', facturaCon: 'excel', consiente: true, origen: 'tarjeta-lanzarote',
};

beforeEach(() => {
  e.filas.length = 0;
  e.enviados.length = 0;
  e.fallaInformacion = false;
  e.permitido = true;
  e.conCuenta.clear();
});

describe('POST /api/info', () => {
  it('guarda la solicitud, le manda la información y avisa a quien vende', async () => {
    const r = await pedir(formulario);
    expect(r.status).toBe(200);
    expect(e.filas).toHaveLength(1);
    const f = e.filas[0];
    expect(f.correo).toBe('lucia@ejemplo.es');
    expect(f.consentimiento).toBe(CONSENTIMIENTO);
    expect(f.ip_hash).not.toContain('203.0.113.7');
    expect(f.ultimo_envio_en).toEqual(expect.any(String));

    expect(e.enviados.map(c => [c.para, c.etiqueta])).toEqual([
      ['lucia@ejemplo.es', 'venta-informacion'],
      [TITULAR.email, 'venta-aviso'],
    ]);
    expect(e.enviados[0].bajaUrl).toContain(`/api/info/baja?t=${f.token_baja}`);
    expect(e.enviados[0].texto).toContain('6 de octubre de 2028');
    expect(e.enviados[1].bajaUrl).toBeUndefined();
  });

  it('la misma dirección no la recibe otra vez esa semana, y la respuesta es la misma', async () => {
    await pedir(formulario);
    const r = await pedir({ ...formulario, nombre: 'Otra' });
    expect(r.status).toBe(200);
    expect(e.filas).toHaveLength(1);
    expect(e.enviados).toHaveLength(2);
  });

  it('el campo trampa: contesta bien y no manda nada', async () => {
    const r = await pedir({ ...formulario, web: 'http://spam.example' });
    expect(r.status).toBe(200);
    expect(e.filas).toHaveLength(0);
    expect(e.enviados).toHaveLength(0);
  });

  it('sin consentimiento, error en esa casilla', async () => {
    const r = await pedir({ ...formulario, consiente: false });
    expect(r.status).toBe(400);
    expect(await r.json()).toMatchObject({ campo: 'consiente' });
    expect(e.enviados).toHaveLength(0);
  });

  it('si el correo no sale, no deja la solicitud a medias', async () => {
    e.fallaInformacion = true;
    const r = await pedir(formulario);
    expect(r.status).toBe(502);
    expect(e.filas).toHaveLength(0);
  });

  it('con demasiadas solicitudes desde la misma conexión, espera', async () => {
    e.permitido = false;
    expect((await pedir(formulario)).status).toBe(429);
  });
});

describe('GET /api/cron/ventas', () => {
  const haceDias = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
  const fila = (extra: Fila): Fila => ({
    id: crypto.randomUUID(), creado_en: haceDias(10), nombre: 'Lucía', negocio: 'Taller', correo: 'a@b.es',
    telefono: null, tipo: 'sociedad', factura_con: 'excel', origen: null, paso: 0,
    ultimo_envio_en: haceDias(3), token_baja: crypto.randomUUID(), baja_en: null, cuenta_en: null, ...extra,
  });
  const llamar = () => cron(new Request('http://127.0.0.1/api/cron/ventas'));

  it('manda el seguimiento que toca y apunta el paso', async () => {
    e.filas.push(fila({ correo: 'uno@b.es' }), fila({ correo: 'dos@b.es', paso: 1, ultimo_envio_en: haceDias(5) }), fila({ correo: 'pronto@b.es', ultimo_envio_en: haceDias(1) }));
    const r = await (await llamar()).json();
    expect(r).toMatchObject({ ok: true, enviados: 2 });
    expect(e.enviados.map(c => `${c.para} ${c.etiqueta}`).sort()).toEqual(['dos@b.es venta-seguimiento-2', 'uno@b.es venta-seguimiento-1']);
    expect(e.filas.find(f => f.correo === 'uno@b.es')!.paso).toBe(1);
    expect(e.filas.find(f => f.correo === 'dos@b.es')!.paso).toBe(2);
    expect(e.filas.find(f => f.correo === 'pronto@b.es')!.paso).toBe(0);
  });

  it('a quien ya tiene cuenta no le escribe más', async () => {
    e.filas.push(fila({ correo: 'cliente@b.es' }));
    e.conCuenta.add('cliente@b.es');
    const r = await (await llamar()).json();
    expect(r).toMatchObject({ enviados: 0, conCuenta: 1 });
    expect(e.enviados).toHaveLength(0);
    expect(e.filas[0].cuenta_en).toEqual(expect.any(String));
  });

  it('a quien se dio de baja, nada; y borra lo de hace más de un año', async () => {
    e.filas.push(fila({ correo: 'baja@b.es', baja_en: haceDias(1) }), fila({ correo: 'viejo@b.es', paso: 2, creado_en: haceDias(400) }));
    const r = await (await llamar()).json();
    expect(r).toMatchObject({ enviados: 0, borradas: 1 });
    expect(e.filas.map(f => f.correo)).toEqual(['baja@b.es']);
  });
});
