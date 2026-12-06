import 'server-only';

/**
 * AVISAR AL INSTANTE DE ALGO QUE ACABA DE PASAR — SÓLO SERVIDOR
 *
 * Un pago recibido, un cliente que aprueba o rechaza un pedido… Le llega a
 * la empresa en el momento:
 *   · al móvil (y a los demás aparatos con los avisos activados), y
 *   · por correo, si tiene encendidos los «Avisos importantes» (lo están
 *     salvo que los haya apagado: ver migración 089).
 *
 * Nunca lanza ni retrasa lo importante: quien lo llama ya ha guardado el
 * pago o la respuesta, y esto es el aviso.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { correoConfigurado, enviarCorreo } from '../correo/enviar';
import type { AvisoPush } from '../push/avisos';
import { enviarPush } from '../push/servidor';
import { correoAlInstante } from './correos';
import { enlaces } from './servidor';

export interface CorreoDelAviso {
  ceja: string;
  boton: string;
  cifra?: { etiqueta: string; valor: string };
}

async function porCorreo(db: SupabaseClient, userId: string, aviso: AvisoPush, c: CorreoDelAviso): Promise<boolean> {
  if (!correoConfigurado()) return false;
  // Sin fila, valen los de por defecto (encendidos); se crea para tener el enlace de baja.
  await db.from('notificaciones_correo').upsert({ user_id: userId }, { onConflict: 'user_id', ignoreDuplicates: true });
  const { data: pref } = await db.from('notificaciones_correo').select('avisos, token_baja').eq('user_id', userId).maybeSingle();
  if (!pref?.avisos) return false;
  const [{ data: usuario }, { data: ajustes }] = await Promise.all([
    db.auth.admin.getUserById(userId),
    db.from('company_settings').select('business_name, trade_name').eq('user_id', userId)
      .order('updated_at', { ascending: false }).limit(1).maybeSingle(),
  ]);
  const correo = usuario?.user?.email;
  if (!usuario?.user || !correo) return false;
  const meta = (usuario.user.user_metadata ?? {}) as { full_name?: string; name?: string };
  const u = enlaces(pref.token_baja as string);
  const m = correoAlInstante({ ...c, titulo: aviso.titulo, cuerpo: aviso.cuerpo, url: aviso.url }, {
    empresa: (ajustes?.trade_name as string) || (ajustes?.business_name as string) || 'tu empresa',
    nombre: meta.full_name || meta.name || null,
  }, u);
  await enviarCorreo({ para: correo, asunto: m.asunto, html: m.html, texto: m.texto, bajaUrl: u.baja, etiqueta: 'aviso-instante' });
  return true;
}

export async function avisarAlInstante(db: SupabaseClient, userId: string, aviso: AvisoPush, correo?: CorreoDelAviso): Promise<void> {
  await Promise.all([
    enviarPush(userId, aviso, db),
    correo
      ? porCorreo(db, userId, aviso, correo).catch(e => console.error('Aviso por correo no enviado:', e instanceof Error ? e.message : e))
      : null,
  ]);
}
