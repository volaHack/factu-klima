/**
 * GET /api/cron/correos — cada mañana: los avisos importantes y, a primeros
 * de mes, el resumen del mes anterior, a las empresas que lo tienen
 * encendido en Ajustes → Notificaciones por correo. Y el aviso del día al
 * móvil (push) a las que lo han activado en algún aparato, aunque el
 * servidor no tenga el correo configurado.
 */

import { NextResponse } from 'next/server';
import { supabaseServicio } from '@/lib/supabase/servicio';
import { cronAutorizado } from '@/lib/seguridad/secretos';
import { correoConfigurado } from '@/lib/correo/enviar';
import { procesarNotificaciones } from '@/lib/notificaciones/servidor';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(request: Request) {
  if (!cronAutorizado(request)) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  const correo = correoConfigurado();
  const resultado = await procesarNotificaciones(supabaseServicio(), new Date(), { correo });
  return NextResponse.json({ ok: true, ...resultado, ...(correo ? {} : { correo: 'sin RESEND_API_KEY: sólo avisos push' }) });
}
