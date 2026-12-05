/**
 * EL HISTORIAL DEL PROGRAMA ANTERIOR, EN EL PANEL
 *
 * Una empresa que llega de otro programa trae años de ventas en el historial
 * (`historico_documentos`), pero hasta ahora el panel sólo miraba lo hecho en
 * Klima: el primer mes salía todo a cero. Una distribuidora con quince mil
 * facturas en ISECAN veía «Aún no has emitido ninguna factura».
 *
 * Aquí se junta lo de antes con lo de ahora, sin React para poder probarlo:
 *
 *   · la evolución de ventas mes a mes (lo del historial + lo de Klima);
 *   · el objetivo del mes: con historial, el mismo mes del año pasado, que
 *     en un negocio de temporada dice mucho más que la media de los tres
 *     meses anteriores (sobre todo si en esos meses se cambió de programa);
 *   · los clientes que se enfrían, con su ritmo de pedidos de siempre;
 *   · los mejores clientes, sumando los dos.
 *
 * HASTA DÓNDE LLEGA EL HISTORIAL. Se importó un día y después ya no crece.
 * Si después de esa fecha casi no hay nada en Klima (se sigue facturando en
 * el otro programa, o aún no se ha empezado aquí), mirar «hoy» haría creer
 * que todos los clientes han dejado de pedir. En ese caso los clientes que
 * se enfrían se miran en la fecha del último dato, y el panel lo dice.
 */

import { clientesFriosDeDias, diasDePedido, type ClienteFrio, type DiaDePedido } from './clientesFrios';
import { facturadoEnMes } from './objetivoMes';
import { restarMesesIso } from './perfilPago';
import type { Client, Invoice } from './types';

export interface MesHistorico {
  /** AAAA-MM */
  mes: string;
  facturas: number;
  ventas: number;
}

export interface HistoricoPanel {
  origen: string;
  meses: MesHistorico[];
  pedidos: DiaDePedido[];
  /** El último día con algún pedido en el historial (AAAA-MM-DD). */
  hasta: string | null;
  /** Los mejores clientes del historial (facturas de venta), sumados por la base de datos. */
  top: { clientId: string | null; nombre: string | null; documentos: number; total: number }[];
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** AAAA-MM de hace `n` meses desde el mes de `hoy`. */
export function mesAtras(hoy: string, n: number): string {
  const [a, m] = hoy.split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 1 - n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Lo del historial en un mes AAAA-MM (0 si no hay). */
export function ventasHistoricoEnMes(h: HistoricoPanel | null, mes: string): { ventas: number; facturas: number } {
  const m = h?.meses.find(x => x.mes === mes);
  return { ventas: m?.ventas ?? 0, facturas: m?.facturas ?? 0 };
}

/**
 * Los últimos 12 meses con lo del historial sumado a lo de Klima. `base`
 * es la serie que ya calcula el panel (de más antiguo a hoy) con su clave
 * AAAA-MM; se devuelve igual con `historico` aparte para poder decirlo.
 */
export function sumarHistoricoAMeses<T extends { clave: string; total: number; count: number }>(
  base: readonly T[], h: HistoricoPanel | null,
): (T & { historico: number })[] {
  return base.map(m => {
    const v = ventasHistoricoEnMes(h, m.clave);
    return { ...m, total: r2(m.total + v.ventas), count: m.count + v.facturas, historico: v.ventas };
  });
}

/**
 * El objetivo que se propone. Con historial del mismo mes del año pasado,
 * ése (lo de entonces de los dos sitios, más un 5 %, en centenas). Si no,
 * la regla de siempre (`objetivoPropuesto`), que llega como `porDefecto`.
 */
export function objetivoConHistorico(
  docs: readonly Invoice[], h: HistoricoPanel | null, hoy: string, porDefecto: number | null,
): { objetivo: number | null; motivo: string | null } {
  const mesPasado = mesAtras(hoy, 12);
  const antes = ventasHistoricoEnMes(h, mesPasado).ventas + facturadoEnMes(docs, mesPasado);
  if (h && antes > 0) {
    const nombre = new Date(`${mesPasado}-15T12:00:00`).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
    return {
      objetivo: Math.max(100, Math.round((antes * 1.05) / 100) * 100),
      motivo: `${nombre} más un 5 %`,
    };
  }
  return { objetivo: porDefecto, motivo: null };
}

/** Días sin datos a partir de los cuales se mira en la fecha del último dato y no hoy. */
export const DIAS_SIN_DATOS = 14;

/**
 * Los clientes que se enfrían con lo de Klima y lo del historial juntos.
 * `fecha` es el día en que se mira (hoy, o el del último dato) y `nota`
 * lo explica cuando no es hoy.
 */
export function friosConHistorico(
  docs: readonly Invoice[], clientes: readonly Client[], h: HistoricoPanel | null, hoy: string,
): { frios: ClienteFrio[]; fecha: string; nota: string | null } {
  const deKlima = diasDePedido(docs);
  if (!h?.pedidos.length) return { frios: clientesFriosDeDias(deKlima, clientes, hoy), fecha: hoy, nota: null };
  const todos = [...h.pedidos, ...deKlima];
  const ultimo = todos.reduce((m, p) => (p.dia <= hoy && p.dia > m ? p.dia : m), '');
  const parado = !!ultimo && diasEntre(ultimo, hoy) > DIAS_SIN_DATOS;
  const fecha = parado ? ultimo : hoy;
  const nota = parado
    ? `Mirado el ${new Date(`${ultimo}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}, el último día con pedidos apuntados`
    : null;
  return { frios: clientesFriosDeDias(todos, clientes, fecha), fecha, nota };
}

function diasEntre(desde: string, hasta: string): number {
  return Math.round((Date.parse(`${hasta}T12:00:00Z`) - Date.parse(`${desde}T12:00:00Z`)) / 86_400_000);
}

/** Los mejores clientes sumando lo de Klima y lo del historial (los cinco primeros). */
export function topConHistorico(
  deKlima: readonly { id: string; name: string; total: number; count: number }[],
  h: HistoricoPanel | null,
  clientes: readonly Client[],
  cuantos = 5,
): { id: string; name: string; total: number; count: number }[] {
  if (!h?.top.length) return [...deKlima].slice(0, cuantos);
  const nombres = new Map(clientes.map(c => [c.id, c.tradeName || c.businessName]));
  const suma = new Map<string, { id: string; name: string; total: number; count: number }>();
  for (const k of deKlima) suma.set(k.id, { ...k });
  for (const t of h.top) {
    const id = t.clientId ?? `codigo:${t.nombre ?? ''}`;
    const previo = suma.get(id);
    const name = previo?.name || (t.clientId ? nombres.get(t.clientId) : null) || t.nombre || 'Cliente del programa anterior';
    suma.set(id, { id, name, total: r2((previo?.total ?? 0) + t.total), count: (previo?.count ?? 0) + t.documentos });
  }
  return [...suma.values()].sort((a, b) => b.total - a.total).slice(0, cuantos);
}

/** Desde cuándo pedir los pedidos del historial: un año antes del primer día que puede hacer falta mirar. */
export function desdeParaPedidos(hoy: string): string {
  return restarMesesIso(hoy, 24);
}
