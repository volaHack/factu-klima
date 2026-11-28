'use client';

import { useState, type ReactNode } from 'react';
import { Minus, Plus, Trash2, PauseCircle, ShoppingBag, Percent, Tag, ChefHat, StickyNote, X, LayoutGrid } from 'lucide-react';
import { PosCartLine } from '@/lib/types';
import { formatCurrency } from '@/lib/utils';

/**
 * Lo que una oferta le hace a una línea del carrito.
 *
 * Se pasa ya calculado desde la pantalla del TPV, que es quien tiene las
 * ofertas cargadas: el carrito sólo lo pinta. Así el cálculo sigue estando
 * en un solo sitio —`lib/tpv/cobro.ts`— y esta lista no tiene que saber
 * nada de promociones para enseñarlas.
 */
export interface OfertaEnLinea {
  /** Lo que se ahorra en esta línea, en euros. */
  ahorro: number;
  /** «3x2 · 1 unidad gratis». Es lo que el cajero le lee al cliente. */
  detalle: string;
}

interface TpvCartProps {
  lines: PosCartLine[];
  /**
   * Lo que cuesta cada línea y el ticket, ya con ofertas y descuentos e
   * impuestos incluidos. Lo calcula la pantalla con el mismo código que la
   * factura: el carrito no hace cuentas propias.
   */
  totales: { porLinea: number[]; total: number; ahorroTicket: number };
  /**
   * Ofertas aplicadas, por POSICIÓN en `lines`.
   *
   * Por posición y no por `productId` porque el mismo artículo puede
   * aparecer dos veces en el carrito y entonces la clave por producto
   * machacaría una con la otra.
   */
  ofertas?: Map<number, OfertaEnLinea>;
  onIncrement: (productId: string) => void;
  onDecrement: (productId: string) => void;
  onRemove: (productId: string) => void;
  /** Tocar la línea: cantidad, precio, descuento y nota. */
  onEditLine?: (productId: string) => void;
  /** Descuento a todo el ticket, en %. */
  descuentoTicket?: number;
  onDescuentoTicket?: (porcentaje: number) => void;
  onClear: () => void;
  onHold: () => void;
  onCheckout: () => void;
  heldCount: number;
  onShowHeld: () => void;
  title?: string;
  tableMode?: boolean;
  /** Botones propios de la mesa (comanda, cobrar una parte…). */
  acciones?: ReactNode;
  /** Volver al plano de mesas (la mesa sigue abierta). */
  onSalirMesa?: () => void;
}

const DESCUENTOS_TICKET = [5, 10, 15, 20];

export default function TpvCart({
  lines,
  totales,
  onIncrement,
  onDecrement,
  onRemove,
  onEditLine,
  descuentoTicket = 0,
  onDescuentoTicket,
  onClear,
  onHold,
  onCheckout,
  heldCount,
  onShowHeld,
  title,
  tableMode,
  ofertas,
  acciones,
  onSalirMesa,
}: TpvCartProps) {
  const [eligiendoDescuento, setEligiendoDescuento] = useState(false);
  const [otroDescuento, setOtroDescuento] = useState('');
  const total = totales.total;
  const ahorroOfertas = lines.reduce((sum, _l, i) => sum + (ofertas?.get(i)?.ahorro ?? 0), 0);
  const itemCount = lines.reduce((sum, l) => sum + l.quantity, 0);
  const unidades = Number.isInteger(itemCount) ? itemCount : Number(itemCount.toFixed(3));

  const ponerDescuento = (n: number) => {
    onDescuentoTicket?.(Math.min(100, Math.max(0, n)));
    setEligiendoDescuento(false);
    setOtroDescuento('');
  };

  return (
    <aside className="tpv-cart">
      <div className="tpv-cart-header">
        <h2>{title || 'Venta actual'}</h2>
        {tableMode && onSalirMesa && (
          <button className="tpv-cart-held-btn" onClick={onSalirMesa} title="La mesa sigue abierta: vuelve a ella desde el plano">
            <LayoutGrid size={14} /> Mesas
          </button>
        )}
        {!tableMode && (
          <button className="tpv-cart-held-btn" onClick={onShowHeld} disabled={heldCount === 0}>
            <PauseCircle size={14} /> Aparcadas {heldCount > 0 ? `(${heldCount})` : ''}
          </button>
        )}
      </div>

      <div className="tpv-cart-lines">
        {lines.length === 0 ? (
          <div className="tpv-cart-empty">
            <ShoppingBag size={32} />
            <p>{tableMode ? 'La mesa está vacía: toca productos para apuntarlos' : 'Escanea o toca un producto para empezar'}</p>
            {!tableMode && <span className="tpv-cart-empty-pista">F1 para buscar · F4 para venta libre</span>}
          </div>
        ) : (
          lines.map((l, i) => {
            const porMandar = tableMode ? Math.round((l.quantity - (l.enviadoCocina ?? 0)) * 1000) / 1000 : 0;
            return (
              <div key={l.productId} className="tpv-cart-line">
                <button
                  type="button"
                  className="tpv-cart-line-info"
                  onClick={() => onEditLine?.(l.productId)}
                  disabled={!onEditLine}
                  title={onEditLine ? 'Toca para cambiar cantidad, precio, descuento o nota' : undefined}
                >
                  <span className="tpv-cart-line-name">{l.productName}</span>
                  {/* La oferta, debajo del nombre y con lo que ahorra al lado.
                      Sin esto el total salía bien pero el cajero no podía
                      contestar al cliente que pregunta por qué le cuesta eso. */}
                  {ofertas?.get(i) && (
                    <span className="tpv-cart-line-oferta">
                      <Tag size={11} />
                      {ofertas.get(i)!.detalle}
                      <b>−{formatCurrency(ofertas.get(i)!.ahorro)}</b>
                    </span>
                  )}
                  {l.note && <span className="tpv-cart-line-nota"><StickyNote size={11} /> {l.note}</span>}
                  <span className="tpv-cart-line-meta">
                    <span className="tpv-cart-line-unit">{formatCurrency(l.unitPrice)} / {l.unit}</span>
                    {l.discountPercent > 0 && <span className="tpv-discount-badge"><Percent size={10} />−{l.discountPercent}%</span>}
                    {tableMode && (l.enviadoCocina ?? 0) > 0 && (
                      <span className={`tpv-cart-line-cocina ${porMandar > 0 ? 'is-pendiente' : ''}`}>
                        <ChefHat size={11} /> {porMandar > 0 ? `${porMandar} sin mandar` : 'En cocina'}
                      </span>
                    )}
                  </span>
                </button>
                <div className="tpv-cart-line-qty">
                  <button onClick={() => onDecrement(l.productId)} aria-label={`Quitar uno de ${l.productName}`}>
                    <Minus size={14} />
                  </button>
                  <span>{l.quantity}</span>
                  <button onClick={() => onIncrement(l.productId)} aria-label={`Añadir uno de ${l.productName}`}>
                    <Plus size={14} />
                  </button>
                </div>
                <span className="tpv-cart-line-total">{formatCurrency(totales.porLinea[i] ?? 0)}</span>
                <button className="tpv-cart-line-remove" onClick={() => onRemove(l.productId)} aria-label={`Eliminar ${l.productName}`}>
                  <Trash2 size={14} />
                </button>
              </div>
            );
          })
        )}
      </div>

      <div className="tpv-cart-footer">
        {/* El ahorro del ticket entero: es lo que se canta en alto al
            cobrar, y lo que el cliente quiere oír. */}
        {ahorroOfertas > 0 && (
          <div className="tpv-cart-ahorro-row">
            <span><Tag size={13} /> Ahorro en ofertas</span>
            <span className="tpv-cart-ahorro">−{formatCurrency(ahorroOfertas)}</span>
          </div>
        )}
        {onDescuentoTicket && lines.length > 0 && (
          eligiendoDescuento ? (
            <div className="tpv-cart-dto-elegir" role="group" aria-label="Descuento a todo el ticket">
              {DESCUENTOS_TICKET.map(n => (
                <button key={n} type="button" className={descuentoTicket === n ? 'is-activo' : ''} onClick={() => ponerDescuento(n)}>{n}%</button>
              ))}
              <form onSubmit={e => { e.preventDefault(); const n = Number(otroDescuento.replace(',', '.')); if (n >= 0 && n <= 100) ponerDescuento(n); }}>
                <input
                  value={otroDescuento}
                  onChange={e => setOtroDescuento(e.target.value)}
                  inputMode="decimal"
                  placeholder="Otro %"
                  aria-label="Otro porcentaje"
                />
              </form>
              <button type="button" onClick={() => setEligiendoDescuento(false)} aria-label="Cerrar"><X size={14} /></button>
            </div>
          ) : descuentoTicket > 0 ? (
            <div className="tpv-cart-ahorro-row">
              <button type="button" className="tpv-cart-dto-activo" onClick={() => setEligiendoDescuento(true)}>
                <Percent size={13} /> Descuento al ticket {descuentoTicket}%
              </button>
              <span className="tpv-cart-ahorro">
                −{formatCurrency(totales.ahorroTicket)}
                <button type="button" onClick={() => ponerDescuento(0)} aria-label="Quitar el descuento al ticket"><X size={12} /></button>
              </span>
            </div>
          ) : (
            <button type="button" className="tpv-cart-dto-boton" onClick={() => setEligiendoDescuento(true)}>
              <Percent size={13} /> Descuento a todo el ticket
            </button>
          )
        )}
        <div className="tpv-cart-total-row">
          <span>{unidades} {unidades === 1 ? 'artículo' : 'artículos'}</span>
          <span className="tpv-cart-total">{formatCurrency(total)}</span>
        </div>
        {acciones && <div className="tpv-cart-acciones-mesa">{acciones}</div>}
        <div className="tpv-cart-actions">
          <button className="btn btn-secondary" onClick={onClear} disabled={lines.length === 0} title="Vaciar cesta">
            Vaciar
          </button>
          {!tableMode && (
            <button className="btn btn-secondary" onClick={onHold} disabled={lines.length === 0} title="Aparcar ticket (F3)">
              Aparcar (F3)
            </button>
          )}
          <button className="btn btn-primary tpv-checkout-btn" onClick={onCheckout} disabled={lines.length === 0} title={tableMode ? 'Cobrar la cuenta de la mesa' : 'Cobrar (F2 / Espacio)'}>
            {tableMode ? `Cobrar mesa ${lines.length > 0 ? formatCurrency(total) : ''}` : `Cobrar ${lines.length > 0 ? formatCurrency(total) : ''} (F2)`}
          </button>
        </div>
      </div>
    </aside>
  );
}
