/* eslint-disable @typescript-eslint/no-explicit-any -- datos de prueba a medias */
import { describe, it, expect } from 'vitest';
import {
  ejerciciosConDatos, emitidasDelEjercicio, enlaceDeGestoria, enlaceWhatsAppSinNumero, etiquetaEstado,
  gastosDelEjercicio, mensajeParaLaGestoria, mensajeParaLosClientes, recibidasDelEjercicio,
  resumenFiscalDelEjercicio, totalDelEjercicio,
} from './gestoriaLibros';
import { calcularModelo420 } from './fiscal/atc/modelo420';
import { calcularModelo303 } from './fiscal/aeat/modelo303';

const factura = (id: string, fecha: string, extra: Record<string, unknown> = {}) => ({
  id, number: `F-${id}`, series: 'F', tipo: 'factura', sentido: 'venta', status: 'emitida', issueDate: fecha, dueDate: fecha,
  clientId: 'c1', clientName: 'Bar Tenerife', clientNif: 'B11111111', subtotal: 100, totalTax: 7, total: 107,
  paymentMethod: 'transferencia', taxBreakdown: [{ rate: 7, base: 100, amount: 7 }], lineItems: [], ...extra,
}) as any;

const gasto = (id: string, fecha: string) => ({
  id, fecha, concepto: 'Luz', categoria: 'suministros', proveedorNombre: 'Eléctrica', baseImponible: 50, taxRate: 7, taxAmount: 3.5, total: 53.5,
}) as any;

const facturas = [
  factura('1', '2026-07-10'),
  factura('2', '2026-08-10', { status: 'borrador' }),
  factura('3', '2026-10-01'),
  factura('4', '2026-09-01', { sentido: 'compra', clientName: 'Proveedor Uno', status: 'pendiente' }),
  factura('5', '2026-09-02', { tipo: 'albaran' }),
  factura('6', '2026-11-03', { status: 'anulada' }),
  // Una recibida con fecha de factura en 2025 que se registró en 2026: cuenta en 2026.
  factura('7', '2025-12-28', { sentido: 'compra', clientName: 'Proveedor Dos', datosExtras: { fechaRegistro: '2026-01-05' } }),
  factura('8', '2026-02-01', { tipo: 'rectificativa', subtotal: -100, totalTax: -7, total: -107, taxBreakdown: [{ rate: 7, base: -100, amount: -7 }] }),
];
const gastos = [gasto('g1', '2026-09-05'), gasto('g2', '2026-06-30'), gasto('g3', '2025-03-01')];

describe('el resumen fiscal de cada trimestre', () => {
  it('en Canarias sale del 420: mismas cifras que el modelo', () => {
    const t = resumenFiscalDelEjercicio({ facturas, gastos, igic: true }, 2026);
    const r3 = calcularModelo420({ facturas, gastos }, { ejercicio: 2026, trimestre: 3 });
    expect(t[2]).toMatchObject({
      trimestre: 3,
      emitidas: 1,
      baseVentas: 100,
      repercutido: r3.totalRepercutido,
      recibidas: 1,
      gastos: 1,
      deducible: r3.totalDeducible,
      resultado: r3.resultado,
    });
    // 7 repercutido − (7 de la compra + 3,50 del gasto)
    expect(t[2].resultado).toBe(-3.5);
  });

  it('en la península sale del 303', () => {
    const t = resumenFiscalDelEjercicio({ facturas, gastos, igic: false }, 2026);
    const r = calcularModelo303({ facturas, gastos }, { ejercicio: 2026, trimestre: 3 });
    expect(t[2].repercutido).toBe(r.cuotaDevengada);
    expect(t[2].deducible).toBe(r.cuotaDeducible);
    expect(t[2].resultado).toBe(r.resultadoLiquidacion);
  });

  it('borradores, albaranes y anuladas no cuentan; las rectificativas restan', () => {
    const t = resumenFiscalDelEjercicio({ facturas, gastos, igic: true }, 2026);
    // 1T: sólo la rectificativa (−100) y la recibida registrada el 5 de enero.
    expect(t[0]).toMatchObject({ emitidas: 1, baseVentas: -100, recibidas: 1 });
    // 4T: la del 1 de octubre; la anulada de noviembre fuera.
    expect(t[3]).toMatchObject({ emitidas: 1, baseVentas: 100 });
  });

  it('el total del año suma los cuatro', () => {
    const t = resumenFiscalDelEjercicio({ facturas, gastos, igic: true }, 2026);
    const total = totalDelEjercicio(t);
    expect(total.emitidas).toBe(t.reduce((s, x) => s + x.emitidas, 0));
    expect(total.resultado).toBe(Math.round(t.reduce((s, x) => s + x.resultado, 0) * 100) / 100);
  });
});

describe('las listas del ejercicio', () => {
  it('emitidas: ni borradores ni albaranes, de la más reciente a la más antigua', () => {
    expect(emitidasDelEjercicio(facturas, 2026).map(f => f.id)).toEqual(['6', '3', '1', '8']);
  });

  it('recibidas: por la fecha de registro, y las anuladas fuera', () => {
    expect(recibidasDelEjercicio(facturas, 2026).map(f => f.id)).toEqual(['4', '7']);
    expect(recibidasDelEjercicio(facturas, 2025)).toEqual([]);
  });

  it('gastos del año', () => {
    expect(gastosDelEjercicio(gastos, 2026).map(g => g.id)).toEqual(['g1', 'g2']);
  });

  it('los años con algo, más el actual, del más reciente al más antiguo', () => {
    expect(ejerciciosConDatos(facturas, gastos, new Date(2027, 1, 1))).toEqual([2027, 2026, 2025]);
    expect(ejerciciosConDatos([], [], new Date(2026, 5, 1))).toEqual([2026]);
  });
});

describe('cómo se ve cada cosa', () => {
  it('los estados con su nombre', () => {
    expect(etiquetaEstado('pagada')).toBe('Pagada');
    expect(etiquetaEstado('parcial')).toBe('Cobro parcial');
    expect(etiquetaEstado('algo_raro')).toBe('Algo raro');
    expect(etiquetaEstado(undefined)).toBe('—');
  });
});

describe('los textos para compartir', () => {
  it('el enlace lleva al panel de la gestoría, después de entrar', () => {
    expect(enlaceDeGestoria('https://klimafacturas.com/')).toBe('https://klimafacturas.com/login?next=%2Fgestoria');
  });

  it('el mensaje a la gestoría dice quién invita, con qué correo y adónde ir', () => {
    const m = mensajeParaLaGestoria({ empresa: 'Rogar', correo: 'gestoria@ejemplo.es', enlace: 'https://klimafacturas.com/login?next=%2Fgestoria' });
    expect(m).toContain('Rogar');
    expect(m).toContain('gestoria@ejemplo.es');
    expect(m).toContain('https://klimafacturas.com/login?next=%2Fgestoria');
    expect(m).toContain('solo lectura');
  });

  it('el mensaje a los clientes dice dónde invitar y con qué correo', () => {
    const m = mensajeParaLosClientes({ correo: 'gestoria@ejemplo.es' });
    expect(m).toContain('Ajustes → Tu gestoría');
    expect(m).toContain('gestoria@ejemplo.es');
  });

  it('WhatsApp sin número, con el texto escapado', () => {
    expect(enlaceWhatsAppSinNumero('a b&c')).toBe('https://wa.me/?text=a%20b%26c');
  });
});
