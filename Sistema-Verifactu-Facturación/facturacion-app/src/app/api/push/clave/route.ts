/**
 * GET /api/push/clave — la clave pública con la que el navegador se apunta a
 * los avisos de esta app (la primera vez se crea; ver lib/push/servidor.ts).
 */

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { clavesVapid } from '@/lib/push/servidor';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  try {
    const { publica } = await clavesVapid();
    return NextResponse.json({ clave: publica }, { headers: { 'Cache-Control': 'private, max-age=3600' } });
  } catch {
    return NextResponse.json({ error: 'Los avisos no están disponibles ahora mismo. Prueba en un rato.' }, { status: 503 });
  }
}
