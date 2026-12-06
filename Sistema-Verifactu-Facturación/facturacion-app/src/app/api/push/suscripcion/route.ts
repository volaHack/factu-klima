/**
 * POST   /api/push/suscripcion { endpoint, keys: { p256dh, auth } } — apunta
 *        este aparato a los avisos de la empresa con la sesión abierta.
 * DELETE /api/push/suscripcion { endpoint } — lo borra (al desactivar los
 *        avisos en el aparato o al cerrar sesión).
 *
 * El alta la hace el servidor y no el navegador directamente contra la base
 * de datos: así el aparato queda siempre de la cuenta con la que se ha
 * entrado (si alguien cambia de cuenta en el mismo móvil, los avisos pasan a
 * la nueva y la anterior deja de recibirlos) y sólo se aceptan direcciones
 * de los servicios de push de los navegadores.
 */

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { supabaseServicio } from '@/lib/supabase/servicio';
import { checkRateLimit } from '@/lib/rateLimit';
import { endpointValido, nombreDeAparato } from '@/lib/push/avisos';

export const dynamic = 'force-dynamic';

const clave = (v: unknown, min: number, max: number) =>
  typeof v === 'string' && v.length >= min && v.length <= max && /^[A-Za-z0-9_\-=]+$/.test(v) ? v : null;

export async function POST(request: Request) {
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  if (!(await checkRateLimit(`push-alta:${user.id}`, 20, 3600))) {
    return NextResponse.json({ error: 'Demasiados intentos. Espera un rato.' }, { status: 429 });
  }
  const cuerpo = await request.json().catch(() => ({}));
  const endpoint = cuerpo?.endpoint;
  const p256dh = clave(cuerpo?.keys?.p256dh, 40, 200);
  const auth = clave(cuerpo?.keys?.auth, 10, 100);
  if (!endpointValido(endpoint) || !p256dh || !auth) {
    return NextResponse.json({ error: 'Este navegador no ha dado una dirección de avisos válida.' }, { status: 400 });
  }
  const db = supabaseServicio();
  const { error } = await db.from('push_suscripciones').upsert({
    endpoint, p256dh, auth, user_id: user.id,
    dispositivo: nombreDeAparato(request.headers.get('user-agent')).slice(0, 120),
    fallos: 0,
  }, { onConflict: 'endpoint' });
  if (error) return NextResponse.json({ error: 'No se ha podido guardar. Prueba otra vez.' }, { status: 500 });
  // Activar los avisos en un aparato es decir que sí a los avisos push.
  await db.from('notificaciones_correo').upsert({ user_id: user.id, push: true }, { onConflict: 'user_id' });
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  const { endpoint } = await request.json().catch(() => ({}));
  if (typeof endpoint !== 'string') return NextResponse.json({ error: 'Falta el aparato.' }, { status: 400 });
  await supabaseServicio().from('push_suscripciones').delete().eq('endpoint', endpoint).eq('user_id', user.id);
  return NextResponse.json({ ok: true });
}
