'use client';

/**
 * AVISOS PUSH EN ESTE APARATO — NAVEGADOR
 *
 * Activar: se pide permiso, el navegador da una «dirección» de avisos
 * (firmada con la clave pública del servidor) y se guarda en el servidor
 * con la cuenta de la sesión.
 *
 * QUE NO SE PIERDAN
 *   · Cada vez que se entra en la app con el permiso ya dado, se vuelve a
 *     apuntar el aparato (`asegurarAvisos`): si el navegador cambió la
 *     dirección, si el servidor la borró o si se cambió de cuenta, queda
 *     bien sin que nadie toque nada. Si la persona los apagó en este
 *     aparato, se respeta (se recuerda aquí).
 *   · Al cerrar sesión se borra del servidor (`soltarAvisos`): el siguiente
 *     que use el móvil no recibe los avisos de la cuenta anterior.
 *
 * iPhone y iPad sólo reciben avisos con la app instalada en la pantalla de
 * inicio (iOS 16.4 o posterior); en Safari a secas no existen.
 */

const APAGADO = 'klima-avisos-apagados';

export type EstadoAvisos =
  | 'sin-soporte'      // este navegador no puede recibir avisos
  | 'instalar-ios'     // iPhone/iPad sin la app instalada: primero instalarla
  | 'bloqueado'        // la persona dijo que no: sólo se cambia en los ajustes del navegador
  | 'activo'
  | 'inactivo';

export function esIOS(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function estaInstalada(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function puedeRecibirAvisos(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

const conTope = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<null>(listo => setTimeout(() => listo(null), ms))]);

async function registro(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  return (await navigator.serviceWorker.getRegistration()) ?? await conTope(navigator.serviceWorker.ready, 6000);
}

export async function estadoAvisos(): Promise<EstadoAvisos> {
  if (!puedeRecibirAvisos()) return esIOS() && !estaInstalada() ? 'instalar-ios' : 'sin-soporte';
  if (Notification.permission === 'denied') return 'bloqueado';
  const reg = await registro();
  const sub = await reg?.pushManager.getSubscription().catch(() => null);
  return sub && Notification.permission === 'granted' ? 'activo' : 'inactivo';
}

function claveABytes(base64: string): Uint8Array<ArrayBuffer> {
  const relleno = '='.repeat((4 - (base64.length % 4)) % 4);
  const b = atob((base64 + relleno).replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(new ArrayBuffer(b.length));
  for (let i = 0; i < b.length; i++) bytes[i] = b.charCodeAt(i);
  return bytes;
}

async function guardarEnServidor(sub: PushSubscription): Promise<void> {
  const r = await fetch('/api/push/suscripcion', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sub.toJSON()),
  });
  if (!r.ok) {
    const d = await r.json().catch(() => ({}));
    throw new Error(d.error || 'No se ha podido activar en el servidor.');
  }
}

async function suscribir(reg: ServiceWorkerRegistration): Promise<PushSubscription> {
  const r = await fetch('/api/push/clave');
  const d = await r.json().catch(() => ({}));
  if (!r.ok || typeof d.clave !== 'string') throw new Error(d.error || 'Los avisos no están disponibles ahora mismo.');
  const clave = claveABytes(d.clave);
  const actual = await reg.pushManager.getSubscription();
  if (actual) {
    // Si se firmó con otra clave (p. ej. el servidor cambió las suyas), hay que rehacerla.
    const usada = actual.options?.applicationServerKey;
    const misma = usada && new Uint8Array(usada).every((b, i) => b === clave[i]) && usada.byteLength === clave.byteLength;
    if (misma) return actual;
    await actual.unsubscribe().catch(() => false);
  }
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: clave });
}

/** El botón «Activar en este aparato». Pide permiso si hace falta. */
export async function activarAvisos(): Promise<void> {
  if (!puedeRecibirAvisos()) {
    throw new Error(esIOS() && !estaInstalada()
      ? 'En iPhone primero hay que instalar la app: Compartir → «Añadir a pantalla de inicio».'
      : 'Este navegador no puede recibir avisos.');
  }
  const permiso = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (permiso !== 'granted') {
    throw new Error(permiso === 'denied'
      ? 'Los avisos están bloqueados para esta web. Actívalos en los ajustes del navegador (el candado junto a la dirección).'
      : 'No se han activado los avisos.');
  }
  const reg = await registro();
  if (!reg) throw new Error('La app todavía se está preparando. Recarga la página y vuelve a probar.');
  await guardarEnServidor(await suscribir(reg));
  try { localStorage.removeItem(APAGADO); } catch { /* da igual */ }
}

/** El botón «Desactivar en este aparato». */
export async function desactivarAvisos(): Promise<void> {
  try { localStorage.setItem(APAGADO, '1'); } catch { /* da igual */ }
  await soltarAvisos();
}

/**
 * Al entrar en la app: si este aparato ya dio permiso y no se apagaron aquí,
 * se vuelve a apuntar en silencio (sin preguntar nada).
 */
export async function asegurarAvisos(): Promise<void> {
  if (!puedeRecibirAvisos() || Notification.permission !== 'granted' || !navigator.onLine) return;
  try { if (localStorage.getItem(APAGADO)) return; } catch { /* sin almacenamiento: se sigue */ }
  const reg = await registro();
  if (!reg) return;
  await guardarEnServidor(await suscribir(reg));
}

/** Al cerrar sesión o cambiar de cuenta: este aparato deja de recibir los de esta cuenta. */
export async function soltarAvisos(): Promise<void> {
  if (!puedeRecibirAvisos()) return;
  const reg = await registro();
  const sub = await reg?.pushManager.getSubscription().catch(() => null);
  if (!sub) return;
  await fetch('/api/push/suscripcion', {
    method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }),
  }).catch(() => {});
  await sub.unsubscribe().catch(() => false);
}

/** El botón «Probar»: un aviso a todos los aparatos de la cuenta. */
export async function probarAvisos(): Promise<{ enviados: number; aparatos: number }> {
  const r = await fetch('/api/push/prueba', { method: 'POST' });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'No se ha podido mandar la prueba.');
  return d;
}
