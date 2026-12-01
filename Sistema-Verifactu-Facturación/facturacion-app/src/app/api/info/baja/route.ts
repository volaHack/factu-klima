/**
 * /api/info/baja?t=… — dejar de recibir los correos de /info, sin cuenta.
 *
 *   GET   una página con el botón. Los programas que revisan los enlaces
 *         de los correos los abren solos: si con abrirlo bastase, darían
 *         de baja a la gente sin querer.
 *   POST  da de baja de verdad. Es también lo que hacen Gmail y Outlook
 *         con su botón «Cancelar suscripción» (List-Unsubscribe-Post).
 *
 * Igual que /api/correos/baja, para las solicitudes de la migración 082.
 */

import { supabaseServicio } from '@/lib/supabase/servicio';
import { escaparHtml, COLOR } from '@/lib/correo/plantilla';

export const dynamic = 'force-dynamic';

const RE_TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function pagina(titulo: string, cuerpo: string, estado = 200) {
  return new Response(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escaparHtml(titulo)} · KlimaFacturas</title></head>
<body style="margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;background:#f6f1f3;color:#1f1f24;">
<main style="max-width:460px;margin:12vh auto;padding:32px 28px;background:#fff;border:1px solid #eadfe3;border-radius:16px;">
<p style="margin:0 0 14px;font-weight:800;color:${COLOR};">KlimaFacturas</p>
<h1 style="margin:0 0 12px;font-size:22px;">${escaparHtml(titulo)}</h1>${cuerpo}</main></body></html>`,
  { status: estado, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
}

export async function GET(request: Request) {
  const t = new URL(request.url).searchParams.get('t') ?? '';
  if (!RE_TOKEN.test(t)) return pagina('Enlace no válido', '<p>Este enlace no es correcto. Si quieres que no te escribamos más, responde a cualquiera de nuestros correos y lo hacemos a mano.</p>', 400);
  return pagina('¿Dejar de recibir estos correos?', `
<p style="line-height:1.5;">No te volveremos a escribir sobre la información que pediste.</p>
<form method="post" action="/api/info/baja?t=${encodeURIComponent(t)}">
<button type="submit" style="margin-top:8px;padding:12px 20px;border:0;border-radius:10px;background:${COLOR};color:#fff;font-size:15px;font-weight:700;cursor:pointer;">Dejar de recibirlos</button>
</form>`);
}

export async function POST(request: Request) {
  const t = new URL(request.url).searchParams.get('t') ?? '';
  if (!RE_TOKEN.test(t)) return pagina('Enlace no válido', '<p>Este enlace no es correcto.</p>', 400);
  await supabaseServicio().from('solicitudes_info')
    .update({ baja_en: new Date().toISOString() })
    .eq('token_baja', t)
    .is('baja_en', null);
  // Siempre lo mismo, exista o no el enlace: no da pistas a quien pruebe.
  return pagina('Hecho', '<p style="line-height:1.5;">No te volveremos a escribir. Si algún día quieres la información, puedes pedirla de nuevo en klimafacturas.com/info.</p>');
}
