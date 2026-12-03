/**
 * CIERRE DEL DÍA: LO QUE SE CUADRA AL VOLVER DE LA RUTA
 *
 * Al acabar el reparto alguien tiene que hacer tres cosas: contar el
 * efectivo y ver si cuadra con lo facturado, apartar las transferencias para
 * mirarlas luego en el banco y comprobar que vuelven firmados todos los
 * albaranes. Hecho a mano con las hojas impresas son veinte minutos de sumar
 * importes con céntimos y buscar papeles.
 *
 * Aquí está la parte que no necesita pantalla: qué documentos son del día,
 * cómo se agrupan por forma de pago, cuánto efectivo se espera, cuánto se ha
 * contado (billete a billete) y el resumen que se manda a la oficina. Todo en
 * céntimos enteros: sumar 25 importes con decimales en coma flotante deja
 * diferencias de un céntimo que nadie sabe de dónde salen.
 */
import { InvoiceStatus, PaymentMethod, type Albaran, type Invoice } from './types';

export type GrupoCobro = 'efectivo' | 'transferencia' | 'otros';

export interface EntradaDia {
  id: string;
  /** Factura o albarán: los dos se firman al entregar. */
  clase: 'factura' | 'albaran';
  numero: string;
  cliente: string;
  /** En céntimos. */
  centimos: number;
  grupo: GrupoCobro;
  /** Forma de pago tal como está en el documento, para enseñarla. */
  forma: string;
}

/** Lo que se va marcando en la pantalla. Se guarda por fecha en el navegador. */
export interface MarcasDia {
  /** Facturas en efectivo que NO se cobraron (lo normal es cobrarlas todas). */
  noCobrados: string[];
  /** Documentos con el papel firmado ya de vuelta. */
  firmados: string[];
  /** Cuántas piezas de cada billete o moneda se han contado (clave: céntimos). */
  conteo: Record<string, number>;
}

export const MARCAS_VACIAS: MarcasDia = { noCobrados: [], firmados: [], conteo: {} };

/** Billetes y monedas de euro, de mayor a menor, en céntimos. */
export const DENOMINACIONES = [50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5, 2, 1] as const;

export const aCentimos = (euros: number): number => Math.round((Number(euros) || 0) * 100);

/** La forma de pago, agrupada como se cuadra: lo que llega en mano, lo que llega al banco y el resto. */
export function grupoDe(forma: string | undefined): GrupoCobro {
  const f = (forma ?? '').toLowerCase();
  if (f === PaymentMethod.EFECTIVO || f.startsWith('efectivo') || f === 'contado') return 'efectivo';
  if (f === PaymentMethod.TRANSFERENCIA || f.startsWith('transfer') || f === PaymentMethod.BIZUM) return 'transferencia';
  return 'otros';
}

const NO_CUENTAN = new Set<string>([InvoiceStatus.BORRADOR, InvoiceStatus.ANULADA, InvoiceStatus.RECHAZADO]);

/** Las facturas de venta y los albaranes de ese día que han salido de verdad (ni borradores ni anulados). */
export function documentosDelDia(facturas: Invoice[], albaranes: Albaran[], fecha: string): EntradaDia[] {
  const out: EntradaDia[] = [];
  for (const f of facturas) {
    if ((f.issueDate ?? '').slice(0, 10) !== fecha) continue;
    if (f.sentido === 'compra' || NO_CUENTAN.has(f.status)) continue;
    const tipo = f.tipo ?? 'factura';
    if (tipo !== 'factura' && tipo !== 'albaran') continue;
    const esAlbaran = tipo === 'albaran';
    out.push({
      id: f.id,
      clase: esAlbaran ? 'albaran' : 'factura',
      numero: f.number,
      cliente: f.clientName,
      centimos: aCentimos(f.total),
      // Un albarán no se cobra al entregar: se cobra la factura que lo agrupe.
      grupo: esAlbaran ? 'otros' : grupoDe(f.paymentMethod),
      forma: esAlbaran ? 'albarán' : String(f.paymentMethod ?? ''),
    });
  }
  for (const a of albaranes) {
    if ((a.issueDate ?? '').slice(0, 10) !== fecha) continue;
    if (a.status === 'borrador' || a.status === 'anulado') continue;
    out.push({ id: a.id, clase: 'albaran', numero: a.number, cliente: a.clientName, centimos: aCentimos(a.total), grupo: 'otros', forma: 'albarán' });
  }
  return out.sort((x, y) => x.cliente.localeCompare(y.cliente, 'es') || x.numero.localeCompare(y.numero, 'es'));
}

export const sumaConteo = (conteo: Record<string, number>): number =>
  DENOMINACIONES.reduce((s, d) => s + d * Math.max(0, Math.floor(Number(conteo[String(d)]) || 0)), 0);

export interface ResumenDia {
  efectivoEsperado: number;
  efectivoFacturas: number;
  noCobrados: EntradaDia[];
  contado: number;
  /** contado − esperado: 0 cuadra, positivo sobra, negativo falta. */
  diferencia: number;
  transferencias: number;
  transferenciasFacturas: number;
  otros: number;
  firmasPendientes: EntradaDia[];
  total: number;
}

export function resumirDia(entradas: EntradaDia[], marcas: MarcasDia): ResumenDia {
  const noCobrados = new Set(marcas.noCobrados);
  const firmados = new Set(marcas.firmados);
  const efectivo = entradas.filter(e => e.grupo === 'efectivo');
  const transf = entradas.filter(e => e.grupo === 'transferencia');
  const efectivoEsperado = efectivo.filter(e => !noCobrados.has(e.id)).reduce((s, e) => s + e.centimos, 0);
  const contado = sumaConteo(marcas.conteo);
  return {
    efectivoEsperado,
    efectivoFacturas: efectivo.length,
    noCobrados: efectivo.filter(e => noCobrados.has(e.id)),
    contado,
    diferencia: contado - efectivoEsperado,
    transferencias: transf.reduce((s, e) => s + e.centimos, 0),
    transferenciasFacturas: transf.length,
    otros: entradas.filter(e => e.grupo === 'otros').reduce((s, e) => s + e.centimos, 0),
    firmasPendientes: entradas.filter(e => !firmados.has(e.id)),
    total: entradas.reduce((s, e) => s + e.centimos, 0),
  };
}

const eur = (c: number) => (c / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });

/** El resumen para mandar a la oficina por WhatsApp o correo. */
export function textoResumen(fecha: string, entradas: EntradaDia[], r: ResumenDia): string {
  const l: string[] = [`Cierre del ${fecha.split('-').reverse().join('/')}`];
  l.push(`Entregas: ${entradas.length} · Total: ${eur(r.total)}`);
  l.push(`Efectivo esperado: ${eur(r.efectivoEsperado)} (${r.efectivoFacturas - r.noCobrados.length} facturas)`);
  if (r.contado > 0) {
    l.push(`Efectivo contado: ${eur(r.contado)} → ${r.diferencia === 0 ? 'cuadra' : r.diferencia > 0 ? `sobran ${eur(r.diferencia)}` : `faltan ${eur(-r.diferencia)}`}`);
  }
  for (const e of r.noCobrados) l.push(`  · Sin cobrar: ${e.cliente} ${e.numero} ${eur(e.centimos)}`);
  l.push(`Transferencias a mirar en el banco: ${eur(r.transferencias)} (${r.transferenciasFacturas})`);
  l.push(r.firmasPendientes.length === 0 ? 'Todos los albaranes firmados.' : `Faltan ${r.firmasPendientes.length} firmas:`);
  for (const e of r.firmasPendientes) l.push(`  · ${e.cliente} ${e.numero}`);
  return l.join('\n');
}

/** Lo guardado de un día, tolerando lo que venga roto o de una versión anterior. */
export function leerMarcas(texto: string | null | undefined): MarcasDia {
  if (!texto) return { ...MARCAS_VACIAS, conteo: {} };
  try {
    const m = JSON.parse(texto) as Partial<MarcasDia>;
    const lista = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
    const conteo: Record<string, number> = {};
    if (m.conteo && typeof m.conteo === 'object') {
      for (const d of DENOMINACIONES) {
        const n = Math.floor(Number((m.conteo as Record<string, unknown>)[String(d)]) || 0);
        if (n > 0) conteo[String(d)] = n;
      }
    }
    return { noCobrados: lista(m.noCobrados), firmados: lista(m.firmados), conteo };
  } catch {
    return { ...MARCAS_VACIAS, conteo: {} };
  }
}

export const claveMarcas = (fecha: string) => `klima-cierre-dia:${fecha}`;
