'use client';

/**
 * DEVOLVER PARTE DE UN TICKET
 *
 * Una devolución no es una anulación. Anular es decir «este ticket no
 * debió existir» (se cobró por error); devolver es que el cliente trae una
 * camiseta de las tres que se llevó. Lo correcto es una factura
 * rectificativa por lo devuelto —R5 si el original era un ticket, R1 si
 * era una factura completa—, y eso es lo que sale de aquí: se eligen las
 * unidades, cómo se le devuelve el dinero y el motivo, y queda emitida y
 * sellada en el momento, con su ticket para dárselo al cliente.
 *
 * Lo ya devuelto antes no se puede volver a devolver: cada línea enseña lo
 * que queda. La devolución va con la caja abierta, así que el arqueo resta
 * lo que se devuelve en efectivo.
 */

import { useEffect, useMemo, useState } from 'react';
import { Banknote, CreditCard, Loader2, Minus, Plus, RotateCcw, Smartphone } from 'lucide-react';
import TpvDialogo from './TpvDialogo';
import { crearRectificativa, deleteInvoice, getInvoices, issueInvoice } from '@/lib/storage';
import { lineasPorRectificar } from '@/lib/rectificativas';
import { lineaRecalculada } from '@/lib/compras';
import { metodoPrincipal, pagosDe } from '@/lib/tpv/cobro';
import { Invoice, InvoiceLineItem, PaymentMethod } from '@/lib/types';
import { formatCurrency } from '@/lib/utils';

interface Props {
  ticket: Invoice;
  /** La caja abierta ahora: la devolución en efectivo sale de ella. */
  sesionId?: string;
  onHecha: (rectificativa: Invoice) => void;
  onClose: () => void;
}

const METODOS = [
  { id: PaymentMethod.EFECTIVO, nombre: 'Efectivo', icono: Banknote },
  { id: PaymentMethod.TARJETA, nombre: 'A la tarjeta', icono: CreditCard },
  { id: PaymentMethod.BIZUM, nombre: 'Bizum', icono: Smartphone },
] as const;

const MOTIVOS = ['Producto defectuoso', 'No le queda bien', 'Cambio de opinión', 'Error en el cobro'];

export default function TpvDevolucion({ ticket, sesionId, onHecha, onClose }: Props) {
  const [quedan, setQuedan] = useState<{ linea: InvoiceLineItem; queda: number }[] | null>(null);
  const [cantidades, setCantidades] = useState<Record<string, number>>({});
  const [metodo, setMetodo] = useState<PaymentMethod>(() => metodoPrincipal(pagosDe(ticket)));
  const [motivo, setMotivo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [fallo, setFallo] = useState('');

  useEffect(() => {
    let vivo = true;
    getInvoices()
      .then(docs => { if (vivo) setQuedan(lineasPorRectificar(ticket, docs)); })
      .catch(() => { if (vivo) setQuedan(lineasPorRectificar(ticket, [])); });
    return () => { vivo = false; };
  }, [ticket]);

  const importe = useMemo(() => (quedan ?? []).reduce((s, { linea }) => {
    const q = cantidades[linea.id] ?? 0;
    return q > 0 ? s + lineaRecalculada({ ...linea, quantity: q }).total : s;
  }, 0), [quedan, cantidades]);

  const nada = !quedan || quedan.every(l => l.queda <= 0);
  const elegidas = Object.values(cantidades).some(q => q > 0);

  const cambiar = (l: InvoiceLineItem, max: number, delta: number) => setCantidades(c => {
    const paso = Number.isInteger(max) ? 1 : max;
    return { ...c, [l.id]: Math.min(max, Math.max(0, Math.round(((c[l.id] ?? 0) + delta * paso) * 1000) / 1000)) };
  });
  const todo = () => setCantidades(Object.fromEntries((quedan ?? []).filter(l => l.queda > 0).map(l => [l.linea.id, l.queda])));

  const devolver = async () => {
    if (!motivo.trim()) { setFallo('Escribe o elige el motivo: va impreso en la rectificativa.'); return; }
    if (!navigator.onLine) { setFallo('Sin conexión no se puede emitir la devolución: hazla cuando vuelva la red.'); return; }
    setEnviando(true);
    setFallo('');
    let borrador: Invoice | null = null;
    try {
      const pedidas = Object.fromEntries(Object.entries(cantidades).filter(([, q]) => q > 0));
      borrador = await crearRectificativa(ticket.id, { motivo: motivo.trim(), cantidades: pedidas });
      const emitida = await issueInvoice({
        ...borrador,
        paymentMethod: metodo,
        posSessionId: sesionId ?? ticket.posSessionId,
      });
      onHecha(emitida);
    } catch (e) {
      // Una devolución que no se llega a sellar no se queda a medias: el
      // borrador impediría hacer la siguiente («ya hay una en borrador»).
      if (borrador) await deleteInvoice(borrador.id).catch(() => {});
      setFallo(e instanceof Error ? e.message : 'No se ha podido hacer la devolución.');
      setEnviando(false);
    }
  };

  return (
    <TpvDialogo
      titulo={`Devolver del ticket ${ticket.number}`}
      subtitulo="Elige qué devuelve, cómo le das el dinero y por qué"
      icono={<RotateCcw size={20} />}
      ancho="lg"
      onClose={onClose}
      bloqueado={enviando}
      className="tpvdev"
      pie={
        <>
          <span className="tpvd-pie-pista">Sale una factura rectificativa sellada; el ticket original no cambia</span>
          <button type="button" className="tpvd-boton tpvd-boton--principal" onClick={devolver} disabled={!elegidas || enviando}>
            {enviando ? <Loader2 size={16} className="spin" /> : <RotateCcw size={16} />}
            Devolver {formatCurrency(importe)}
          </button>
        </>
      }
    >
      <div className="tpvdev-rejilla">
        <div>
          <div className="tpvdev-titulo">
            <strong>Qué devuelve</strong>
            {!nada && <button type="button" className="btn btn-sm btn-ghost" onClick={todo}>Todo</button>}
          </div>
          {quedan === null ? (
            <p className="tpvcl-nota"><Loader2 size={14} className="spin" /> Mirando lo que ya se ha devuelto…</p>
          ) : nada ? (
            <p className="tpvcl-nota">Este ticket ya está devuelto entero.</p>
          ) : (
            <ul className="tpvdv-lista">
              {quedan.map(({ linea, queda }) => {
                const q = cantidades[linea.id] ?? 0;
                return (
                  <li key={linea.id} className={`${q > 0 ? 'is-marcada' : ''} ${queda <= 0 ? 'is-hecha' : ''}`}>
                    <div className="tpvdv-nombre">
                      <strong>{linea.productName}</strong>
                      <span>{queda <= 0 ? 'Ya devuelto' : `${queda} de ${linea.quantity} · ${formatCurrency(linea.total / (linea.quantity || 1))} c/u`}</span>
                    </div>
                    {queda > 0 && (
                      <div className="tpv-cart-line-qty">
                        <button type="button" onClick={() => cambiar(linea, queda, -1)} disabled={q <= 0} aria-label={`Una ${linea.productName} menos`}><Minus size={14} /></button>
                        <span>{q}</span>
                        <button type="button" onClick={() => cambiar(linea, queda, 1)} disabled={q >= queda} aria-label={`Una ${linea.productName} más`}><Plus size={14} /></button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="tpvdev-derecha">
          <strong className="tpvdev-titulo">Cómo se le devuelve</strong>
          <div className="tpvc-metodos" role="radiogroup" aria-label="Cómo se devuelve el dinero">
            {METODOS.map(m => (
              <button key={m.id} type="button" role="radio" aria-checked={metodo === m.id} className={`tpvc-metodo ${metodo === m.id ? 'is-activo' : ''}`} onClick={() => setMetodo(m.id)}>
                <m.icono size={20} /><span>{m.nombre}</span>
              </button>
            ))}
          </div>
          <strong className="tpvdev-titulo">Motivo</strong>
          <div className="tpvle-chips">
            {MOTIVOS.map(m => (
              <button key={m} type="button" className={motivo === m ? 'is-activo' : ''} onClick={() => setMotivo(m)}>{m}</button>
            ))}
          </div>
          <input className="form-input" value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="U otro motivo" maxLength={120} />
          {fallo && <p className="tpvc-error" role="alert">{fallo}</p>}
        </div>
      </div>
    </TpvDialogo>
  );
}
