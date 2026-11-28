/**
 * POST /api/gestoria/avisar { accesoId } — manda a la gestoría el correo de
 * que la han invitado (lib/correo/gestoria).
 *
 * Sólo la empresa que invitó, sólo mientras la invitación está pendiente,
 * y con límite: 10 correos por hora por cuenta y 3 al día por invitación.
 * La invitación se lee con la sesión de quien llama, así que la base de
 * datos (RLS de accesos_gestoria) ya impide avisar de una que no es suya.
 */

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { checkRateLimit } from '@/lib/rateLimit';
import { correoConfigurado, enviarCorreo } from '@/lib/correo/enviar';
import { correoInvitacionGestoria } from '@/lib/correo/gestoria';
import { enlaceDeGestoria } from '@/lib/gestoriaEnlace';
import { urlDelSitio } from '@/lib/sitio';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

  const { accesoId } = await request.json().catch(() => ({})) as { accesoId?: unknown };
  if (typeof accesoId !== 'string' || !UUID.test(accesoId)) {
    return NextResponse.json({ error: 'Falta la invitación.' }, { status: 400 });
  }
  if (!correoConfigurado()) {
    return NextResponse.json({ error: 'El envío de correos todavía no está configurado. Mándale el enlace por WhatsApp.' }, { status: 503 });
  }

  const { data: acceso, error } = await db
    .from('accesos_gestoria')
    .select('id, gestoria_email, estado')
    .eq('id', accesoId)
    .eq('propietario_user_id', user.id)
    .maybeSingle();
  if (error) return NextResponse.json({ error: 'No se ha podido leer la invitación.' }, { status: 500 });
  if (!acceso) return NextResponse.json({ error: 'Esa invitación no es tuya o ya no existe.' }, { status: 404 });
  if (acceso.estado !== 'invitado') {
    return NextResponse.json({ error: 'Esa invitación ya no está pendiente: tu gestoría ya la ha aceptado o se ha retirado.' }, { status: 409 });
  }

  if (!(await checkRateLimit(`gestoria-avisar:${user.id}`, 10, 3600))) {
    return NextResponse.json({ error: 'Has mandado varios avisos en la última hora. Espera un rato.' }, { status: 429 });
  }
  if (!(await checkRateLimit(`gestoria-avisar-invitacion:${acceso.id}`, 3, 86_400))) {
    return NextResponse.json({ error: 'Ya le has avisado varias veces hoy. Si no le llega, mándale el enlace por WhatsApp.' }, { status: 429 });
  }

  const { data: ajustes } = await db
    .from('company_settings')
    .select('business_name, trade_name, nif')
    .eq('user_id', user.id)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  const a = ajustes as { business_name?: string | null; trade_name?: string | null; nif?: string | null } | null;
  const empresa = a?.trade_name?.trim() || a?.business_name?.trim() || 'Una empresa';

  const c = correoInvitacionGestoria({
    empresa,
    nif: a?.nif,
    correo: acceso.gestoria_email,
    enlace: enlaceDeGestoria(urlDelSitio()),
  });
  try {
    await enviarCorreo({ para: acceso.gestoria_email, asunto: c.asunto, html: c.html, texto: c.texto, etiqueta: 'invitacion-gestoria' });
  } catch (e) {
    console.error('[gestoria/avisar]', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'No se ha podido mandar el correo. Inténtalo en un momento o mándale el enlace por WhatsApp.' }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
