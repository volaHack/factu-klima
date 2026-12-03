/**
 * GET /api/ia/uso — cuánto lleva gastado de IA el usuario y cuánto le queda.
 *
 * Es el medidor que se enseña junto a las funciones de IA: porcentajes y
 * cuándo se renueva el cupo. Nunca euros ni el coste del modelo.
 */

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { medidorDe } from '@/lib/ia/presupuesto';

export const dynamic = 'force-dynamic';

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Tu sesión ha caducado. Vuelve a entrar.' }, { status: 401 });

  try {
    return NextResponse.json(await medidorDe(user.id), { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('[ia/uso]', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'No se puede consultar tu cupo de IA ahora mismo.' }, { status: 503 });
  }
}
