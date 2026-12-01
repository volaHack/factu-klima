/**
 * SOLICITUDES DE INFORMACIÓN — LO QUE NO TOCA RED NI BASE DE DATOS
 *
 * Quien escanea la tarjeta o entra en /info deja su nombre, su negocio y
 * su correo, y marca que quiere recibir la información. Aquí está:
 *
 *  - qué se acepta del formulario y qué no;
 *  - el texto exacto del consentimiento (se guarda tal cual con la
 *    solicitud: el RGPD obliga a poder enseñar qué se aceptó);
 *  - cuándo toca cada correo de la secuencia.
 *
 * Lo que se escribe aquí acaba dentro de un correo que sale de nuestro
 * dominio hacia la dirección que escriba cualquiera. Por eso nombre y
 * negocio no admiten enlaces, direcciones ni signos de HTML: si no, el
 * formulario serviría para mandar en nuestro nombre un correo con un
 * enlace a quien se quisiera.
 */

export type TipoNegocio = 'sociedad' | 'autonomo' | 'nose';
export type FacturaCon = 'excel' | 'programa' | 'mano' | 'otro';

export const TIPOS: Record<TipoNegocio, string> = {
  sociedad: 'Sociedad (S.L., S.A.)',
  autonomo: 'Autónomo',
  nose: 'No lo sé',
};

export const FACTURA_CON: Record<FacturaCon, string> = {
  excel: 'Excel o Word',
  programa: 'Otro programa',
  mano: 'A mano',
  otro: 'De otra forma',
};

/** Lo que marca la persona. Si cambia, las solicitudes viejas guardan el suyo. */
export const CONSENTIMIENTO =
  'Quiero recibir por correo la información de KlimaFacturas que pido y, como mucho, ' +
  'dos correos más para ayudarme a empezar. Me puedo dar de baja en cualquier momento.';

export interface Solicitud {
  nombre: string;
  negocio: string;
  correo: string;
  telefono: string | null;
  tipo: TipoNegocio;
  facturaCon: FacturaCon;
  origen: string | null;
}

export type Validacion =
  | { ok: true; datos: Solicitud }
  | { ok: false; campo: keyof Solicitud | 'consiente' | null; error: string }
  /** El campo trampa venía relleno: se responde como si todo fuera bien. */
  | { ok: 'robot' };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CONTROL = new RegExp(
  `[${[[0x00, 0x1f], [0x7f, 0x9f], [0x200b, 0x200f], [0x2028, 0x202e], [0x2066, 0x2069]]
    .map(([a, b]) => `${String.fromCharCode(a)}-${String.fromCharCode(b)}`).join('')}]`,
  'g',
);
const ENLACE = /(:\/\/|www\.|@|[<>{}[\]\\*`]|\b[a-z0-9-]+\.(com|es|net|org|eu|io|info|xyz|ru|top|link|app|site|online|me|co|ly|gl)\b)/i;

/** Quita invisibles y espacios de más. */
export function limpiar(t: unknown): string {
  return typeof t === 'string' ? t.replace(CONTROL, ' ').replace(/\s+/g, ' ').trim() : '';
}

function texto(valor: unknown, campo: 'nombre' | 'negocio', min: number, max: number): string | { error: string } {
  const t = limpiar(valor);
  const que = campo === 'nombre' ? 'tu nombre' : 'el nombre del negocio';
  if (t.length < min) return { error: `Escribe ${que}.` };
  if (t.length > max) return { error: `${campo === 'nombre' ? 'El nombre' : 'El nombre del negocio'} es demasiado largo (máximo ${max} letras).` };
  if (ENLACE.test(t)) return { error: `Escribe ${que} sin enlaces, correos ni símbolos.` };
  return t;
}

/** «+34 600 11 22 33» → «600 11 22 33». Vacío → null. */
export function normalizarTelefono(valor: unknown): string | null | { error: string } {
  const t = limpiar(valor);
  if (!t) return null;
  if (!/^[+\d][\d\s.()-]*$/.test(t)) return { error: 'El teléfono sólo puede llevar números.' };
  let d = t.replace(/\D/g, '');
  if (d.startsWith('0034')) d = d.slice(4);
  else if (d.startsWith('34') && d.length === 11) d = d.slice(2);
  if (d.length === 9) return d.replace(/(\d{3})(\d{2})(\d{2})(\d{2})/, '$1 $2 $3 $4');
  if (d.length >= 10 && d.length <= 15) return `+${d}`;
  return { error: 'Revisa el teléfono: le faltan o le sobran números.' };
}

/** Un móvil español (empieza por 6 o 7): se le puede escribir por WhatsApp. */
export function movilEspanol(telefono: string | null): string | null {
  const d = (telefono ?? '').replace(/\D/g, '');
  return d.length === 9 && /^[67]/.test(d) ? d : null;
}

export function validarSolicitud(raw: unknown): Validacion {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;

  // El campo «web» no se ve en la página: sólo lo rellena un programa.
  if (limpiar(r.web)) return { ok: 'robot' };

  const nombre = texto(r.nombre, 'nombre', 2, 80);
  if (typeof nombre !== 'string') return { ok: false, campo: 'nombre', error: nombre.error };
  const negocio = texto(r.negocio, 'negocio', 2, 120);
  if (typeof negocio !== 'string') return { ok: false, campo: 'negocio', error: negocio.error };

  const correo = limpiar(r.correo).toLowerCase();
  if (!correo) return { ok: false, campo: 'correo', error: 'Escribe tu correo: es donde te llega la información.' };
  if (correo.length > 254 || !EMAIL.test(correo) || /[<>()[\]\\,;:"]/.test(correo)) {
    return { ok: false, campo: 'correo', error: 'Revisa el correo: no parece una dirección válida.' };
  }

  const telefono = normalizarTelefono(r.telefono);
  if (telefono && typeof telefono === 'object') return { ok: false, campo: 'telefono', error: telefono.error };

  const tipo = r.tipo as TipoNegocio;
  if (!(typeof tipo === 'string' && tipo in TIPOS)) return { ok: false, campo: 'tipo', error: 'Elige qué tipo de negocio es.' };
  const facturaCon = r.facturaCon as FacturaCon;
  if (!(typeof facturaCon === 'string' && facturaCon in FACTURA_CON)) {
    return { ok: false, campo: 'facturaCon', error: 'Elige cómo facturas ahora.' };
  }

  if (r.consiente !== true) {
    return { ok: false, campo: 'consiente', error: 'Marca la casilla para que te podamos mandar la información.' };
  }

  const o = limpiar(r.origen).toLowerCase();
  const origen = /^[a-z0-9-]{1,60}$/.test(o) ? o : null;

  return { ok: true, datos: { nombre, negocio, correo, telefono, tipo, facturaCon, origen } };
}

// ---------------------------------------------------------------- la secuencia

/**
 * Tres correos como mucho: la información al momento (paso 0), una guía
 * para empezar a los 2 días (paso 1) y el último, con la fecha encima, a
 * los 6 (paso 2: 4 días después del anterior). La tarea diaria pasa una
 * vez al día a la misma hora, así que se le dan unas horas de margen para
 * que «2 días» no se convierta en 3 por unos minutos.
 */
export const DIAS_HASTA_EL_PASO: Record<1 | 2, number> = { 1: 2, 2: 4 };
const MARGEN_MS = 6 * 3_600_000;

export interface EstadoSolicitud {
  paso: number;
  ultimo_envio_en: string | null;
  baja_en: string | null;
  cuenta_en: string | null;
}

export function pasoQueToca(s: EstadoSolicitud, ahora: Date): 1 | 2 | null {
  if (s.baja_en || s.cuenta_en || !s.ultimo_envio_en) return null;
  const siguiente = s.paso + 1;
  if (siguiente !== 1 && siguiente !== 2) return null;
  const desde = Date.parse(s.ultimo_envio_en);
  if (!Number.isFinite(desde)) return null;
  const espera = DIAS_HASTA_EL_PASO[siguiente] * 86_400_000 - MARGEN_MS;
  return ahora.getTime() - desde >= espera ? siguiente : null;
}

// ---------------------------------------------------------------- las fechas

/**
 * La fecha de Veri*Factu: la misma para sociedades y autónomos.
 *
 * El Real Decreto-ley 43/2026 (BOE del 25 de noviembre de 2026) reescribió
 * la disposición final cuarta del RD 1007/2023 para que coincida con el
 * último plazo de la factura electrónica obligatoria entre empresas
 * (RD 238/2026). Sustituye a las dos fechas del Real Decreto-ley 15/2025
 * (1 de enero de 2027 las sociedades, 1 de julio de 2027 el resto).
 */
export const FECHA_VERIFACTU = '2028-10-06';
export const FECHA_VERIFACTU_TEXTO = '6 de octubre de 2028';

/** Días enteros que faltan, contados en la hora de Canarias (= Londres). */
export function diasHasta(fechaIso: string, hoy: Date): number {
  const enIslas = (d: Date) => {
    const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Atlantic/Canary', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    return Date.parse(`${p}T00:00:00Z`);
  };
  return Math.round((Date.parse(`${fechaIso}T00:00:00Z`) - enIslas(hoy)) / 86_400_000);
}

export function fechaLarga(d: Date): string {
  return new Intl.DateTimeFormat('es-ES', { timeZone: 'Atlantic/Canary', day: 'numeric', month: 'long', year: 'numeric' }).format(d);
}
