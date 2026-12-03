/**
 * POST /api/plantillas/ia/entender — la IA dice qué dato es cada recuadro
 * sin asignar de una plantilla recién subida.
 *
 * Entrada: { imagen?: "data:image/jpeg;base64,…", candidatos: [...], usadas: [...] }
 * Salida:  { aplicables, sugerencias, descartadas, conImagen } — ya filtrado
 *          (ver lib/plantillas/iaPropuestas.ts). El navegador no decide nada.
 *
 * La página no se guarda en ningún sitio: va al modelo y se olvida. Todo lo
 * que gasta se apunta al usuario y tiene tope (lib/ia/presupuesto.ts).
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { checkRateLimit } from '@/lib/rateLimit';
import { configuracionIA, FalloIA, respuestaDeFallo } from '@/lib/ia/cliente';
import { EntradaInvalida, entenderConIA, validarEntrada } from '@/lib/plantillas/iaEntender';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  if (!configuracionIA()) {
    return NextResponse.json({ error: 'El reconocimiento con IA no está configurado en este servidor.' }, { status: 501 });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Tu sesión ha caducado. Vuelve a entrar.' }, { status: 401 });

  // Además del presupuesto de tokens: un freno barato antes de gastar nada.
  if (!(await checkRateLimit(`plantilla-ia:${user.id}`, 30, 3600))) {
    return NextResponse.json({ error: 'Muchas consultas seguidas. Espera un poco.' }, { status: 429 });
  }

  let entrada;
  try {
    entrada = validarEntrada(await request.json());
  } catch (err) {
    const mensaje = err instanceof EntradaInvalida ? err.message : 'Petición mal formada.';
    return NextResponse.json({ error: mensaje }, { status: 400 });
  }

  try {
    return NextResponse.json(await entenderConIA(user.id, entrada), { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    if (!(err instanceof FalloIA)) throw err;
    console.error('[plantillas/ia/entender]', err.motivo, err.detalle ?? '');
    const { estado, error } = respuestaDeFallo(err, 'Puedes asignar los recuadros a mano.');
    return NextResponse.json({ error }, { status: estado });
  }
}
