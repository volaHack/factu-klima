/**
 * GET /api/ia/uso — cuánto lleva gastado de IA el usuario y cuánto le queda.
 *
 * Es lo que enseñan «Límites de uso» en la Asistencia y el medidor de las
 * plantillas: porcentajes, cuándo se renueva cada cupo, cuántas veces ha
 * usado cada función y cuántas preguntas le quedan, más o menos. Nunca
 * dinero ni lo que cuesta el modelo (`medidorPublico`).
 */

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { configuracionIA, costeTipicoPregunta } from '@/lib/ia/cliente';
import { medidorDe, medidorPublico } from '@/lib/ia/presupuesto';

export const dynamic = 'force-dynamic';

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Tu sesión ha caducado. Vuelve a entrar.' }, { status: 401 });

  try {
    const [medidor, tipico] = await Promise.all([medidorDe(user.id), costeTipicoPregunta().catch(() => null)]);
    // `disponible`: si el servidor tiene un modelo configurado. Sin él no se
    // ofrecen los botones de IA, que sólo darían un error.
    return NextResponse.json(
      { ...medidorPublico(medidor, tipico), disponible: configuracionIA() !== null },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    console.error('[ia/uso]', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'No se puede consultar tu cupo de IA ahora mismo.' }, { status: 503 });
  }
}
