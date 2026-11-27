'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, Loader2, Building2, ArrowRight, MailOpen, X, Copy, MessageCircle, UserPlus } from 'lucide-react';

import {
  aceptarInvitacion, empresasQueLlevo, invitacionesPendientes, miCorreo, renunciarAcceso,
  type EmpresaGestionada, type Invitacion,
} from '@/lib/gestoria';
import { enlaceWhatsAppSinNumero, mensajeParaLosClientes } from '@/lib/gestoriaLibros';
import PageSkeleton from '@/components/ui/PageSkeleton';
import { useToast } from '@/hooks/useToast';
import { formatDate } from '@/lib/utils';

/**
 * EL PANEL DE LA GESTORÍA
 *
 * Aquí no se factura: se mira. Una gestoría entra con su propia cuenta,
 * ve quién la ha invitado (con el nombre y el NIF de la empresa), acepta
 * o rechaza, y abre los libros de cada empresa en solo lectura. Lo que
 * puede leer lo decide la base de datos (migraciones 045 y 081), no esta
 * pantalla.
 *
 * Abajo, el mensaje para pedir a sus clientes que la inviten: es como la
 * gestoría trae a sus empresas sin pedirles contraseñas.
 */
export default function PanelGestoria() {
  const { success, error: toastError } = useToast();
  const [cargando, setCargando] = useState(true);
  const [ocupada, setOcupada] = useState<string | null>(null);
  const [rechazando, setRechazando] = useState<string | null>(null);
  const [invitaciones, setInvitaciones] = useState<Invitacion[]>([]);
  const [empresas, setEmpresas] = useState<EmpresaGestionada[]>([]);
  const [correo, setCorreo] = useState('');

  const cargar = async () => {
    const [pendientes, llevadas, mio] = await Promise.all([
      invitacionesPendientes(),
      empresasQueLlevo(),
      miCorreo(),
    ]);
    setInvitaciones(pendientes);
    setEmpresas(llevadas);
    setCorreo(mio);
    setCargando(false);
  };

  // Todo lo que cambia estado ocurre DESPUÉS de un await: cambiarlo en
  // el cuerpo síncrono del efecto provoca un render en cascada y el
  // compilador de React lo rechaza.
  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        await cargar();
      } catch (err) {
        if (!vivo) return;
        toastError('No se han podido cargar tus empresas', err instanceof Error ? err.message : '');
        setCargando(false);
      }
    })();
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const nombreDe = (inv: Invitacion) => inv.empresa || 'Una empresa';

  const aceptar = async (inv: Invitacion) => {
    setOcupada(inv.id);
    try {
      await aceptarInvitacion(inv.id);
      await cargar();
      success('Invitación aceptada', `Ya puedes consultar los libros de ${nombreDe(inv)}.`);
    } catch (err) {
      toastError('No se ha podido aceptar', err instanceof Error ? err.message : '');
    } finally {
      setOcupada(null);
    }
  };

  const rechazar = async (inv: Invitacion) => {
    setRechazando(null);
    setOcupada(inv.id);
    try {
      await renunciarAcceso(inv.id);
      await cargar();
      success('Invitación rechazada', `${nombreDe(inv)} ya no la verá pendiente.`);
    } catch (err) {
      toastError('No se ha podido rechazar', err instanceof Error ? err.message : '');
    } finally {
      setOcupada(null);
    }
  };

  const textoClientes = correo ? mensajeParaLosClientes({ correo }) : '';
  const copiarTexto = async () => {
    try {
      await navigator.clipboard.writeText(textoClientes);
      success('Mensaje copiado', 'Pégalo en un correo o en el chat con tus clientes.');
    } catch {
      toastError('No se ha podido copiar', 'Tu navegador no deja copiar desde aquí. Usa el botón de WhatsApp.');
    }
  };

  if (cargando) return <PageSkeleton variant="list" label="Cargando tus empresas" />;

  return (
    <div className="animate-fade-in">
      <div className="page-header">
        <div className="page-header-left">
          <div className="page-title-row">
            <h1 className="page-title">Empresas que llevas</h1>
          </div>
          <p className="page-subtitle">
            Solo lectura: consultas y descargas, nunca emites ni modificas.
            Cada empresa te da acceso desde sus Ajustes y te lo puede retirar cuando quiera.
          </p>
        </div>
      </div>

      {invitaciones.length > 0 && (
        <section className="card" style={{ marginBottom: 'var(--space-5)' }} aria-labelledby="invitaciones-titulo">
          <h2 id="invitaciones-titulo" className="card-title" style={{ marginBottom: 'var(--space-3)' }}>
            <MailOpen size={16} style={{ verticalAlign: '-2px', marginRight: 6 }} />
            {invitaciones.length === 1 ? 'Una invitación pendiente' : `${invitaciones.length} invitaciones pendientes`}
          </h2>
          <div className="gestoria-invitaciones">
            {invitaciones.map(inv => (
              <div key={inv.id} className="gestoria-invitacion">
                <div className="gestoria-invitacion-datos">
                  <strong>{inv.empresa ? `${inv.empresa} te ha invitado` : 'Una empresa te ha invitado'}</strong>
                  <p className="card-subtitle">
                    {inv.nif ? `NIF ${inv.nif} · ` : ''}Recibida el {formatDate(inv.creado_en)} · para {inv.gestoria_email}
                  </p>
                </div>
                {rechazando === inv.id ? (
                  <div className="gestoria-item-acciones" role="group" aria-label="Confirmar el rechazo">
                    <span className="gestoria-confirmar-texto">¿Rechazarla? La empresa tendría que volver a invitarte.</span>
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => rechazar(inv)} autoFocus>Sí, rechazar</button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRechazando(null)}>Cancelar</button>
                  </div>
                ) : (
                  <div className="gestoria-item-acciones">
                    <button type="button" className="btn btn-ghost" onClick={() => setRechazando(inv.id)} disabled={ocupada === inv.id}>
                      <X size={16} /> Rechazar
                    </button>
                    <button type="button" className="btn btn-primary" onClick={() => aceptar(inv)} disabled={ocupada === inv.id}>
                      {ocupada === inv.id ? <Loader2 size={16} className="spin" /> : <Check size={16} />}
                      Aceptar
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {empresas.length === 0 ? (
        <div className="empty-state">
          <span className="empty-state-icon"><Building2 strokeWidth={1.6} /></span>
          <h2 className="empty-state-title">Todavía no llevas ninguna empresa</h2>
          <p className="empty-state-description">
            Pide a tu cliente que entre en <strong>Ajustes → Tu gestoría</strong> y te invite
            {correo ? <> con <strong>{correo}</strong></> : ' con este mismo correo'}. En cuanto aceptes la
            invitación, sus libros aparecerán aquí.
          </p>
        </div>
      ) : (
        <div className="gestoria-grid">
          {empresas.map(e => (
            <Link key={e.userId} href={`/gestoria/${e.userId}`} className="gestoria-empresa">
              <span className="gestoria-empresa-icono"><Building2 size={18} /></span>
              <span className="gestoria-empresa-datos">
                <strong>{e.nombre}</strong>
                <span className="card-subtitle">NIF {e.nif} · {e.igic ? 'IGIC' : 'IVA'}</span>
                {e.desde && <span className="card-subtitle">Con acceso desde el {formatDate(e.desde)}</span>}
              </span>
              <ArrowRight size={16} className="gestoria-empresa-flecha" />
            </Link>
          ))}
        </div>
      )}

      {textoClientes && (
        <section className="card gestoria-traer" aria-labelledby="traer-titulo">
          <h2 id="traer-titulo" className="card-title">
            <UserPlus size={16} style={{ verticalAlign: '-2px', marginRight: 6 }} />
            Trae a tus clientes
          </h2>
          <p className="card-subtitle">
            Mándales este mensaje. Cuando te inviten, te llegará un correo y la invitación saldrá arriba.
          </p>
          <blockquote className="gestoria-mensaje">{textoClientes}</blockquote>
          <div className="gestoria-item-acciones">
            <a className="btn btn-secondary btn-sm" href={enlaceWhatsAppSinNumero(textoClientes)} target="_blank" rel="noopener noreferrer">
              <MessageCircle size={14} /> Mandar por WhatsApp
            </a>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => void copiarTexto()}>
              <Copy size={14} /> Copiar el mensaje
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
