'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, BookOpenCheck, Download, Loader2, Lock, LogOut, FileSpreadsheet } from 'lucide-react';

import { empresasQueLlevo, renunciarAcceso, type EmpresaGestionada } from '@/lib/gestoria';
import { cargarDatosDeEmpresa, type DatosDeEmpresa } from '@/lib/contabilidad/deEmpresa';
import {
  ejerciciosConDatos, emitidasDelEjercicio, etiquetaEstado, gastosDelEjercicio, recibidasDelEjercicio,
  resumenFiscalDelEjercicio, totalDelEjercicio,
} from '@/lib/gestoriaLibros';
import { librosDelEjercicio } from '@/lib/paqueteGestoria';
import { fechaDeRegistro, numeroDelProveedor } from '@/lib/compras';
import { descargar } from '@/lib/exportar';
import PaqueteTrimestre, { type CargarDocumentos } from '@/components/gestoria/PaqueteTrimestre';
import PageSkeleton from '@/components/ui/PageSkeleton';
import CifraQueCuenta from '@/components/ui/CifraQueCuenta';
import { useToast } from '@/hooks/useToast';
import { formatCurrency, formatDate } from '@/lib/utils';

/**
 * LOS LIBROS DE UNA EMPRESA, EN SOLO LECTURA.
 *
 * Lo que hace falta para presentar y cerrar: el resumen de cada trimestre
 * con el cálculo del modelo (420 en Canarias, 303 en la península), el
 * paquete del trimestre en CSV, los libros del año y el detalle de
 * emitidas, recibidas y gastos. Las cifras salen de los mismos cálculos
 * que ve la empresa en sus Listados fiscales.
 */

type Pestana = 'emitidas' | 'recibidas' | 'gastos';
const DE_UNA_VEZ = 100;
const pausa = (ms: number) => new Promise(r => setTimeout(r, ms));

export default function LibrosDeEmpresa() {
  const params = useParams();
  const router = useRouter();
  const empresaId = String(params.empresaId ?? '');
  const { success, error: toastError } = useToast();

  const [cargando, setCargando] = useState(true);
  const [empresa, setEmpresa] = useState<EmpresaGestionada | null>(null);
  const [datos, setDatos] = useState<DatosDeEmpresa | null>(null);
  const [anio, setAnio] = useState(() => new Date().getFullYear());
  const [pestana, setPestana] = useState<Pestana>('emitidas');
  const [cuantas, setCuantas] = useState(DE_UNA_VEZ);
  const [bajando, setBajando] = useState(false);
  const [confirmarDejar, setConfirmarDejar] = useState(false);
  const [dejando, setDejando] = useState(false);

  // Todos los cambios de estado van después de un await: en el cuerpo
  // síncrono del efecto provocarían un render en cascada.
  useEffect(() => {
    let cancelado = false;
    (async () => {
      try {
        const empresas = await empresasQueLlevo();
        const esta = empresas.find(e => e.userId === empresaId) ?? null;
        // Sin acceso no se pide nada más: volvería vacío.
        const todo = esta ? await cargarDatosDeEmpresa(empresaId) : null;
        if (cancelado) return;
        setEmpresa(esta);
        setDatos(todo);
      } catch (err) {
        if (cancelado) return;
        toastError('No se han podido cargar los libros', err instanceof Error ? err.message : '');
      } finally {
        if (!cancelado) setCargando(false);
      }
    })();
    return () => { cancelado = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empresaId]);

  const igic = Boolean(datos?.empresa.igicEnabled ?? empresa?.igic);
  const impuesto = igic ? 'IGIC' : 'IVA';
  const anios = useMemo(() => ejerciciosConDatos(datos?.facturas ?? [], datos?.gastos ?? []), [datos]);
  const trimestres = useMemo(
    () => (datos ? resumenFiscalDelEjercicio({ facturas: datos.facturas, gastos: datos.gastos, igic }, anio) : []),
    [datos, igic, anio],
  );
  const total = useMemo(() => totalDelEjercicio(trimestres), [trimestres]);
  const emitidas = useMemo(() => (datos ? emitidasDelEjercicio(datos.facturas, anio) : []), [datos, anio]);
  const recibidas = useMemo(() => (datos ? recibidasDelEjercicio(datos.facturas, anio) : []), [datos, anio]);
  const gastos = useMemo(() => (datos ? gastosDelEjercicio(datos.gastos, anio) : []), [datos, anio]);

  const cargarParaPaquete = useCallback<CargarDocumentos>(async () => ({
    facturas: datos?.facturas ?? [],
    gastos: datos?.gastos ?? [],
    cobros: (datos?.cobrosPagos ?? []).filter(c => c.tipo === 'cobro'),
  }), [datos]);

  const bajarLibrosDelAnio = async () => {
    if (!datos) return;
    setBajando(true);
    try {
      const l = librosDelEjercicio({ empresa: datos.empresa, facturas: datos.facturas, gastos: datos.gastos, cobros: datos.cobrosPagos }, anio);
      for (const f of l.ficheros) {
        descargar(f);
        // Un respiro entre uno y otro: de golpe, más de uno se pierde.
        await pausa(400);
      }
      success('Libros descargados', `${l.emitidas} emitidas, ${l.recibidas} recibidas, ${l.gastos} gastos y ${l.cobros} cobros de ${anio}.`);
    } catch (err) {
      toastError('No se han podido preparar los libros', err instanceof Error ? err.message : '');
    } finally {
      setBajando(false);
    }
  };

  const dejarDeLlevar = async () => {
    if (!empresa) return;
    setDejando(true);
    try {
      await renunciarAcceso(empresa.accesoId);
      success('Has dejado de llevar esta empresa', `${empresa.nombre} puede volver a invitarte cuando quiera.`);
      router.push('/gestoria');
    } catch (err) {
      toastError('No se ha podido dejar', err instanceof Error ? err.message : '');
      setDejando(false);
      setConfirmarDejar(false);
    }
  };

  const cambiarAnio = (a: number) => { setAnio(a); setCuantas(DE_UNA_VEZ); };
  const cambiarPestana = (p: Pestana) => { setPestana(p); setCuantas(DE_UNA_VEZ); };

  if (cargando) return <PageSkeleton variant="detail" label="Cargando los libros" />;

  if (!empresa || !datos) {
    return (
      <div className="empty-state">
        <span className="empty-state-icon"><Lock strokeWidth={1.6} /></span>
        <h2 className="empty-state-title">No tienes acceso a esta empresa</h2>
        <p className="empty-state-description">
          O el acceso se ha retirado, o esta dirección no corresponde a ninguna de tus empresas.
        </p>
        <div className="empty-state-actions">
          <Link href="/gestoria" className="btn btn-primary"><ArrowLeft size={16} /> Volver</Link>
        </div>
      </div>
    );
  }

  const lista = pestana === 'emitidas' ? emitidas : pestana === 'recibidas' ? recibidas : gastos;
  const resultado = (n: number) => (n >= 0 ? 'a ingresar' : 'a compensar');

  return (
    <div className="animate-fade-in">
      <div className="page-header">
        <div className="page-header-left">
          <Link href="/gestoria" className="page-back"><ArrowLeft /> Empresas</Link>
          <div className="page-title-row">
            <h1 className="page-title">{empresa.nombre}</h1>
            <span className="badge badge-borrador"><Lock size={11} /> Solo lectura</span>
          </div>
          <p className="page-subtitle">
            NIF {empresa.nif} · {igic ? 'IGIC (Canarias) · modelo 420' : 'IVA · modelo 303'}
            {empresa.desde ? ` · con acceso desde el ${formatDate(empresa.desde)}` : ''}
          </p>
        </div>
        <div className="page-header-actions">
          <Link href={`/gestoria/${empresaId}/contabilidad`} className="btn btn-secondary">
            <BookOpenCheck size={16} /> Contabilidad
          </Link>
          <label className="form-label" htmlFor="anio" style={{ margin: 0 }}>Ejercicio</label>
          <select
            id="anio"
            className="form-select"
            value={anio}
            onChange={e => cambiarAnio(Number(e.target.value))}
            style={{ width: 'auto' }}
          >
            {anios.map(a => <option key={a} value={a}>{a}</option>)}
          </select>
        </div>
      </div>

      <div className="kpi-grid" style={{ marginBottom: 'var(--space-5)' }}>
        {([
          ['Facturado (base)', formatCurrency(total.baseVentas), `${total.emitidas} ${total.emitidas === 1 ? 'factura' : 'facturas'}`],
          [`${impuesto} repercutido`, formatCurrency(total.repercutido), 'Lo cobrado a sus clientes'],
          [`${impuesto} deducible`, formatCurrency(total.deducible), `${total.recibidas} recibidas · ${total.gastos} gastos`],
          ['Resultado del año', formatCurrency(total.resultado), resultado(total.resultado)],
        ] as const).map(([etiqueta, valor, detalle]) => (
          <div key={etiqueta} className="card">
            <div className="card-subtitle">{etiqueta}</div>
            <div className="page-meta-value"><CifraQueCuenta texto={valor} /></div>
            <div className="card-subtitle">{detalle}</div>
          </div>
        ))}
      </div>

      <section className="card" style={{ marginBottom: 'var(--space-5)' }} aria-labelledby="trimestres-titulo">
        <h2 id="trimestres-titulo" className="card-title" style={{ marginBottom: 'var(--space-1)' }}>Por trimestres · {anio}</h2>
        <p className="card-subtitle" style={{ marginBottom: 'var(--space-3)' }}>
          Con el cálculo del {igic ? '420' : '303'}: las recibidas cuentan por su fecha de registro; borradores y anuladas, fuera.
        </p>
        <div className="table-container">
          <table className="table">
            <thead>
              <tr>
                <th>Trimestre</th><th>Emitidas</th><th>Base</th><th>Repercutido</th>
                <th>Recibidas y gastos</th><th>Deducible</th><th>Resultado</th>
              </tr>
            </thead>
            <tbody>
              {trimestres.map(t => (
                <tr key={t.trimestre}>
                  <th scope="row">{t.trimestre}T</th>
                  <td>{t.emitidas}</td>
                  <td>{formatCurrency(t.baseVentas)}</td>
                  <td>{formatCurrency(t.repercutido)}</td>
                  <td>{t.recibidas + t.gastos}</td>
                  <td>{formatCurrency(t.deducible)}</td>
                  <td>
                    <strong>{formatCurrency(t.resultado)}</strong>
                    <span className="card-subtitle gestoria-resultado-nota"> {resultado(t.resultado)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <PaqueteTrimestre
        empresa={datos.empresa}
        ejercicios={anios}
        cargar={cargarParaPaquete}
        titulo="Paquete del trimestre"
        texto={`Facturas emitidas, recibidas, gastos, el resumen de ${impuesto} y los cobros del trimestre de ${empresa.nombre}, en CSV que se abren con Excel.`}
      />

      <section className="card gestoria-libros" style={{ marginBottom: 'var(--space-5)' }} aria-labelledby="libros-titulo">
        <div className="gestoria-libros-cabeza">
          <div>
            <h2 id="libros-titulo" className="card-title"><FileSpreadsheet size={16} style={{ verticalAlign: '-2px', marginRight: 6 }} />Libros de {anio}</h2>
            <p className="card-subtitle">Emitidas, recibidas, gastos y cobros del año entero, en CSV.</p>
          </div>
          <button type="button" className="btn btn-secondary" onClick={() => void bajarLibrosDelAnio()} disabled={bajando}>
            {bajando ? <Loader2 size={16} className="spin" /> : <Download size={16} />} Descargar los libros del año
          </button>
        </div>

        <div className="gestoria-pestanas" role="tablist" aria-label="Documentos del ejercicio">
          {([
            ['emitidas', 'Emitidas', emitidas.length],
            ['recibidas', 'Recibidas', recibidas.length],
            ['gastos', 'Gastos', gastos.length],
          ] as const).map(([id, etiqueta, n]) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`pestana-${id}`}
              aria-selected={pestana === id}
              aria-controls="panel-documentos"
              className={`gestoria-pestana${pestana === id ? ' gestoria-pestana--activa' : ''}`}
              onClick={() => cambiarPestana(id)}
            >
              {etiqueta} <span className="gestoria-pestana-n">{n}</span>
            </button>
          ))}
        </div>

        <div id="panel-documentos" role="tabpanel" aria-labelledby={`pestana-${pestana}`}>
          {lista.length === 0 ? (
            <p className="card-subtitle" style={{ padding: 'var(--space-4) 0' }}>
              {pestana === 'emitidas' ? 'No hay facturas emitidas' : pestana === 'recibidas' ? 'No hay facturas recibidas' : 'No hay gastos'} en {anio}.
            </p>
          ) : (
            <div className="table-container">
              {pestana === 'emitidas' && (
                <table className="table">
                  <thead><tr><th>Número</th><th>Fecha</th><th>Cliente</th><th>Base</th><th>{impuesto}</th><th>Total</th><th>Estado</th></tr></thead>
                  <tbody>
                    {emitidas.slice(0, cuantas).map(f => (
                      <tr key={f.id}>
                        <th scope="row" className="mono">{f.number}</th>
                        <td>{formatDate(f.issueDate)}</td>
                        <td>{f.clientName || '—'}{f.clientNif ? <span className="card-subtitle"> · {f.clientNif}</span> : null}</td>
                        <td>{formatCurrency(Number(f.subtotal) || 0)}</td>
                        <td>{formatCurrency(Number(f.totalTax) || 0)}</td>
                        <td>{formatCurrency(Number(f.total) || 0)}</td>
                        <td>
                          <span className={`badge badge-${f.status}`}><span className="badge-dot" />{etiquetaEstado(f.status)}</span>
                          {f.tipo === 'rectificativa' && <span className="card-subtitle"> · rectificativa</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {pestana === 'recibidas' && (
                <table className="table">
                  <thead><tr><th>Registro</th><th>Nº de registro</th><th>Nº del proveedor</th><th>Fecha</th><th>Proveedor</th><th>Base</th><th>{impuesto}</th><th>Total</th></tr></thead>
                  <tbody>
                    {recibidas.slice(0, cuantas).map(f => (
                      <tr key={f.id}>
                        <td>{formatDate(fechaDeRegistro(f))}</td>
                        <th scope="row" className="mono">{f.number}</th>
                        <td className="mono">{numeroDelProveedor(f) || '—'}</td>
                        <td>{formatDate(f.issueDate)}</td>
                        <td>{f.clientName || '—'}{f.clientNif ? <span className="card-subtitle"> · {f.clientNif}</span> : null}</td>
                        <td>{formatCurrency(Number(f.subtotal) || 0)}</td>
                        <td>{formatCurrency(Number(f.totalTax) || 0)}</td>
                        <td>{formatCurrency(Number(f.total) || 0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {pestana === 'gastos' && (
                <table className="table">
                  <thead><tr><th>Fecha</th><th>Proveedor</th><th>Concepto</th><th>Base</th><th>{impuesto}</th><th>Total</th></tr></thead>
                  <tbody>
                    {gastos.slice(0, cuantas).map(g => (
                      <tr key={g.id}>
                        <td>{formatDate(g.fecha)}</td>
                        <td>{g.proveedorNombre || '—'}</td>
                        <td>{g.concepto || '—'}</td>
                        <td>{formatCurrency(Number(g.baseImponible) || 0)}</td>
                        <td>{formatCurrency(Number(g.taxAmount) || 0)}</td>
                        <td>{formatCurrency(Number(g.total) || 0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
          {lista.length > cuantas && (
            <div className="gestoria-mas">
              <span className="card-subtitle">Se ven {cuantas} de {lista.length}.</span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCuantas(c => c + DE_UNA_VEZ)}>
                Ver {Math.min(DE_UNA_VEZ, lista.length - cuantas)} más
              </button>
            </div>
          )}
        </div>
      </section>

      <div className="gestoria-dejar">
        {confirmarDejar ? (
          <div className="gestoria-item-acciones" role="group" aria-label="Confirmar que dejas de llevar la empresa">
            <span className="gestoria-confirmar-texto">¿Dejar de llevar {empresa.nombre}? Dejarás de ver sus libros hasta que vuelva a invitarte.</span>
            <button type="button" className="btn btn-danger btn-sm" onClick={() => void dejarDeLlevar()} disabled={dejando} autoFocus>
              {dejando ? <Loader2 size={14} className="spin" /> : null} Sí, dejarla
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmarDejar(false)} disabled={dejando}>Cancelar</button>
          </div>
        ) : (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmarDejar(true)}>
            <LogOut size={14} /> Dejar de llevar esta empresa
          </button>
        )}
      </div>
    </div>
  );
}
