import 'server-only';

/**
 * MANDAR AVISOS PUSH — SÓLO SERVIDOR
 *
 * `enviarPush(userId, aviso)` lo manda a todos los aparatos en los que esa
 * empresa activó los avisos (el móvil con la app instalada, el portátil…).
 *
 * LAS CLAVES SE CREAN SOLAS
 * El servidor firma cada aviso con un par de claves VAPID. En vez de pedir
 * que alguien las genere y las ponga en el .env del VPS, la primera vez que
 * hacen falta se generan aquí y se guardan en `plataforma_config` (sólo las
 * lee el service_role). La escritura es condicional («sólo si aún no hay»):
 * si dos peticiones llegan a la vez, gana una y la otra relee la buena.
 * Si alguien pone VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY en el entorno,
 * mandan ésas.
 *
 * NUNCA ROMPE LO DEMÁS
 * Un aviso push es un extra: si falla, el pago se sigue marcando, el pedido
 * se sigue aprobando y el correo se sigue mandando. Por eso `enviarPush` no
 * lanza nunca: devuelve cuántos llegaron.
 *
 * LIMPIEZA
 * Cuando el navegador contesta 404/410 la suscripción ya no existe (se
 * desinstaló la app, se quitó el permiso): se borra. Otros fallos suman en
 * `fallos`; a la quinta seguida, también se borra.
 */

import webpush from 'web-push';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabaseServicio } from '../supabase/servicio';
import { urlDelSitio } from '../sitio';
import { TITULAR } from '../legal/datos';
import { cargaDe, type AvisoPush } from './avisos';

export interface ClavesVapid { publica: string; privada: string }

let cache: ClavesVapid | null = null;

export async function clavesVapid(db: SupabaseClient = supabaseServicio()): Promise<ClavesVapid> {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    return { publica: process.env.VAPID_PUBLIC_KEY, privada: process.env.VAPID_PRIVATE_KEY };
  }
  if (cache) return cache;
  const leer = async () => {
    const { data } = await db.from('plataforma_config').select('vapid_publica, vapid_privada').eq('id', true).maybeSingle();
    return data?.vapid_publica && data?.vapid_privada ? { publica: data.vapid_publica as string, privada: data.vapid_privada as string } : null;
  };
  let k = await leer();
  if (!k) {
    const nuevas = webpush.generateVAPIDKeys();
    await db.from('plataforma_config').update({ vapid_publica: nuevas.publicKey, vapid_privada: nuevas.privateKey })
      .eq('id', true).is('vapid_publica', null);
    k = await leer();
  }
  if (!k) throw new Error('No se han podido preparar las claves de los avisos push.');
  cache = k;
  return k;
}

function asunto(): string {
  // El servicio de push del navegador quiere un contacto: el correo del titular o la web.
  return TITULAR.email ? `mailto:${TITULAR.email}` : urlDelSitio();
}

export interface Resultado { enviados: number; aparatos: number }

/** Manda el aviso a todos los aparatos de la empresa. No lanza nunca. */
export async function enviarPush(userId: string, aviso: AvisoPush, db?: SupabaseClient): Promise<Resultado> {
  try {
    const d = db ?? supabaseServicio();
    const { data: pref } = await d.from('notificaciones_correo').select('push').eq('user_id', userId).maybeSingle();
    if (pref && pref.push === false) return { enviados: 0, aparatos: 0 };
    const { data: subs } = await d.from('push_suscripciones').select('id, endpoint, p256dh, auth, fallos').eq('user_id', userId);
    if (!subs?.length) return { enviados: 0, aparatos: 0 };
    const k = await clavesVapid(d);
    const carga = cargaDe(aviso);
    let enviados = 0;
    await Promise.all(subs.map(async s => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          carga,
          { timeout: 8000, TTL: aviso.urgente ? 60 * 60 * 24 : 60 * 60 * 12, urgency: aviso.urgente ? 'high' : 'normal', topic: aviso.etiqueta.replace(/[^A-Za-z0-9\-_]/g, '').slice(0, 32) || undefined,
            vapidDetails: { subject: asunto(), publicKey: k.publica, privateKey: k.privada } },
        );
        enviados++;
        await d.from('push_suscripciones').update({ ultima_vez: new Date().toISOString(), fallos: 0 }).eq('id', s.id);
      } catch (e) {
        const codigo = (e as { statusCode?: number }).statusCode;
        if (codigo === 404 || codigo === 410 || (s.fallos ?? 0) >= 4) await d.from('push_suscripciones').delete().eq('id', s.id);
        else await d.from('push_suscripciones').update({ fallos: (s.fallos ?? 0) + 1 }).eq('id', s.id);
      }
    }));
    return { enviados, aparatos: subs.length };
  } catch (e) {
    console.error('Aviso push no enviado:', e instanceof Error ? e.message : e);
    return { enviados: 0, aparatos: 0 };
  }
}
