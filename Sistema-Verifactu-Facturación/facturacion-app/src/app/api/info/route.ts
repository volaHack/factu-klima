/**
 * POST /api/info — «Mándame la información»
 *
 * Lo que envía el formulario de /info. Si todo está bien:
 *   1. guarda la solicitud con el texto exacto del consentimiento;
 *   2. le manda al momento el correo con la información (paso 0);
 *   3. avisa a quien vende, con sus datos y un botón para escribirle.
 *
 * Los seguimientos (pasos 1 y 2) los manda la tarea diaria /api/cron/ventas.
 *
 * Defensas, porque es un formulario público que hace salir correos de
 * nuestro dominio hacia la dirección que se escriba:
 *   - 5 solicitudes por hora y conexión;
 *   - el campo trampa «web» (sólo lo rellena un programa): se contesta
 *     como si todo fuera bien y no se manda nada;
 *   - la misma dirección no recibe otra vez la información en 7 días, y
 *     la respuesta es la misma exista o no: no sirve para averiguar
 *     quién ha pedido qué;
 *   - nombre y negocio no admiten enlaces ni HTML (ver validarSolicitud).
 */

import { NextResponse } from 'next/server';
import { checkRateLimit, clientIpFromRequest } from '@/lib/rateLimit';
import { correoConfigurado } from '@/lib/correo/enviar';
import { supabaseServicio } from '@/lib/supabase/servicio';
import { faltaLaTabla } from '@/lib/recordatorios/filas';
import { CONSENTIMIENTO, validarSolicitud } from '@/lib/ventas/solicitudes';
import { correoAviso, correoInformacion } from '@/lib/ventas/correos';
import { COLUMNAS, contextoDe, correoDeVentas, huellaIp, mandar, type FilaSolicitud } from '@/lib/ventas/servidor';

export const dynamic = 'force-dynamic';

const REPETIDA_DIAS = 7;
const NO_DISPONIBLE = 'Ahora mismo no podemos enviar la información. Inténtalo de nuevo en unos minutos.';

export async function POST(request: Request) {
  const ip = clientIpFromRequest(request);
  if (!(await checkRateLimit(`info:${ip}`, 5, 3600))) {
    return NextResponse.json({ error: 'Has enviado varias solicitudes seguidas. Inténtalo dentro de un rato.' }, { status: 429 });
  }

  let cuerpo: unknown;
  try {
    cuerpo = await request.json();
  } catch {
    return NextResponse.json({ error: 'No se ha podido leer el formulario.' }, { status: 400 });
  }

  const v = validarSolicitud(cuerpo);
  if (v.ok === 'robot') return NextResponse.json({ ok: true });
  if (!v.ok) return NextResponse.json({ error: v.error, campo: v.campo }, { status: 400 });
  const s = v.datos;

  if (!correoConfigurado()) return NextResponse.json({ error: NO_DISPONIBLE }, { status: 503 });
  const db = supabaseServicio();

  const desde = new Date(Date.now() - REPETIDA_DIAS * 86_400_000).toISOString();
  const previa = await db.from('solicitudes_info').select('id').eq('correo', s.correo).gte('creado_en', desde).limit(1);
  if (previa.error) {
    console.error('[info] no se pudo comprobar si ya la pidió:', previa.error.message);
    return NextResponse.json({ error: NO_DISPONIBLE }, { status: faltaLaTabla(previa.error) ? 503 : 500 });
  }
  if (previa.data.length) return NextResponse.json({ ok: true });

  const alta = await db.from('solicitudes_info').insert({
    nombre: s.nombre,
    negocio: s.negocio,
    correo: s.correo,
    telefono: s.telefono,
    tipo: s.tipo,
    factura_con: s.facturaCon,
    origen: s.origen,
    consentimiento: CONSENTIMIENTO,
    ip_hash: huellaIp(ip),
  }).select(COLUMNAS).single<FilaSolicitud>();
  if (alta.error || !alta.data) {
    console.error('[info] no se pudo guardar la solicitud:', alta.error?.message);
    return NextResponse.json({ error: NO_DISPONIBLE }, { status: 500 });
  }
  const fila = alta.data;

  try {
    await mandar(s.correo, correoInformacion(s, contextoDe(fila)), 'venta-informacion', true);
  } catch (e) {
    // Sin el correo, la solicitud no sirve: se borra para que pueda volver a pedirla.
    console.error('[info] no salió el correo de información:', e instanceof Error ? e.message : e);
    await db.from('solicitudes_info').delete().eq('id', fila.id);
    return NextResponse.json({ error: 'No hemos podido enviarte el correo. Revisa la dirección o inténtalo dentro de unos minutos.' }, { status: 502 });
  }
  await db.from('solicitudes_info').update({ ultimo_envio_en: new Date().toISOString() }).eq('id', fila.id);

  // El aviso a quien vende no puede tumbar la respuesta: si falla, queda en el registro.
  try {
    await mandar(correoDeVentas(), correoAviso(s, { pedidoEn: new Date(fila.creado_en) }), 'venta-aviso', false);
  } catch (e) {
    console.error('[info] no salió el aviso de la solicitud:', e instanceof Error ? e.message : e);
  }

  return NextResponse.json({ ok: true });
}
