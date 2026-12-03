import { describe, it, expect } from 'vitest';
import { InvoiceStatus, PaymentMethod, type Albaran, type Invoice } from './types';
import { documentosDelDia, grupoDe, leerMarcas, resumirDia, sumaConteo, textoResumen, type MarcasDia } from './cierreDia';

const fac = (id: string, total: number, pm: PaymentMethod, extra: Partial<Invoice> = {}) =>
  ({ id, number: `F-${id}`, clientName: `Cliente ${id}`, issueDate: '2026-12-03', status: InvoiceStatus.EMITIDA, total, paymentMethod: pm, ...extra }) as Invoice;
const alb = (id: string, total: number, extra: Partial<Albaran> = {}) =>
  ({ id, number: `A-${id}`, clientName: `Cliente ${id}`, issueDate: '2026-12-03', status: 'expedido', total, ...extra }) as Albaran;

describe('cierre del día', () => {
  it('agrupa las formas de pago como se cuadran', () => {
    expect(grupoDe('efectivo')).toBe('efectivo');
    expect(grupoDe('Efectivo')).toBe('efectivo');
    expect(grupoDe('transferencia')).toBe('transferencia');
    expect(grupoDe('bizum')).toBe('transferencia');
    expect(grupoDe('domiciliacion')).toBe('otros');
    expect(grupoDe(undefined)).toBe('otros');
  });

  it('solo cuenta lo de ese día que ha salido: ni borradores, ni anuladas, ni compras', () => {
    const docs = documentosDelDia([
      fac('1', 10, PaymentMethod.EFECTIVO),
      fac('2', 10, PaymentMethod.EFECTIVO, { issueDate: '2026-12-02' }),
      fac('3', 10, PaymentMethod.EFECTIVO, { status: InvoiceStatus.BORRADOR }),
      fac('4', 10, PaymentMethod.EFECTIVO, { status: InvoiceStatus.ANULADA }),
      fac('5', 10, PaymentMethod.EFECTIVO, { sentido: 'compra' }),
      fac('6', 10, PaymentMethod.EFECTIVO, { tipo: 'presupuesto' }),
      fac('7', 10, PaymentMethod.EFECTIVO, { tipo: 'albaran' }),
    ], [alb('8', 5), alb('9', 5, { status: 'anulado' })], '2026-12-03');
    expect(docs.map(d => d.id).sort()).toEqual(['1', '7', '8']);
    // Un albarán se firma pero no se cobra al entregar.
    expect(docs.find(d => d.id === '7')).toMatchObject({ clase: 'albaran', grupo: 'otros' });
  });

  it('suma en céntimos sin errores de redondeo y cuadra con el conteo', () => {
    const docs = documentosDelDia([
      fac('a', 123.45, PaymentMethod.EFECTIVO), fac('b', 0.1, PaymentMethod.EFECTIVO), fac('c', 0.2, PaymentMethod.EFECTIVO),
      fac('d', 500, PaymentMethod.TRANSFERENCIA),
    ], [], '2026-12-03');
    // 123,75 € = 1×100 + 1×20 + 1×2 + 1×1 + 1×0,50 + 1×0,20 + 1×0,05
    const marcas: MarcasDia = { noCobrados: [], firmados: [], conteo: { '10000': 1, '2000': 1, '200': 1, '100': 1, '50': 1, '20': 1, '5': 1 } };
    const r = resumirDia(docs, marcas);
    expect(r.efectivoEsperado).toBe(12375);
    expect(r.contado).toBe(12375);
    expect(r.diferencia).toBe(0);
    expect(r.transferencias).toBe(50000);
  });

  it('lo que no se cobró sale del efectivo esperado y aparece en el resumen', () => {
    const docs = documentosDelDia([fac('a', 100, PaymentMethod.EFECTIVO), fac('b', 40, PaymentMethod.EFECTIVO)], [], '2026-12-03');
    const r = resumirDia(docs, { noCobrados: ['b'], firmados: ['a'], conteo: { '5000': 2 } });
    expect(r.efectivoEsperado).toBe(10000);
    expect(r.noCobrados.map(e => e.id)).toEqual(['b']);
    expect(r.diferencia).toBe(0);
    expect(r.firmasPendientes.map(e => e.id)).toEqual(['b']);
    const texto = textoResumen('2026-12-03', docs, r);
    expect(texto).toContain('Cierre del 03/12/2026');
    expect(texto).toContain('cuadra');
    expect(texto).toContain('Sin cobrar: Cliente b');
    expect(texto).toContain('Faltan 1 firmas');
  });

  it('el conteo ignora negativos y decimales', () => {
    expect(sumaConteo({ '100': -3, '200': 2.7, '5': 4 })).toBe(420);
  });

  it('lee lo guardado aunque venga roto o incompleto', () => {
    expect(leerMarcas(null)).toEqual({ noCobrados: [], firmados: [], conteo: {} });
    expect(leerMarcas('{roto')).toEqual({ noCobrados: [], firmados: [], conteo: {} });
    expect(leerMarcas('{"firmados":["x",3],"conteo":{"500":2,"7":9}}')).toEqual({ noCobrados: [], firmados: ['x'], conteo: { '500': 2 } });
  });
});
