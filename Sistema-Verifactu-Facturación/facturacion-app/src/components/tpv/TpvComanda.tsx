'use client';

/**
 * LA COMANDA PARA COCINA
 *
 * Solo lo que la cocina no sabe todavía: lo pedido desde la última comanda,
 * con su nota, y lo que se ha quitado después de mandarlo («ANULAR 1
 * bravas»). Se imprime en la impresora de tickets de este equipo (la misma
 * del ticket) y, al mandarla, la mesa recuerda qué está ya en cocina para
 * que la siguiente no repita platos.
 */

import { useRef, useState } from 'react';
import { ChefHat, Printer, Send } from 'lucide-react';
import TpvDialogo from './TpvDialogo';
import type { LineaComanda } from '@/lib/tpv/cobro';
import { imprimirTicket } from '@/lib/tpv/impresion';

interface Props {
  mesa: string;
  lineas: LineaComanda[];
  /** `impresa`: si se ha mandado a la impresora o solo se marca como enviada. */
  onEnviada: (impresa: boolean) => void;
  onClose: () => void;
}

const cantidad = (n: number) => (Number.isInteger(n) ? String(Math.abs(n)) : Math.abs(n).toFixed(3).replace('.', ','));

export default function TpvComanda({ mesa, lineas, onEnviada, onClose }: Props) {
  const papel = useRef<HTMLDivElement>(null);
  const [imprimiendo, setImprimiendo] = useState(false);
  const hora = new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  const nuevas = lineas.filter(l => l.cantidad > 0);
  const anuladas = lineas.filter(l => l.cantidad < 0);

  const imprimir = async () => {
    if (!papel.current) return;
    setImprimiendo(true);
    try {
      await imprimirTicket(papel.current);
      onEnviada(true);
    } finally {
      setImprimiendo(false);
    }
  };

  return (
    <TpvDialogo
      titulo={`Comanda · Mesa ${mesa}`}
      subtitulo={lineas.length ? `${nuevas.length} ${nuevas.length === 1 ? 'plato nuevo' : 'platos nuevos'}${anuladas.length ? ` · ${anuladas.length} para anular` : ''}` : 'La cocina ya lo tiene todo'}
      icono={<ChefHat size={20} />}
      ancho="sm"
      onClose={onClose}
      className="tpvco"
      pie={lineas.length ? (
        <>
          <button type="button" className="tpvd-boton" onClick={() => onEnviada(false)} title="Si se la has cantado a la cocina o la apuntas a mano">
            <Send size={16} /> Solo marcar
          </button>
          <button type="button" className="tpvd-boton tpvd-boton--principal" onClick={imprimir} disabled={imprimiendo} data-autofocus>
            <Printer size={16} /> Imprimir y mandar
          </button>
        </>
      ) : undefined}
    >
      {lineas.length === 0 ? (
        <div className="tpvx-vacio">
          <ChefHat size={28} />
          <strong>Nada nuevo para cocina</strong>
          <span>Todo lo de esta mesa ya se ha mandado. Lo que apuntes ahora saldrá en la siguiente comanda.</span>
        </div>
      ) : (
        <div className="tpv-ticket tpvco-papel" ref={papel}>
          <div className="tpvco-cabecera">
            <strong>MESA {mesa}</strong>
            <span>{hora}</span>
          </div>
          <ul>
            {nuevas.map((l, i) => (
              <li key={`n${i}`}>
                <b>{cantidad(l.cantidad)}</b>
                <span>{l.nombre}{l.nota && <em>→ {l.nota}</em>}</span>
              </li>
            ))}
            {anuladas.map((l, i) => (
              <li key={`a${i}`} className="is-anulada">
                <b>{cantidad(l.cantidad)}</b>
                <span>ANULAR · {l.nombre}{l.nota && <em>→ {l.nota}</em>}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </TpvDialogo>
  );
}
