'use client';

/**
 * COBRAR UNA PARTE DE LA MESA
 *
 * «Yo pago lo mío»: se marca lo que se lleva cada uno (dos cañas y la
 * ración) y se cobra solo eso, con su propio ticket. Lo demás se queda en
 * la mesa para el siguiente. Para pagar a partes iguales no hace falta
 * esto: en el cobro, «Pagar entre varios».
 */

import { useMemo, useState } from 'react';
import { Minus, Plus, Split } from 'lucide-react';
import TpvDialogo from './TpvDialogo';
import type { PosCartLine } from '@/lib/types';
import { formatCurrency } from '@/lib/utils';
import { separarCuenta } from '@/lib/tpv/cobro';

interface Props {
  mesa: string;
  lineas: PosCartLine[];
  /** Lo que cuestan unas líneas, con ofertas, descuentos e impuestos. */
  totalDe: (lineas: PosCartLine[]) => number;
  onCobrar: (cobrar: PosCartLine[], quedan: PosCartLine[]) => void;
  onClose: () => void;
}

export default function TpvDividirCuenta({ mesa, lineas, totalDe, onCobrar, onClose }: Props) {
  const [cantidades, setCantidades] = useState<Record<string, number>>({});
  const { cobrar, quedan } = useMemo(() => separarCuenta(lineas, cantidades), [lineas, cantidades]);
  const importe = cobrar.length ? totalDe(cobrar) : 0;
  const todo = quedan.length === 0;

  const cambiar = (l: PosCartLine, delta: number) => setCantidades(c => {
    const actual = c[l.productId] ?? 0;
    // A peso se cobra entero o nada: medio kilo de una ración no se reparte.
    const paso = Number.isInteger(l.quantity) ? 1 : l.quantity;
    return { ...c, [l.productId]: Math.min(l.quantity, Math.max(0, Math.round((actual + delta * paso) * 1000) / 1000)) };
  });

  return (
    <TpvDialogo
      titulo={`Cobrar una parte · Mesa ${mesa}`}
      subtitulo="Marca lo que paga esta persona; lo demás se queda en la mesa"
      icono={<Split size={20} />}
      ancho="md"
      onClose={onClose}
      className="tpvdv"
      pie={
        <>
          <span className="tpvd-pie-pista">{todo ? 'Es toda la cuenta' : `Quedan ${formatCurrency(totalDe(quedan))} en la mesa`}</span>
          <button
            type="button"
            className="tpvd-boton tpvd-boton--principal"
            disabled={cobrar.length === 0}
            onClick={() => onCobrar(cobrar, quedan)}
          >
            Cobrar {formatCurrency(importe)}
          </button>
        </>
      }
    >
      <ul className="tpvdv-lista">
        {lineas.map(l => {
          const marcada = cantidades[l.productId] ?? 0;
          return (
            <li key={l.productId} className={marcada > 0 ? 'is-marcada' : ''}>
              <button type="button" className="tpvdv-nombre" onClick={() => cambiar(l, marcada >= l.quantity ? -l.quantity : 1)}>
                <strong>{l.productName}</strong>
                <span>{l.quantity} en la mesa</span>
              </button>
              <div className="tpv-cart-line-qty">
                <button type="button" onClick={() => cambiar(l, -1)} disabled={marcada <= 0} aria-label={`Una ${l.productName} menos`}><Minus size={14} /></button>
                <span>{marcada}</span>
                <button type="button" onClick={() => cambiar(l, 1)} disabled={marcada >= l.quantity} aria-label={`Una ${l.productName} más`}><Plus size={14} /></button>
              </div>
            </li>
          );
        })}
      </ul>
    </TpvDialogo>
  );
}
