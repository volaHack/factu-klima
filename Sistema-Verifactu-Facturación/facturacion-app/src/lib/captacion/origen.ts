/**
 * DE DÓNDE VIENE QUIEN PIDE INFORMACIÓN O CREA LA CUENTA
 *
 * Hasta ahora sólo se sabía el origen de una solicitud de /info cuando el
 * enlace lo traía puesto (`?origen=tarjeta`, el QR de la tarjeta). Quien
 * llegaba de un reel de Instagram, de Google o de un anuncio quedaba como
 * «sin origen», y sin eso no hay manera de saber qué canal trae clientes y
 * cuál sólo trae visitas.
 *
 * Aquí se saca el origen de la propia visita: de las etiquetas `utm_*` del
 * enlace (las que se ponen en los anuncios y en la biografía de Instagram),
 * de los identificadores de clic de Google y Meta, o de la página de la
 * que viene (`document.referrer`). Sale una etiqueta corta en
 * `[a-z0-9-]`, la misma forma que ya acepta `/info` y que se guarda con la
 * solicitud (`validarSolicitud`, máximo 60).
 *
 * SIN GUARDAR NADA EN EL NAVEGADOR. La política de cookies dice que el
 * sitio no usa analítica ni seguimiento y que, si algún día la hay, se
 * pedirá permiso antes. Por eso esto no escribe cookies, ni localStorage,
 * ni sessionStorage: se lee la dirección y la página de procedencia en el
 * momento y se pega al enlace del botón que la persona decide pulsar. Si
 * no pulsa nada, no queda nada en ninguna parte.
 *
 * Sin React, para poder probarlo.
 */

/** Lo más largo que acepta `/info` (y la columna `origen`). */
export const MAX_ORIGEN = 60;

const VALIDO = /^[a-z0-9-]{1,60}$/;

/** «Reel IVA · Diciembre» → «reel-iva-diciembre». Vacío si no queda nada. */
export function slugOrigen(texto: string, max = MAX_ORIGEN): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, max)
    .replace(/-$/, '');
}

export function esOrigenValido(o: string | null | undefined): o is string {
  return typeof o === 'string' && VALIDO.test(o);
}

/**
 * Las procedencias que importan, por dominio. El resto sale como
 * `web-<dominio>` (por ejemplo `web-foro-autonomos-es`).
 */
const FUENTES: [RegExp, string][] = [
  [/(^|\.)google\.[a-z.]+$/, 'google'],
  [/(^|\.)bing\.com$/, 'bing'],
  [/(^|\.)duckduckgo\.com$/, 'duckduckgo'],
  [/(^|\.)ecosia\.org$/, 'ecosia'],
  [/(^|\.)yahoo\.[a-z.]+$/, 'yahoo'],
  [/(^|\.)instagram\.com$/, 'instagram'],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me)$/, 'facebook'],
  [/(^|\.)(t\.co|twitter\.com|x\.com)$/, 'x'],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, 'linkedin'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'youtube'],
  [/(^|\.)tiktok\.com$/, 'tiktok'],
  [/(^|\.)(whatsapp\.com|wa\.me)$/, 'whatsapp'],
  [/(^|\.)(chatgpt\.com|openai\.com)$/, 'chatgpt'],
  [/(^|\.)perplexity\.ai$/, 'perplexity'],
  [/(^|\.)(outlook\.live\.com|outlook\.office\.com)$/, 'correo'],
];

function fuenteDeDominio(host: string): string {
  const h = host.toLowerCase().replace(/^www\./, '');
  // gemini.google.com antes que google.*: el orden de la lista no basta
  // porque ambos casan, así que el más concreto se mira primero.
  if (/(^|\.)gemini\.google\.com$/.test(h)) return 'gemini';
  if (/(^|\.)mail\.google\.com$/.test(h)) return 'correo';
  for (const [re, nombre] of FUENTES) if (re.test(h)) return nombre;
  return slugOrigen(`web-${h}`);
}

function leerUrl(url: string | URL): URL | null {
  try {
    return typeof url === 'string' ? new URL(url) : url;
  } catch {
    return null;
  }
}

/**
 * El origen de esta visita, o `null` si se entró escribiendo la dirección
 * (o desde una app que no dice de dónde viene). Por orden:
 *
 *   1. `?origen=` ya puesto en el enlace (tarjetas, correos, gestorías);
 *   2. `utm_source` (+ `utm_medium` y `utm_campaign`), lo de los anuncios;
 *   3. `gclid` → `google-ads`; `fbclid` → `meta` (un clic desde Facebook o
 *      Instagram, que a veces llega sin página de procedencia);
 *   4. la página de procedencia, si es de otro sitio.
 */
export function origenDeVisita(url: string | URL, referrer: string | null | undefined): string | null {
  const u = leerUrl(url);
  if (u) {
    const directo = (u.searchParams.get('origen') ?? '').trim().toLowerCase();
    if (esOrigenValido(directo)) return directo;

    const fuente = slugOrigen(u.searchParams.get('utm_source') ?? '', 24);
    if (fuente) {
      const medio = slugOrigen(u.searchParams.get('utm_medium') ?? '', 16);
      const campana = slugOrigen(u.searchParams.get('utm_campaign') ?? '', 30);
      return slugOrigen([fuente, medio, campana].filter(Boolean).join('-')) || null;
    }
    if (u.searchParams.has('gclid') || u.searchParams.has('gbraid') || u.searchParams.has('wbraid')) return 'google-ads';
    if (u.searchParams.has('fbclid')) return 'meta';
  }

  const r = referrer ? leerUrl(referrer) : null;
  if (!r || !/^https?:$/.test(r.protocol)) return null;
  // De una página del propio sitio a otra no es una procedencia.
  if (u && r.host.replace(/^www\./, '') === u.host.replace(/^www\./, '')) return null;
  return fuenteDeDominio(r.hostname) || null;
}

/**
 * El origen que se manda al pulsar un botón: dónde está el botón y, si se
 * sabe, de dónde vino la visita. `heroe` + `instagram` → `heroe--instagram`
 * (dos guiones para poder separarlos luego). Siempre cabe en 60.
 */
export function origenDeBoton(lugar: string, fuente: string | null): string {
  const l = slugOrigen(lugar, 24) || 'web';
  if (!fuente) return l;
  const f = slugOrigen(fuente, MAX_ORIGEN - l.length - 2);
  return f ? `${l}--${f}` : l;
}

/**
 * Pone `origen` en un enlace interno sin pisar el que ya tenga.
 * `conOrigen('/login?modo=registro', 'heroe')` → `/login?modo=registro&origen=heroe`.
 */
export function conOrigen(href: string, origen: string | null): string {
  if (!esOrigenValido(origen)) return href;
  const [ruta, hash = ''] = href.split('#');
  const [camino, consulta = ''] = ruta.split('?');
  const p = new URLSearchParams(consulta);
  if (p.has('origen')) return href;
  p.set('origen', origen);
  return `${camino}?${p.toString()}${hash ? `#${hash}` : ''}`;
}
