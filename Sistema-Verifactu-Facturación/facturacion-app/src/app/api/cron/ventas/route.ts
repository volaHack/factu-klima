/**
 * Tarea diaria de ventas: los seguimientos de /info.
 *
 * La lanza el crontab del VPS (deploy/cron.sh ventas) con
 * `Authorization: Bearer $CRON_SECRET`. Recorre las solicitudes que siguen
 * en la secuencia y a cada una le manda el correo que le toque
 * (pasoQueToca: a los 2 días y a los 6). Antes de escribir mira si esa
 * dirección ya tiene cuenta: si la tiene, no se le manda nada más.
 *
 * También borra las solicitudes de hace más de un año: es el plazo que
 * dice la política de privacidad.
 */

import { NextResponse } from 'next/server';
import { cronAutorizado } from '@/lib/seguridad/secretos';
import { correoConfigurado } from '@/lib/correo/enviar';
import { supabaseServicio } from '@/lib/supabase/servicio';
import { faltaLaTabla } from '@/lib/recordatorios/filas';
import { pasoQueToca } from '@/lib/ventas/solicitudes';
import { correoDelPaso } from '@/lib/ventas/correos';
import { COLUMNAS, contextoDe, mandar, solicitudDeFila, type FilaSolicitud } from '@/lib/ventas/servidor';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const POR_TANDA = 200;
const CONSERVAR_DIAS = 365;

export async function GET(request: Request) {
  if (!cronAutorizado(request)) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  }
  if (!correoConfigurado()) return NextResponse.json({ ok: true, omitido: 'correo sin configurar' });

  const db = supabaseServicio();
  const ahora = new Date();

  const { data, error } = await db.from('solicitudes_info').select(COLUMNAS)
    .is('baja_en', null).is('cuenta_en', null).lt('paso', 2).not('ultimo_envio_en', 'is', null)
    .order('ultimo_envio_en', { ascending: true }).limit(POR_TANDA)
    .returns<FilaSolicitud[]>();
  if (error) {
    if (faltaLaTabla(error)) return NextResponse.json({ ok: true, omitido: 'falta la migración 082' });
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  const resumen = { revisadas: data.length, enviados: 0, conCuenta: 0, fallidos: 0, borradas: 0 };

  for (const fila of data) {
    const paso = pasoQueToca(fila, ahora);
    if (!paso) continue;

    const cuenta = await db.rpc('correo_tiene_cuenta', { p_correo: fila.correo });
    if (cuenta.data === true) {
      await db.from('solicitudes_info').update({ cuenta_en: ahora.toISOString() }).eq('id', fila.id);
      resumen.conCuenta++;
      continue;
    }

    try {
      await mandar(fila.correo, correoDelPaso(paso, solicitudDeFila(fila), contextoDe(fila, ahora)), `venta-seguimiento-${paso}`, true);
      await db.from('solicitudes_info').update({ paso, ultimo_envio_en: new Date().toISOString() }).eq('id', fila.id);
      resumen.enviados++;
    } catch (e) {
      console.error('[cron ventas] no salió el seguimiento:', e instanceof Error ? e.message : e);
      resumen.fallidos++;
    }
  }

  const limite = new Date(ahora.getTime() - CONSERVAR_DIAS * 86_400_000).toISOString();
  const borrado = await db.from('solicitudes_info').delete({ count: 'exact' }).lt('creado_en', limite);
  resumen.borradas = borrado.count ?? 0;

  return NextResponse.json({ ok: true, ...resumen });
}
