'use client';

/**
 * LÍMITES DE USO DE LA IA (en la Asistencia)
 *
 * El botón de la cabecera enseña un anillo con lo gastado hoy; al pulsarlo
 * se abre un panel con pestañas:
 *
 *   Hoy · Este mes · Por función · Cómo funciona   (todas las cuentas)
 *   Coste real                                     (sólo administración)
 *
 * Al cliente nunca se le enseña dinero: porcentajes, cuándo se renueva cada
 * cupo, cuántas veces ha usado cada cosa y cuántas preguntas le quedan, más
 * o menos. Lo que cuesta de verdad (y lo que dice OpenRouter de la clave)
 * sólo lo ve la administración, con la verificación en dos pasos hecha.
 */

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

export interface UsoPublico {
  porcentajeDia: number;
  porcentajeMes: number;
  reinicioDia?: string;
  reinicioMes?: string;
  apagada: boolean;
  plan: string;
  funciones: { funcion: string; nombre: string; hoy: number; tope: number; mes: number }[];
  serieMes: { dia: string; porcentaje: number }[];
  quedanHoy: number | null;
  quedanMes: number | null;
  disponible: boolean;
}

interface CosteReal {
  resumen: {
    hoy: { usd: number; peticiones: number };
    mes: { usd: number; peticiones: number };
    serieMes: { dia: string; usd: number; peticiones: number }[];
    porModeloMes: { modelo: string; usd: number; peticiones: number }[];
    usuariosHoy: number;
    usuariosMes: number;
    topMes: { email: string | null; usd: number; peticiones: number }[];
  };
  clave: {
    etiqueta: string | null; limite: number | null; reinicio: string | null; restante: number | null;
    usoDia: number; usoSemana: number; usoMes: number;
  } | null;
  modelos: {
    modelo: string; para: string; entrada: number; salida: number; topeEntrada: number | null; topeSalida: number | null;
    proveedores: number; dentroDelTope: number; fuente: string; preguntaTipica: number;
  }[];
  planes: { nivel: string; diaUsd: number; mesUsd: number; preguntasDia: number; preguntasMes: number | null }[];
  ajustes: { globalDiaUsd: number; globalMesUsd: number; factor: number; tolerancia: number; precioManual: string | null; apagada: boolean };
  avisos: { tono: 'bien' | 'aviso' | 'mal'; texto: string }[];
}

type Pestana = 'hoy' | 'mes' | 'funciones' | 'como' | 'coste';

const HORA = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' });
const FECHA = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', timeZone: 'Europe/Madrid' });
const DIA_CORTO = new Intl.DateTimeFormat('es-ES', { day: 'numeric', timeZone: 'UTC' });
const NOMBRE_PLAN: Record<string, string> = { sin_plan: 'Prueba', tpv: 'TPV', basico: 'Básico', pro: 'Pro', sin_limite: 'Sin límite', admin: 'Administración' };

function faltan(iso?: string): string | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  if (h >= 48) return `dentro de ${Math.round(h / 24)} días`;
  if (h >= 1) return `dentro de ${h} h ${m} min`;
  return `dentro de ${Math.max(1, m)} min`;
}

const dolares = (n: number) => (n < 0.01 && n > 0 ? `${n.toFixed(4)} $` : `${n.toFixed(2)} $`);
const tono = (p: number) => (p >= 90 ? 'lleno' : p >= 75 ? 'alto' : 'normal');

/** Lo que se usa del cupo hoy, en la cabecera: un anillo que se llena. */
function Anillo({ porcentaje }: { porcentaje: number }) {
  const r = 7; const c = 2 * Math.PI * r;
  return (
    <svg className="lim-anillo" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" data-tono={tono(porcentaje)}>
      <circle cx="9" cy="9" r={r} className="lim-anillo-fondo" />
      <circle cx="9" cy="9" r={r} className="lim-anillo-valor" strokeDasharray={`${(c * Math.min(100, porcentaje)) / 100} ${c}`} transform="rotate(-90 9 9)" />
    </svg>
  );
}

function Barra({ porcentaje, etiqueta }: { porcentaje: number; etiqueta: string }) {
  return (
    <div className="lim-barra" role="progressbar" aria-label={etiqueta} aria-valuemin={0} aria-valuemax={100} aria-valuenow={porcentaje} data-tono={tono(porcentaje)}>
      <span style={{ width: `${Math.max(porcentaje > 0 ? 2 : 0, Math.min(100, porcentaje))}%` }} />
    </div>
  );
}

export default function LimitesUso({ refrescar }: { refrescar: number }) {
  const [uso, setUso] = useState<UsoPublico | null>(null);
  const [fallo, setFallo] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const [pestana, setPestana] = useState<Pestana>('hoy');
  const [esAdmin, setEsAdmin] = useState(false);
  const [con2fa, setCon2fa] = useState(false);
  const [coste, setCoste] = useState<CosteReal | null>(null);
  const [costeFallo, setCosteFallo] = useState<string | null>(null);
  const id = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const botonRef = useRef<HTMLButtonElement>(null);

  // Al entrar y después de cada respuesta (la página sube `refrescar`).
  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const r = await fetch('/api/ia/uso', { cache: 'no-store' });
        if (!r.ok) throw new Error(String(r.status));
        const datos = await r.json() as UsoPublico;
        if (vivo) { setUso(datos); setFallo(false); }
      } catch {
        if (vivo) setFallo(true);
      }
    })();
    return () => { vivo = false; };
  }, [refrescar]);

  // ¿Es administración? Sólo entonces existe la pestaña «Coste real» (y sólo
  // se pide con la verificación en dos pasos hecha: si no, el servidor lo
  // apunta como intento sospechoso).
  useEffect(() => {
    let vivo = true;
    (async () => {
      const sb = createClient();
      try {
        const { data: admin } = await sb.rpc('soy_admin');
        if (!vivo || admin !== true) return;
        setEsAdmin(true);
      } catch { return; /* sin conexión: sin pestaña de coste, que es lo prudente */ }
      try {
        const nivel = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
        if (vivo) setCon2fa(nivel.data?.currentLevel === 'aal2');
      } catch { /* sin saber el nivel, se pide verificar */ }
    })();
    return () => { vivo = false; };
  }, []);

  useEffect(() => {
    if (!abierto || pestana !== 'coste' || !esAdmin || !con2fa || coste) return;
    let vivo = true;
    (async () => {
      try {
        const r = await fetch('/api/admin/ia', { cache: 'no-store' });
        const d = await r.json();
        if (!vivo) return;
        if (!r.ok) setCosteFallo(d?.error ?? 'No se puede leer el coste ahora mismo.');
        else { setCoste(d); setCosteFallo(null); }
      } catch {
        if (vivo) setCosteFallo('No se puede leer el coste ahora mismo.');
      }
    })();
    return () => { vivo = false; };
  }, [abierto, pestana, esAdmin, con2fa, coste]);

  // Escape cierra y el foco vuelve al botón.
  useEffect(() => {
    if (!abierto) return;
    const alTeclado = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { setAbierto(false); botonRef.current?.focus(); } };
    window.addEventListener('keydown', alTeclado);
    panelRef.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
    return () => window.removeEventListener('keydown', alTeclado);
  }, [abierto]);

  if (!uso || !uso.disponible) return null;

  const pestanas: { id: Pestana; texto: string }[] = [
    { id: 'hoy', texto: 'Hoy' },
    { id: 'mes', texto: 'Este mes' },
    { id: 'funciones', texto: 'Por función' },
    { id: 'como', texto: 'Cómo funciona' },
    ...(esAdmin ? [{ id: 'coste' as const, texto: 'Coste real' }] : []),
  ];

  const moverPestana = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = pestanas.findIndex(p => p.id === pestana);
    const siguiente = e.key === 'ArrowRight' ? (i + 1) % pestanas.length : e.key === 'ArrowLeft' ? (i - 1 + pestanas.length) % pestanas.length : -1;
    if (siguiente < 0) return;
    e.preventDefault();
    setPestana(pestanas[siguiente].id);
    requestAnimationFrame(() => panelRef.current?.querySelector<HTMLElement>(`#${CSS.escape(`${id}-t-${pestanas[siguiente].id}`)}`)?.focus());
  };

  const masAlto = Math.max(uso.porcentajeDia, uso.porcentajeMes);
  const reinicioDia = uso.reinicioDia ? HORA.format(new Date(uso.reinicioDia)) : null;
  const reinicioMes = uso.reinicioMes ? FECHA.format(new Date(uso.reinicioMes)) : null;
  const sinCupo = uso.porcentajeDia >= 100 || uso.porcentajeMes >= 100;

  return (
    <>
      <button
        ref={botonRef}
        type="button"
        className="asis-boton-suave lim-boton"
        data-tono={tono(masAlto)}
        onClick={() => setAbierto(true)}
        aria-haspopup="dialog"
        aria-expanded={abierto}
        title={`Hoy llevas el ${uso.porcentajeDia} % de tu cupo de IA`}
      >
        <Anillo porcentaje={uso.porcentajeDia} />
        <span className="asis-oculto-movil">Uso</span>
        <span className="lim-boton-cifra">{uso.porcentajeDia} %</span>
      </button>

      {/* En un portal: la cabecera de la Asistencia lleva `backdrop-filter`, y eso
          convierte a cualquier `position: fixed` de dentro en relativo a ella. */}
      {abierto && createPortal(
        <div className="lim-capa" onMouseDown={e => { if (e.target === e.currentTarget) setAbierto(false); }}>
          <div ref={panelRef} className="lim-panel" role="dialog" aria-modal="true" aria-labelledby={`${id}-titulo`}>
            <header className="lim-cabeza">
              <div>
                <h2 id={`${id}-titulo`} className="lim-titulo">Límites de uso</h2>
                <p className="lim-sub">Plan {uso.plan} · Asistente con IA</p>
              </div>
              <button type="button" className="asis-icono" onClick={() => { setAbierto(false); botonRef.current?.focus(); }} aria-label="Cerrar">
                <X size={16} />
              </button>
            </header>

            <div className="lim-pestanas" role="tablist" aria-label="Límites de uso">
              {pestanas.map(p => (
                <button
                  key={p.id}
                  id={`${id}-t-${p.id}`}
                  type="button"
                  role="tab"
                  aria-selected={pestana === p.id}
                  aria-controls={`${id}-p-${p.id}`}
                  tabIndex={pestana === p.id ? 0 : -1}
                  className="lim-pestana"
                  onClick={() => setPestana(p.id)}
                  onKeyDown={moverPestana}
                >
                  {p.texto}
                </button>
              ))}
            </div>

            <div className="lim-cuerpo" role="tabpanel" id={`${id}-p-${pestana}`} aria-labelledby={`${id}-t-${pestana}`} key={pestana}>
              {uso.apagada && (
                <p className="lim-aviso" data-tono="mal"><AlertTriangle size={15} /> <span>La IA está desactivada temporalmente para todos. Tus datos no se tocan.</span></p>
              )}
              {fallo && <p className="lim-aviso" data-tono="aviso"><AlertTriangle size={15} /> <span>No se ha podido actualizar; lo que ves puede ser de hace un rato.</span></p>}

              {pestana === 'hoy' && (
                <section className="lim-seccion">
                  <p className="lim-grande"><strong>{uso.porcentajeDia} %</strong> del cupo de hoy</p>
                  <Barra porcentaje={uso.porcentajeDia} etiqueta="Cupo de hoy" />
                  <dl className="lim-datos">
                    <div><dt>Se renueva</dt><dd>{reinicioDia ? `a las ${reinicioDia}` : 'a medianoche'}{faltan(uso.reinicioDia) ? <span className="lim-tenue"> · {faltan(uso.reinicioDia)}</span> : null}</dd></div>
                    <div><dt>Te quedan</dt><dd>{uso.quedanHoy === null ? 'muchas preguntas' : uso.quedanHoy === 0 ? 'ninguna pregunta hoy' : `unas ${uso.quedanHoy} preguntas`}</dd></div>
                  </dl>
                  {sinCupo
                    ? <p className="lim-aviso" data-tono="mal"><AlertTriangle size={15} /> <span>Has llegado al límite. El resto del programa sigue funcionando igual; la IA vuelve {uso.porcentajeMes >= 100 ? `el ${reinicioMes ?? 'mes que viene'}` : `a las ${reinicioDia ?? '0:00'}`}.</span></p>
                    : uso.porcentajeDia >= 75
                      ? <p className="lim-aviso" data-tono="aviso"><Info size={15} /> <span>Vas por buen camino de gastarlo hoy. Las preguntas cortas y concretas gastan menos.</span></p>
                      : <p className="lim-aviso" data-tono="bien"><CheckCircle2 size={15} /> <span>Te sobra cupo para hoy.</span></p>}
                </section>
              )}

              {pestana === 'mes' && (
                <section className="lim-seccion">
                  <p className="lim-grande"><strong>{uso.porcentajeMes} %</strong> del cupo del mes</p>
                  <Barra porcentaje={uso.porcentajeMes} etiqueta="Cupo del mes" />
                  <dl className="lim-datos">
                    <div><dt>Se renueva</dt><dd>{reinicioMes ? `el ${reinicioMes}` : 'el día 1'}</dd></div>
                    <div><dt>Te quedan</dt><dd>{uso.quedanMes === null ? 'muchas preguntas' : uso.quedanMes === 0 ? 'ninguna pregunta este mes' : `unas ${uso.quedanMes} preguntas`}</dd></div>
                  </dl>
                  {uso.serieMes.length > 0 && (
                    <figure className="lim-grafico" aria-label="Lo usado cada día de este mes, en porcentaje del cupo de un día">
                      <div className="lim-columnas">
                        {uso.serieMes.map(d => (
                          <span key={d.dia} className="lim-columna" title={`Día ${DIA_CORTO.format(new Date(d.dia))}: ${d.porcentaje} % del cupo diario`}>
                            <i style={{ height: `${Math.max(4, d.porcentaje)}%` }} data-tono={tono(d.porcentaje)} />
                          </span>
                        ))}
                      </div>
                      <figcaption>Cada barra es un día: lo que usaste de su cupo.</figcaption>
                    </figure>
                  )}
                  {uso.porcentajeMes >= 75 && (
                    <p className="lim-aviso" data-tono="aviso"><Info size={15} /> <span>Si te quedas corto a menudo, <Link href="/precios">un plan superior</Link> trae más cupo de IA.</span></p>
                  )}
                </section>
              )}

              {pestana === 'funciones' && (
                <section className="lim-seccion">
                  <p className="lim-texto">Cada función tiene además un máximo de usos al día, para que un error o un clic repetido no se coma tu cupo.</p>
                  <ul className="lim-funciones">
                    {uso.funciones.map(f => (
                      <li key={f.funcion}>
                        <div className="lim-funcion-fila">
                          <span>{f.nombre}</span>
                          <span className="lim-tenue">{f.hoy} de {f.tope} hoy · {f.mes} este mes</span>
                        </div>
                        <Barra porcentaje={Math.round((f.hoy / Math.max(1, f.tope)) * 100)} etiqueta={`${f.nombre} hoy`} />
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {pestana === 'como' && (
                <section className="lim-seccion lim-explica">
                  <h3>Qué gasta tu cupo</h3>
                  <p>Cada vez que la IA trabaja para ti: una pregunta en la Asistencia, una nota de voz, leer un ticket o reconocer una plantilla. Una pregunta corta gasta poco; pegar un documento largo o leer una imagen gasta más.</p>
                  <h3>Dos ventanas</h3>
                  <p>Un cupo para cada día (se renueva a medianoche, hora de Madrid) y otro para el mes (el día 1). El del día evita gastarlo todo de golpe; el del mes es el total.</p>
                  <h3>Qué pasa si llegas al límite</h3>
                  <p>La IA te avisa y te dice cuándo vuelve. Todo lo demás (facturas, cobros, TPV, VeriFactu) sigue funcionando igual: el límite sólo afecta a la IA.</p>
                  <h3>Si necesitas más</h3>
                  <p>Cada plan trae más cupo que el anterior. <Link href="/precios">Compara los planes</Link>.</p>
                </section>
              )}

              {pestana === 'coste' && esAdmin && (
                <section className="lim-seccion">
                  {!con2fa ? (
                    <p className="lim-aviso" data-tono="aviso"><Info size={15} /> <span>Para ver el coste real entra con la verificación en dos pasos (<Link href="/admin/2fa">verificar</Link>).</span></p>
                  ) : costeFallo ? (
                    <p className="lim-aviso" data-tono="mal"><AlertTriangle size={15} /> <span>{costeFallo}</span></p>
                  ) : !coste ? (
                    <p className="lim-texto lim-tenue">Leyendo el gasto y la clave de OpenRouter…</p>
                  ) : (
                    <CosteRealVista c={coste} />
                  )}
                </section>
              )}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

function CosteRealVista({ c }: { c: CosteReal }) {
  const k = c.clave;
  return (
    <div className="lim-coste">
      <div className="lim-kpis">
        <div><span>Hoy</span><strong>{dolares(c.resumen.hoy.usd)}</strong><em>{c.resumen.hoy.peticiones} peticiones · {c.resumen.usuariosHoy} cuentas</em></div>
        <div><span>Este mes</span><strong>{dolares(c.resumen.mes.usd)}</strong><em>de {dolares(c.ajustes.globalMesUsd)} de tope · {c.resumen.usuariosMes} cuentas</em></div>
      </div>

      {c.avisos.length > 0 && (
        <ul className="lim-avisos">
          {c.avisos.map((a, i) => (
            <li key={i} className="lim-aviso" data-tono={a.tono}>{a.tono === 'bien' ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />} <span>{a.texto}</span></li>
          ))}
        </ul>
      )}

      <h3>La clave en OpenRouter</h3>
      {k ? (
        <dl className="lim-datos lim-datos--rejilla">
          <div><dt>Límite</dt><dd>{k.limite === null ? 'sin límite' : dolares(k.limite)}{k.reinicio ? ` · ${({ daily: 'diario', weekly: 'semanal', monthly: 'mensual' } as Record<string, string>)[k.reinicio] ?? k.reinicio}` : ''}</dd></div>
          <div><dt>Queda</dt><dd>{k.restante === null ? '—' : dolares(k.restante)}</dd></div>
          <div><dt>Gastado hoy (UTC)</dt><dd>{dolares(k.usoDia)}</dd></div>
          <div><dt>Esta semana</dt><dd>{dolares(k.usoSemana)}</dd></div>
          <div><dt>Este mes (UTC)</dt><dd>{dolares(k.usoMes)}</dd></div>
          <div><dt>Clave</dt><dd>{k.etiqueta ?? '—'}</dd></div>
        </dl>
      ) : <p className="lim-texto lim-tenue">No se usa OpenRouter o no se ha podido leer la clave.</p>}

      <h3>Modelos en uso</h3>
      <div className="lim-tabla-caja">
        <table className="lim-tabla">
          <thead><tr><th>Modelo</th><th>$ / millón (entrada · salida)</th><th>Máximo aceptado</th><th>Pregunta típica</th></tr></thead>
          <tbody>
            {c.modelos.map(m => (
              <tr key={`${m.modelo}-${m.para}`}>
                <td><strong>{m.modelo}</strong><br /><span className="lim-tenue">{m.para}</span></td>
                <td>{m.entrada} · {m.salida}</td>
                <td>{m.topeEntrada === null ? 'sin tope' : `${m.topeEntrada} · ${m.topeSalida}`}{m.proveedores > 0 ? <><br /><span className="lim-tenue">{m.dentroDelTope}/{m.proveedores} proveedores</span></> : null}</td>
                <td>{dolares(m.preguntaTipica)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3>Lo que da cada plan con el modelo de ahora</h3>
      <div className="lim-tabla-caja">
        <table className="lim-tabla">
          <thead><tr><th>Plan</th><th>Tope día · mes</th><th>Preguntas día · mes</th></tr></thead>
          <tbody>
            {c.planes.map(p => (
              <tr key={p.nivel}>
                <td>{NOMBRE_PLAN[p.nivel] ?? p.nivel}</td>
                <td>{dolares(p.diaUsd)} · {dolares(p.mesUsd)}</td>
                <td>{p.preguntasDia} · {p.preguntasMes ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {c.resumen.porModeloMes.length > 0 && (
        <>
          <h3>Gasto del mes por modelo</h3>
          <ul className="lim-lista">
            {c.resumen.porModeloMes.map(m => <li key={m.modelo}><span>{m.modelo}</span><span>{dolares(m.usd)} · {m.peticiones}</span></li>)}
          </ul>
        </>
      )}

      {c.resumen.topMes.length > 0 && (
        <>
          <h3>Quién gasta más este mes</h3>
          <ul className="lim-lista">
            {c.resumen.topMes.map((u, i) => <li key={i}><span>{u.email ?? 'cuenta sin correo'}</span><span>{dolares(u.usd)} · {u.peticiones}</span></li>)}
          </ul>
        </>
      )}

      <h3>Cómo mantenerlo a raya desde OpenRouter</h3>
      <ol className="lim-pasos">
        <li>En OpenRouter, <strong>Settings → API Keys</strong>: usa una clave sólo para KlimaFacturas y ponle un <strong>límite de crédito</strong> de {dolares(c.ajustes.globalMesUsd)} con renovación <strong>mensual</strong>. Es el último seguro: si algo falla aquí, OpenRouter corta.</li>
        <li>Activa el aviso de saldo bajo en <strong>Settings → Credits</strong> para que te escriban antes de quedarte sin saldo.</li>
        <li>El programa ya manda en cada petición un <strong>precio máximo</strong> (hasta {c.ajustes.tolerancia}× el proveedor más barato) y elige primero el más barato: OpenRouter no puede llevarte a un proveedor caro.</li>
        <li>Para cambiar los topes sin tocar código, en el servidor: <code>IA_FACTOR_TOPES</code> (todos los planes a la vez), <code>IA_TOPE_GLOBAL_DIA_USD</code> y <code>IA_TOPE_GLOBAL_MES_USD</code> (todos juntos), <code>IA_TOLERANCIA_PRECIO</code>, <code>IA_PRECIO_MAXIMO_USD_M</code> («0.30/2.50» fija el precio a mano) y <code>IA_APAGADA=1</code> para apagarla al instante.</li>
      </ol>
      <p className="lim-texto lim-tenue">Ahora: factor {c.ajustes.factor} · tolerancia {c.ajustes.tolerancia}× · tope de todos {dolares(c.ajustes.globalDiaUsd)}/día y {dolares(c.ajustes.globalMesUsd)}/mes{c.ajustes.precioManual ? ` · precio fijado a mano ${c.ajustes.precioManual}` : ''}{c.ajustes.apagada ? ' · IA APAGADA' : ''}.</p>
    </div>
  );
}

