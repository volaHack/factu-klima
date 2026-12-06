/**
 * POST /api/push/prueba — manda un aviso de prueba a todos los aparatos de
 * la empresa (botón «Probar» de Ajustes). Como mucho 6 por hora.
 */

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { checkRateLimit } from '@/lib/rateLimit';
import { avisoPrueba } from '@/lib/push/avisos';
import { enviarPush } from '@/lib/push/servidor';

export const dynamic = 'force-dynamic';

export async function POST() {
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  if (!(await checkRateLimit(`push-prueba:${user.id}`, 6, 3600))) {
    return NextResponse.json({ error: 'Ya has mandado varias pruebas en la última hora.' }, { status: 429 });
  }
  const r = await enviarPush(user.id, avisoPrueba());
  if (!r.aparatos) return NextResponse.json({ error: 'No hay ningún aparato con los avisos activados.' }, { status: 404 });
  return NextResponse.json({ ok: true, ...r });
}
