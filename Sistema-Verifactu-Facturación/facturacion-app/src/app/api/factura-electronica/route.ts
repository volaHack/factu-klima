/**
 * POST /api/factura-electronica — entrega por el canal configurado.
 *
 *   { accion: 'enviar', id }     → una factura electrónica emitida
 *   { accion: 'comunicar', id }  → una comunicación de estado
 *   { accion: 'validar', id }    → la comprueba el validador de la AEAT
 *                                  (entorno de pruebas; no la registra)
 *
 * Todo se lee con la sesión del usuario (RLS): sólo lo suyo. El canal
 * «simulado» no manda nada fuera. El de la AEAT (SPFE) usa el certificado
 * de la empresa, el mismo de Veri*Factu, que se descifra aquí, en memoria,
 * sólo para este envío. El entorno lo fija `SPFE_ENTORNO` (de momento
 * sólo hay pruebas: sin direcciones de producción, nada sale a producción).
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { checkRateLimit } from '@/lib/rateLimit';
import { canalPara, estadoTrasEnvio, validarEnAeat, type ContextoSpfe, type SinContexto } from '@/lib/facturaElectronica/canal';
import type { EntornoSpfe } from '@/lib/facturaElectronica/spfe';
import { cargarCredencial } from '@/lib/verifactu/credencial';
import { peticionConCertificado } from '@/lib/verifactu/clienteAeat';
import { supabaseServicio } from '@/lib/supabase/servicio';
import { leerConfigFe } from '@/lib/facturaElectronica/ambito';
import type { TipoComunicacion } from '@/lib/facturaElectronica/estados';

export const dynamic = 'force-dynamic';

const ID = /^[0-9a-f-]{36}$/i;

/** El contexto del canal de la AEAT: el certificado de la empresa, o por qué no se puede usar. */
async function contextoSpfe(userId: string, nifEmpresa: string | null | undefined): Promise<ContextoSpfe | SinContexto> {
  if (!nifEmpresa) return { motivo: 'Falta el NIF de tu empresa en Ajustes.' };
  const carga = await cargarCredencial(supabaseServicio(), userId, nifEmpresa);
  if (!carga.ok) return { motivo: carga.error };
  const entorno: EntornoSpfe = process.env.SPFE_ENTORNO === 'produccion' ? 'produccion' : 'pruebas';
  return {
    entorno,
    tipoCertificado: process.env.SPFE_CERTIFICADO === 'sello' ? 'sello' : 'personal',
    remitente: carga.nifTitular,
    enviar: (url, m) => peticionConCertificado(url, m.cuerpo, carga.credencial, { 'Content-Type': m.contentType }),
  };
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  if (!(await checkRateLimit(`fe:${user.id}`, 120, 60))) {
    return NextResponse.json({ error: 'Demasiadas peticiones seguidas. Espera un minuto.' }, { status: 429 });
  }

  let cuerpo: { accion?: string; id?: string };
  try { cuerpo = await request.json(); } catch { return NextResponse.json({ error: 'Petición no válida' }, { status: 400 }); }
  if (!cuerpo.id || !ID.test(cuerpo.id)) return NextResponse.json({ error: 'Falta el identificador' }, { status: 400 });

  const { data: ajustes } = await supabase.from('company_settings').select('factura_electronica, nif')
    .eq('user_id', user.id).order('updated_at', { ascending: false }).limit(1).maybeSingle();

  // La validación previa de la AEAT: sólo existe en su entorno de pruebas,
  // no registra nada y no cambia el estado de la factura. Sirve para ver,
  // con el certificado de verdad, si la AEAT la admitiría.
  if (cuerpo.accion === 'validar') {
    if (!(await checkRateLimit(`fe-validar:${user.id}`, 20, 3600))) {
      return NextResponse.json({ error: 'Has hecho muchas comprobaciones en la última hora. Espera un rato.' }, { status: 429 });
    }
    const { data: fe } = await supabase.from('fe_facturas').select('id, sentido, contenido')
      .eq('id', cuerpo.id).eq('user_id', user.id).maybeSingle();
    if (!fe) return NextResponse.json({ error: 'No se encuentra la factura electrónica.' }, { status: 404 });
    if (fe.sentido !== 'emitida') return NextResponse.json({ error: 'Sólo se comprueban las facturas emitidas.' }, { status: 400 });
    const ctx = await contextoSpfe(user.id, ajustes?.nif);
    if ('motivo' in ctx) return NextResponse.json({ ok: false, mensaje: ctx.motivo });
    const r = await validarEnAeat({ ...ctx, entorno: 'pruebas' }, fe.contenido);
    return NextResponse.json({ ok: r.ok, pendiente: !!r.pendiente, mensaje: r.mensaje });
  }
  const config = leerConfigFe(ajustes?.factura_electronica);
  const canal = canalPara(config.canal, config.canal === 'spfe' ? await contextoSpfe(user.id, ajustes?.nif) : undefined);

  if (cuerpo.accion === 'enviar') {
    const { data: fe } = await supabase.from('fe_facturas')
      .select('id, sentido, estado, contenido, huella, numero, nif_emisor, total')
      .eq('id', cuerpo.id).eq('user_id', user.id).maybeSingle();
    if (!fe) return NextResponse.json({ error: 'No se encuentra la factura electrónica.' }, { status: 404 });
    if (fe.sentido !== 'emitida') return NextResponse.json({ error: 'Sólo se envían las facturas emitidas.' }, { status: 400 });
    if (fe.estado !== 'generada' && fe.estado !== 'error') {
      return NextResponse.json({ error: 'Esta factura electrónica ya ha salido.' }, { status: 409 });
    }
    const r = await canal.enviarFactura({
      id: fe.id, contenido: fe.contenido, huella: fe.huella, numero: fe.numero, nifEmisor: fe.nif_emisor, total: Number(fe.total),
    });
    const estado = estadoTrasEnvio(r);
    const { error } = await supabase.from('fe_facturas').update({
      estado, canal: canal.nombre, codigo: r.codigo ?? null, estado_fecha: new Date().toISOString().slice(0, 10),
      respuesta: { ...r.respuesta, mensaje: r.mensaje }, motivo: r.ok || r.pendiente ? null : r.mensaje,
    }).eq('id', fe.id);
    if (error) return NextResponse.json({ error: 'No se ha podido guardar el resultado.' }, { status: 500 });
    return NextResponse.json({ ok: r.ok, pendiente: !!r.pendiente, estado, codigo: r.codigo ?? null, mensaje: r.mensaje, canal: canal.nombre });
  }

  if (cuerpo.accion === 'comunicar') {
    const { data: c } = await supabase.from('fe_comunicaciones')
      .select('id, tipo, fecha_hecho, importe, motivo, estado, fe_factura_id, fe_facturas(numero, fecha, vencimiento, nif_emisor, nombre_emisor, codigo)')
      .eq('id', cuerpo.id).eq('user_id', user.id).maybeSingle();
    if (!c) return NextResponse.json({ error: 'No se encuentra la comunicación.' }, { status: 404 });
    if (c.estado === 'enviada') return NextResponse.json({ error: 'Esta comunicación ya ha salido.' }, { status: 409 });
    const factura = (Array.isArray(c.fe_facturas) ? c.fe_facturas[0] : c.fe_facturas) as {
      numero: string; fecha: string; vencimiento: string | null; nif_emisor: string; nombre_emisor: string | null; codigo: string | null;
    } | null;
    if (!factura) return NextResponse.json({ error: 'No se encuentra la factura de la comunicación.' }, { status: 404 });
    const r = await canal.comunicar({
      id: c.id, tipo: c.tipo as TipoComunicacion, fechaHecho: c.fecha_hecho, importe: c.importe, motivo: c.motivo,
      factura: {
        numero: factura.numero, nifEmisor: factura.nif_emisor, codigo: factura.codigo,
        fecha: factura.fecha, nombreEmisor: factura.nombre_emisor, vencimiento: factura.vencimiento,
      },
    });
    const estado = r.ok ? 'enviada' : r.pendiente ? 'pendiente' : 'error';
    const { error } = await supabase.from('fe_comunicaciones').update({
      estado, canal: canal.nombre, enviada_en: r.ok ? new Date().toISOString() : null, respuesta: { ...r.respuesta, mensaje: r.mensaje, codigo: r.codigo },
    }).eq('id', c.id);
    if (error) return NextResponse.json({ error: 'No se ha podido guardar el resultado.' }, { status: 500 });
    return NextResponse.json({ ok: r.ok, pendiente: !!r.pendiente, estado, mensaje: r.mensaje, canal: canal.nombre });
  }

  return NextResponse.json({ error: 'Acción desconocida' }, { status: 400 });
}
