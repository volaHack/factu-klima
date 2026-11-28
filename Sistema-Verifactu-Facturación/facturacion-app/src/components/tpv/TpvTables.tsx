'use client';

/**
 * EL PLANO DE MESAS
 *
 * Cada local es distinto: un bar con barra y terraza, un restaurante de
 * treinta mesas, una cafetería con seis. Las mesas se configuran por zonas
 * (sala, terraza, barra) en este equipo, y cada mesa ocupada enseña lo que
 * lleva, cuánto hace que se abrió y si hay algo sin mandar a cocina: lo
 * que el camarero mira de un vistazo antes de acercarse.
 *
 * Una mesa abierta nunca desaparece del plano aunque se reduzca el número
 * de mesas de su zona: sale al final hasta que se cobra.
 */

import { useEffect, useState } from 'react';
import { Armchair, ChefHat, Settings2, Check } from 'lucide-react';
import { OpenCheck } from '@/lib/openChecks';
import type { PosCartLine } from '@/lib/types';
import { formatCurrency } from '@/lib/utils';

interface TpvTablesProps {
  checks: OpenCheck[];
  onCreateCheck: (tableId: string) => void;
  onOpenCheck: (check: OpenCheck) => void;
  /** Lo que lleva una mesa, con ofertas, descuentos e impuestos. */
  totalDe: (check: OpenCheck) => number;
}

export interface ZonasMesas { sala: number; terraza: number; barra: number }

const CLAVE = 'tpv-mesas';
const ZONAS: { clave: keyof ZonasMesas; nombre: string; prefijo: string }[] = [
  { clave: 'sala', nombre: 'Sala', prefijo: 'M' },
  { clave: 'terraza', nombre: 'Terraza', prefijo: 'T' },
  { clave: 'barra', nombre: 'Barra', prefijo: 'B' },
];
const POR_DEFECTO: ZonasMesas = { sala: 12, terraza: 0, barra: 0 };

export function leerZonas(): ZonasMesas {
  try {
    const z = JSON.parse(localStorage.getItem(CLAVE) ?? 'null') as Partial<ZonasMesas> | null;
    if (!z) return POR_DEFECTO;
    const n = (v: unknown, d: number) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 99 ? (v as number) : d);
    return { sala: n(z.sala, 12), terraza: n(z.terraza, 0), barra: n(z.barra, 0) };
  } catch {
    return POR_DEFECTO;
  }
}

/** Los nombres de las mesas: M-01… para la sala (los de siempre), T-01… y B-01…. */
export function mesasDe(z: ZonasMesas): { zona: string; ids: string[] }[] {
  return ZONAS
    .filter(Z => z[Z.clave] > 0)
    .map(Z => ({ zona: Z.nombre, ids: Array.from({ length: z[Z.clave] }, (_, i) => `${Z.prefijo}-${String(i + 1).padStart(2, '0')}`) }));
}

function minutosDesde(iso: string, ahora: number): string {
  const min = Math.max(0, Math.floor((ahora - new Date(iso).getTime()) / 60000));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;
}

const sinMandar = (lineas: PosCartLine[]) => lineas.some(l => l.quantity > (l.enviadoCocina ?? 0));

export default function TpvTables({ checks, onCreateCheck, onOpenCheck, totalDe }: TpvTablesProps) {
  const [zonas, setZonas] = useState<ZonasMesas>(POR_DEFECTO);
  const [editando, setEditando] = useState(false);
  const [ahora, setAhora] = useState(() => Date.now());

  useEffect(() => {
    queueMicrotask(() => setZonas(leerZonas()));
    const t = setInterval(() => setAhora(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const guardarZonas = (z: ZonasMesas) => {
    setZonas(z);
    try { localStorage.setItem(CLAVE, JSON.stringify(z)); } catch { /* sin almacenamiento: dura la sesión */ }
  };

  const grupos = mesasDe(zonas);
  const conocidas = new Set(grupos.flatMap(g => g.ids));
  const sueltas = checks.filter(c => !conocidas.has(c.tableId)).map(c => c.tableId);
  if (sueltas.length) grupos.push({ zona: 'Otras mesas abiertas', ids: sueltas });
  const ocupadas = checks.length;
  const enMesas = checks.reduce((s, c) => s + totalDe(c), 0);

  const mesa = (id: string) => {
    const check = checks.find(c => c.tableId === id);
    const unidades = check?.lines.reduce((s, l) => s + l.quantity, 0) ?? 0;
    return (
      <button
        key={id}
        className={`tpv-table ${check ? 'is-occupied' : ''} ${check && sinMandar(check.lines) ? 'is-cocina' : ''}`}
        onClick={() => (check ? onOpenCheck(check) : onCreateCheck(id))}
        aria-label={check ? `Mesa ${id}, ${formatCurrency(totalDe(check))}` : `Mesa ${id}, libre`}
      >
        <span className="tpv-table-top">
          <Armchair size={18} />
          {check && sinMandar(check.lines) && <ChefHat size={14} className="tpv-table-cocina" aria-label="Hay platos sin mandar a cocina" />}
        </span>
        <span className="tpv-table-id">{id}</span>
        {check ? (
          <>
            <span className="tpv-table-total">{formatCurrency(totalDe(check))}</span>
            <span className="tpv-table-meta">{minutosDesde(check.openedAt, ahora)} · {Number.isInteger(unidades) ? unidades : unidades.toFixed(1)} uds.</span>
          </>
        ) : (
          <span className="tpv-table-free">Libre</span>
        )}
      </button>
    );
  };

  return (
    <section className="tpv-tables-area">
      <div className="tpv-tables-cabecera">
        <div>
          <strong>{ocupadas ? `${ocupadas} ${ocupadas === 1 ? 'mesa ocupada' : 'mesas ocupadas'}` : 'Todas las mesas libres'}</strong>
          {ocupadas > 0 && <span>{formatCurrency(enMesas)} por cobrar</span>}
        </div>
        <button type="button" className={`btn btn-sm btn-ghost ${editando ? 'is-activo' : ''}`} onClick={() => setEditando(v => !v)}>
          {editando ? <Check size={15} /> : <Settings2 size={15} />} {editando ? 'Listo' : 'Mesas del local'}
        </button>
      </div>

      {editando && (
        <div className="tpv-tables-config">
          {ZONAS.map(Z => (
            <label key={Z.clave}>
              <span>{Z.nombre}</span>
              <input
                type="number"
                min={0}
                max={99}
                value={zonas[Z.clave]}
                onChange={e => guardarZonas({ ...zonas, [Z.clave]: Math.min(99, Math.max(0, Math.floor(Number(e.target.value) || 0))) })}
              />
            </label>
          ))}
          <small>Se guarda en este equipo. Las mesas abiertas no se pierden aunque bajes el número.</small>
        </div>
      )}

      {grupos.map(g => (
        <div key={g.zona} className="tpv-tables-zona">
          {(grupos.length > 1) && <h3>{g.zona}</h3>}
          <div className="tpv-tables-grid">{g.ids.map(mesa)}</div>
        </div>
      ))}
    </section>
  );
}
