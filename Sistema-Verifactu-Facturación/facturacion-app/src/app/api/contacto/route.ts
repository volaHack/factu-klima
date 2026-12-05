/**
 * GET /api/contacto — el WhatsApp de ventas para el botón de la web pública.
 *
 * Público a propósito: es el número que se enseña en la web. Devuelve sólo
 * eso (`{ whatsapp: "34600000000" }` o `{ whatsapp: null }`), nada más de
 * `plataforma_config`. Cinco minutos de caché en el navegador y en el CDN:
 * se pide en cada página pública.
 */

import { NextResponse } from 'next/server';
import { whatsappDeVentas } from '@/lib/plataforma/contacto';

export const dynamic = 'force-dynamic';

export async function GET() {
  const whatsapp = await whatsappDeVentas();
  return NextResponse.json(
    { whatsapp },
    { headers: { 'Cache-Control': 'public, max-age=300, s-maxage=300, stale-while-revalidate=600' } },
  );
}
