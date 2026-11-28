/**
 * POR DÓNDE SALE LA FACTURA ELECTRÓNICA — SOLO SERVIDOR
 *
 * Un canal entrega la factura y las comunicaciones de estado. Hay dos:
 *
 *  - «simulado»: hace todo lo que se haría de verdad menos mandarlo. Vuelve
 *    a leer el fichero como lo leería quien lo recibe, comprueba que es la
 *    factura que dice ser, y responde con un código propio que empieza por
 *    «SIM-». Nada sale del programa.
 *
 *  - «spfe»: la solución pública de la AEAT (Orden HAC/1028/2026), con los
 *    mensajes de `spfe.ts` y el certificado de la empresa. Hoy sólo existe
 *    el entorno de PRUEBAS de la AEAT: las direcciones de producción no se
 *    han publicado, y mientras no lo estén nada se manda a producción (se
 *    queda pendiente y lo dice). El entorno sale de `SPFE_ENTORNO`.
 *
 * Lo que la SPFE no recoge no se manda: la aceptación (toda factura que
 * entra se da por aceptada) y el pago parcial (sólo admite el completo).
 */

import crypto from 'node:crypto';
import { leerFacturaElectronica } from './leer';
import type { EstadoFe, TipoComunicacion } from './estados';
import { PERSONALIZACION_SPFE } from './ubl';
import {
  SERVICIOS, accionDeCodigo, leerRespuesta, mensajeMultipart, mensajeValidacion, respuestaDeAplicacion, sobreEbms,
  soapActionDe, urlServicio, VALIDACION, type CodigoEstadoSpfe, type EntornoSpfe, type MensajeHttp, type RespuestaSpfe,
  type TipoCertificado,
} from './spfe';

export type NombreCanal = 'simulado' | 'spfe';

export interface ResultadoCanal {
  /** Entregado (o, en el simulado, comprobado como si se hubiera entregado). */
  ok: boolean;
  /** Si no ha salido pero sigue pendiente (no es un error de la factura). */
  pendiente?: boolean;
  codigo?: string;
  mensaje: string;
  respuesta: Record<string, unknown>;
}

export interface FacturaParaCanal {
  id: string;
  contenido: string;
  huella: string;
  numero: string;
  nifEmisor: string;
  total: number;
}

export interface ComunicacionParaCanal {
  id: string;
  tipo: TipoComunicacion;
  fechaHecho: string;
  importe?: number | null;
  motivo?: string | null;
  factura: {
    numero: string;
    nifEmisor: string;
    codigo?: string | null;
    /** Para identificarla en la SPFE: NIF del emisor + número + fecha de expedición. */
    fecha?: string;
    nombreEmisor?: string | null;
    vencimiento?: string | null;
  };
}

export interface Canal {
  nombre: NombreCanal;
  enviarFactura(f: FacturaParaCanal): Promise<ResultadoCanal>;
  comunicar(c: ComunicacionParaCanal): Promise<ResultadoCanal>;
}

const huellaDe = (t: string) => crypto.createHash('sha256').update(t, 'utf8').digest('hex');

const simulado: Canal = {
  nombre: 'simulado',
  async enviarFactura(f) {
    if (huellaDe(f.contenido) !== f.huella) {
      return { ok: false, mensaje: 'El fichero guardado no coincide con su huella.', respuesta: { simulado: true } };
    }
    let leida;
    try {
      [leida] = leerFacturaElectronica(f.contenido);
    } catch (e) {
      return { ok: false, mensaje: e instanceof Error ? e.message : 'No se ha podido leer la factura.', respuesta: { simulado: true } };
    }
    const errores: string[] = [];
    if (leida.numero !== f.numero) errores.push('el número no coincide');
    if (leida.emisor.nif.replace(/^ES/, '') !== f.nifEmisor.replace(/^ES/, '')) errores.push('el NIF del emisor no coincide');
    if (Math.abs(Math.abs(leida.total) - Math.abs(f.total)) > 0.02) errores.push('el total no coincide');
    if (leida.avisos.length) errores.push(...leida.avisos);
    if (errores.length) return { ok: false, mensaje: `No se admitiría: ${errores.join('; ')}.`, respuesta: { simulado: true, errores } };
    return {
      ok: true,
      codigo: `SIM-${f.huella.slice(0, 16).toUpperCase()}`,
      mensaje: 'Modo de pruebas: la factura es correcta y se ha guardado. No se ha enviado a la AEAT ni al cliente.',
      respuesta: { simulado: true, comprobadoEn: new Date().toISOString() },
    };
  },
  async comunicar(c) {
    return {
      ok: true,
      codigo: `SIM-${c.id.replace(/-/g, '').slice(0, 16).toUpperCase()}`,
      mensaje: 'Modo de pruebas: comunicación registrada. No se ha enviado a la AEAT ni a la otra parte.',
      respuesta: { simulado: true, comprobadoEn: new Date().toISOString() },
    };
  },
};

// ------------------------------------------------------------ la solución pública de la AEAT

/** Cómo se habla con la AEAT en este envío. Lo monta la ruta, con el certificado descifrado. */
export interface ContextoSpfe {
  entorno: EntornoSpfe;
  tipoCertificado: TipoCertificado;
  /** NIF del titular del certificado: el remitente del mensaje ebMS. */
  remitente: string;
  /** El POST con el certificado (`peticionConCertificado`); se cambia en las pruebas. */
  enviar: (url: string, m: MensajeHttp) => Promise<{ estado: number; cuerpo: string; tipo: string }>;
  /** Para los identificadores de mensaje; se cambia en las pruebas. */
  nuevoId?: () => string;
  ahora?: () => Date;
}

/** Por qué no se ha podido preparar el envío (sin certificado, etc.): queda pendiente con este motivo. */
export interface SinContexto { motivo: string }

const SIN_PRODUCCION = 'La AEAT todavía no ha publicado las direcciones de producción de la factura electrónica. '
  + 'Queda guardado y pendiente: saldrá en cuanto estén.';

const nombreFichero = (numero: string) => `factura-${numero.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 80) || 'sin-numero'}.xml`;

/** Lo que la AEAT contesta, en lo que entiende el programa. */
function interpretar(http: { estado: number; cuerpo: string; tipo: string }, numero?: string): ResultadoCanal {
  let r: RespuestaSpfe;
  try {
    r = leerRespuesta(http.cuerpo, http.tipo);
  } catch (e) {
    return { ok: false, pendiente: true, mensaje: `La respuesta de la AEAT no se ha podido leer (${e instanceof Error ? e.message : 'formato desconocido'}). Se reintentará.`, respuesta: { http: http.estado } };
  }
  if (r.fallo) {
    // SOAP 1.2: «Sender» es culpa del mensaje; «Receiver», de la AEAT (se reintenta).
    const delServidor = /receiver|server/i.test(r.fallo.codigo);
    return {
      ok: false, pendiente: delServidor,
      mensaje: delServidor ? `La AEAT no ha podido procesarlo ahora (${r.fallo.texto}). Se reintentará.` : `La AEAT lo rechaza: ${r.fallo.texto}`,
      respuesta: { http: http.estado, fallo: r.fallo },
    };
  }
  if (!r.estado) {
    return { ok: false, pendiente: true, mensaje: `La AEAT no ha devuelto un resultado (HTTP ${http.estado}). Se reintentará.`, respuesta: { http: http.estado } };
  }
  const docs = numero ? r.estado.documentos.filter(d => d.numero === numero) : r.estado.documentos;
  const errores = docs.filter(d => d.codigo && d.codigo !== '200');
  const bien = r.estado.codigo === '200' || (docs.length > 0 && errores.length === 0);
  if (bien) {
    const localizador = docs.find(d => d.localizador)?.localizador;
    return {
      ok: true, codigo: localizador || r.estado.id || undefined,
      mensaje: docs[0]?.descripcion || r.estado.descripcion || 'Admitido por la AEAT.',
      respuesta: { http: http.estado, estado: r.estado },
    };
  }
  const detalle = (errores.length ? errores : r.estado.documentos).map(d => `${d.codigo}: ${d.descripcion}`).join(' · ');
  return {
    ok: false,
    mensaje: `La AEAT no lo admite: ${detalle || r.estado.descripcion || `código ${r.estado.codigo}`}`,
    codigo: errores[0]?.codigo,
    respuesta: { http: http.estado, estado: r.estado },
  };
}

/** Lo que pide la SPFE para cada comunicación del programa (o por qué no se manda). */
export function comunicadoSpfe(c: ComunicacionParaCanal): { codigo: CodigoEstadoSpfe } | { local: string } {
  switch (c.tipo) {
    case 'aceptacion': return { local: 'No hace falta comunicarlo: la AEAT da por aceptada toda factura que recibe.' };
    case 'pago_parcial': return { local: 'La AEAT sólo admite el pago completo: se comunicará cuando la pagues entera.' };
    case 'pago': return { codigo: 'PAYMENT' };
    case 'rechazo': return { codigo: 'REJECTION' };
    case 'cobro': return { codigo: 'SETTLEMENT' };
    case 'impago': return { codigo: 'DEFAULT' };
    case 'anulacion': return { codigo: 'CANCELINVOICE' };
  }
}

export function canalSpfe(ctx: ContextoSpfe | SinContexto): Canal {
  const sinEnviar = (mensaje: string): ResultadoCanal => ({ ok: false, pendiente: true, mensaje, respuesta: { spfe: 'pendiente' } });
  const id = () => ('nuevoId' in ctx && ctx.nuevoId ? ctx.nuevoId() : crypto.randomUUID());
  const ahora = () => ('ahora' in ctx && ctx.ahora ? ctx.ahora() : new Date());

  async function mandar(accion: keyof typeof SERVICIOS, adjunto: { cid: string; contenido: string }, numero?: string): Promise<ResultadoCanal> {
    if ('motivo' in ctx) return sinEnviar(ctx.motivo);
    const servicio = SERVICIOS[accion];
    const url = urlServicio(ctx.entorno, ctx.tipoCertificado, servicio);
    if (!url) return sinEnviar(SIN_PRODUCCION);
    const sobre = sobreEbms({ accion, remitente: ctx.remitente, mensajeId: id(), conversacionId: id(), fecha: ahora(), adjuntos: [{ cid: adjunto.cid }] });
    const m = mensajeMultipart(sobre, [adjunto], soapActionDe(servicio), `klima-${id()}`);
    let http;
    try {
      http = await ctx.enviar(url, m);
    } catch (e) {
      return sinEnviar(e instanceof Error ? e.message : 'No se ha podido conectar con la AEAT. Se reintentará.');
    }
    return interpretar(http, numero);
  }

  return {
    nombre: 'spfe',
    async enviarFactura(f) {
      if (huellaDe(f.contenido) !== f.huella) {
        return { ok: false, mensaje: 'El fichero guardado no coincide con su huella.', respuesta: { spfe: 'huella' } };
      }
      if (!f.contenido.includes(PERSONALIZACION_SPFE)) {
        return { ok: false, mensaje: 'Esta factura electrónica se generó con un formato anterior al de la AEAT. Genera una nueva desde la factura.', respuesta: { spfe: 'formato' } };
      }
      return mandar('SUBMITINVOICE', { cid: nombreFichero(f.numero), contenido: f.contenido }, f.numero);
    },
    async comunicar(c) {
      const que = comunicadoSpfe(c);
      if ('local' in que) return { ok: true, codigo: 'LOCAL', mensaje: que.local, respuesta: { spfe: 'no_se_comunica' } };
      if (!c.factura.fecha) return { ok: false, mensaje: 'Falta la fecha de la factura para identificarla en la AEAT.', respuesta: {} };
      const vencimiento = (c.factura.vencimiento || c.factura.fecha).slice(0, 10);
      const xml = respuestaDeAplicacion(`KLIMA-${c.id}`, ahora(), [{
        codigo: que.codigo,
        factura: { numero: c.factura.numero, fecha: c.factura.fecha, nifEmisor: c.factura.nifEmisor, nombreEmisor: c.factura.nombreEmisor || '-' },
        // En un impago, la fecha es la del vencimiento que no se pagó.
        fechaEfecto: que.codigo === 'DEFAULT' ? vencimiento : c.fechaHecho,
        vencimiento,
        motivoRechazo: que.codigo === 'REJECTION' && /particular|actividad/i.test(c.motivo ?? '') ? '02' : '01',
        descripcion: c.motivo ?? undefined,
      }]);
      return mandar(accionDeCodigo(que.codigo), { cid: `estado-${c.id}.xml`, contenido: xml }, c.factura.numero);
    },
  };
}

/**
 * La validación previa de la AEAT (sólo existe en PRUEBAS): comprueba la
 * factura como si se remitiera, sin registrarla.
 */
export async function validarEnAeat(ctx: ContextoSpfe, facturaXml: string): Promise<ResultadoCanal> {
  const url = urlServicio(ctx.entorno === 'produccion' ? 'pruebas' : ctx.entorno, ctx.tipoCertificado, VALIDACION);
  if (!url) return { ok: false, pendiente: true, mensaje: SIN_PRODUCCION, respuesta: {} };
  try {
    return interpretar(await ctx.enviar(url, mensajeValidacion(facturaXml)));
  } catch (e) {
    return { ok: false, pendiente: true, mensaje: e instanceof Error ? e.message : 'No se ha podido conectar con la AEAT.', respuesta: {} };
  }
}

/** El canal configurado. El de la AEAT necesita su contexto (el certificado), o el motivo por el que no lo hay. */
export const canalPara = (nombre: string | null | undefined, contexto?: ContextoSpfe | SinContexto): Canal =>
  (nombre === 'spfe' ? canalSpfe(contexto ?? { motivo: 'Falta el certificado para enviar a la AEAT.' }) : simulado);

/** El estado que queda tras intentar enviar una factura emitida. */
export const estadoTrasEnvio = (r: ResultadoCanal): EstadoFe => (r.ok ? 'enviada' : r.pendiente ? 'generada' : 'error');
