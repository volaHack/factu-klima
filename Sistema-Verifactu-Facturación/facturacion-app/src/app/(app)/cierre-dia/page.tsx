'use client';

/**
 * CIERRE DEL DÍA
 *
 * Lo que se hace al volver de la ruta, en una pantalla y sin hojas:
 *  1. Contar el efectivo billete a billete y ver al momento si cuadra con lo
 *     facturado en efectivo ese día. Si un cliente no pagó, se toca su fila y
 *     sale de lo esperado (y aparece en el resumen).
 *  2. Ver las transferencias del día, para mirarlas luego en el banco.
 *  3. Marcar qué albaranes y facturas vuelven firmados; los que faltan salen
 *     en la lista.
 *  4. Copiar el resumen y mandarlo a la oficina por WhatsApp o correo.
 *
 * No emite ni cambia ningún documento. Lo marcado se guarda en este equipo,
 * por fecha, para poder dejarlo a medias y seguir. Las cuentas están en
 * lib/cierreDia.ts.
 */

import { useEffect, useMemo, useState } from 'react';
import { Banknote, Landmark, PenLine, Copy, Printer, CheckCheck, Coins, CircleCheck, CircleAlert } from 'lucide-react';
import PageSkeleton from '@/components/ui/PageSkeleton';
import { getInvoices, getAlbaranes } from '@/lib/storage';
import type { Albaran, Invoice } from '@/lib/types';
import {
  DENOMINACIONES, MARCAS_VACIAS, claveMarcas, documentosDelDia, leerMarcas, resumirDia, textoResumen,
  type MarcasDia,
} from '@/lib/cierreDia';
import { useToast } from '@/hooks/useToast';
import s from './cierre-dia.module.css';

const eur = (c: number) => (c / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });
const hoyLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const nombreDenominacion = (c: number) => (c >= 100 ? `${c / 100} €` : `${c} cts`);

export default function CierreDiaPage() {
  const [fecha, setFecha] = useState(hoyLocal);
  const [datos, setDatos] = useState<{ facturas: Invoice[]; albaranes: Albaran[] } | null>(null);
  const [guardadas, setGuardadas] = useState<{ fecha: string; marcas: MarcasDia } | null>(null);
  const { success, error: toastError } = useToast();

  useEffect(() => {
    let vivo = true;
    Promise.all([getInvoices(), getAlbaranes()])
      .then(([facturas, albaranes]) => { if (vivo) setDatos({ facturas, albaranes }); })
      .catch(() => { if (vivo) setDatos({ facturas: [], albaranes: [] }); });
    return () => { vivo = false; };
  }, []);

  // Lo marcado de esa fecha: se lee del equipo al cambiar de día.
  const marcas: MarcasDia = useMemo(() => {
    if (guardadas && guardadas.fecha === fecha) return guardadas.marcas;
    try { return leerMarcas(localStorage.getItem(claveMarcas(fecha))); } catch { return MARCAS_VACIAS; }
  }, [guardadas, fecha]);

  const cambiar = (nuevas: MarcasDia) => {
    setGuardadas({ fecha, marcas: nuevas });
    try { localStorage.setItem(claveMarcas(fecha), JSON.stringify(nuevas)); } catch { /* sin almacenamiento: vale para esta sesión */ }
  };
  const alternar = (lista: 'noCobrados' | 'firmados', id: string) => {
    const actual = new Set(marcas[lista]);
    if (actual.has(id)) actual.delete(id); else actual.add(id);
    cambiar({ ...marcas, [lista]: [...actual] });
  };

  const entradas = useMemo(
    () => (datos ? documentosDelDia(datos.facturas, datos.albaranes, fecha) : []),
    [datos, fecha],
  );
  const r = useMemo(() => resumirDia(entradas, marcas), [entradas, marcas]);
  const efectivo = entradas.filter(e => e.grupo === 'efectivo');
  const transferencias = entradas.filter(e => e.grupo === 'transferencia');

  if (!datos) return <PageSkeleton />;

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(textoResumen(fecha, entradas, r));
      success('Resumen copiado', 'Pégalo en WhatsApp o en un correo para la oficina.');
    } catch {
      toastError('No se pudo copiar', 'Selecciona el texto a mano desde la vista de impresión.');
    }
  };

  const cuadra = r.contado > 0 && r.diferencia === 0;

  return (
    <div className={s.pagina}>
      <div className="page-header">
        <div>
          <h1 className="page-title"><Coins size={22} aria-hidden="true" /> Cierre del día</h1>
          <p className="page-subtitle">Cuenta el efectivo, aparta las transferencias y marca las firmas. Sin hojas.</p>
        </div>
        <div className={s.acciones}>
          <input type="date" className="form-input" value={fecha} max={hoyLocal()} onChange={e => e.target.value && setFecha(e.target.value)} aria-label="Día" />
          <button type="button" className="btn btn-secondary" onClick={() => window.print()}><Printer size={16} /> Imprimir</button>
          <button type="button" className="btn btn-primary" onClick={copiar} disabled={entradas.length === 0}><Copy size={16} /> Copiar resumen</button>
        </div>
      </div>

      {entradas.length === 0 ? (
        <div className="card"><p className={s.vacio}>No hay facturas ni albaranes emitidos ese día.</p></div>
      ) : (
        <>
          {/* Las cuatro cifras que importan, arriba y grandes. */}
          <div className={s.cifras}>
            <Cifra etiqueta="Efectivo esperado" valor={eur(r.efectivoEsperado)} nota={`${r.efectivoFacturas - r.noCobrados.length} facturas`} />
            <Cifra
              etiqueta="Contado"
              valor={r.contado > 0 ? eur(r.contado) : '—'}
              nota={r.contado === 0 ? 'Cuenta abajo' : cuadra ? 'Cuadra' : r.diferencia > 0 ? `Sobran ${eur(r.diferencia)}` : `Faltan ${eur(-r.diferencia)}`}
              estado={r.contado === 0 ? undefined : cuadra ? 'bien' : 'mal'}
            />
            <Cifra etiqueta="Transferencias" valor={eur(r.transferencias)} nota={`${r.transferenciasFacturas} para mirar en el banco`} />
            <Cifra
              etiqueta="Firmas"
              valor={`${entradas.length - r.firmasPendientes.length} / ${entradas.length}`}
              nota={r.firmasPendientes.length === 0 ? 'Todas de vuelta' : `Faltan ${r.firmasPendientes.length}`}
              estado={r.firmasPendientes.length === 0 ? 'bien' : undefined}
            />
          </div>

          <div className={s.rejilla}>
            {/* 1. El efectivo: lo esperado y el conteo, uno al lado del otro. */}
            <section className="card" aria-labelledby="t-efectivo">
              <h2 id="t-efectivo" className={s.titulo}><Banknote size={18} aria-hidden="true" /> Cobrado en efectivo</h2>
              <p className={s.ayuda}>Toca una fila si ese cliente no pagó: sale de lo esperado.</p>
              <ul className={s.lista}>
                {efectivo.map(e => {
                  const noPago = marcas.noCobrados.includes(e.id);
                  return (
                    <li key={e.id}>
                      <button type="button" className={`${s.fila} ${noPago ? s.tachada : ''}`} aria-pressed={noPago} onClick={() => alternar('noCobrados', e.id)}>
                        <span className={s.cliente}>{e.cliente}<small>{e.numero}{noPago ? ' · no pagó' : ''}</small></span>
                        <span className={s.importe}>{eur(e.centimos)}</span>
                      </button>
                    </li>
                  );
                })}
                {efectivo.length === 0 && <li className={s.vacio}>Ese día no hay cobros en efectivo.</li>}
              </ul>
            </section>

            <section className="card" aria-labelledby="t-conteo">
              <h2 id="t-conteo" className={s.titulo}><Coins size={18} aria-hidden="true" /> Contar la caja</h2>
              <p className={s.ayuda}>Pon cuántos hay de cada uno. El total y la diferencia salen solos.</p>
              <div className={s.billetes}>
                {DENOMINACIONES.map(d => (
                  <label key={d} className={s.billete}>
                    <span>{nombreDenominacion(d)}</span>
                    <input
                      type="number" inputMode="numeric" min={0} step={1} className="form-input"
                      value={marcas.conteo[String(d)] ?? ''}
                      onChange={ev => {
                        const n = Math.max(0, Math.floor(Number(ev.target.value) || 0));
                        const conteo = { ...marcas.conteo };
                        if (n > 0) conteo[String(d)] = n; else delete conteo[String(d)];
                        cambiar({ ...marcas, conteo });
                      }}
                    />
                  </label>
                ))}
              </div>
              <div className={`${s.cuadre} ${r.contado === 0 ? '' : cuadra ? s.bien : s.mal}`} role="status">
                {r.contado === 0 ? 'Aún sin contar' : cuadra
                  ? <><CircleCheck size={16} aria-hidden="true" /> Cuadra con lo facturado</>
                  : <><CircleAlert size={16} aria-hidden="true" /> {r.diferencia > 0 ? `Sobran ${eur(r.diferencia)}` : `Faltan ${eur(-r.diferencia)}`}</>}
              </div>
              {r.contado > 0 && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => cambiar({ ...marcas, conteo: {} })}>Vaciar el conteo</button>
              )}
            </section>

            {/* 2. Transferencias: solo lista, se miran en el banco. */}
            <section className="card" aria-labelledby="t-transf">
              <h2 id="t-transf" className={s.titulo}><Landmark size={18} aria-hidden="true" /> Transferencias del día</h2>
              <p className={s.ayuda}>No se cuentan aquí: compruébalas en Conciliación cuando lleguen al banco.</p>
              <ul className={s.lista}>
                {transferencias.map(e => (
                  <li key={e.id} className={s.filaFija}>
                    <span className={s.cliente}>{e.cliente}<small>{e.numero}</small></span>
                    <span className={s.importe}>{eur(e.centimos)}</span>
                  </li>
                ))}
                {transferencias.length === 0 && <li className={s.vacio}>Ese día no hay transferencias.</li>}
              </ul>
            </section>

            {/* 3. Firmas. */}
            <section className="card" aria-labelledby="t-firmas">
              <div className={s.tituloConAccion}>
                <h2 id="t-firmas" className={s.titulo}><PenLine size={18} aria-hidden="true" /> Albaranes firmados</h2>
                {r.firmasPendientes.length > 0 && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => cambiar({ ...marcas, firmados: entradas.map(e => e.id) })}>
                    <CheckCheck size={15} /> Todos firmados
                  </button>
                )}
              </div>
              <p className={s.ayuda}>Marca cada papel firmado que vuelve. Lo que falte sale en el resumen.</p>
              <ul className={s.lista}>
                {entradas.map(e => {
                  const firmado = marcas.firmados.includes(e.id);
                  return (
                    <li key={e.id}>
                      <button type="button" className={`${s.fila} ${firmado ? s.hecha : ''}`} aria-pressed={firmado} onClick={() => alternar('firmados', e.id)}>
                        <span className={s.check} aria-hidden="true">{firmado ? '✓' : ''}</span>
                        <span className={s.cliente}>{e.cliente}<small>{e.numero} · {e.forma}</small></span>
                        <span className={s.importe}>{eur(e.centimos)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>

          {/* Para imprimir: el resumen en texto, tal cual se manda. */}
          <pre className={s.impresion}>{textoResumen(fecha, entradas, r)}</pre>
        </>
      )}
    </div>
  );
}

function Cifra({ etiqueta, valor, nota, estado }: { etiqueta: string; valor: string; nota: string; estado?: 'bien' | 'mal' }) {
  return (
    <div className={`card ${s.cifra} ${estado === 'bien' ? s.bien : estado === 'mal' ? s.mal : ''}`}>
      <span className={s.etiqueta}>{etiqueta}</span>
      <strong className={s.valor}>{valor}</strong>
      <span className={s.nota}>{nota}</span>
    </div>
  );
}

