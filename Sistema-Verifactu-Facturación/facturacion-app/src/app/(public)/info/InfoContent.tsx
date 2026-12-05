'use client';

/**
 * EL FORMULARIO DE /info
 *
 * Una sola tarea: dejar el correo y recibir la información. Por eso pide
 * lo justo para que el correo sea útil (su fecha según el tipo de
 * negocio, qué cambia según cómo factura hoy) y nada más; el teléfono es
 * opcional.
 *
 * Valida con la misma función que el servidor (validarSolicitud), así
 * los errores salen al momento y con las mismas palabras. El servidor
 * vuelve a validar: lo de aquí es comodidad, no seguridad.
 */

import { useId, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, Loader2 } from 'lucide-react';
import SiteNav from '@/components/public/SiteNav';
import SiteFooter from '@/components/public/SiteFooter';
import { PLANS } from '@/lib/plans';
import { TITULAR } from '@/lib/legal/datos';
import { conOrigen, origenDeBoton } from '@/lib/captacion/origen';
import { useOrigenDeVisita } from '@/components/public/useOrigenDeVisita';
import {
  CONSENTIMIENTO, FACTURA_CON, TIPOS, validarSolicitud,
  type FacturaCon, type TipoNegocio,
} from '@/lib/ventas/solicitudes';
import s from './info.module.css';

type Campo = 'nombre' | 'negocio' | 'correo' | 'telefono' | 'tipo' | 'facturaCon' | 'consiente';

interface Valores {
  nombre: string;
  negocio: string;
  correo: string;
  telefono: string;
  tipo: TipoNegocio | '';
  facturaCon: FacturaCon | '';
  consiente: boolean;
  web: string;
}

/** En los botones, cortos: «Sociedad (S.L., S.A.)» no cabía en una línea. */
const TIPOS_CORTOS: Record<TipoNegocio, string> = { sociedad: 'Sociedad', autonomo: 'Autónomo', nose: 'No lo sé' };

const VACIO: Valores ={ nombre: '', negocio: '', correo: '', telefono: '', tipo: '', facturaCon: '', consiente: false, web: '' };
const DESDE = Math.min(...PLANS.map(p => p.priceMonthly));

export default function InfoContent({ origen: origenDelEnlace }: { origen: string | null }) {
  const id = useId();
  // Si el enlace no traía `?origen=` (quien llega de Google, de Instagram…),
  // se saca de la propia visita: ver lib/captacion/origen.ts.
  const deLaVisita = useOrigenDeVisita();
  const origen = origenDelEnlace ?? deLaVisita;
  const formRef = useRef<HTMLFormElement>(null);
  const [v, setV] = useState<Valores>(VACIO);
  const [errores, setErrores] = useState<Partial<Record<Campo, string>>>({});
  const [general, setGeneral] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [hecho, setHecho] = useState<{ nombre: string; correo: string } | null>(null);

  const poner = <K extends keyof Valores>(k: K, valor: Valores[K]) => {
    setV(prev => ({ ...prev, [k]: valor }));
    if (errores[k as Campo]) setErrores(prev => ({ ...prev, [k]: undefined }));
  };

  const enfocar = (campo: Campo) => {
    const el = formRef.current?.querySelector<HTMLElement>(`[data-campo="${campo}"]`);
    el?.focus();
  };

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (enviando) return;
    setGeneral('');

    const local = validarSolicitud({ ...v, origen });
    if (local.ok === false) {
      if (local.campo) {
        setErrores({ [local.campo]: local.error });
        enfocar(local.campo as Campo);
      } else {
        setGeneral(local.error);
      }
      return;
    }

    setEnviando(true);
    try {
      const r = await fetch('/api/info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...v, origen }),
      });
      const datos = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string; campo?: Campo | null };
      if (r.ok && datos.ok) {
        setHecho({ nombre: v.nombre.trim().split(/\s+/)[0] ?? '', correo: v.correo.trim().toLowerCase() });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (datos.campo) {
        setErrores({ [datos.campo]: datos.error ?? 'Revisa este campo.' });
        enfocar(datos.campo);
      } else {
        setGeneral(datos.error ?? 'No se ha podido enviar. Inténtalo de nuevo en unos minutos.');
      }
    } catch {
      setGeneral('No hay conexión. Revisa internet e inténtalo de nuevo.');
    } finally {
      setEnviando(false);
    }
  }

  const err = (c: Campo) => (errores[c] ? { 'aria-invalid': true as const, 'aria-describedby': `${id}-${c}-error` } : {});
  const mensaje = (c: Campo) =>
    errores[c] ? <p id={`${id}-${c}-error`} className={s.error}>{errores[c]}</p> : null;

  return (
    <div className={`site-page ${s.page}`}>
      <SiteNav />

      <main className={s.main}>
        <div className={s.rejilla}>
          <section className={s.pitch} aria-labelledby={`${id}-titulo`}>
            <h1 id={`${id}-titulo`} className={s.titulo}>
              Recibe en tu correo cómo cumplir <em className="accent-serif">VeriFactu</em>
            </h1>
            <p className={s.lead}>
              La fecha, los precios y cómo empezar. Te llega en un minuto, y sin llamadas.
            </p>

            {/* Real Decreto-ley 43/2026: una sola fecha para todos, la de la
                factura electrónica obligatoria entre empresas. */}
            <dl className={s.fechas}>
              <div>
                <dt>6 oct 2028</dt>
                <dd>Veri*Factu, para sociedades y autónomos</dd>
              </div>
            </dl>

            <ul className={s.recibes}>
              <li>La fecha de Veri*Factu y qué cambia según cómo facturas hoy.</li>
              <li>Los planes, desde {DESDE} € al mes, con el programa completo en todos.</li>
              <li>Cómo empezar gratis, y el código Lanzamiento50: −50 % el primer mes.</li>
            </ul>
          </section>

          <section className={s.tarjeta} aria-live="polite">
            {hecho ? (
              <div className={s.hecho}>
                <span className={s.hechoIcono} aria-hidden="true"><Check size={22} strokeWidth={2.5} /></span>
                <h2 className={s.h2}>Listo{hecho.nombre ? `, ${hecho.nombre}` : ''}</h2>
                <p className={s.texto}>
                  Te acabamos de enviar la información a <strong>{hecho.correo}</strong>. Si en un par de
                  minutos no la ves, mira en Promociones o en Spam.
                </p>
                <div className={s.acciones}>
                  <Link className={s.botonPri} href={conOrigen('/login?modo=registro', origenDeBoton('info', origen))}>
                    Crear mi cuenta gratis <ArrowRight size={16} aria-hidden="true" />
                  </Link>
                  <Link className={s.botonSec} href="/precios">Ver los precios</Link>
                </div>
              </div>
            ) : (
              <form ref={formRef} className={s.form} onSubmit={enviar} noValidate>
                <h2 className={s.h2}>Mándame la información</h2>

                <div className={s.dos}>
                  <div className={s.campo}>
                    <label htmlFor={`${id}-nombre`}>Tu nombre</label>
                    <input id={`${id}-nombre`} data-campo="nombre" autoComplete="name" maxLength={80}
                      value={v.nombre} onChange={e => poner('nombre', e.target.value)} {...err('nombre')} />
                    {mensaje('nombre')}
                  </div>
                  <div className={s.campo}>
                    <label htmlFor={`${id}-negocio`}>Nombre del negocio</label>
                    <input id={`${id}-negocio`} data-campo="negocio" autoComplete="organization" maxLength={120}
                      value={v.negocio} onChange={e => poner('negocio', e.target.value)} {...err('negocio')} />
                    {mensaje('negocio')}
                  </div>
                </div>

                <div className={s.campo}>
                  <label htmlFor={`${id}-correo`}>Correo</label>
                  <input id={`${id}-correo`} data-campo="correo" type="email" inputMode="email" autoComplete="email"
                    maxLength={254} value={v.correo} onChange={e => poner('correo', e.target.value)} {...err('correo')} />
                  {mensaje('correo')}
                </div>

                <div className={s.campo}>
                  <label htmlFor={`${id}-telefono`}>Teléfono <span className={s.opcional}>(opcional)</span></label>
                  <input id={`${id}-telefono`} data-campo="telefono" type="tel" inputMode="tel" autoComplete="tel"
                    maxLength={30} value={v.telefono} onChange={e => poner('telefono', e.target.value)} {...err('telefono')} />
                  {mensaje('telefono')}
                </div>

                <fieldset className={s.campo} {...err('tipo')}>
                  <legend>Tu negocio es <span className={s.opcional}>(sociedad: S.L. o S.A.)</span></legend>
                  <div className={s.segmento}>
                    {(Object.keys(TIPOS) as TipoNegocio[]).map((t, i) => (
                      <label key={t} className={s.opcion} data-activo={v.tipo === t || undefined}>
                        <input type="radio" name={`${id}-tipo`} value={t} checked={v.tipo === t}
                          data-campo={i === 0 ? 'tipo' : undefined} onChange={() => poner('tipo', t)} />
                        {TIPOS_CORTOS[t]}
                      </label>
                    ))}
                  </div>
                  {mensaje('tipo')}
                </fieldset>

                <div className={s.campo}>
                  <label htmlFor={`${id}-factura`}>Ahora facturas con</label>
                  <select id={`${id}-factura`} data-campo="facturaCon" value={v.facturaCon}
                    onChange={e => poner('facturaCon', e.target.value as FacturaCon)} {...err('facturaCon')}>
                    <option value="" disabled>Elige una opción</option>
                    {(Object.keys(FACTURA_CON) as FacturaCon[]).map(f => <option key={f} value={f}>{FACTURA_CON[f]}</option>)}
                  </select>
                  {mensaje('facturaCon')}
                </div>

                {/* Trampa para programas: no se ve ni se alcanza con el teclado. */}
                <div className={s.trampa} aria-hidden="true">
                  <label>Web<input tabIndex={-1} autoComplete="off" value={v.web} onChange={e => poner('web', e.target.value)} /></label>
                </div>

                <div className={s.campo}>
                  <label className={s.consiente}>
                    <input type="checkbox" data-campo="consiente" checked={v.consiente}
                      onChange={e => poner('consiente', e.target.checked)} {...err('consiente')} />
                    <span>{CONSENTIMIENTO}</span>
                  </label>
                  {mensaje('consiente')}
                </div>

                {general && <p className={s.errorGeneral} role="alert">{general}</p>}

                <button className={s.botonPri} type="submit" disabled={enviando}>
                  {enviando
                    ? <><Loader2 size={16} className={s.girando} aria-hidden="true" /> Enviando…</>
                    : <>Enviarme la información <ArrowRight size={16} aria-hidden="true" /></>}
                </button>

                <p className={s.privacidad}>
                  Responsable: {TITULAR.titular}. Para qué: enviarte la información que pides y, como mucho, dos
                  correos más. Base: tu consentimiento. Proveedores: Resend (envío de correos) y Supabase (base de
                  datos). Te puedes dar de baja desde cualquier correo y pedir acceso o borrado en {TITULAR.email}.
                  Más en la <Link href="/legal/privacidad">política de privacidad</Link>.
                </p>
              </form>
            )}
          </section>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
