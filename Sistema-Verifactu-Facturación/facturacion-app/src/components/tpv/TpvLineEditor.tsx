'use client';

/**
 * CAMBIAR UNA LÍNEA DEL TICKET
 *
 * Lo que en un mostrador se hace sin pensar y un TPV rígido no deja: «ponme
 * 2,5 kilos», «a este cliente se lo dejo a 8 €», «un 12 % por la tara»,
 * «la hamburguesa, sin cebolla». Todo desde un solo sitio y viendo cómo
 * queda la línea antes de guardarla.
 *
 * El descuento es libre (no solo 5-10-15-20) y la nota no va a la
 * factura: va a la comanda de cocina y al carrito.
 */

import { useMemo, useState } from 'react';
import { PencilLine, Trash2, Check } from 'lucide-react';
import TpvDialogo from './TpvDialogo';
import { PosCartLine, UnitOfMeasure } from '@/lib/types';
import { calculateLineSubtotal, calculateLineTax, formatCurrency } from '@/lib/utils';

interface Props {
  line: PosCartLine;
  /** Notas rápidas para la cocina (modo restaurante). */
  notasRapidas?: string[];
  onSave: (cambios: Pick<PosCartLine, 'quantity' | 'unitPrice' | 'discountPercent' | 'note'>) => void;
  onRemove: () => void;
  onClose: () => void;
}

const DESCUENTOS = [0, 5, 10, 15, 20, 25, 50];
const num = (s: string) => Number(s.replace(',', '.'));

export default function TpvLineEditor({ line, notasRapidas = [], onSave, onRemove, onClose }: Props) {
  // Se venden a granel (kilos, litros): admiten decimales.
  const aPeso = line.unit === UnitOfMeasure.KG || line.unit === UnitOfMeasure.LITRO;
  const [cantidad, setCantidad] = useState(String(line.quantity).replace('.', ','));
  const [precio, setPrecio] = useState(line.unitPrice.toFixed(2).replace('.', ','));
  const [descuento, setDescuento] = useState(String(line.discountPercent || 0).replace('.', ','));
  const [nota, setNota] = useState(line.note ?? '');

  const q = num(cantidad);
  const p = num(precio);
  const d = num(descuento);
  const problema =
    !(q > 0) ? 'La cantidad tiene que ser mayor que cero.'
      : !aPeso && !Number.isInteger(q) ? 'Este artículo se vende por unidades.'
        : !(p >= 0) ? 'El precio no puede ser negativo.'
          : !(d >= 0 && d <= 100) ? 'El descuento va de 0 a 100 %.'
            : null;

  const importe = useMemo(() => {
    if (problema) return null;
    const sub = calculateLineSubtotal(q, p, d);
    return sub + calculateLineTax(sub, line.taxRate);
  }, [problema, q, p, d, line.taxRate]);

  const guardar = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (problema) return;
    onSave({
      quantity: aPeso ? Math.round(q * 1000) / 1000 : q,
      unitPrice: Math.round(p * 10000) / 10000,
      discountPercent: Math.round(d * 100) / 100,
      note: nota.trim() || undefined,
    });
  };

  const paso = (delta: number) => {
    const siguiente = Math.max(aPeso ? 0.001 : 1, Math.round(((q || 0) + delta) * 1000) / 1000);
    setCantidad(String(siguiente).replace('.', ','));
  };

  return (
    <TpvDialogo
      titulo={line.productName}
      subtitulo={`${formatCurrency(line.unitPrice)} / ${line.unit} · ${line.taxRate} % de impuesto`}
      icono={<PencilLine size={20} />}
      ancho="md"
      onClose={onClose}
      className="tpvle"
      pie={
        <>
          <button type="button" className="tpvd-boton tpvle-quitar" onClick={onRemove}>
            <Trash2 size={16} /> Quitar del ticket
          </button>
          <button type="submit" form="tpvle-form" className="tpvd-boton tpvd-boton--principal" disabled={Boolean(problema)}>
            <Check size={16} /> {importe != null ? `Guardar · ${formatCurrency(importe)}` : 'Guardar'}
          </button>
        </>
      }
    >
      <form id="tpvle-form" className="tpvle-form" onSubmit={guardar}>
        <div className="tpvle-fila">
          <label className="tpvle-campo">
            <span>{line.unit === UnitOfMeasure.KG ? 'Peso (kg)' : line.unit === UnitOfMeasure.LITRO ? 'Litros' : 'Cantidad'}</span>
            <div className="tpvle-paso">
              <button type="button" onClick={() => paso(aPeso ? -0.1 : -1)} aria-label="Menos">−</button>
              <input value={cantidad} onChange={e => setCantidad(e.target.value)} inputMode="decimal" autoFocus />
              <button type="button" onClick={() => paso(aPeso ? 0.1 : 1)} aria-label="Más">+</button>
            </div>
          </label>
          <label className="tpvle-campo">
            <span>Precio por {line.unit} (sin impuesto)</span>
            <input value={precio} onChange={e => setPrecio(e.target.value)} inputMode="decimal" />
          </label>
        </div>

        <div className="tpvle-campo">
          <span>Descuento en esta línea</span>
          <div className="tpvle-chips" role="group" aria-label="Descuento">
            {DESCUENTOS.map(n => (
              <button key={n} type="button" className={d === n ? 'is-activo' : ''} onClick={() => setDescuento(String(n))}>
                {n === 0 ? 'Sin dto.' : `${n}%`}
              </button>
            ))}
            <input
              className="tpvle-otro"
              value={DESCUENTOS.includes(d) ? '' : descuento}
              onChange={e => setDescuento(e.target.value || '0')}
              inputMode="decimal"
              placeholder="Otro %"
              aria-label="Otro porcentaje de descuento"
            />
          </div>
        </div>

        <label className="tpvle-campo">
          <span>Nota (sale en la comanda, no en la factura)</span>
          <input value={nota} onChange={e => setNota(e.target.value)} maxLength={80} placeholder="Sin cebolla, poco hecha, para llevar…" />
        </label>
        {notasRapidas.length > 0 && (
          <div className="tpvle-chips" role="group" aria-label="Notas rápidas">
            {notasRapidas.map(n => (
              <button key={n} type="button" onClick={() => setNota(v => (v ? `${v}, ${n.toLowerCase()}` : n))}>{n}</button>
            ))}
          </div>
        )}

        {problema && <p className="tpvc-error" role="alert">{problema}</p>}
      </form>
    </TpvDialogo>
  );
}
