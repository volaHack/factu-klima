'use client';

/**
 * AJUSTES → NOTIFICACIONES → AVISOS EN EL MÓVIL (PUSH)
 *
 * Lo que llega como notificación del sistema, aunque la app esté cerrada:
 * un pago recibido, un pedido aprobado o rechazado por el cliente, una
 * factura que entra al buzón, una respuesta de soporte, un rechazo de
 * Hacienda y, por la mañana, lo urgente del día.
 *
 *   · Este aparato: activar / desactivar y mandar una prueba.
 *   · Tus aparatos: los que reciben los avisos de la cuenta, para quitar
 *     el móvil viejo o el ordenador de otra persona.
 *   · iPhone sin la app instalada: cómo instalarla (sin eso iOS no deja).
 */

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { BellOff, BellRing, Loader2, Monitor, Send, Smartphone, Trash2 } from 'lucide-react';
import { useToast } from '@/hooks/useToast';
import { createClient } from '@/lib/supabase/client';
import {
  activarAvisos, desactivarAvisos, estadoAvisos, probarAvisos, type EstadoAvisos,
} from '@/lib/push/cliente';

interface Aparato { id: string; endpoint: string; dispositivo: string | null; creada_en: string; ultima_vez: string | null }

const fecha = (iso: string | null) => iso
  ? new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })
  : null;

interface Lectura { estado: EstadoAvisos; propio: string | null; aparatos: Aparato[] }

/** El estado de este aparato y la lista de los de la cuenta. */
async function leerAparatos(): Promise<Lectura> {
  const estado = await estadoAvisos().catch(() => 'sin-soporte' as const);
  let propio: string | null = null;
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    propio = (await reg?.pushManager?.getSubscription())?.endpoint ?? null;
  } catch { /* sin push */ }
  const { data } = await createClient().from('push_suscripciones')
    .select('id, endpoint, dispositivo, creada_en, ultima_vez').order('creada_en', { ascending: false });
  return { estado, propio, aparatos: (data ?? []) as Aparato[] };
}

export default function AvisosEnElMovil() {
  const { success, error: avisarError } = useToast();
  const [estado, setEstado] = useState<EstadoAvisos | null>(null);
  const [miEndpoint, setMiEndpoint] = useState<string | null>(null);
  const [aparatos, setAparatos] = useState<Aparato[]>([]);
  const [ocupado, setOcupado] = useState<'activar' | 'desactivar' | 'probar' | string | null>(null);

  const aplicar = useCallback((d: Lectura) => {
    setEstado(d.estado);
    setMiEndpoint(d.propio);
    setAparatos(d.aparatos);
  }, []);
  const leer = useCallback(async () => aplicar(await leerAparatos()), [aplicar]);

  useEffect(() => {
    let vivo = true;
    void leerAparatos().then(d => { if (vivo) aplicar(d); });
    return () => { vivo = false; };
  }, [aplicar]);

  const activar = async () => {
    setOcupado('activar');
    try {
      await activarAvisos();
      success('Avisos activados en este aparato', 'Te mandamos uno de prueba ahora.');
      await probarAvisos().catch(() => null);
    } catch (e) {
      avisarError('No se han activado', e instanceof Error ? e.message : '');
    } finally {
      setOcupado(null);
      await leer();
    }
  };

  const desactivar = async () => {
    setOcupado('desactivar');
    try {
      await desactivarAvisos();
      success('Avisos desactivados en este aparato');
    } catch {
      avisarError('No se ha podido desactivar', 'Vuelve a intentarlo.');
    } finally {
      setOcupado(null);
      await leer();
    }
  };

  const probar = async () => {
    setOcupado('probar');
    try {
      const r = await probarAvisos();
      success('Aviso de prueba enviado', r.enviados === r.aparatos
        ? `Debería llegarte a ${r.aparatos === 1 ? 'tu aparato' : `tus ${r.aparatos} aparatos`} en unos segundos.`
        : `Ha llegado a ${r.enviados} de ${r.aparatos} aparatos.`);
    } catch (e) {
      avisarError('No se ha podido mandar', e instanceof Error ? e.message : '');
    } finally {
      setOcupado(null);
    }
  };

  const quitar = async (a: Aparato) => {
    if (a.endpoint === miEndpoint) { await desactivar(); return; }
    setOcupado(a.id);
    const { error } = await createClient().from('push_suscripciones').delete().eq('id', a.id);
    setOcupado(null);
    if (error) avisarError('No se ha podido quitar', 'Vuelve a intentarlo.');
    else { success('Aparato quitado', 'Ya no le llegarán los avisos.'); await leer(); }
  };

  const activo = estado === 'activo';
  const textoEstado: Record<EstadoAvisos, string> = {
    'activo': 'Este aparato recibe los avisos, aunque tengas la app cerrada.',
    'inactivo': 'Actívalos y te llegará cada pago, cada aprobación y lo urgente del día como una notificación del móvil.',
    'bloqueado': 'Los avisos están bloqueados para esta web. Para activarlos, abre los permisos del navegador (el candado junto a la dirección) y permite las notificaciones.',
    'instalar-ios': 'En iPhone y iPad los avisos sólo llegan con la app instalada: en Safari, Compartir → «Añadir a pantalla de inicio», y ábrela desde el icono.',
    'sin-soporte': 'Este navegador no puede recibir avisos. En el móvil, usa la app instalada (Chrome en Android, Safari en iPhone).',
  };

  return (
    <div className="avisos-movil">
      <div className="status-panel notif-fila" style={{ marginTop: 'var(--space-3)', alignItems: 'center' }}>
        <span className="status-panel-icon">{activo ? <BellRing size={19} /> : <BellOff size={19} />}</span>
        <div className="status-panel-body">
          <div className="status-panel-title">
            Avisos en este aparato{' '}
            {estado && <span className={`avisos-movil-estado${activo ? ' is-activo' : ''}`}>{activo ? 'Activados' : 'Desactivados'}</span>}
          </div>
          <p className="status-panel-text">{estado ? textoEstado[estado] : 'Comprobando este aparato…'}</p>
          <div className="avisos-movil-acciones">
            {estado === 'inactivo' && (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => void activar()} disabled={ocupado !== null}>
                {ocupado === 'activar' ? <Loader2 size={14} className="spin" /> : <BellRing size={14} />} Activar en este aparato
              </button>
            )}
            {estado === 'instalar-ios' && (
              <Link href="/instalar" className="btn btn-primary btn-sm"><Smartphone size={14} /> Cómo instalar la app</Link>
            )}
            {activo && (
              <>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => void probar()} disabled={ocupado !== null}>
                  {ocupado === 'probar' ? <Loader2 size={14} className="spin" /> : <Send size={14} />} Mandarme uno de prueba
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => void desactivar()} disabled={ocupado !== null}>
                  {ocupado === 'desactivar' ? <Loader2 size={14} className="spin" /> : <BellOff size={14} />} Desactivar aquí
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      <ul className="avisos-movil-lista" aria-label="Aparatos que reciben los avisos">
        {aparatos.map(a => {
          const esEste = a.endpoint === miEndpoint;
          const movil = /iPhone|iPad|Android/.test(a.dispositivo ?? '');
          return (
            <li key={a.id} className="avisos-movil-aparato">
              <span className="avisos-movil-aparato-icono">{movil ? <Smartphone size={16} /> : <Monitor size={16} />}</span>
              <span className="avisos-movil-aparato-texto">
                <strong>{a.dispositivo || 'Aparato'}{esEste ? ' · este' : ''}</strong>
                <span>
                  Desde el {fecha(a.creada_en)}
                  {a.ultima_vez ? ` · último aviso el ${fecha(a.ultima_vez)}` : ''}
                </span>
              </span>
              <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => void quitar(a)}
                disabled={ocupado !== null} aria-label={`Quitar ${a.dispositivo || 'aparato'}`} title="Dejar de mandarle avisos">
                {ocupado === a.id ? <Loader2 size={14} className="spin" /> : <Trash2 size={14} />}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
