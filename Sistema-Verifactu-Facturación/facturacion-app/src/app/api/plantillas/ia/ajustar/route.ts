/**
 * POST /api/plantillas/ia/ajustar — la IA mira el original y lo generado lado
 * a lado y propone ajustes (negrita, alineación, tamaño, desplazamiento).
 *
 * Entrada: { imagen, puntuacion, zonas, candidatos }
 * Salida:  { ajustes } — ya filtrados (lib/plantillas/iaAjuste.ts). El
 *          navegador los prueba uno a uno MIDIENDO y sólo se queda con los
 *          que suben la nota: aquí no se aplica nada.
 *
 * La imagen no se guarda en ningún sitio. Todo lo que gasta se apunta al
 * usuario y tiene tope (lib/ia/presupuesto.ts, función `plantilla_ajuste`).
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { checkRateLimit } from '@/lib/rateLimit';
import { configuracionIA, FalloIA, respuestaDeFallo } from '@/lib/ia/cliente';
import { ajustarConIA, EntradaInvalida, SinVision, validarEntradaAjustar } from '@/lib/plantillas/iaAjustar';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  if (!configuracionIA()) {
    return NextResponse.json({ error: 'El ajuste con IA no está configurado en este servidor.' }, { status: 501 });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Tu sesión ha caducado. Vuelve a entrar.' }, { status: 401 });

  if (!(await checkRateLimit(`plantilla-ajuste:${user.id}`, 30, 3600))) {
    return NextResponse.json({ error: 'Muchas consultas seguidas. Espera un poco.' }, { status: 429 });
  }

  let entrada;
  try {
    entrada = validarEntradaAjustar(await request.json());
  } catch (err) {
    const mensaje = err instanceof EntradaInvalida ? err.message : 'Petición mal formada.';
    return NextResponse.json({ error: mensaje }, { status: 400 });
  }

  try {
    return NextResponse.json(await ajustarConIA(user.id, entrada), { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    if (err instanceof SinVision) return NextResponse.json({ error: err.message }, { status: 501 });
    if (!(err instanceof FalloIA)) throw err;
    console.error('[plantillas/ia/ajustar]', err.motivo, err.detalle ?? '');
    const { estado, error } = respuestaDeFallo(err, 'Puedes ajustar los campos a mano.');
    return NextResponse.json({ error }, { status: estado });
  }
}
