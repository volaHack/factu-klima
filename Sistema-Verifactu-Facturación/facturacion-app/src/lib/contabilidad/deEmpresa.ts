'use client';

/**
 * Los datos de una empresa cliente, vistos desde su gestoría.
 *
 * La base de datos deja a la gestoría LEER las facturas (de venta y de
 * compra), su desglose, los clientes, los gastos, los cobros y pagos y los
 * ajustes de las empresas que lleva (migraciones 045 y 081). Aquí se leen
 * filtrando por la cuenta de la empresa: lo mismo sirve para la ficha de
 * la empresa, el paquete del trimestre y la contabilidad, que pasa por el
 * mismo motor que usa la propia empresa.
 *
 * Si la empresa retira el acceso, todo vuelve vacío: no hay nada que
 * comprobar aquí, lo decide la base de datos.
 */

import { createClient } from '@/lib/supabase/client';
import { mapClientFromDb, mapCobroPagoFromDb, mapGastoFromDb, mapInvoiceFromDb, mapSettingsFromDb } from '../storage';
import { DEFAULT_COMPANY_SETTINGS } from '../constants';
import { montarContabilidad, type Contabilidad } from './cargar';
import { apunteDeFila } from './apuntesAlmacen';
import { porTrozos, todasLasFilas } from '../porTandas';
import type { Client, CobroPago, CompanySettings, Gasto, Invoice } from '../types';
import type { ApunteContable } from './apuntes';

export interface DatosDeEmpresa {
  facturas: Invoice[];
  clientes: Client[];
  gastos: Gasto[];
  cobrosPagos: CobroPago[];
  apuntes: ApunteContable[];
  empresa: CompanySettings;
}

export async function cargarDatosDeEmpresa(userId: string): Promise<DatosDeEmpresa> {
  const db = createClient();
  const [fac, cli, gas, cob, aj] = await Promise.all([
    todasLasFilas((desde, hasta) => db.from('invoices').select('*').eq('user_id', userId)
      .order('issue_date', { ascending: true }).order('id').range(desde, hasta)),
    todasLasFilas((desde, hasta) => db.from('clients').select('*').eq('user_id', userId).order('id').range(desde, hasta)),
    todasLasFilas((desde, hasta) => db.from('gastos').select('*').eq('user_id', userId).order('id').range(desde, hasta)),
    // Sin la migración 081 la gestoría no ve los cobros: vuelve vacío, sin error.
    todasLasFilas((desde, hasta) => db.from('cobros_pagos').select('*').eq('user_id', userId)
      .order('fecha', { ascending: true }).order('id').range(desde, hasta)),
    db.from('company_settings').select('*').eq('user_id', userId).order('updated_at', { ascending: false }).limit(1),
  ]);
  const fallo = (fac.error ?? cli.error ?? gas.error) as { message: string } | null;
  if (fallo) throw new Error('No se han podido leer los datos de la empresa: ' + fallo.message);

  /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
  const filas = (fac.data ?? []) as any[];
  // El desglose por tipos, en trozos para no pasarse de largo en la URL.
  /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
  const desglose = new Map<string, any[]>();
  const { data: tramos, error: falloTramos } = await porTrozos(filas.map(f => f.id), trozo => todasLasFilas((desde, hasta) =>
    db.from('invoice_tax_breakdown').select('*').in('invoice_id', trozo).order('invoice_id').order('id').range(desde, hasta)));
  if (falloTramos) throw new Error('No se ha podido leer el desglose de impuestos de las facturas.');
  for (const t of tramos ?? []) {
    const lista = desglose.get(t.invoice_id) ?? [];
    lista.push(t);
    desglose.set(t.invoice_id, lista);
  }

  // Los apuntes a mano, si la empresa tiene la migración 052 (si no, no hay).
  const ap = await todasLasFilas((desde, hasta) =>
    db.from('apuntes_contables').select('*').eq('user_id', userId).order('id').range(desde, hasta));

  const ajustes = aj.data?.[0];
  return {
    facturas: filas.map(f => mapInvoiceFromDb(f, [], desglose.get(f.id) ?? [])),
    clientes: (cli.data ?? []).map(mapClientFromDb),
    gastos: (gas.data ?? []).map(mapGastoFromDb),
    cobrosPagos: cob.error ? [] : (cob.data ?? []).map(mapCobroPagoFromDb),
    apuntes: ap.error ? [] : (ap.data ?? []).map(apunteDeFila),
    empresa: ajustes ? mapSettingsFromDb(ajustes) : { ...DEFAULT_COMPANY_SETTINGS },
  };
}

export async function cargarContabilidadDeEmpresa(userId: string): Promise<Contabilidad> {
  return montarContabilidad(await cargarDatosDeEmpresa(userId));
}
