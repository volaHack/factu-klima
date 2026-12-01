import 'server-only';
import { createHash } from 'node:crypto';
import { correoBase } from '@/lib/correo/plantilla';
import { enviarCorreo } from '@/lib/correo/enviar';
import { TITULAR } from '@/lib/legal/datos';
import { urlDelSitio } from '@/lib/sitio';
import type { CorreoListo, Contexto } from './correos';
import type { FacturaCon, Solicitud, TipoNegocio } from './solicitudes';

/** La fila tal y como está en `solicitudes_info` (migración 082). */
export interface FilaSolicitud {
  id: string;
  creado_en: string;
  nombre: string;
  negocio: string;
  correo: string;
  telefono: string | null;
  tipo: TipoNegocio;
  factura_con: FacturaCon;
  origen: string | null;
  paso: number;
  ultimo_envio_en: string | null;
  token_baja: string;
  baja_en: string | null;
  cuenta_en: string | null;
}

export const COLUMNAS = 'id, creado_en, nombre, negocio, correo, telefono, tipo, factura_con, origen, paso, ultimo_envio_en, token_baja, baja_en, cuenta_en';

export function solicitudDeFila(f: FilaSolicitud): Solicitud {
  return {
    nombre: f.nombre, negocio: f.negocio, correo: f.correo, telefono: f.telefono,
    tipo: f.tipo, facturaCon: f.factura_con, origen: f.origen,
  };
}

export function contextoDe(f: FilaSolicitud, hoy = new Date()): Contexto {
  const sitio = urlDelSitio();
  return {
    sitio,
    bajaUrl: `${sitio}/api/info/baja?t=${encodeURIComponent(f.token_baja)}`,
    pedidoEn: new Date(f.creado_en),
    hoy,
    tpvDisponible: Boolean(process.env.STRIPE_PRICE_TPV_MENSUAL && process.env.STRIPE_PRICE_TPV_ANUAL),
  };
}

/**
 * A quién le llega el aviso de cada solicitud nueva. Por defecto, el
 * correo de soporte del titular (el que sale en las páginas legales);
 * VENTAS_AVISO_CORREO lo cambia sin tocar código.
 */
export function correoDeVentas(): string {
  return (process.env.VENTAS_AVISO_CORREO || TITULAR.email).trim();
}

/** La IP no se guarda: sólo su huella, para poder ver abusos desde una misma conexión. */
export function huellaIp(ip: string): string {
  return createHash('sha256').update(`${process.env.CRON_SECRET ?? ''}:${ip}`).digest('hex').slice(0, 32);
}

export async function mandar(para: string, c: CorreoListo, etiqueta: string, conBaja: boolean): Promise<void> {
  const { html, texto } = correoBase(c.datos);
  await enviarCorreo({
    para,
    asunto: c.asunto,
    html,
    texto,
    etiqueta,
    ...(conBaja && c.datos.bajaUrl ? { bajaUrl: c.datos.bajaUrl } : {}),
  });
}
