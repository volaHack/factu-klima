/**
 * LA CAJA DEL TURNO: ENTRADAS, RETIRADAS E INFORMES X / Z
 *
 * Lo que tiene cualquier caja registradora de toda la vida y aquí faltaba:
 *
 *   · Meter y sacar dinero del cajón con su motivo («cambio para la caja»,
 *     «pago al repartidor», «retirada a la caja fuerte»). Sin esto, pagar
 *     al proveedor del pan con dinero de la caja descuadraba el cierre y
 *     había que justificarlo de memoria.
 *   · Informe X: cómo va el turno AHORA, sin cerrarlo (lo que debería
 *     haber en el cajón, por forma de pago, devoluciones, ticket medio).
 *   · Informe Z: lo mismo al cerrar, con lo contado y la diferencia.
 *
 * Sin navegador ni base de datos, para poder probarlo.
 */

import { InvoiceStatus, PaymentMethod, type Invoice } from '../types';
import { cobradoPorMetodo, efectivoDe } from './cobro';

export type TipoMovimiento = 'entrada' | 'salida';

export interface MovimientoCaja {
  id: string;
  sesionId: string;
  tipo: TipoMovimiento;
  importe: number;
  motivo: string;
  /** ISO */
  en: string;
  /** Quién lo hizo (perfil de trabajo), si se usan perfiles. */
  quien?: string | null;
}

/** Motivos de un toque, los de siempre en un mostrador. */
export const MOTIVOS: Record<TipoMovimiento, string[]> = {
  entrada: ['Cambio para la caja', 'Reponer el fondo', 'Cobro de algo fuera del TPV'],
  salida: ['Pago a proveedor', 'Retirada a la caja fuerte', 'Gasto pequeño', 'Ingreso en el banco'],
};

export const IMPORTE_MAXIMO = 100_000;

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Un importe escrito a mano: «12,5», «12.50», « 7 ». null si no vale. */
export function leerImporte(texto: string): number | null {
  const t = texto.trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t);
  return n > 0 && n <= IMPORTE_MAXIMO ? r2(n) : null;
}

/** El error que hay que enseñar, o null si el movimiento vale. */
export function validarMovimiento(tipo: TipoMovimiento, importe: number | null, motivo: string, enCajon?: number): string | null {
  if (importe == null || !(importe > 0)) return 'Escribe cuánto dinero (por ejemplo, 20 o 12,50).';
  if (importe > IMPORTE_MAXIMO) return 'Es demasiado para un movimiento de caja.';
  const m = motivo.trim();
  if (!m) return 'Di para qué es: se verá en el cierre.';
  if (m.length > 80) return 'El motivo es demasiado largo (80 letras como mucho).';
  if (tipo === 'salida' && enCajon != null && importe > r2(enCajon) + 0.004) {
    return `En el cajón debería haber ${formatoEuros(enCajon)}: no se puede sacar más.`;
  }
  return null;
}

/** Lo que llega de la base de datos o de la caché, saneado. */
export function normalizarMovimiento(f: Record<string, unknown>): MovimientoCaja | null {
  const tipo = f.tipo === 'entrada' || f.tipo === 'salida' ? f.tipo : null;
  const importe = Number(f.importe);
  const id = typeof f.id === 'string' ? f.id : null;
  const sesionId = typeof f.session_id === 'string' ? f.session_id : typeof f.sesionId === 'string' ? f.sesionId : null;
  if (!tipo || !id || !sesionId || !(importe > 0)) return null;
  return {
    id, sesionId, tipo, importe: r2(importe),
    motivo: typeof f.motivo === 'string' ? f.motivo : '',
    en: typeof f.creado_en === 'string' ? f.creado_en : typeof f.en === 'string' ? f.en : new Date(0).toISOString(),
    quien: typeof f.quien === 'string' ? f.quien : null,
  };
}

/** Los de la caché y los del servidor, sin repetir y por orden. */
export function fusionarMovimientos(...listas: MovimientoCaja[][]): MovimientoCaja[] {
  const m = new Map<string, MovimientoCaja>();
  for (const l of listas) for (const x of l) m.set(x.id, x);
  return [...m.values()].sort((a, b) => a.en.localeCompare(b.en));
}

export interface ResumenCaja {
  fondo: number;
  /** Ventas menos devoluciones, por forma de pago (lo que entró de verdad). */
  efectivo: number;
  tarjeta: number;
  bizum: number;
  otros: number;
  /** Lo vendido (tickets) y lo devuelto, por separado, impuestos incluidos. */
  vendido: number;
  devuelto: number;
  neto: number;
  tickets: number;
  devoluciones: number;
  ticketMedio: number;
  entradas: number;
  salidas: number;
  /** Lo que tiene que haber en el cajón: fondo + efectivo + entradas − salidas. */
  esperado: number;
  /** Impuestos del turno por tipo (para el informe Z). */
  impuestos: { tipo: number; base: number; cuota: number }[];
}

type FacturaCaja = Pick<Invoice, 'paymentMethod' | 'total' | 'datosExtras' | 'tipo' | 'status' | 'taxBreakdown'>;

export function resumenDeCaja(fondo: number, facturas: readonly FacturaCaja[], movimientos: readonly MovimientoCaja[]): ResumenCaja {
  const validas = facturas.filter(f => f.status !== InvoiceStatus.ANULADA);
  const ventas = validas.filter(f => f.tipo !== 'rectificativa');
  const devoluciones = validas.filter(f => f.tipo === 'rectificativa');
  const cobrado = cobradoPorMetodo(validas);
  const de = (m: PaymentMethod) => r2(cobrado.get(m) ?? 0);
  const efectivo = r2(validas.reduce((s, f) => s + efectivoDe(f), 0));
  const tarjeta = de(PaymentMethod.TARJETA);
  const bizum = de(PaymentMethod.BIZUM);
  const neto = r2(validas.reduce((s, f) => s + (f.total || 0), 0));
  const otros = r2(neto - efectivo - tarjeta - bizum);
  const vendido = r2(ventas.reduce((s, f) => s + (f.total || 0), 0));
  const devuelto = r2(Math.abs(devoluciones.reduce((s, f) => s + (f.total || 0), 0)));
  const entradas = r2(movimientos.filter(m => m.tipo === 'entrada').reduce((s, m) => s + m.importe, 0));
  const salidas = r2(movimientos.filter(m => m.tipo === 'salida').reduce((s, m) => s + m.importe, 0));

  const porTipo = new Map<number, { base: number; cuota: number }>();
  for (const f of validas) {
    for (const t of f.taxBreakdown ?? []) {
      const a = porTipo.get(t.rate) ?? { base: 0, cuota: 0 };
      a.base += t.base ?? 0; a.cuota += t.amount ?? 0;
      porTipo.set(t.rate, a);
    }
  }

  return {
    fondo: r2(fondo), efectivo, tarjeta, bizum, otros: Math.abs(otros) < 0.005 ? 0 : otros,
    vendido, devuelto, neto,
    tickets: ventas.length,
    devoluciones: devoluciones.length,
    ticketMedio: ventas.length ? r2(vendido / ventas.length) : 0,
    entradas, salidas,
    esperado: r2(fondo + efectivo + entradas - salidas),
    impuestos: [...porTipo.entries()].sort((a, b) => b[0] - a[0])
      .map(([tipo, v]) => ({ tipo, base: r2(v.base), cuota: r2(v.cuota) })),
  };
}

export function formatoEuros(n: number): string {
  return `${n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
}

/** «Sobran 2,30 €», «Faltan 0,50 €», «Cuadrada». */
export function textoDiferencia(diferencia: number): string {
  if (Math.abs(diferencia) < 0.005) return 'Cuadrada';
  return `${diferencia > 0 ? 'Sobran' : 'Faltan'} ${formatoEuros(Math.abs(diferencia))}`;
}
