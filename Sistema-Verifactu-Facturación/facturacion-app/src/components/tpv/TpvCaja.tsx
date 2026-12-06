'use client';

/**
 * LA CAJA DEL TURNO (F8)
 *
 * Lo que hace la caja registradora de toda la vida y aquí faltaba:
 *
 *   · Informe X: cómo va el turno ahora, sin cerrarlo — lo vendido por
 *     forma de pago, devoluciones, ticket medio, impuestos — e imprimirlo.
 *   · Meter y sacar dinero del cajón con su motivo (cambio, pago al
 *     proveedor, retirada a la caja fuerte). Cuenta en el cierre.
 *   · Desde aquí se cierra la caja (informe Z).
 *
 * ARQUEO CIEGO
 * El cierre pide contar sin enseñar lo esperado, para que el recuento sea
 * limpio. Por eso aquí lo que «debería haber en el cajón» está tapado
 * hasta que se pide verlo, con el aviso de contar antes si se va a cerrar.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft, ArrowUpRight, Eye, EyeOff, Landmark, Loader2, Lock, Printer, ReceiptText, Wallet,
} from 'lucide-react';
import TpvDialogo from './TpvDialogo';
import type { CompanySettings, Invoice, PosSession } from '@/lib/types';
import { getMovimientosCaja, registrarMovimientoCaja } from '@/lib/storage';
import {
  MOTIVOS, formatoEuros, leerImporte, resumenDeCaja, textoDiferencia, validarMovimiento,
  type MovimientoCaja, type ResumenCaja, type TipoMovimiento,
} from '@/lib/tpv/caja';
import { imprimirTicket } from '@/lib/tpv/impresion';

const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
const fechaHora = (iso: string) => new Date(iso).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/**
 * EL INFORME EN PAPEL (X durante el turno, Z al cerrar)
 * Se pinta oculto y se imprime en el papel de la impresora de tickets.
 */
export function InformeCajaPapel({ tipo, resumen, movimientos, session, settings, contado, diferencia }: {
  tipo: 'X' | 'Z';
  resumen: ResumenCaja;
  movimientos: MovimientoCaja[];
  session: PosSession;
  settings: Pick<CompanySettings, 'businessName' | 'tradeName' | 'nif'>;
  contado?: number;
  diferencia?: number;
}) {
  const fila = (a: string, b: string, fuerte = false) => (
    <div className={fuerte ? 'tpv-ticket-total-final' : undefined}><span>{a}</span><span>{b}</span></div>
  );
  return (
    <div className="tpv-ticket">
      <div className="tpv-ticket-header">
        <strong>{settings.tradeName || settings.businessName}</strong>
        {settings.nif && <span>{settings.nif}</span>}
        <span><b>INFORME {tipo}</b> · {tipo === 'X' ? 'parcial, sin cerrar' : 'cierre de caja'}</span>
      </div>
      <div className="tpv-ticket-meta"><span>Apertura</span><span>{fechaHora(session.openedAt)}</span></div>
      <div className="tpv-ticket-meta"><span>{tipo === 'Z' ? 'Cierre' : 'Emitido'}</span><span>{fechaHora(tipo === 'Z' && session.closedAt ? session.closedAt : new Date().toISOString())}</span></div>
      <div className="tpv-ticket-divider" />
      <div className="tpv-ticket-totals">
        {fila(`Ventas (${resumen.tickets} tickets)`, formatoEuros(resumen.vendido))}
        {resumen.devoluciones > 0 && fila(`Devoluciones (${resumen.devoluciones})`, `−${formatoEuros(resumen.devuelto)}`)}
        {fila('TOTAL NETO', formatoEuros(resumen.neto), true)}
        {fila('Ticket medio', formatoEuros(resumen.ticketMedio))}
      </div>
      <div className="tpv-ticket-divider" />
      <div className="tpv-ticket-totals">
        {fila('Efectivo', formatoEuros(resumen.efectivo))}
        {fila('Tarjeta', formatoEuros(resumen.tarjeta))}
        {fila('Bizum', formatoEuros(resumen.bizum))}
        {resumen.otros !== 0 && fila('Otras formas', formatoEuros(resumen.otros))}
      </div>
      {resumen.impuestos.length > 0 && (
        <>
          <div className="tpv-ticket-divider" />
          <div className="tpv-ticket-totals">
            {resumen.impuestos.map(i => fila(`${i.tipo} % · base ${formatoEuros(i.base)}`, formatoEuros(i.cuota)))}
          </div>
        </>
      )}
      <div className="tpv-ticket-divider" />
      <div className="tpv-ticket-totals">
        {fila('Fondo inicial', formatoEuros(resumen.fondo))}
        {fila('+ Efectivo cobrado', formatoEuros(resumen.efectivo))}
        {movimientos.map(m => fila(`${m.tipo === 'entrada' ? '+' : '−'} ${hora(m.en)} ${m.motivo}`, formatoEuros(m.importe)))}
        {fila('EN CAJÓN (esperado)', formatoEuros(resumen.esperado), true)}
        {contado != null && fila('Contado', formatoEuros(contado))}
        {diferencia != null && fila('Diferencia', textoDiferencia(diferencia))}
      </div>
      <div className="tpv-ticket-divider" />
      <p className="tpv-ticket-footer">{tipo === 'X' ? 'Informe X: no cierra la caja' : 'Informe Z: caja cerrada'}</p>
    </div>
  );
}

interface Props {
  session: PosSession;
  settings: CompanySettings;
  /** Las facturas (tickets y devoluciones) de este turno. */
  cargarFacturas: () => Promise<Invoice[]>;
  onCerrarCaja: () => void;
  onClose: () => void;
}

export default function TpvCaja({ session, settings, cargarFacturas, onCerrarCaja, onClose }: Props) {
  const [facturas, setFacturas] = useState<Invoice[] | null>(null);
  const [movimientos, setMovimientos] = useState<MovimientoCaja[]>([]);
  const [verEsperado, setVerEsperado] = useState(false);
  const [form, setForm] = useState<TipoMovimiento | null>(null);
  const [importe, setImporte] = useState('');
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const papel = useRef<HTMLDivElement>(null);
  const campoImporte = useRef<HTMLInputElement>(null);

  // Ventas y movimientos se cargan por separado: lo que llegue antes se
  // enseña antes, y con mala cobertura los movimientos no esperan más de la
  // cuenta (getMovimientosCaja tiene su propio tope de red).
  useEffect(() => {
    let vivo = true;
    void cargarFacturas().catch(() => [] as Invoice[]).then(f => { if (vivo) setFacturas(f); });
    void getMovimientosCaja(session.id).catch(() => [] as MovimientoCaja[]).then(m => { if (vivo) setMovimientos(m); });
    return () => { vivo = false; };
  }, [cargarFacturas, session.id]);

  const resumen = useMemo(() => resumenDeCaja(session.startingCash, facturas ?? [], movimientos), [session.startingCash, facturas, movimientos]);

  const abrirForm = (tipo: TipoMovimiento) => {
    setForm(tipo); setImporte(''); setMotivo(''); setError('');
    setTimeout(() => campoImporte.current?.focus(), 30);
  };

  const guardar = async () => {
    if (!form || guardando) return;
    const n = leerImporte(importe);
    // Sin las ventas cargadas no se sabe cuánto hay: no se pone tope a lo que se saca.
    const problema = validarMovimiento(form, n, motivo, facturas ? resumen.esperado : undefined);
    if (problema) { setError(problema); return; }
    setGuardando(true); setError('');
    try {
      const m = await registrarMovimientoCaja(session.id, form, n!, motivo);
      setMovimientos(prev => [...prev, m]);
      setForm(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se ha podido guardar.');
    } finally {
      setGuardando(false);
    }
  };

  const imprimir = () => {
    const nodo = papel.current?.querySelector<HTMLElement>('.tpv-ticket');
    if (nodo) void imprimirTicket(nodo);
  };

  const tiles: { etiqueta: string; valor: string; detalle?: string }[] = [
    { etiqueta: 'Vendido', valor: formatoEuros(resumen.vendido), detalle: `${resumen.tickets} ${resumen.tickets === 1 ? 'ticket' : 'tickets'}` },
    { etiqueta: 'Efectivo', valor: formatoEuros(resumen.efectivo) },
    { etiqueta: 'Tarjeta', valor: formatoEuros(resumen.tarjeta) },
    { etiqueta: 'Bizum', valor: formatoEuros(resumen.bizum) },
    ...(resumen.otros !== 0 ? [{ etiqueta: 'Otras formas', valor: formatoEuros(resumen.otros) }] : []),
    { etiqueta: 'Devoluciones', valor: resumen.devoluciones ? `−${formatoEuros(resumen.devuelto)}` : '—', detalle: resumen.devoluciones ? `${resumen.devoluciones}` : undefined },
    { etiqueta: 'Ticket medio', valor: resumen.tickets ? formatoEuros(resumen.ticketMedio) : '—' },
  ];

  return (
    <TpvDialogo
      titulo="Caja"
      subtitulo={<>Abierta a las {hora(session.openedAt)} con {formatoEuros(session.startingCash)} de fondo</>}
      icono={<Wallet size={20} />}
      ancho="lg"
      onClose={onClose}
      bloqueado={guardando}
      className="tpvcj"
      pie={
        <>
          <button type="button" className="tpvd-boton" onClick={imprimir} disabled={!facturas}>
            <Printer size={17} /> Imprimir informe X
          </button>
          <button type="button" className="tpvd-boton tpvd-boton--principal" onClick={onCerrarCaja}>
            <Lock size={17} /> Cerrar caja
          </button>
        </>
      }
    >
      <div className="tpvcj-pila">
        <section className="tpvcj-cajon" aria-live="polite">
          <div className="tpvcj-cajon-cabeza">
            <span><Landmark size={15} /> Debería haber en el cajón</span>
            <button type="button" className="tpvcj-ver" onClick={() => setVerEsperado(v => !v)} aria-pressed={verEsperado}>
              {verEsperado ? <><EyeOff size={14} /> Tapar</> : <><Eye size={14} /> Ver</>}
            </button>
          </div>
          {verEsperado ? (
            <>
              <strong className="tpvcj-cajon-cifra">{facturas ? formatoEuros(resumen.esperado) : '…'}</strong>
              <p className="tpvcj-cajon-cuenta">
                Fondo {formatoEuros(resumen.fondo)} · efectivo {resumen.efectivo >= 0 ? '+' : '−'}{formatoEuros(Math.abs(resumen.efectivo))}
                {resumen.entradas > 0 && <> · entradas +{formatoEuros(resumen.entradas)}</>}
                {resumen.salidas > 0 && <> · salidas −{formatoEuros(resumen.salidas)}</>}
              </p>
            </>
          ) : (
            <p className="tpvcj-cajon-oculto">Tapado para el arqueo ciego. Si vas a cerrar, cuenta antes de mirarlo.</p>
          )}
        </section>

        <section className="tpvcj-cifras" aria-label="Informe X: el turno hasta ahora">
          {tiles.map(t => (
            <div key={t.etiqueta} className="tpvcj-cifra">
              <span>{t.etiqueta}</span>
              <strong>{facturas ? t.valor : '…'}</strong>
              {t.detalle && <small>{t.detalle}</small>}
            </div>
          ))}
        </section>

        <section className="tpvcj-movs">
          <div className="tpvcj-movs-cabeza">
            <h3>Entradas y retiradas</h3>
            <div className="tpvcj-movs-botones">
              <button type="button" className={`tpvcj-mov-boton es-entrada${form === 'entrada' ? ' is-activo' : ''}`} onClick={() => abrirForm('entrada')}>
                <ArrowDownLeft size={16} /> Meter dinero
              </button>
              <button type="button" className={`tpvcj-mov-boton es-salida${form === 'salida' ? ' is-activo' : ''}`} onClick={() => abrirForm('salida')}>
                <ArrowUpRight size={16} /> Sacar dinero
              </button>
            </div>
          </div>

          {form && (
            <form className={`tpvcj-form es-${form}`} onSubmit={e => { e.preventDefault(); void guardar(); }}>
              <label className="tpvcj-form-importe">
                <span>{form === 'entrada' ? 'Cuánto metes' : 'Cuánto sacas'}</span>
                <div>
                  <input
                    ref={campoImporte} type="text" inputMode="decimal" placeholder="0,00" value={importe}
                    onChange={e => setImporte(e.target.value)} aria-label="Importe en euros" autoComplete="off"
                  />
                  <em>€</em>
                </div>
              </label>
              <div className="tpvcj-form-motivo">
                <span>Para qué</span>
                <div className="tpvx-chips">
                  {MOTIVOS[form].map(m => (
                    <button key={m} type="button" className={motivo === m ? 'is-activo' : ''} onClick={() => setMotivo(m)}>{m}</button>
                  ))}
                </div>
                <input
                  type="text" value={motivo} maxLength={80} placeholder="O escríbelo (p. ej. «Pan del día»)"
                  onChange={e => setMotivo(e.target.value)} aria-label="Motivo"
                />
              </div>
              {error && <div className="tpvc-error" role="alert">{error}</div>}
              <div className="tpvcj-form-acciones">
                <button type="button" className="tpvd-boton" onClick={() => setForm(null)} disabled={guardando}>Cancelar</button>
                <button type="submit" className="tpvd-boton tpvd-boton--principal" disabled={guardando}>
                  {guardando ? <Loader2 size={17} className="spin" /> : form === 'entrada' ? <ArrowDownLeft size={17} /> : <ArrowUpRight size={17} />}
                  {form === 'entrada' ? 'Meter' : 'Sacar'}{leerImporte(importe) ? ` ${formatoEuros(leerImporte(importe)!)}` : ''}
                </button>
              </div>
            </form>
          )}

          {movimientos.length > 0 ? (
            <ul className="tpvcj-lista">
              {movimientos.map(m => (
                <li key={m.id} className={`es-${m.tipo}`}>
                  <span className="tpvcj-lista-icono" aria-hidden="true">{m.tipo === 'entrada' ? <ArrowDownLeft size={15} /> : <ArrowUpRight size={15} />}</span>
                  <span className="tpvcj-lista-texto">
                    <b>{m.motivo}</b>
                    <small>{hora(m.en)}{m.quien ? ` · ${m.quien}` : ''}</small>
                  </span>
                  <strong>{m.tipo === 'entrada' ? '+' : '−'}{formatoEuros(m.importe)}</strong>
                </li>
              ))}
            </ul>
          ) : !form && (
            <p className="tpvcj-vacio"><ReceiptText size={15} /> Sin movimientos en este turno. Si pagas algo con dinero de la caja, apúntalo aquí y el cierre cuadrará.</p>
          )}
        </section>
      </div>

      <div ref={papel} className="tpvcj-papel" aria-hidden="true">
        <InformeCajaPapel tipo="X" resumen={resumen} movimientos={movimientos} session={session} settings={settings} />
      </div>
    </TpvDialogo>
  );
}
