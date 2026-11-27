'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2, Mail, Trash2, UserCheck, Clock, Send, Copy, MessageCircle } from 'lucide-react';

import { avisarPorCorreo, invitarGestoria, misAccesos, revocarAcceso, type Acceso } from '@/lib/gestoria';
import { enlaceDeGestoria, enlaceWhatsAppSinNumero, mensajeParaLaGestoria } from '@/lib/gestoriaLibros';
import { getCompanySettings } from '@/lib/storage';
import { useToast } from '@/hooks/useToast';
import { formatDate } from '@/lib/utils';

/**
 * INVITAR A TU GESTORÍA
 *
 * Lo que hoy se hace mandando el usuario y la contraseña por WhatsApp.
 * Aquí la gestoría entra con su propia cuenta y sólo puede LEER: no
 * puede emitir, ni modificar, ni borrar nada. Y el acceso se retira con
 * un botón, con su fecha, en vez de cambiando la contraseña.
 *
 * Al invitar se le manda un correo avisando (si el servidor tiene el
 * correo configurado). Mientras no acepte, se le puede volver a avisar,
 * mandarle el mensaje por WhatsApp o copiarlo para pegarlo donde sea.
 */
export default function AccesoGestoria() {
  const { success, error: toastError, info } = useToast();
  const [accesos, setAccesos] = useState<Acceso[] | null>(null);
  const [email, setEmail] = useState('');
  const [invitando, setInvitando] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState<string | null>(null);
  const [empresa, setEmpresa] = useState('mi empresa');

  const cargar = async () => setAccesos(await misAccesos());

  // Los cambios de estado, después del await: en el cuerpo síncrono del
  // efecto el compilador de React los rechaza por render en cascada.
  useEffect(() => {
    (async () => {
      try {
        await cargar();
      } catch {
        setAccesos([]);
      }
    })();
    getCompanySettings()
      .then(s => { if (s) setEmpresa(s.tradeName?.trim() || s.businessName?.trim() || 'mi empresa'); })
      .catch(() => { /* el mensaje sale con «mi empresa» */ });
  }, []);

  const mensaje = (correo: string) => mensajeParaLaGestoria({
    empresa,
    correo,
    enlace: enlaceDeGestoria(window.location.origin),
  });

  const invitar = async (e: React.FormEvent) => {
    e.preventDefault();
    setInvitando(true);
    try {
      const correo = email.trim().toLowerCase();
      const { id, renovada } = await invitarGestoria(correo);
      setEmail('');
      await cargar();
      try {
        await avisarPorCorreo(id);
        success(renovada ? 'Invitación renovada' : 'Invitación enviada', `Le hemos mandado un correo a ${correo}. En cuanto la acepte, verá tus libros.`);
      } catch (err) {
        // La invitación ya está hecha: sólo falta que se entere.
        const motivo = err instanceof Error ? err.message : 'No se ha podido mandar el correo.';
        info('Invitación creada', /whatsapp/i.test(motivo) ? motivo : `${motivo} Avísale por WhatsApp desde la lista.`);
      }
    } catch (err) {
      toastError('No se ha podido invitar', err instanceof Error ? err.message : '');
    } finally {
      setInvitando(false);
    }
  };

  const reenviar = async (acceso: Acceso) => {
    setOcupado(acceso.id);
    try {
      await avisarPorCorreo(acceso.id);
      success('Aviso enviado', `Le hemos vuelto a escribir a ${acceso.gestoria_email}.`);
    } catch (err) {
      toastError('No se ha podido avisar', err instanceof Error ? err.message : '');
    } finally {
      setOcupado(null);
    }
  };

  const copiar = async (acceso: Acceso) => {
    try {
      await navigator.clipboard.writeText(mensaje(acceso.gestoria_email));
      success('Mensaje copiado', 'Pégalo en un correo o en el chat con tu gestoría.');
    } catch {
      toastError('No se ha podido copiar', 'Tu navegador no deja copiar desde aquí. Usa el botón de WhatsApp.');
    }
  };

  const quitar = async (acceso: Acceso) => {
    setConfirmando(null);
    setOcupado(acceso.id);
    try {
      await revocarAcceso(acceso.id);
      await cargar();
      success('Acceso retirado', `${acceso.gestoria_email} ya no puede ver tus datos. Puedes volver a invitarla cuando quieras.`);
    } catch (err) {
      toastError('No se ha podido retirar', err instanceof Error ? err.message : '');
    } finally {
      setOcupado(null);
    }
  };

  return (
    <>
      <p className="settings-section-subtitle">
        Tu gestoría entra con su propia cuenta y ve tus facturas emitidas y recibidas, tus gastos,
        tus cobros y tus datos fiscales en <strong>solo lectura</strong>. No puede emitir, modificar
        ni borrar nada, y le retiras el acceso cuando quieras.
      </p>

      <form onSubmit={invitar} className="gestoria-invitar">
        <input
          type="email"
          className="form-input"
          placeholder="correo@gestoria.es"
          value={email}
          onChange={e => setEmail(e.target.value)}
          aria-label="Correo de la gestoría"
          autoComplete="email"
          required
        />
        <button className="btn btn-primary" disabled={invitando || !email.trim()}>
          {invitando ? <Loader2 size={16} className="spin" /> : <Mail size={16} />} Invitar
        </button>
      </form>
      <p className="card-subtitle gestoria-nota">
        Le llega un correo con el enlace. Tiene que entrar (o darse de alta) con ese mismo correo y aceptar.
      </p>

      {accesos === null ? (
        <p className="card-subtitle">Cargando…</p>
      ) : accesos.length === 0 ? (
        <p className="card-subtitle">Todavía no has dado acceso a nadie.</p>
      ) : (
        <ul className="gestoria-lista">
          {accesos.map(a => {
            const pendiente = a.estado === 'invitado';
            return (
              <li key={a.id} className="gestoria-item">
                <span className={`gestoria-estado gestoria-estado--${a.estado}`}>
                  {a.estado === 'activo' ? <UserCheck size={14} /> : <Clock size={14} />}
                  {a.estado === 'activo' ? 'Con acceso' : 'Pendiente'}
                </span>
                <span className="gestoria-item-datos">
                  <strong>{a.gestoria_email}</strong>
                  <span className="card-subtitle">
                    {a.estado === 'activo' && a.aceptado_en
                      ? `Con acceso desde el ${formatDate(a.aceptado_en)}`
                      : `Invitada el ${formatDate(a.creado_en)} · aún no ha aceptado`}
                  </span>
                </span>

                {confirmando === a.id ? (
                  <span className="gestoria-item-acciones" role="group" aria-label={`Confirmar la retirada del acceso de ${a.gestoria_email}`}>
                    <span className="gestoria-confirmar-texto">¿Retirar el acceso? Dejará de ver tus libros al momento.</span>
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => quitar(a)} autoFocus>
                      Sí, retirar
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmando(null)}>
                      Cancelar
                    </button>
                  </span>
                ) : (
                  <span className="gestoria-item-acciones">
                    {pendiente && (
                      <>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => reenviar(a)}
                          disabled={ocupado === a.id}
                          aria-label={`Volver a avisar por correo a ${a.gestoria_email}`}
                        >
                          {ocupado === a.id ? <Loader2 size={14} className="spin" /> : <Send size={14} />} Avisar
                        </button>
                        <a
                          className="btn btn-ghost btn-sm"
                          href={enlaceWhatsAppSinNumero(mensaje(a.gestoria_email))}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Mandar la invitación por WhatsApp a ${a.gestoria_email}`}
                        >
                          <MessageCircle size={14} /> WhatsApp
                        </a>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => copiar(a)}
                          aria-label={`Copiar el mensaje para ${a.gestoria_email}`}
                        >
                          <Copy size={14} /> Copiar
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => setConfirmando(a.id)}
                      disabled={ocupado === a.id}
                      aria-label={`Retirar el acceso de ${a.gestoria_email}`}
                    >
                      <Trash2 size={14} /> {pendiente ? 'Anular' : 'Retirar'}
                    </button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <p className="card-subtitle gestoria-nota-panel">
        ¿Eres tú la gestoría y llevas los libros de otras empresas? <Link href="/gestoria">Abre tu panel de gestoría</Link>.
      </p>
    </>
  );
}
