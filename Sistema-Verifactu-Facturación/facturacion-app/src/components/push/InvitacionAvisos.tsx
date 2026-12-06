'use client';

/**
 * «¿TE AVISAMOS EN EL MÓVIL?» — UNA INVITACIÓN, NO UN MURO
 *
 * En el panel, a los pocos segundos de entrar, una tarjeta pequeña ofrece
 * activar los avisos en el aparato. Sólo si este navegador puede recibirlos
 * y aún no se le ha preguntado (el permiso del sistema se pide al pulsar,
 * nunca al cargar). En un iPhone sin la app instalada explica que hay que
 * instalarla. «Ahora no» la esconde tres semanas.
 *
 * Además, al entrar en la app con el permiso ya dado, el aparato se vuelve
 * a apuntar solo (`asegurarAvisos`): así los avisos no se pierden aunque el
 * navegador cambie su dirección o se haya cambiado de cuenta.
 */

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { BellRing, Loader2, Smartphone, X } from 'lucide-react';
import { useToast } from '@/hooks/useToast';
import { activarAvisos, asegurarAvisos, estadoAvisos, probarAvisos } from '@/lib/push/cliente';

const CLAVE = 'klima-invitacion-avisos';
const ESPERA_MS = 21 * 86_400_000;

function tocaInvitar(): boolean {
  try {
    if (localStorage.getItem('klima-avisos-apagados')) return false;
    const antes = Number(localStorage.getItem(CLAVE) || 0);
    return !antes || Date.now() - antes > ESPERA_MS;
  } catch { return false; }
}

export default function InvitacionAvisos() {
  const pathname = usePathname();
  const { success, error: avisarError } = useToast();
  const [tipo, setTipo] = useState<'activar' | 'instalar' | null>(null);
  const [activando, setActivando] = useState(false);

  // Una vez por carga de la app: volver a apuntar el aparato si ya dio permiso.
  useEffect(() => {
    const t = setTimeout(() => { void asegurarAvisos().catch(() => {}); }, 4000);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (pathname !== '/dashboard') return;
    let vivo = true;
    const t = setTimeout(() => {
      if (!tocaInvitar()) return;
      void estadoAvisos().then(e => {
        if (!vivo) return;
        if (e === 'instalar-ios') setTipo('instalar');
        else if (e === 'inactivo' && typeof Notification !== 'undefined' && Notification.permission === 'default') setTipo('activar');
      }).catch(() => {});
    }, 6000);
    return () => { vivo = false; clearTimeout(t); };
  }, [pathname]);

  const cerrar = () => {
    try { localStorage.setItem(CLAVE, String(Date.now())); } catch { /* da igual */ }
    setTipo(null);
  };

  const activar = async () => {
    setActivando(true);
    try {
      await activarAvisos();
      setTipo(null);
      success('Avisos activados', 'Te mandamos uno de prueba ahora mismo.');
      await probarAvisos().catch(() => null);
    } catch (e) {
      avisarError('No se han activado', e instanceof Error ? e.message : '');
      cerrar();
    } finally {
      setActivando(false);
    }
  };

  if (!tipo || pathname !== '/dashboard') return null;

  return (
    <aside className="invitacion-avisos" role="dialog" aria-labelledby="invitacion-avisos-titulo">
      <span className="invitacion-avisos-icono" aria-hidden="true">
        {tipo === 'activar' ? <BellRing size={18} /> : <Smartphone size={18} />}
      </span>
      <div className="invitacion-avisos-texto">
        <strong id="invitacion-avisos-titulo">
          {tipo === 'activar' ? '¿Te avisamos en el móvil?' : 'Recibe los avisos en tu iPhone'}
        </strong>
        <p>
          {tipo === 'activar'
            ? 'Cuando te paguen una factura, cuando un cliente apruebe un pedido y lo urgente de cada mañana. Aunque tengas la app cerrada.'
            : 'Instala la app en la pantalla de inicio (Compartir → «Añadir a pantalla de inicio») y podrás activar los avisos.'}
        </p>
        <div className="invitacion-avisos-acciones">
          {tipo === 'activar' ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void activar()} disabled={activando}>
              {activando ? <Loader2 size={14} className="spin" /> : <BellRing size={14} />} Activar avisos
            </button>
          ) : (
            <Link href="/instalar" className="btn btn-primary btn-sm" onClick={cerrar}>Cómo instalarla</Link>
          )}
          <button type="button" className="btn btn-ghost btn-sm" onClick={cerrar}>Ahora no</button>
        </div>
      </div>
      <button type="button" className="invitacion-avisos-cerrar" onClick={cerrar} aria-label="Cerrar">
        <X size={15} />
      </button>
    </aside>
  );
}
