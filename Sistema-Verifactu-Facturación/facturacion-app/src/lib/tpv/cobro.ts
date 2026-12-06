/**
 * EL COBRO DEL TPV, EN UN SOLO SITIO
 *
 * Lo que se enseña en la pantalla y lo que acaba en la factura salen de
 * aquí. Antes eran tres cálculos que se parecían: el del carrito, el de la
 * factura y el de la cuenta de una mesa. El de la mesa no aplicaba las
 * ofertas, así que el cajero cobraba un importe y el ticket decía otro.
 *
 * Tres descuentos por línea, encadenados y en su hueco, para que la factura
 * impresa enseñe cada uno por separado:
 *  1. el que pone el cajero en la línea;
 *  2. el de la oferta (3x2, segunda unidad…);
 *  3. el de todo el ticket («un 10 % a todo»).
 *
 * Los pagos: un ticket se puede pagar con varias cosas a la vez (20 € en
 * efectivo y el resto con tarjeta, o una mesa entre cuatro). La factura
 * guarda la forma de pago principal —la de más importe— y el reparto
 * completo en `datosExtras.__pagos`. El arqueo de caja cuenta solo la parte
 * en efectivo: si contara el ticket entero, la caja descuadraría cada vez
 * que alguien paga una parte con tarjeta.
 */

import { aplicarOfertas, type ResultadoOfertas } from '@/lib/ofertas';
import { PaymentMethod, type Invoice, type InvoiceLineItem, type Oferta, type PosCartLine } from '@/lib/types';
import { calculateInvoiceTotals, calculateLineSubtotal, calculateLineTax } from '@/lib/utils';

export const CLAVE_PAGOS = '__pagos';

/** Las formas de pago que se usan en el mostrador. */
export const METODOS_TPV = [PaymentMethod.EFECTIVO, PaymentMethod.TARJETA, PaymentMethod.BIZUM] as const;

export const NOMBRE_METODO: Record<string, string> = {
  [PaymentMethod.EFECTIVO]: 'Efectivo',
  [PaymentMethod.TARJETA]: 'Tarjeta',
  [PaymentMethod.BIZUM]: 'Bizum',
  [PaymentMethod.TRANSFERENCIA]: 'Transferencia',
  [PaymentMethod.DOMICILIACION]: 'Domiciliación',
  [PaymentMethod.PAGARE]: 'Pagaré',
};

/**
 * Por encima de esto no se puede hacer factura simplificada ni en comercio
 * minorista ni en hostelería (art. 4.1 del RD 1619/2012): hace falta la
 * factura completa con los datos del cliente.
 */
export const LIMITE_TICKET = 3000;

export interface PagoTpv {
  metodo: PaymentMethod;
  importe: number;
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

// ─── Líneas y total ─────────────────────────────────────────────────────

export interface OpcionesCobro {
  ofertas?: readonly Oferta[];
  /** Categoría de cada producto, para las ofertas de familia entera. */
  categoriaDe?: (productId: string) => string | undefined;
  /** Porcentaje a todo el ticket, de 0 a 100. */
  descuentoTicket?: number;
  nuevoId?: () => string;
  fecha?: Date;
}

export interface ResumenCobro {
  /** Las líneas tal y como van a la factura. */
  lineas: InvoiceLineItem[];
  subtotal: number;
  totalTax: number;
  total: number;
  /** Lo que ahorran las ofertas, en euros y sin impuestos. */
  ahorroOfertas: number;
  /** Lo que ahorra el descuento al ticket, en euros y sin impuestos. */
  ahorroTicket: number;
  /** Lo mismo con impuestos: lo que se le dice al cliente. */
  ahorroTicketTotal: number;
  /** El resultado de las ofertas, por si hay que pintar qué oferta es cuál. */
  ofertas: ResultadoOfertas;
}

const porcentaje = (n: number | undefined) => Math.min(100, Math.max(0, Number(n) || 0));

export function resumenDelCobro(lineas: readonly PosCartLine[], opts: OpcionesCobro = {}): ResumenCobro {
  const ofertas = aplicarOfertas(
    lineas.map((l, i) => ({
      id: `${l.productId}-${i}`,
      productId: l.productId,
      categoria: opts.categoriaDe?.(l.productId),
      nombre: l.productName,
      cantidad: l.quantity,
      precioUnitario: l.unitPrice,
      descuentoManual: l.discountPercent,
    })),
    [...(opts.ofertas ?? [])],
    opts.fecha ? { fecha: opts.fecha } : {},
  );
  const dTicket = porcentaje(opts.descuentoTicket);
  const nuevoId = opts.nuevoId ?? (() => crypto.randomUUID());

  let ahorroTicket = 0;
  let ahorroTicketTotal = 0;
  const items: InvoiceLineItem[] = lineas.map((l, i) => {
    const d1 = porcentaje(l.discountPercent);
    const d2 = porcentaje(ofertas.lineas[i]?.descuentoOferta);
    const antesDelTicket = calculateLineSubtotal(l.quantity, l.unitPrice, d1, d2);
    const subtotal = calculateLineSubtotal(l.quantity, l.unitPrice, d1, d2, dTicket);
    const taxAmount = calculateLineTax(subtotal, l.taxRate);
    ahorroTicket += antesDelTicket - subtotal;
    ahorroTicketTotal += antesDelTicket + calculateLineTax(antesDelTicket, l.taxRate) - subtotal - taxAmount;
    return {
      id: nuevoId(),
      productId: l.productId,
      productName: l.productName,
      productRef: l.productRef,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      unit: l.unit,
      taxRate: l.taxRate,
      discountPercent: d1,
      discountPercent2: d2 > 0 ? d2 : undefined,
      discountPercent3: dTicket > 0 ? dTicket : undefined,
      subtotal,
      taxAmount,
      total: r2(subtotal + taxAmount),
    };
  });

  const totales = calculateInvoiceTotals(items);
  return {
    lineas: items,
    subtotal: totales.subtotal,
    totalTax: totales.totalTax,
    total: totales.total,
    ahorroOfertas: r2(ofertas.lineas.reduce((s, l) => s + (l.ahorro || 0), 0)),
    ahorroTicket: r2(ahorroTicket),
    ahorroTicketTotal: r2(ahorroTicketTotal),
    ofertas,
  };
}

// ─── Pagos ──────────────────────────────────────────────────────────────

export interface EstadoPagos {
  /** Lo que se ha entregado entre todos los pagos. */
  entregado: number;
  /** Lo que falta por cubrir. */
  falta: number;
  /** Lo que se devuelve: solo puede salir del efectivo. */
  cambio: number;
  /** Se puede cobrar: está cubierto y no se ha pasado de más con tarjeta. */
  cubierto: boolean;
  /** Por qué no, si no. */
  problema?: string;
}

export function estadoDePagos(pagos: readonly PagoTpv[], total: number): EstadoPagos {
  const entregado = r2(pagos.reduce((s, p) => s + p.importe, 0));
  const efectivo = r2(pagos.filter(p => p.metodo === PaymentMethod.EFECTIVO).reduce((s, p) => s + p.importe, 0));
  const sinEfectivo = r2(entregado - efectivo);
  const falta = r2(Math.max(0, total - entregado));
  if (pagos.some(p => !(p.importe > 0))) {
    return { entregado, falta, cambio: 0, cubierto: false, problema: 'Hay un pago sin importe.' };
  }
  if (sinEfectivo > total + 0.005) {
    return { entregado, falta, cambio: 0, cubierto: false, problema: 'Con tarjeta o Bizum no se cobra más del total: el cambio solo sale del efectivo.' };
  }
  const cambio = r2(Math.max(0, entregado - total));
  return { entregado, falta, cambio, cubierto: falta < 0.005 };
}

/**
 * Lo que de verdad paga cada forma de pago: el efectivo ya sin el cambio,
 * las del mismo tipo juntas y en el orden en que se usaron. Suma justo el
 * total.
 */
export function pagosNetos(pagos: readonly PagoTpv[], total: number): PagoTpv[] {
  const estado = estadoDePagos(pagos, total);
  if (!estado.cubierto) throw new Error(estado.problema ?? `Faltan ${estado.falta.toFixed(2)} € por cobrar.`);
  const juntos = new Map<PaymentMethod, number>();
  for (const p of pagos) juntos.set(p.metodo, r2((juntos.get(p.metodo) ?? 0) + p.importe));
  if (estado.cambio > 0) juntos.set(PaymentMethod.EFECTIVO, r2((juntos.get(PaymentMethod.EFECTIVO) ?? 0) - estado.cambio));
  return [...juntos.entries()]
    .filter(([, importe]) => importe > 0.004)
    .map(([metodo, importe]) => ({ metodo, importe }));
}

/** La forma de pago que va en la factura: la de más importe. */
export function metodoPrincipal(netos: readonly PagoTpv[]): PaymentMethod {
  return [...netos].sort((a, b) => b.importe - a.importe)[0]?.metodo ?? PaymentMethod.EFECTIVO;
}

/** Lo que se guarda en la factura: nada si se ha pagado con una sola cosa. */
export function datosDePagos(netos: readonly PagoTpv[]): Record<string, string> {
  return netos.length > 1 ? { [CLAVE_PAGOS]: JSON.stringify(netos.map(p => ({ m: p.metodo, i: p.importe }))) } : {};
}

/**
 * Cómo se pagó una factura. Si el reparto guardado no cuadra con el total
 * (o no lo hay), se da por pagada entera con su forma de pago.
 */
export function pagosDe(f: Pick<Invoice, 'paymentMethod' | 'total' | 'datosExtras'>): PagoTpv[] {
  const entera = [{ metodo: f.paymentMethod, importe: f.total }];
  const guardado = f.datosExtras?.[CLAVE_PAGOS];
  if (!guardado) return entera;
  try {
    const lista = JSON.parse(guardado) as { m: string; i: number }[];
    const metodos = Object.values(PaymentMethod) as string[];
    if (!Array.isArray(lista) || lista.some(p => !metodos.includes(p.m) || typeof p.i !== 'number')) return entera;
    const pagos = lista.map(p => ({ metodo: p.m as PaymentMethod, importe: p.i }));
    return Math.abs(pagos.reduce((s, p) => s + p.importe, 0) - f.total) < 0.011 ? pagos : entera;
  } catch {
    return entera;
  }
}

/** Lo que se cobró en efectivo (negativo en una devolución en efectivo). */
export function efectivoDe(f: Pick<Invoice, 'paymentMethod' | 'total' | 'datosExtras'>): number {
  return r2(pagosDe(f).filter(p => p.metodo === PaymentMethod.EFECTIVO).reduce((s, p) => s + p.importe, 0));
}

/** Lo cobrado por cada forma de pago en un grupo de facturas. */
export function cobradoPorMetodo(facturas: readonly Pick<Invoice, 'paymentMethod' | 'total' | 'datosExtras'>[]): Map<PaymentMethod, number> {
  const m = new Map<PaymentMethod, number>();
  for (const f of facturas) for (const p of pagosDe(f)) m.set(p.metodo, r2((m.get(p.metodo) ?? 0) + p.importe));
  return m;
}

/**
 * Un importe repartido entre `n` personas, al céntimo: los céntimos que
 * sobran los ponen los primeros. 10 € entre 3 son 3,34 + 3,33 + 3,33.
 */
export function partesIguales(total: number, n: number): number[] {
  const personas = Math.max(1, Math.floor(n));
  const centimos = Math.round(total * 100);
  const base = Math.floor(centimos / personas);
  const resto = centimos - base * personas;
  return Array.from({ length: personas }, (_, i) => (base + (i < resto ? 1 : 0)) / 100);
}

// ─── Mesas ──────────────────────────────────────────────────────────────

/**
 * Separa de una cuenta lo que se cobra ahora (`cantidades`, por producto) y
 * lo que se queda en la mesa. «Yo pago lo mío»: dos cañas y una ración.
 */
export function separarCuenta(
  lineas: readonly PosCartLine[],
  cantidades: Readonly<Record<string, number>>,
): { cobrar: PosCartLine[]; quedan: PosCartLine[] } {
  const cobrar: PosCartLine[] = [];
  const quedan: PosCartLine[] = [];
  for (const l of lineas) {
    const pedida = Math.min(l.quantity, Math.max(0, Number(cantidades[l.productId]) || 0));
    const resto = Math.round((l.quantity - pedida) * 1000) / 1000;
    if (pedida > 0) {
      // Lo enviado a cocina se reparte: primero se da por enviado lo que se cobra.
      const enviado = Math.min(pedida, l.enviadoCocina ?? 0);
      cobrar.push({ ...l, quantity: pedida, enviadoCocina: enviado });
      if (resto > 0) quedan.push({ ...l, quantity: resto, enviadoCocina: Math.max(0, (l.enviadoCocina ?? 0) - enviado) });
    } else {
      quedan.push(l);
    }
  }
  return { cobrar, quedan };
}

export interface LineaComanda {
  nombre: string;
  /** Negativa: hay que anularla en cocina. */
  cantidad: number;
  nota?: string;
}

/**
 * Lo que la cocina todavía no sabe: lo pedido desde la última comanda y lo
 * que se ha quitado después de mandarlo.
 */
export function pendienteDeCocina(lineas: readonly PosCartLine[], anuladas: readonly LineaComanda[] = []): LineaComanda[] {
  const nuevas = lineas
    .map(l => ({ nombre: l.productName, cantidad: Math.round((l.quantity - (l.enviadoCocina ?? 0)) * 1000) / 1000, nota: l.note || undefined }))
    .filter(l => l.cantidad !== 0);
  return [...nuevas, ...anuladas.filter(a => a.cantidad !== 0)];
}

/** Tras mandar la comanda: todo lo que hay en la cuenta ya está en cocina. */
export function marcarEnviado(lineas: readonly PosCartLine[]): PosCartLine[] {
  return lineas.map(l => ({ ...l, enviadoCocina: l.quantity }));
}

/**
 * Lo que hay que anular en cocina al bajar una línea de `antes` a
 * `despues` unidades: solo lo que ya se había mandado.
 */
export function anulacionDeCocina(linea: PosCartLine, despues: number): LineaComanda | null {
  const enviado = linea.enviadoCocina ?? 0;
  const quitado = Math.round((enviado - Math.min(enviado, Math.max(0, despues))) * 1000) / 1000;
  return quitado > 0 ? { nombre: linea.productName, cantidad: -quitado, nota: linea.note || undefined } : null;
}

/**
 * EL MULTIPLICADOR DE LAS CAJAS DE TODA LA VIDA
 * «3*» (o «3x») y luego el producto o el código: entran 3 de golpe. Con el
 * código detrás («6*8410…») también vale. Devuelve null si no es eso.
 */
export function leerMultiplicador(texto: string): { cantidad: number; resto: string } | null {
  const m = /^\s*(\d{1,3})\s*[*xX×]\s*(.*)$/.exec(texto);
  if (!m) return null;
  const cantidad = Number(m[1]);
  if (!(cantidad >= 2 && cantidad <= 999)) return null;
  return { cantidad, resto: m[2].trim() };
}
