import { describe, expect, it } from 'vitest';
import { correoBase } from '../correo/plantilla';
import { PLANS } from '../plans';
import { correoAviso, correoComoEmpezar, correoInformacion, correoUltimo } from './correos';
import type { Solicitud } from './solicitudes';

const sociedad: Solicitud = {
  nombre: 'Lucía', negocio: 'Taller López & Hijos S.L.', correo: 'lucia@ejemplo.es',
  telefono: '600 11 22 33', tipo: 'sociedad', facturaCon: 'excel', origen: 'tarjeta-lanzarote',
};
const ctx = {
  sitio: 'https://klimafacturas.com',
  bajaUrl: 'https://klimafacturas.com/api/info/baja?t=00000000-0000-0000-0000-000000000000',
  pedidoEn: new Date('2026-12-01T10:00:00Z'),
  hoy: new Date('2026-12-01T10:00:00Z'),
  tpvDisponible: false,
};

describe('correo con la información (paso 0)', () => {
  it('lleva la fecha de su caso y los días que quedan', () => {
    const { asunto, datos } = correoInformacion(sociedad, ctx);
    expect(asunto).toBe('Lucía, aquí tienes la información de KlimaFacturas');
    expect(datos.entradilla).toContain('1 de enero de 2027');
    expect(datos.entradilla).toContain('31 días');
    const auto = correoInformacion({ ...sociedad, tipo: 'autonomo' }, ctx);
    expect(auto.datos.entradilla).toContain('1 de julio de 2027');
  });

  it('cambia el mensaje según cómo factura hoy, y no le dice a quien factura a mano que está obligado', () => {
    const mano = correoInformacion({ ...sociedad, facturaCon: 'mano' }, ctx).datos.parrafos.join(' ');
    expect(mano).toContain('hoy no te afecta');
    const excel = correoInformacion(sociedad, ctx).datos.parrafos.join(' ');
    expect(excel).toContain('Excel o Word');
  });

  it('los precios salen de PLANS, y el TPV sólo si se puede contratar', () => {
    const sin = correoInformacion(sociedad, ctx).datos.listas![0].filas;
    expect(sin.map(f => f.valor)).toEqual(PLANS.map(p => `${p.priceMonthly} €`));
    const con = correoInformacion(sociedad, { ...ctx, tpvDisponible: true }).datos.listas![0].filas;
    expect(con).toHaveLength(PLANS.length + 1);
    expect(con[0].valor).toBe('29 €');
  });

  it('lleva baja, por qué le llega y quién escribe', () => {
    const { datos } = correoInformacion(sociedad, ctx);
    expect(datos.bajaUrl).toBe(ctx.bajaUrl);
    expect(datos.pie).toContain('pediste información');
    expect(datos.pie).toContain('NIF');
    expect(datos.boton?.url).toContain('/login?modo=registro');
  });

  it('el nombre del negocio va escapado en el HTML', () => {
    const { html, texto } = correoBase(correoInformacion(sociedad, ctx).datos);
    expect(html).toContain('Taller López &amp; Hijos S.L.');
    expect(html).not.toContain('López & Hijos');
    expect(texto).toContain('Taller López & Hijos S.L.');
  });
});

describe('seguimientos', () => {
  it('el paso 1 explica cómo empezar', () => {
    const { asunto, datos } = correoComoEmpezar(sociedad, ctx);
    expect(asunto).toContain('paso a paso');
    expect(datos.listas![0].filas).toHaveLength(4);
    expect(datos.bajaUrl).toBe(ctx.bajaUrl);
  });

  it('el último pone la fecha en el asunto y avisa de que no habrá más', () => {
    const soc = correoUltimo(sociedad, { ...ctx, hoy: new Date('2026-12-07T10:00:00Z') });
    expect(soc.asunto).toBe('Quedan 25 días para el 1 de enero de 2027');
    expect(soc.datos.parrafos[0]).toContain('último correo');
    const aut = correoUltimo({ ...sociedad, tipo: 'autonomo' }, ctx);
    expect(aut.asunto).toBe('Tu fecha de Veri*Factu es el 1 de julio de 2027');
    const tarde = correoUltimo(sociedad, { ...ctx, hoy: new Date('2027-01-15T10:00:00Z') });
    expect(tarde.asunto).toContain('ya es obligatorio');
  });
});

describe('aviso para quien vende', () => {
  it('con móvil, botón de WhatsApp con el mensaje escrito', () => {
    const { asunto, datos } = correoAviso(sociedad, { pedidoEn: ctx.pedidoEn });
    expect(asunto).toBe('Nueva solicitud: Taller López & Hijos S.L.');
    expect(datos.boton?.url).toMatch(/^https:\/\/wa\.me\/34600112233\?text=/);
  });

  it('sin móvil, responder por correo', () => {
    const { datos } = correoAviso({ ...sociedad, telefono: '928 80 22 40' }, { pedidoEn: ctx.pedidoEn });
    expect(datos.boton?.url).toMatch(/^mailto:/);
    expect(datos.bajaUrl).toBeUndefined();
  });
});
