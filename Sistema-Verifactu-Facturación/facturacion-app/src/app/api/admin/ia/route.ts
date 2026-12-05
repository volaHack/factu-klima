/**
 * GET /api/admin/ia — el coste real de la IA (sólo administración).
 * Lo que se gasta de verdad, el estado de la clave en OpenRouter y lo que
 * cuesta cada modelo. Ver `src/lib/ia/costeReal.ts`.
 */

import { NextResponse } from 'next/server';
import { adminParaApi } from '@/lib/admin/dal';
import { costeReal } from '@/lib/ia/costeReal';

export const dynamic = 'force-dynamic';

export async function GET() {
  const admin = await adminParaApi();
  if (!admin.ok) return admin.respuesta;
  try {
    return NextResponse.json(await costeReal(), { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('[admin/ia]', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'No se puede leer el gasto de IA ahora mismo.' }, { status: 503 });
  }
}
