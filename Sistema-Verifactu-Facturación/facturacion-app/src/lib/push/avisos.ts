/**
 * LO QUE DICE CADA AVISO PUSH
 *
 * Sin servidor ni navegador, para poder probarlo. Cada función devuelve el
 * aviso listo para mandar: título corto (lo que se lee en la pantalla de
 * bloqueo), una línea de detalle, a dónde lleva al tocarlo y una etiqueta.
 *
 * La etiqueta (`tag`) hace que dos avisos de lo mismo se sustituyan en vez
 * de amontonarse: si una factura se paga y luego se reintenta el aviso, en
 * el móvil queda uno.
 *
 * Nada de datos de más en la pantalla de bloqueo: el nombre del cliente y el
 * importe sí (es lo que la empresa quiere saber de un vistazo), nunca NIF,
 * direcciones ni conceptos.
 */

export interface AvisoPush {
  titulo: string;
  cuerpo: string;
  /** Ruta de la app que se abre al tocar el aviso (siempre empieza por «/»). */
  url: string;
  etiqueta: string;
  /** Avisos que importan ahora (un pago, un rechazo de Hacienda): el móvil los entrega aunque ahorre batería. */
  urgente?: boolean;
}

const euros = (n: number) =>
  `${n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

/** Recorta a `max` caracteres sin partir la última palabra. */
export function corto(texto: string, max = 60): string {
  const t = texto.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const c = t.slice(0, max - 1); const i = c.lastIndexOf(' ');
  return (i > max * 0.6 ? c.slice(0, i) : c).replace(/[\s,.;:]+$/, '') + '…';
}

/** Ruta interna segura: sólo rutas de la propia app (nada de «//otro-sitio» ni «https:»). */
export function rutaSegura(url: string | null | undefined, porDefecto = '/dashboard'): string {
  return typeof url === 'string' && /^\/(?!\/)[\w\-./?=&%#]*$/.test(url) ? url : porDefecto;
}

export function avisoPago(p: { numero: string; cliente?: string | null; total: number; facturaId?: string | null }): AvisoPush {
  return {
    titulo: `Te han pagado ${euros(p.total)}`,
    cuerpo: corto(`${p.numero}${p.cliente ? ` · ${p.cliente}` : ''}. Ya está marcada como cobrada.`, 110),
    url: rutaSegura(p.facturaId ? `/facturas/${p.facturaId}` : '/facturas'),
    etiqueta: `pago-${p.numero}`,
    urgente: true,
  };
}

export function avisoAprobacion(p: { documento: string; cliente?: string | null; aprobado: boolean; comentario?: string | null; documentoId?: string | null }): AvisoPush {
  const quien = p.cliente ? corto(p.cliente, 40) : 'Tu cliente';
  return {
    titulo: p.aprobado ? `${quien} ha aprobado ${p.documento}` : `${quien} ha rechazado ${p.documento}`,
    cuerpo: p.comentario ? corto(`«${p.comentario}»`, 110) : (p.aprobado ? 'Ya puedes emitir la factura.' : 'Mira qué quiere cambiar.'),
    url: rutaSegura(p.documentoId ? `/documentos/${p.documentoId}` : '/documentos?tipo=pedido&sentido=venta'),
    etiqueta: `aprobacion-${p.documento}`,
    urgente: true,
  };
}

export function avisoFacturaRecibida(p: { remitente?: string | null; documentos: number }): AvisoPush {
  const n = Math.max(1, p.documentos);
  return {
    titulo: n === 1 ? 'Te ha llegado una factura' : `Te han llegado ${n} facturas`,
    cuerpo: corto(`${p.remitente ? `De ${p.remitente}. ` : ''}Están en el buzón de Gastos, listas para revisar.`, 110),
    url: '/gastos/buzon',
    etiqueta: 'buzon',
  };
}

export function avisoSoporte(p: { asunto?: string | null }): AvisoPush {
  return {
    titulo: 'Te han contestado en soporte',
    cuerpo: corto(p.asunto ? `Sobre «${p.asunto}». Toca para leerlo.` : 'Toca para leer la respuesta.', 110),
    url: '/dashboard?soporte=1',
    etiqueta: 'soporte',
  };
}

export function avisoVerifactu(p: { rechazados: number }): AvisoPush {
  return {
    titulo: p.rechazados === 1 ? 'Hacienda ha rechazado un registro' : `Hacienda ha rechazado ${p.rechazados} registros`,
    cuerpo: 'Revísalo en VeriFactu: suele ser un dato del cliente o del certificado.',
    url: '/verifactu',
    etiqueta: 'verifactu-rechazos',
    urgente: true,
  };
}

/**
 * El resumen de «Para hoy» (vencidas, plazos de Hacienda…), en un aviso:
 * el primero de título y, si hay más, «y N más».
 */
export function avisoDelDia(titulos: string[]): AvisoPush | null {
  const lista = titulos.map(t => t.trim()).filter(Boolean);
  if (!lista.length) return null;
  return {
    titulo: lista.length === 1 ? 'Tienes un aviso para hoy' : `Tienes ${lista.length} avisos para hoy`,
    cuerpo: corto(lista[0] + (lista.length > 1 ? ` · y ${lista.length - 1} más` : ''), 110),
    url: '/dashboard',
    etiqueta: 'avisos-del-dia',
  };
}

export function avisoPrueba(): AvisoPush {
  return {
    titulo: 'Avisos activados en este aparato',
    cuerpo: 'Así te llegarán los pagos, las aprobaciones y lo urgente del día.',
    url: '/ajustes',
    etiqueta: 'prueba',
  };
}

/**
 * Los servicios de push de los navegadores: el servidor sólo manda avisos a
 * estas direcciones. Así nadie puede apuntar una «suscripción» a otra web
 * (o a la red interna del servidor) para que la app le haga peticiones.
 *   Chrome, Edge (Android), Samsung, Opera… → fcm.googleapis.com
 *   Firefox → push.services.mozilla.com · Safari / iPhone → push.apple.com
 *   Edge en Windows → notify.windows.com
 */
const SERVICIOS_PUSH = ['fcm.googleapis.com', 'android.googleapis.com', 'push.services.mozilla.com', 'push.apple.com', 'notify.windows.com'];

export function endpointValido(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== 'string' || endpoint.length > 1000) return false;
  try {
    const u = new URL(endpoint);
    if (u.protocol !== 'https:' || u.port || u.username || u.password) return false;
    const h = u.hostname.toLowerCase();
    return SERVICIOS_PUSH.some(s => h === s || h.endsWith(`.${s}`));
  } catch { return false; }
}

/** Nombre corto del aparato a partir del navegador, para la lista de Ajustes. */
export function nombreDeAparato(userAgent: string | null | undefined): string {
  const ua = userAgent ?? '';
  const so = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android'
    : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Aparato';
  const nav = /Edg\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /OPR\//.test(ua) ? 'Opera'
    : /Firefox\//.test(ua) ? 'Firefox' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
  return nav ? `${so} · ${nav}` : so;
}

/** Lo que viaja al aparato (lo lee el service worker en public/sw.js). */
export function cargaDe(a: AvisoPush): string {
  return JSON.stringify({ t: a.titulo, b: a.cuerpo, u: rutaSegura(a.url), g: a.etiqueta });
}
