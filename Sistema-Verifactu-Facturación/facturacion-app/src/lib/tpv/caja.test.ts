import { describe, expect, it } from 'vitest';
import { InvoiceStatus, PaymentMethod, type Invoice } from '@/lib/types';
import { CLAVE_PAGOS } from './cobro';
import {
  fusionarMovimientos, leerImporte, normalizarMovimiento, resumenDeCaja, textoDiferencia, validarMovimiento,
  type MovimientoCaja,
} from './caja';

type F = Pick<Invoice, 'paymentMethod' | 'total' | 'datosExtras' | 'tipo' | 'status' | 'taxBreakdown'>;
const f = (o: Partial<F>): F => ({
  paymentMethod: PaymentMethod.EFECTIVO, total: 10, datosExtras: undefined, tipo: 'factura', status: InvoiceStatus.PAGADA,
  taxBreakdown: [{ rate: 10, base: 9.09, amount: 0.91 }], ...o,
});
const mov = (o: Partial<MovimientoCaja>): MovimientoCaja => ({
  id: 'm1', sesionId: 's1', tipo: 'salida', importe: 20, motivo: 'Pago a proveedor', en: '2026-12-06T10:00:00.000Z', ...o,
});

describe('la caja del turno', () => {
  it('lo esperado en el cajón cuenta fondo, efectivo, entradas y salidas', () => {
    const r = resumenDeCaja(150, [
      f({ total: 12.5 }),
      f({ total: 30, paymentMethod: PaymentMethod.TARJETA }),
      // Pagado a medias: 5 en efectivo y 15 con Bizum.
      f({ total: 20, paymentMethod: PaymentMethod.BIZUM, datosExtras: { [CLAVE_PAGOS]: JSON.stringify([{ m: 'efectivo', i: 5 }, { m: 'bizum', i: 15 }]) } }),
      // Una devolución en efectivo resta del cajón.
      f({ total: -4, tipo: 'rectificativa', taxBreakdown: [{ rate: 10, base: -3.64, amount: -0.36 }] }),
      // Lo anulado no cuenta.
      f({ total: 99, status: InvoiceStatus.ANULADA }),
    ], [mov({ tipo: 'entrada', importe: 50, id: 'a' }), mov({ importe: 35.2, id: 'b' })]);
    expect(r.efectivo).toBe(13.5);
    expect(r.tarjeta).toBe(30);
    expect(r.bizum).toBe(15);
    expect(r.otros).toBe(0);
    expect(r.entradas).toBe(50);
    expect(r.salidas).toBe(35.2);
    expect(r.esperado).toBe(178.3); // 150 + 13,5 + 50 − 35,2
    expect(r.vendido).toBe(62.5);
    expect(r.devuelto).toBe(4);
    expect(r.neto).toBe(58.5);
    expect(r.tickets).toBe(3);
    expect(r.devoluciones).toBe(1);
    expect(r.ticketMedio).toBe(20.83);
    expect(r.impuestos).toEqual([{ tipo: 10, base: 23.63, cuota: 2.37 }]);
  });

  it('sin ventas no divide entre cero', () => {
    const r = resumenDeCaja(100, [], []);
    expect(r).toMatchObject({ esperado: 100, tickets: 0, ticketMedio: 0, neto: 0 });
  });

  it('lee importes escritos a mano', () => {
    expect(leerImporte('12,5')).toBe(12.5);
    expect(leerImporte(' 7 ')).toBe(7);
    expect(leerImporte('0')).toBeNull();
    expect(leerImporte('-3')).toBeNull();
    expect(leerImporte('1,234')).toBeNull();
    expect(leerImporte('abc')).toBeNull();
    expect(leerImporte('200000')).toBeNull();
  });

  it('no deja sacar más de lo que hay ni movimientos sin motivo', () => {
    expect(validarMovimiento('salida', 20, 'Pago a proveedor', 100)).toBeNull();
    expect(validarMovimiento('salida', 120, 'Pago a proveedor', 100)).toContain('no se puede sacar más');
    expect(validarMovimiento('entrada', 120, 'Cambio', 100)).toBeNull();
    expect(validarMovimiento('entrada', 10, '   ')).toContain('para qué');
    expect(validarMovimiento('entrada', null, 'Cambio')).toContain('cuánto');
  });

  it('junta los de la caché y los del servidor sin repetir', () => {
    const a = mov({ id: 'x', en: '2026-12-06T11:00:00Z' });
    const b = mov({ id: 'y', en: '2026-12-06T09:00:00Z' });
    expect(fusionarMovimientos([a], [a, b]).map(m => m.id)).toEqual(['y', 'x']);
  });

  it('sanea lo que viene de la base de datos', () => {
    expect(normalizarMovimiento({ id: 'a', session_id: 's', tipo: 'entrada', importe: '12.345', motivo: 'x', creado_en: '2026-12-06T10:00:00Z' }))
      .toMatchObject({ id: 'a', sesionId: 's', tipo: 'entrada', importe: 12.35 });
    expect(normalizarMovimiento({ id: 'a', session_id: 's', tipo: 'robo', importe: 1 })).toBeNull();
    expect(normalizarMovimiento({ id: 'a', session_id: 's', tipo: 'salida', importe: -1 })).toBeNull();
  });

  it('dice la diferencia del arqueo como la diría el cajero', () => {
    expect(textoDiferencia(0.001)).toBe('Cuadrada');
    expect(textoDiferencia(2.3)).toBe('Sobran 2,30 €');
    expect(textoDiferencia(-0.5)).toBe('Faltan 0,50 €');
  });
});
