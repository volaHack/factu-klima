/**
 * LOS LIBROS DE UNA EMPRESA, VISTOS DESDE SU GESTORÍA
 *
 * Lo que la ficha de la empresa enseña a su gestoría, sacado de los mismos
 * cálculos que usa la propia empresa en Listados fiscales: si la gestoría y
 * su cliente miran el mismo trimestre, ven las mismas cifras.
 *
 *   · El resumen de cada trimestre con lo que lleva el modelo: impuesto
 *     repercutido, lo deducible (facturas recibidas y gastos) y el
 *     resultado. IGIC (420) en Canarias, IVA (303) en la península.
 *   · Las listas del ejercicio: emitidas, recibidas y gastos, con los
 *     mismos criterios que los libros (ni borradores ni albaranes; las
 *     recibidas por su fecha de registro).
 *   · Los textos para invitar y para pedir a los clientes que inviten.
 *
 * Todo es puro: no lee la base de datos ni el navegador.
 */

import type { Gasto, Invoice } from './types';
import { INVOICE_STATUSES } from './constants';
import { enPeriodo, facturaCuenta } from './fiscal/FiscalCalculationService';
import { calcularModelo303 } from './fiscal/aeat/modelo303';
import { calcularModelo420 } from './fiscal/atc/modelo420';
import { fechaDeRegistro } from './compras';
import type { Trimestre } from './fiscal/tipos';

const redondear = (n: number) => Math.round(n * 100) / 100;
const TRIMESTRES: Trimestre[] = [1, 2, 3, 4];

export interface DatosLibros {
  facturas: Invoice[];
  gastos: Gasto[];
  /** IGIC (Canarias) o IVA (península): manda el ajuste de la empresa. */
  igic: boolean;
}

export interface TrimestreFiscal {
  trimestre: Trimestre;
  /** Facturas de venta que cuentan (con las rectificativas). */
  emitidas: number;
  /** Base de lo facturado (las rectificativas restan). */
  baseVentas: number;
  /** El impuesto que se cobró a los clientes. */
  repercutido: number;
  recibidas: number;
  gastos: number;
  /** Lo que se puede descontar: facturas recibidas y gastos. */
  deducible: number;
  /** Repercutido − deducible: positivo, a ingresar; negativo, a compensar. */
  resultado: number;
}

/** Las facturas de venta que van al libro: emitidas o rectificativas, nunca borradores. */
export function esEmitidaDelLibro(f: Invoice): boolean {
  return (f.sentido ?? 'venta') === 'venta'
    && f.status !== 'borrador'
    && ((f.tipo ?? 'factura') === 'factura' || f.tipo === 'rectificativa');
}

/** Las de compra que cuentan (ni borradores ni anuladas), como en el libro de recibidas. */
export function esRecibidaDelLibro(f: Invoice): boolean {
  return f.sentido === 'compra' && facturaCuenta(f);
}

/** El reparto del ejercicio por trimestres, con el cálculo del modelo. */
export function resumenFiscalDelEjercicio(datos: DatosLibros, ejercicio: number): TrimestreFiscal[] {
  return TRIMESTRES.map(trimestre => {
    const periodo = { ejercicio, trimestre };
    const ventas = datos.facturas.filter(f => facturaCuenta(f) && f.sentido !== 'compra' && enPeriodo(f.issueDate, periodo));
    const recibidas = datos.facturas.filter(f => esRecibidaDelLibro(f) && enPeriodo(fechaDeRegistro(f), periodo));
    const gastos = datos.gastos.filter(g => enPeriodo(g.fecha, periodo));
    const baseVentas = redondear(ventas.reduce((s, f) => s + (Number(f.subtotal) || 0), 0));

    if (datos.igic) {
      const r = calcularModelo420({ facturas: datos.facturas, gastos: datos.gastos }, periodo);
      return {
        trimestre, emitidas: ventas.length, baseVentas, repercutido: r.totalRepercutido,
        recibidas: recibidas.length, gastos: gastos.length, deducible: r.totalDeducible, resultado: r.resultado,
      };
    }
    const r = calcularModelo303({ facturas: datos.facturas, gastos: datos.gastos }, periodo);
    return {
      trimestre, emitidas: ventas.length, baseVentas, repercutido: r.cuotaDevengada,
      recibidas: recibidas.length, gastos: gastos.length, deducible: r.cuotaDeducible, resultado: r.resultadoLiquidacion,
    };
  });
}

/** La suma de los cuatro trimestres. */
export function totalDelEjercicio(trimestres: TrimestreFiscal[]): Omit<TrimestreFiscal, 'trimestre'> {
  const t = trimestres.reduce((acc, x) => ({
    emitidas: acc.emitidas + x.emitidas,
    baseVentas: acc.baseVentas + x.baseVentas,
    repercutido: acc.repercutido + x.repercutido,
    recibidas: acc.recibidas + x.recibidas,
    gastos: acc.gastos + x.gastos,
    deducible: acc.deducible + x.deducible,
    resultado: acc.resultado + x.resultado,
  }), { emitidas: 0, baseVentas: 0, repercutido: 0, recibidas: 0, gastos: 0, deducible: 0, resultado: 0 });
  return {
    ...t,
    baseVentas: redondear(t.baseVentas),
    repercutido: redondear(t.repercutido),
    deducible: redondear(t.deducible),
    resultado: redondear(t.resultado),
  };
}

/** Los años en que la empresa tiene algo, más el actual; del más reciente al más antiguo. */
export function ejerciciosConDatos(facturas: Invoice[], gastos: Gasto[], hoy = new Date()): number[] {
  const anios = new Set<number>([hoy.getFullYear()]);
  const anota = (fecha?: string) => {
    const a = Number(String(fecha ?? '').slice(0, 4));
    if (a > 1990 && a <= hoy.getFullYear() + 1) anios.add(a);
  };
  for (const f of facturas) {
    if (esEmitidaDelLibro(f)) anota(f.issueDate);
    else if (esRecibidaDelLibro(f)) anota(fechaDeRegistro(f));
  }
  for (const g of gastos) anota(g.fecha);
  return [...anios].sort((a, b) => b - a);
}

const porFechaDesc = (a: string, b: string) => b.localeCompare(a);

/** Las emitidas del ejercicio, de la más reciente a la más antigua. */
export function emitidasDelEjercicio(facturas: Invoice[], ejercicio: number): Invoice[] {
  return facturas
    .filter(f => esEmitidaDelLibro(f) && enPeriodo(f.issueDate, { ejercicio }))
    .sort((a, b) => porFechaDesc(a.issueDate, b.issueDate) || porFechaDesc(a.number, b.number));
}

/** Las recibidas del ejercicio, por su fecha de registro (la que manda para deducir). */
export function recibidasDelEjercicio(facturas: Invoice[], ejercicio: number): Invoice[] {
  return facturas
    .filter(f => esRecibidaDelLibro(f) && enPeriodo(fechaDeRegistro(f), { ejercicio }))
    .sort((a, b) => porFechaDesc(fechaDeRegistro(a), fechaDeRegistro(b)) || porFechaDesc(a.number, b.number));
}

export function gastosDelEjercicio(gastos: Gasto[], ejercicio: number): Gasto[] {
  return gastos
    .filter(g => enPeriodo(g.fecha, { ejercicio }))
    .sort((a, b) => porFechaDesc(String(a.fecha), String(b.fecha)));
}

/** «pagada» → «Pagada». Lo que no se conozca sale tal cual, con mayúscula. */
export function etiquetaEstado(estado: string | undefined): string {
  const conocido = INVOICE_STATUSES.find(s => s.value === estado);
  if (conocido) return conocido.label;
  const e = String(estado ?? '').replace(/_/g, ' ').trim();
  return e ? e[0].toUpperCase() + e.slice(1) : '—';
}

// ============================================================
// TEXTOS PARA COMPARTIR
// ============================================================

export { enlaceDeGestoria } from './gestoriaEnlace';

/**
 * Lo que la empresa le manda a su gestoría (por WhatsApp, o copiado) para
 * que sepa que la ha invitado y qué tiene que hacer.
 */
export function mensajeParaLaGestoria(d: { empresa: string; correo: string; enlace: string }): string {
  return [
    `Hola: te he dado acceso a la facturación de ${d.empresa} en KlimaFacturas, en solo lectura.`,
    `Entra en ${d.enlace} con ${d.correo} (si aún no tienes cuenta, créala con ese mismo correo) y acepta la invitación en «Gestoría».`,
    'Verás las facturas emitidas y recibidas, los gastos, los cobros y el paquete de cada trimestre, sin tener que pedírmelos.',
  ].join('\n\n');
}

/** Lo que la gestoría les manda a sus clientes para que la inviten. */
export function mensajeParaLosClientes(d: { correo: string }): string {
  return [
    'Hola: para llevarte los libros sin pedirte papeles cada trimestre, invítame desde KlimaFacturas.',
    `Entra en Ajustes → Tu gestoría y escribe ${d.correo}.`,
    'Solo podré consultar: no puedo emitir, cambiar ni borrar nada, y me quitas el acceso cuando quieras.',
  ].join('\n\n');
}

/** Un enlace de WhatsApp con el texto ya escrito; el número lo elige quien lo manda. */
export function enlaceWhatsAppSinNumero(texto: string): string {
  return `https://wa.me/?text=${encodeURIComponent(texto)}`;
}
