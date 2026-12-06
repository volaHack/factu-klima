import { describe, expect, it } from 'vitest';
import { PaymentMethod, UnitOfMeasure, type Oferta, type PosCartLine } from '@/lib/types';
import { calculateInvoiceTotals } from '@/lib/utils';
import {
  CLAVE_PAGOS, anulacionDeCocina, cobradoPorMetodo, datosDePagos, efectivoDe, estadoDePagos, marcarEnviado,
  metodoPrincipal, pagosDe, pagosNetos, partesIguales, pendienteDeCocina, resumenDelCobro, separarCuenta,
} from './cobro';

const linea = (o: Partial<PosCartLine> = {}): PosCartLine => ({
  productId: 'p1', productName: 'Caña', productRef: 'CA', unitPrice: 2, unit: UnitOfMeasure.UNIDAD,
  taxRate: 10, quantity: 1, discountPercent: 0, stockQuantity: 50, ...o,
});

let n = 0;
const nuevoId = () => `l${++n}`;
const { EFECTIVO, TARJETA, BIZUM } = PaymentMethod;

describe('el cobro del TPV', () => {
  it('las líneas y el total son los de la factura, con los tres descuentos en su hueco', () => {
    const r = resumenDelCobro(
      [linea({ quantity: 3, discountPercent: 10 }), linea({ productId: 'p2', productName: 'Ración', unitPrice: 8.5, quantity: 1 })],
      { descuentoTicket: 5, nuevoId },
    );
    expect(r.lineas[0]).toMatchObject({ discountPercent: 10, discountPercent3: 5, subtotal: 5.13 });
    expect(r.lineas[0].discountPercent2).toBeUndefined();
    expect(r.lineas[1]).toMatchObject({ subtotal: 8.07, taxAmount: 0.81 });
    // El total sale del mismo cálculo que la factura.
    expect(r.total).toBe(calculateInvoiceTotals(r.lineas).total);
    expect(r.ahorroTicket).toBe(0.7);
  });

  it('la cuenta de una mesa cobra las ofertas igual que el carrito', () => {
    const tresPorDos: Oferta = {
      id: 'o1', nombre: '3x2', tipo: 'nxm', paramN: 3, paramM: 2, alcance: 'todo', alcanceIds: [],
      activa: true, acumulable: false, createdAt: '2026-01-01', updatedAt: '2026-01-01',
    };
    const conOferta = resumenDelCobro([linea({ quantity: 3 })], { ofertas: [tresPorDos], nuevoId });
    // Tres cañas a 2 € por el precio de dos: 4 € de base y 0,40 de IVA.
    expect(conOferta.ahorroOfertas).toBe(2);
    expect(conOferta.lineas[0].discountPercent2).toBeGreaterThan(0);
    expect(conOferta.total).toBe(4.4);
  });

  it('sin descuento al ticket no se rellena el tercer hueco', () => {
    expect(resumenDelCobro([linea()], { nuevoId }).lineas[0].discountPercent3).toBeUndefined();
  });
});

describe('pagos repartidos', () => {
  it('efectivo y tarjeta: el cambio sale del efectivo y lo neto suma el total', () => {
    const pagos = [{ metodo: EFECTIVO, importe: 20 }, { metodo: TARJETA, importe: 12.5 }];
    expect(estadoDePagos(pagos, 30.4)).toMatchObject({ cubierto: true, cambio: 2.1 });
    const netos = pagosNetos(pagos, 30.4);
    expect(netos).toEqual([{ metodo: EFECTIVO, importe: 17.9 }, { metodo: TARJETA, importe: 12.5 }]);
    expect(metodoPrincipal(netos)).toBe(EFECTIVO);
  });

  it('con tarjeta no se cobra de más, y lo que falta se dice', () => {
    expect(estadoDePagos([{ metodo: TARJETA, importe: 40 }], 30).cubierto).toBe(false);
    expect(estadoDePagos([{ metodo: BIZUM, importe: 10 }], 30)).toMatchObject({ cubierto: false, falta: 20 });
    expect(() => pagosNetos([{ metodo: BIZUM, importe: 10 }], 30)).toThrow(/20\.00/);
  });

  it('se guarda el reparto solo si hay más de una forma de pago, y se lee de vuelta', () => {
    expect(datosDePagos([{ metodo: TARJETA, importe: 30 }])).toEqual({});
    const netos = [{ metodo: EFECTIVO, importe: 10 }, { metodo: TARJETA, importe: 20.4 }];
    const factura = { paymentMethod: TARJETA, total: 30.4, datosExtras: datosDePagos(netos) };
    expect(pagosDe(factura)).toEqual(netos);
    expect(efectivoDe(factura)).toBe(10);
  });

  it('un reparto que no cuadra o roto se ignora: la factura manda', () => {
    const roto = { paymentMethod: TARJETA, total: 30, datosExtras: { [CLAVE_PAGOS]: '[{"m":"efectivo","i":5}]' } };
    expect(pagosDe(roto)).toEqual([{ metodo: TARJETA, importe: 30 }]);
    expect(efectivoDe({ ...roto, datosExtras: { [CLAVE_PAGOS]: 'no es json' } })).toBe(0);
  });

  it('el arqueo suma por forma de pago, devoluciones incluidas', () => {
    const m = cobradoPorMetodo([
      { paymentMethod: EFECTIVO, total: 10 },
      { paymentMethod: TARJETA, total: 30.4, datosExtras: datosDePagos([{ metodo: EFECTIVO, importe: 10 }, { metodo: TARJETA, importe: 20.4 }]) },
      { paymentMethod: EFECTIVO, total: -4 },
    ]);
    expect(m.get(EFECTIVO)).toBe(16);
    expect(m.get(TARJETA)).toBe(20.4);
  });

  it('entre varias personas, al céntimo', () => {
    expect(partesIguales(10, 3)).toEqual([3.34, 3.33, 3.33]);
    expect(partesIguales(47.5, 4).reduce((a, b) => a + b, 0)).toBeCloseTo(47.5, 5);
    expect(partesIguales(5, 0)).toEqual([5]);
  });
});

describe('mesas', () => {
  const cuenta = [
    linea({ quantity: 4, enviadoCocina: 4 }),
    linea({ productId: 'p2', productName: 'Bravas', unitPrice: 6, quantity: 2, enviadoCocina: 1, note: 'muy picantes' }),
  ];

  it('cobrar lo de uno deja el resto en la mesa', () => {
    const { cobrar, quedan } = separarCuenta(cuenta, { p1: 2, p2: 2 });
    expect(cobrar.map(l => [l.productId, l.quantity])).toEqual([['p1', 2], ['p2', 2]]);
    expect(quedan.map(l => [l.productId, l.quantity, l.enviadoCocina])).toEqual([['p1', 2, 2]]);
    // No se cobra más de lo que hay.
    expect(separarCuenta(cuenta, { p1: 9 }).cobrar[0].quantity).toBe(4);
  });

  it('la comanda lleva lo nuevo, con su nota, y lo anulado', () => {
    const anulada = anulacionDeCocina(cuenta[0], 3);
    expect(anulada).toEqual({ nombre: 'Caña', cantidad: -1, nota: undefined });
    expect(anulacionDeCocina(cuenta[1], 1)).toBeNull();
    expect(pendienteDeCocina(cuenta, [anulada!])).toEqual([
      { nombre: 'Bravas', cantidad: 1, nota: 'muy picantes' },
      { nombre: 'Caña', cantidad: -1, nota: undefined },
    ]);
    expect(pendienteDeCocina(marcarEnviado(cuenta))).toEqual([]);
  });
});

describe('el multiplicador de cantidad', () => {
  it('«3*» y «6x» antes del producto o del código', async () => {
    const { leerMultiplicador } = await import('./cobro');
    expect(leerMultiplicador('3*')).toEqual({ cantidad: 3, resto: '' });
    expect(leerMultiplicador('6x8410000000017')).toEqual({ cantidad: 6, resto: '8410000000017' });
    expect(leerMultiplicador(' 12 × ')).toEqual({ cantidad: 12, resto: '' });
    // Ni 1, ni 0, ni nombres que empiezan por número, ni cantidades absurdas.
    expect(leerMultiplicador('1*')).toBeNull();
    expect(leerMultiplicador('0*')).toBeNull();
    expect(leerMultiplicador('7up')).toBeNull();
    expect(leerMultiplicador('1000*')).toBeNull();
    expect(leerMultiplicador('8410000000017')).toBeNull();
  });
});
