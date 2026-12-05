import { describe, expect, it } from 'vitest';
import {
  DIAS_SIN_DATOS, friosConHistorico, mesAtras, objetivoConHistorico, sumarHistoricoAMeses, topConHistorico,
  type HistoricoPanel,
} from './panelHistorico';
import { InvoiceStatus, type Client, type Invoice } from './types';

/**
 * UNA EMPRESA QUE LLEGA CON SU HISTORIAL
 *
 * Una distribuidora con años de ventas en el programa anterior no puede ver
 * el panel a cero el primer mes, ni que todos sus clientes «se enfrían» sólo
 * porque el historial se importó un día y no ha crecido.
 */

const cliente = (id: string, nombre: string): Client => ({ id, businessName: nombre, tradeName: '', active: true } as unknown as Client);
const CLIENTES = [cliente('c1', 'Bar Uno'), cliente('c2', 'Hotel Dos'), cliente('c3', 'Tienda Tres')];

const factura = (clientId: string, fecha: string, total: number): Invoice => ({
  id: `${clientId}-${fecha}`, clientId, clientName: clientId, issueDate: fecha, total, status: InvoiceStatus.PAGADA, tipo: 'factura',
} as unknown as Invoice);

/** Un cliente que pide cada 7 días entre dos fechas. */
function cadaSemana(clienteId: string, desde: string, hasta: string, total = 300) {
  const out = [];
  for (let t = Date.parse(`${desde}T12:00:00Z`); t <= Date.parse(`${hasta}T12:00:00Z`); t += 7 * 86_400_000) {
    out.push({ clienteId, dia: new Date(t).toISOString().slice(0, 10), total });
  }
  return out;
}

function historico(p: Partial<HistoricoPanel> = {}): HistoricoPanel {
  return { origen: 'isecan', meses: [], pedidos: [], hasta: null, top: [], ...p };
}

describe('las ventas mes a mes', () => {
  it('suma lo del historial a lo de Klima en su mes, y lo deja dicho aparte', () => {
    const base = [{ name: 'oct', clave: '2026-10', total: 100, count: 1 }, { name: 'nov', clave: '2026-11', total: 50, count: 1 }];
    const h = historico({ meses: [{ mes: '2026-10', facturas: 400, ventas: 81234.5 }] });
    const r = sumarHistoricoAMeses(base, h);
    expect(r[0]).toMatchObject({ total: 81334.5, count: 401, historico: 81234.5 });
    expect(r[1]).toMatchObject({ total: 50, count: 1, historico: 0 });
  });

  it('sin historial, la serie de siempre', () => {
    const base = [{ name: 'oct', clave: '2026-10', total: 100, count: 1 }];
    expect(sumarHistoricoAMeses(base, null)[0]).toMatchObject({ total: 100, historico: 0 });
  });
});

describe('el objetivo del mes', () => {
  it('con historial, el mismo mes del año pasado más un 5 %', () => {
    const h = historico({ meses: [{ mes: '2025-12', facturas: 500, ventas: 98_000 }] });
    const r = objetivoConHistorico([], h, '2026-12-05', 1_000);
    expect(r.objetivo).toBe(102_900);
    expect(r.motivo).toMatch(/diciembre de 2025 más un 5 %/);
  });

  it('sin ese mes en el historial, la regla de siempre', () => {
    expect(objetivoConHistorico([], historico(), '2026-12-05', 1_000)).toEqual({ objetivo: 1_000, motivo: null });
    expect(objetivoConHistorico([], null, '2026-12-05', null)).toEqual({ objetivo: null, motivo: null });
  });

  it('mesAtras cruza el año', () => {
    expect(mesAtras('2026-01-15', 1)).toBe('2025-12');
    expect(mesAtras('2026-12-05', 12)).toBe('2025-12');
  });
});

describe('los clientes que se enfrían con el historial', () => {
  it('si el historial acabó hace semanas y en Klima no hay nada, se mira en el último día con datos (no salen todos)', () => {
    // Los tres piden cada semana hasta el 21 de octubre; c3 dejó de pedir a finales de agosto.
    const pedidos = [
      ...cadaSemana('c1', '2025-11-01', '2026-10-21'),
      ...cadaSemana('c2', '2025-11-01', '2026-10-21'),
      ...cadaSemana('c3', '2025-11-01', '2026-08-25'),
    ];
    const h = historico({ pedidos, hasta: '2026-10-21' });
    const r = friosConHistorico([], CLIENTES, h, '2026-12-05');
    expect(r.fecha <= '2026-10-21').toBe(true);
    expect(r.nota).toMatch(/último día con pedidos/);
    expect(r.frios.map(f => f.clienteId)).toEqual(['c3']);
  });

  it('si se factura en Klima con normalidad, se mira hoy y cuentan los dos', () => {
    const pedidos = cadaSemana('c1', '2025-12-10', '2026-10-21');
    const enKlima = [factura('c1', '2026-10-28', 300), factura('c1', '2026-11-04', 300), factura('c2', '2026-12-01', 200)];
    const r = friosConHistorico(enKlima, CLIENTES, historico({ pedidos, hasta: '2026-10-21' }), '2026-12-05');
    expect(r.nota).toBeNull();
    expect(r.fecha).toBe('2026-12-05');
    // c1 pedía cada semana y lleva un mes: se está enfriando (su ritmo sale del historial).
    expect(r.frios.map(f => f.clienteId)).toContain('c1');
  });

  it(`el margen sin datos es de ${DIAS_SIN_DATOS} días`, () => {
    const pedidos = cadaSemana('c1', '2025-12-10', '2026-11-25');
    const r = friosConHistorico([], CLIENTES, historico({ pedidos }), '2026-12-05');
    expect(r.nota).toBeNull();
  });
});

describe('los mejores clientes', () => {
  it('suman lo de antes y lo de ahora por ficha', () => {
    const r = topConHistorico(
      [{ id: 'c1', name: 'Bar Uno', total: 1_000, count: 2 }],
      historico({ top: [{ clientId: 'c1', nombre: 'Bar Uno', documentos: 40, total: 20_000 }, { clientId: 'c2', nombre: 'Hotel Dos', documentos: 10, total: 30_000 }] }),
      CLIENTES,
    );
    expect(r[0]).toMatchObject({ id: 'c2', total: 30_000 });
    expect(r[1]).toMatchObject({ id: 'c1', total: 21_000, count: 42 });
  });
});
