'use client';

/**
 * COBRAR
 *
 * Es la pantalla que más veces se abre al día, así que está pensada para
 * hacerse sin ratón y sin pensar:
 *  - El total, enorme, arriba: es lo que se le dice al cliente.
 *  - Efectivo viene elegido (es lo más habitual en mostrador); E, T y B
 *    cambian a efectivo, tarjeta y Bizum. Letras y no números: los
 *    números son para teclear lo entregado, y «20» no puede acabar
 *    cambiando el cobro a tarjeta.
 *  - Con efectivo se teclea lo entregado o se toca un billete sugerido: no
 *    «+5 €», sino los importes que de verdad da la gente. El cambio sale
 *    grande y en verde.
 *  - Intro cobra. Esc vuelve atrás o cierra.
 *
 * Y lo que pasa cada día en un mostrador de verdad:
 *  - «Te doy 20 en efectivo y el resto con tarjeta»: se teclea lo que da en
 *    efectivo, se cobra esa parte y queda lo demás para la tarjeta. Sirve
 *    con cualquier combinación.
 *  - «Pagamos entre cuatro»: D reparte lo que queda a partes iguales, al
 *    céntimo, y cada uno paga su parte como quiera (y con su cambio).
 *  - «¿Me la hace a nombre de la empresa?»: C pide los datos del cliente y
 *    sale factura completa en vez de ticket. Por encima de 3.000 € es
 *    obligatorio: la ley no deja hacer ticket.
 * Nada se emite hasta que está todo cobrado: los pagos a medias se ven en
 * la lista y se pueden quitar.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Banknote, CreditCard, Smartphone, Loader2, Delete, Wallet, CheckCircle2, Users, X, Building2, FileText } from 'lucide-react';

import { Client, PaymentMethod } from '@/lib/types';
import { formatCurrency } from '@/lib/utils';
import { LIMITE_TICKET, NOMBRE_METODO, partesIguales, pagosNetos, type PagoTpv } from '@/lib/tpv/cobro';
import TpvDialogo from './TpvDialogo';
import TpvClienteVenta from './TpvClienteVenta';

export interface CobroConfirmado {
  /** Lo que paga cada forma de pago, ya sin el cambio. Suma el total. */
  pagos: PagoTpv[];
  /** Lo que entregó en efectivo el último en pagar, para el ticket. */
  entregado?: number;
  cambio: number;
  /** Con cliente, la venta sale como factura completa. */
  cliente?: Client;
}

interface TpvCheckoutProps {
  total: number;
  onConfirm: (cobro: CobroConfirmado) => Promise<void>;
  onClose: () => void;
  /** Lo que se cobra, en una línea: «Mesa M-04», «3 artículos». */
  concepto?: string;
}

const METODOS = [
  { id: PaymentMethod.EFECTIVO, nombre: 'Efectivo', icono: Banknote, tecla: 'E' },
  { id: PaymentMethod.TARJETA, nombre: 'Tarjeta', icono: CreditCard, tecla: 'T' },
  { id: PaymentMethod.BIZUM, nombre: 'Bizum', icono: Smartphone, tecla: 'B' },
] as const;

const ICONO: Record<string, typeof Banknote> = { efectivo: Banknote, tarjeta: CreditCard, bizum: Smartphone };
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * Los importes que de verdad entrega un cliente para pagar `total`: el
 * siguiente euro, y los billetes de 5, 10, 20, 50 y 100 que lo cubren.
 * Sin repetir y sin el importe exacto, que tiene su propio botón.
 */
export function billetesSugeridos(total: number): number[] {
  const candidatos = [
    Math.ceil(total),
    Math.ceil(total / 5) * 5,
    Math.ceil(total / 10) * 10,
    20, 50, 100,
  ].filter(v => v > total + 0.001);
  return [...new Set(candidatos)].sort((a, b) => a - b).slice(0, 4);
}

export default function TpvCheckout({ total, onConfirm, onClose, concepto }: TpvCheckoutProps) {
  const [method, setMethod] = useState<PaymentMethod>(PaymentMethod.EFECTIVO);
  const [cashInput, setCashInput] = useState('');
  const [pagos, setPagos] = useState<PagoTpv[]>([]);
  const [reparto, setReparto] = useState<{ partes: number[]; desde: number } | null>(null);
  const [cliente, setCliente] = useState<Client | null>(null);
  const [panelCliente, setPanelCliente] = useState(false);
  const [elegirPersonas, setElegirPersonas] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const esEfectivo = method === PaymentMethod.EFECTIVO;
  const pagado = r2(pagos.reduce((s, p) => s + p.importe, 0));
  const pendiente = r2(Math.max(0, total - pagado));

  // Lo que tiene que cubrir este pago: la parte de la persona que paga,
  // si se paga entre varios, o todo lo que queda.
  const turno = reparto ? pagos.length - reparto.desde : 0;
  const parte = reparto ? (reparto.partes[turno] ?? pendiente) : null;
  const objetivo = r2(Math.min(pendiente, parte ?? pendiente));

  const tecleado = Number(cashInput.replace(',', '.')) || 0;
  const entregado = cashInput ? tecleado : objetivo;
  // Con efectivo se puede dar de más (y hay cambio); con tarjeta, no.
  const importe = r2(esEfectivo ? Math.min(entregado, objetivo) : entregado);
  const cambio = esEfectivo ? r2(Math.max(0, entregado - objetivo)) : 0;
  const esFinal = importe >= pendiente - 0.004;
  const faltaPorPersona = parte != null && importe < parte - 0.004;
  const pideCliente = total > LIMITE_TICKET && !cliente;

  const problema =
    !(importe > 0) ? 'Teclea un importe.'
      : !esEfectivo && importe > objetivo + 0.004 ? `Con ${NOMBRE_METODO[method].toLowerCase()} no se cobra más de ${formatCurrency(objetivo)}: el cambio solo sale del efectivo.`
        : faltaPorPersona ? `Faltan ${formatCurrency(r2(parte! - importe))} para su parte.`
          : esFinal && pideCliente ? `Más de ${formatCurrency(LIMITE_TICKET)}: la ley no deja hacer ticket. Añade los datos del cliente (C).`
            : null;
  const canConfirm = !problema;
  const sugeridos = useMemo(() => billetesSugeridos(objetivo), [objetivo]);

  const appendDigit = useCallback((d: string) => {
    setCashInput(prev => {
      if ((d === '.' || d === ',') && /[.,]/.test(prev)) return prev;
      const siguiente = prev + (d === ',' ? '.' : d);
      // Dos decimales como mucho.
      if (/\.\d{3,}$/.test(siguiente)) return prev;
      return siguiente.slice(0, 9);
    });
  }, []);
  const backspace = useCallback(() => setCashInput(prev => prev.slice(0, -1)), []);

  const cambiarMetodo = (m: PaymentMethod) => { setMethod(m); setError(''); };

  const repartir = (n: number) => {
    setReparto({ partes: partesIguales(pendiente, n), desde: pagos.length });
    setElegirPersonas(false);
    setCashInput('');
    setError('');
  };

  const quitarPago = (i: number) => {
    setPagos(ps => ps.filter((_, j) => j !== i));
    setReparto(null);
    setCashInput('');
  };

  const handleConfirm = useCallback(async () => {
    if (!canConfirm || submitting || panelCliente) return;
    setError('');
    if (!esFinal) {
      // Una parte: se apunta y se sigue cobrando lo que queda.
      setPagos(ps => [...ps, { metodo: method, importe }]);
      setCashInput('');
      if (!reparto) setMethod(esEfectivo ? PaymentMethod.TARJETA : PaymentMethod.EFECTIVO);
      return;
    }
    setSubmitting(true);
    try {
      const netos = pagosNetos([...pagos, { metodo: method, importe: pendiente }], total);
      await onConfirm({
        pagos: netos,
        entregado: esEfectivo ? entregado : undefined,
        cambio,
        cliente: cliente ?? undefined,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cobrar la venta.');
      setSubmitting(false);
    }
  }, [canConfirm, submitting, panelCliente, esFinal, method, importe, reparto, esEfectivo, pagos, pendiente, total, onConfirm, entregado, cambio, cliente]);

  // El teclado del mostrador: números, coma, borrar, Intro; E-T-B para el
  // método, D para pagar entre varios y C para los datos del cliente.
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || submitting || panelCliente) return;
      if ((e.target as HTMLElement | null)?.tagName === 'INPUT') return;
      if (e.key === 'Enter') { e.preventDefault(); void handleConfirm(); return; }
      const tecla = e.key.toUpperCase();
      const m = METODOS.find(x => x.tecla === tecla);
      if (m) { e.preventDefault(); cambiarMetodo(m.id); return; }
      if (tecla === 'C') { e.preventDefault(); setPanelCliente(true); return; }
      if (tecla === 'D') { e.preventDefault(); setElegirPersonas(v => !v); return; }
      if (elegirPersonas && /^[2-8]$/.test(e.key)) { e.preventDefault(); repartir(Number(e.key)); return; }
      if (/^[0-9]$/.test(e.key) || e.key === '.' || e.key === ',') { e.preventDefault(); appendDigit(e.key); }
      else if (e.key === 'Backspace') { e.preventDefault(); backspace(); }
      else if (e.key === 'Delete') { e.preventDefault(); setCashInput(''); }
    };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
    // repartir depende de `pendiente` y `pagos`, que ya están en la lista.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appendDigit, backspace, handleConfirm, submitting, panelCliente, elegirPersonas, pendiente, pagos]);

  const nombreMetodo = NOMBRE_METODO[method].toLowerCase();
  const textoBoton = submitting
    ? 'Cobrando…'
    : !esFinal
      ? reparto
        ? `Cobrar parte ${turno + 1} de ${reparto.partes.length} · ${formatCurrency(importe)}`
        : `Cobrar ${formatCurrency(importe)} en ${nombreMetodo} · quedan ${formatCurrency(r2(pendiente - importe))}`
      : cambio > 0
        ? `Cobrar · devolver ${formatCurrency(cambio)}`
        : `Cobrar ${formatCurrency(pendiente)}${pagos.length ? ` en ${nombreMetodo}` : ''}`;

  return (
    <TpvDialogo
      titulo="Cobrar"
      subtitulo={concepto ? `${concepto} · elige cómo paga y confirma con Intro` : 'Elige cómo paga y confirma con Intro'}
      icono={<Wallet size={20} />}
      ancho="xl"
      onClose={panelCliente ? () => setPanelCliente(false) : onClose}
      bloqueado={submitting}
      className="tpvc"
      pie={
        <>
          <span className="tpvd-pie-pista">
            <kbd>E</kbd><kbd>T</kbd><kbd>B</kbd> forma de pago · <kbd>D</kbd> entre varios · <kbd>C</kbd> cliente · <kbd>Intro</kbd> cobrar
          </span>
          <button
            type="button"
            className={`tpvd-boton tpvd-boton--principal tpvc-cobrar ${!esFinal ? 'is-parte' : ''}`}
            onClick={handleConfirm}
            disabled={!canConfirm || submitting || panelCliente}
          >
            {submitting ? <Loader2 size={18} className="spin" /> : <CheckCircle2 size={18} />}
            {textoBoton}
          </button>
        </>
      }
    >
      <div className="tpvc-rejilla">
        {/* ── Izquierda: el importe, el método y lo ya cobrado ── */}
        <div className="tpvc-izquierda">
          <div className="tpvc-total">
            <span>{pagos.length ? 'Queda por cobrar' : 'Total a cobrar'}</span>
            <strong>{formatCurrency(pagos.length ? pendiente : total)}</strong>
            {pagos.length > 0 && (
              <>
                <div className="tpvc-total-barra" aria-hidden><i style={{ width: `${Math.min(100, (pagado / total) * 100)}%` }} /></div>
                <small>Cobrado {formatCurrency(pagado)} de {formatCurrency(total)}</small>
              </>
            )}
          </div>

          <div className="tpvc-metodos" role="radiogroup" aria-label="Forma de pago">
            {METODOS.map(m => (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={method === m.id}
                className={`tpvc-metodo ${method === m.id ? 'is-activo' : ''}`}
                onClick={() => cambiarMetodo(m.id)}
              >
                <m.icono size={22} />
                <span>{m.nombre}</span>
                <kbd>{m.tecla}</kbd>
              </button>
            ))}
          </div>

          {pagos.length > 0 && (
            <ul className="tpvc-pagos" aria-label="Pagos ya cobrados">
              {pagos.map((p, i) => {
                const Icono = ICONO[p.metodo] ?? Wallet;
                return (
                  <li key={i}>
                    <Icono size={15} />
                    <span>{reparto && i >= reparto.desde ? `Persona ${i - reparto.desde + 1} · ` : ''}{NOMBRE_METODO[p.metodo]}</span>
                    <strong>{formatCurrency(p.importe)}</strong>
                    <button type="button" onClick={() => quitarPago(i)} aria-label={`Quitar el pago de ${formatCurrency(p.importe)}`} disabled={submitting}>
                      <X size={14} />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="tpvc-extras">
            <button
              type="button"
              className={`tpvc-extra ${reparto || elegirPersonas ? 'is-activo' : ''}`}
              onClick={() => (reparto ? setReparto(null) : setElegirPersonas(v => !v))}
              aria-expanded={elegirPersonas}
            >
              <Users size={16} />
              <span>{reparto ? `Entre ${reparto.partes.length} · ${formatCurrency(reparto.partes[0])} cada uno` : 'Pagar entre varios'}</span>
              {reparto ? <X size={14} /> : <kbd>D</kbd>}
            </button>
            {elegirPersonas && !reparto && (
              <div className="tpvc-personas" role="group" aria-label="¿Entre cuántos?">
                {[2, 3, 4, 5, 6, 7, 8].map(n => (
                  <button key={n} type="button" onClick={() => repartir(n)} title={`${formatCurrency(partesIguales(pendiente, n)[0])} cada uno`}>
                    {n}
                  </button>
                ))}
              </div>
            )}

            {cliente ? (
              <div className="tpvc-cliente">
                <Building2 size={16} />
                <div>
                  <strong>{cliente.businessName}</strong>
                  <span>{cliente.nif} · factura completa</span>
                </div>
                <button type="button" onClick={() => setPanelCliente(true)}>Cambiar</button>
                <button type="button" onClick={() => setCliente(null)} aria-label="Quitar los datos del cliente"><X size={14} /></button>
              </div>
            ) : (
              <button type="button" className={`tpvc-extra ${pideCliente ? 'is-aviso' : ''}`} onClick={() => setPanelCliente(true)}>
                <FileText size={16} />
                <span>{pideCliente ? 'Necesita factura con datos del cliente' : 'Factura con datos del cliente'}</span>
                <kbd>C</kbd>
              </button>
            )}
          </div>
        </div>

        {/* ── Derecha: lo que pide cada método, o los datos del cliente ── */}
        <div className="tpvc-derecha">
          {panelCliente ? (
            <TpvClienteVenta
              onElegir={c => { setCliente(c); setPanelCliente(false); setError(''); }}
              onVolver={() => setPanelCliente(false)}
            />
          ) : (
            <>
              <div className="tpvc-pantalla">
                {esEfectivo ? (
                  <>
                    <div>
                      <span>{parte != null ? `Entrega la persona ${turno + 1}` : 'Entregado'}</span>
                      <strong>{formatCurrency(entregado)}</strong>
                      {!cashInput && <small>Justo · teclea otra cantidad si no</small>}
                    </div>
                    <div className={`tpvc-cambio ${cashInput && !esFinal && !reparto ? 'is-parte' : ''} ${faltaPorPersona ? 'is-falta' : ''}`}>
                      <span>{faltaPorPersona ? 'Falta' : cashInput && !esFinal && !reparto ? 'Quedan' : 'Cambio'}</span>
                      <strong>{formatCurrency(faltaPorPersona ? r2(parte! - importe) : cashInput && !esFinal && !reparto ? r2(pendiente - importe) : cambio)}</strong>
                      {cashInput && !esFinal && !reparto && <small>para otra forma de pago</small>}
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <span>Con {nombreMetodo}</span>
                      <strong>{formatCurrency(importe)}</strong>
                      {!cashInput && <small>{parte != null ? 'Su parte' : 'Todo lo que queda'} · teclea otra cantidad si no</small>}
                    </div>
                    <div className={`tpvc-cambio is-parte ${importe > objetivo + 0.004 ? 'is-falta' : ''}`}>
                      <span>Quedan después</span>
                      <strong>{formatCurrency(Math.max(0, r2(pendiente - importe)))}</strong>
                    </div>
                  </>
                )}
              </div>

              {esEfectivo ? (
                <div className="tpvc-billetes">
                  <button type="button" onClick={() => setCashInput(objetivo.toFixed(2))}>Justo</button>
                  {sugeridos.map(v => (
                    <button key={v} type="button" onClick={() => setCashInput(v.toFixed(2))}>{formatCurrency(v)}</button>
                  ))}
                </div>
              ) : (
                <p className="tpvc-datafono-linea">
                  {method === PaymentMethod.TARJETA ? <CreditCard size={16} /> : <Smartphone size={16} />}
                  {method === PaymentMethod.TARJETA
                    ? `Pasa ${formatCurrency(importe)} por el datáfono y confirma cuando lo dé por aprobado.`
                    : `Pide un Bizum de ${formatCurrency(importe)} y confirma cuando lo veas recibido, no con la captura del cliente.`}
                </p>
              )}

              <div className="tpvc-teclado">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0'].map(k => (
                  <button key={k} type="button" onClick={() => appendDigit(k)}>{k}</button>
                ))}
                <button type="button" onClick={backspace} aria-label="Borrar" onDoubleClick={() => setCashInput('')}>
                  <Delete size={20} />
                </button>
              </div>
            </>
          )}

          {(error || (problema && cashInput) || (problema && pideCliente && esFinal)) && !panelCliente && (
            <div className="tpvc-error" role="alert">{error || problema}</div>
          )}
        </div>
      </div>
    </TpvDialogo>
  );
}
