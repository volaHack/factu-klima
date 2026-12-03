'use client';

/**
 * EL ASISTENTE DE DISEÑO CON IA
 *
 * Dos cosas que hace la IA sobre la plantilla que se está montando, y una que
 * no necesita IA:
 *
 *   1. ENTENDER LOS RECUADROS: dice qué dato es cada recuadro que el detector
 *      dejó sin asignar (que de otro modo saldría en blanco).
 *   2. MEDIR EL PARECIDO (sin IA): imprime la plantilla con los datos del
 *      original y puntúa cuánto se parece, y dónde falla.
 *   3. AJUSTAR: la IA compara original y generado y propone arreglos; cada uno
 *      se prueba MIDIENDO y sólo se queda si la nota sube.
 *
 * La IA propone y el código comprueba (ver `lib/plantillas/iaPropuestas.ts` y
 * `iaAjuste.ts`). Todo se puede deshacer, y deshacer sólo toca lo que hizo la
 * IA: lo que el usuario cambie después se respeta.
 *
 * El gasto de IA tiene tope por usuario (`lib/ia/presupuesto.ts`); aquí se
 * enseña lo que lleva gastado, y cuando se agota se explica cuándo vuelve.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Gauge, Loader2, Sparkles, Undo2, X } from 'lucide-react';
import type { SesionAnalisis } from '@/lib/plantillas/analisis';
import { etiquetaDeClave } from '@/lib/plantillas/contrato';
import { resumenDeFidelidad, type Verificacion } from '@/lib/plantillas/iaAjuste';
import {
  ajustarConIA, consultarUso, entenderRecuadros, ErrorIA, mapaAImagen, medirSesion, type Medida,
} from '@/lib/plantillas/iaCliente';
import { aplicarPropuestas, candidatosParaIA, type CambioIA, type Propuesta } from '@/lib/plantillas/iaPropuestas';
import type { CampoDetectado } from '@/lib/plantillas/tipos';
import type { CambioAnalisis } from './RevisorPlantilla';

type Uso = NonNullable<Awaited<ReturnType<typeof consultarUso>>>;

interface Props {
  sesion: SesionAnalisis;
  onCambiar: (cambios: CambioAnalisis) => void;
}

/** Lo que hizo la IA sobre unos campos, para poder deshacerlo sin pisar al usuario. */
interface Huella {
  antes: Map<string, CampoDetectado>;
  despues: Map<string, CampoDetectado>;
}

/** Vuelve cada campo a como estaba, sólo si sigue exactamente como lo dejó la IA. */
function deshacer(campos: CampoDetectado[], huella: Huella): CampoDetectado[] {
  return campos.map(c => {
    const despues = huella.despues.get(c.id);
    const antes = huella.antes.get(c.id);
    return despues && antes && JSON.stringify(c) === JSON.stringify(despues) ? antes : c;
  });
}

function huellaDe(antes: CampoDetectado[], despues: CampoDetectado[]): Huella {
  const a = new Map<string, CampoDetectado>();
  const d = new Map<string, CampoDetectado>();
  const previos = new Map(antes.map(c => [c.id, c]));
  for (const c of despues) {
    const previo = previos.get(c.id);
    if (previo && JSON.stringify(previo) !== JSON.stringify(c)) { a.set(c.id, previo); d.set(c.id, c); }
  }
  return { antes: a, despues: d };
}

const porcentaje = (n: number) => n.toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nivelDeNota = (n: number) => (n >= 95 ? 'alta' : n >= 85 ? 'media' : 'baja');

const NOMBRE_AJUSTE: Record<string, string> = {
  negrita: 'negrita', cursiva: 'cursiva', alineacion: 'alineación', tamano: 'tamaño de letra', dx: 'mover en horizontal', dy: 'mover en vertical',
};

function describirAjuste(a: Verificacion['resultados'][number]['ajuste']): string {
  const nombre = NOMBRE_AJUSTE[a.propiedad] ?? a.propiedad;
  if (a.propiedad === 'negrita' || a.propiedad === 'cursiva') return `${a.valor ? 'Poner' : 'Quitar'} ${nombre}`;
  if (a.propiedad === 'alineacion') return `Alinear a ${a.valor === 'left' ? 'la izquierda' : a.valor === 'right' ? 'la derecha' : 'el centro'}`;
  if (a.propiedad === 'tamano') return `Letra de ${String(a.valor).replace('.', ',')} pt`;
  const mm = Number(a.valor);
  return `Mover ${Math.abs(mm).toLocaleString('es-ES')} mm ${a.propiedad === 'dx' ? (mm > 0 ? 'a la derecha' : 'a la izquierda') : (mm > 0 ? 'hacia abajo' : 'hacia arriba')}`;
}

export default function PanelIA({ sesion, onCambiar }: Props) {
  const [uso, setUso] = useState<Uso | null>(null);
  const [trabajando, setTrabajando] = useState<null | 'entender' | 'medir' | 'ajustar'>(null);
  const [mensaje, setMensaje] = useState('');
  const [aviso, setAviso] = useState<string | null>(null);

  const [entendido, setEntendido] = useState<{
    aplicadas: CambioIA[]; sugerencias: Propuesta[]; descartadas: number; preguntados: number; conImagen: boolean; huella: Huella;
  } | null>(null);

  const [medida, setMedida] = useState<(Medida & { mapaUrl: string | null; camposMedidos: CampoDetectado[] }) | null>(null);
  const [ajuste, setAjuste] = useState<{ verificacion: Verificacion; propuestos: number; huella: Huella } | null>(null);
  const [sinAjustes, setSinAjustes] = useState(false);

  // Siempre los campos de ahora, sin volver a crear los manejadores en cada cambio.
  const camposRef = useRef(sesion.analisis.campos);
  useEffect(() => { camposRef.current = sesion.analisis.campos; }, [sesion.analisis.campos]);
  const vivo = useRef(true);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);

  const refrescarUso = useCallback(async () => {
    const u = await consultarUso();
    if (vivo.current) setUso(u);
  }, []);
  useEffect(() => { void refrescarUso(); }, [refrescarUso]);

  const sinAsignar = candidatosParaIA(sesion.analisis.campos).length;

  // ¿Se puede gastar IA ahora mismo? Si no, se dice por qué en vez de dejar un botón que falla.
  const motivoSinIA = uso === null ? null
    : !uso.disponible ? 'La IA no está disponible en este servidor.'
    : uso.apagada ? 'La IA está desactivada temporalmente.'
    : uso.porcentajeMes >= 100 ? 'Has usado todo el cupo de IA de este mes.'
    : uso.porcentajeDia >= 100 ? 'Has llegado al límite de IA de hoy; se renueva mañana.'
    : null;
  async function envolver(que: 'entender' | 'medir' | 'ajustar', inicio: string, tarea: () => Promise<void>) {
    setTrabajando(que);
    setMensaje(inicio);
    setAviso(null);
    try {
      await tarea();
    } catch (error) {
      if (vivo.current) setAviso(error instanceof ErrorIA ? error.message : 'No se ha podido completar. Inténtalo de nuevo.');
    } finally {
      if (vivo.current) { setTrabajando(null); setMensaje(''); }
      void refrescarUso();
    }
  }

  const entender = () => envolver('entender', 'La IA está mirando los recuadros…', async () => {
    const { respuesta, preguntados } = await entenderRecuadros(sesion);
    if (!vivo.current) return;
    const antes = camposRef.current;
    const { campos, cambios } = aplicarPropuestas(antes, respuesta.aplicables);
    if (cambios.length > 0) onCambiar({ campos });
    setEntendido({
      aplicadas: cambios, sugerencias: respuesta.sugerencias, descartadas: respuesta.descartadas.length,
      preguntados, conImagen: respuesta.conImagen, huella: huellaDe(antes, campos),
    });
    setMedida(null);
  });

  function aplicarSugerencia(p: Propuesta) {
    const antes = camposRef.current;
    const { campos, cambios } = aplicarPropuestas(antes, [p]);
    if (cambios.length === 0) return;
    onCambiar({ campos });
    setEntendido(e => {
      if (!e) return e;
      const huella = huellaDe(antes, campos);
      return {
        ...e,
        aplicadas: [...e.aplicadas, ...cambios],
        sugerencias: e.sugerencias.filter(s => s.id !== p.id),
        huella: { antes: new Map([...e.huella.antes, ...huella.antes]), despues: new Map([...e.huella.despues, ...huella.despues]) },
      };
    });
  }

  function descartarSugerencia(p: Propuesta) {
    setEntendido(e => (e ? { ...e, sugerencias: e.sugerencias.filter(s => s.id !== p.id) } : e));
  }

  function deshacerEntender() {
    if (!entendido) return;
    onCambiar({ campos: deshacer(camposRef.current, entendido.huella) });
    setEntendido(null);
    setMedida(null);
  }

  const medir = () => envolver('medir', 'Imprimiendo la plantilla con los datos del original…', async () => {
    const campos = camposRef.current;
    const m = await medirSesion(sesion, undefined, true);
    if (!vivo.current) return;
    setMedida({ ...m, mapaUrl: mapaAImagen(m.fidelidad), camposMedidos: campos });
    setAjuste(null);
    setSinAjustes(false);
  });

  const ajustar = () => {
    if (!medida) return;
    return envolver('ajustar', 'Preparando la comparación…', async () => {
      const antes = camposRef.current;
      const r = await ajustarConIA(sesion, medida, m => { if (vivo.current) setMensaje(m); });
      if (!vivo.current) return;
      if (!r.verificacion) { setSinAjustes(true); setAjuste(null); return; }
      setSinAjustes(false);
      const aceptados = r.verificacion.resultados.some(x => x.aceptado);
      if (aceptados) onCambiar({ campos: r.verificacion.campos });
      setAjuste({ verificacion: r.verificacion, propuestos: r.propuestos, huella: huellaDe(antes, r.verificacion.campos) });
    });
  };

  function deshacerAjuste() {
    if (!ajuste) return;
    onCambiar({ campos: deshacer(camposRef.current, ajuste.huella) });
    setAjuste(null);
    setMedida(null);
  }

  // La nota deja de valer en cuanto cambian los campos (a mano o por la IA).
  const notaCaducada = medida !== null && medida.camposMedidos !== sesion.analisis.campos;

  return (
    <VistaPanelIA
      estado={{ uso, trabajando, mensaje, aviso, sinAsignar, motivoSinIA, entendido, medida, ajuste, sinAjustes, notaCaducada }}
      acciones={{ entender, medir, ajustar, aplicarSugerencia, descartarSugerencia, deshacerEntender, deshacerAjuste }}
    />
  );
}

// ============================================================
// LA VISTA: sólo pinta lo que le dan (así se puede ver con datos de ejemplo)
// ============================================================

export interface EstadoVistaIA {
  uso: Uso | null;
  trabajando: null | 'entender' | 'medir' | 'ajustar';
  mensaje: string;
  aviso: string | null;
  sinAsignar: number;
  motivoSinIA: string | null;
  entendido: {
    aplicadas: CambioIA[]; sugerencias: Propuesta[]; descartadas: number; preguntados: number; conImagen: boolean; huella: Huella;
  } | null;
  medida: (Medida & { mapaUrl: string | null; camposMedidos: CampoDetectado[] }) | null;
  ajuste: { verificacion: Verificacion; propuestos: number; huella: Huella } | null;
  sinAjustes: boolean;
  notaCaducada: boolean;
}

export interface AccionesVistaIA {
  entender: () => unknown;
  medir: () => unknown;
  ajustar: () => unknown;
  aplicarSugerencia: (p: Propuesta) => void;
  descartarSugerencia: (p: Propuesta) => void;
  deshacerEntender: () => void;
  deshacerAjuste: () => void;
}

export function VistaPanelIA({ estado, acciones }: { estado: EstadoVistaIA; acciones: AccionesVistaIA }) {
  const { uso, trabajando, mensaje, aviso, sinAsignar, motivoSinIA, entendido, medida, ajuste, sinAjustes, notaCaducada } = estado;
  const { entender, medir, ajustar, aplicarSugerencia, descartarSugerencia, deshacerEntender, deshacerAjuste } = acciones;
  const ocupado = trabajando !== null;

  return (
    <section className="ia-panel" aria-labelledby="ia-panel-titulo">
      <header className="ia-cabecera">
        <div className="ia-titulo">
          <span className="ia-icono" aria-hidden="true"><Sparkles size={16} /></span>
          <div>
            <h2 id="ia-panel-titulo">Asistente de diseño</h2>
            <p>La IA propone y se comprueba antes de aplicar nada. Todo se puede deshacer.</p>
          </div>
        </div>
        {uso && uso.disponible && (
          <div className="ia-medidor" title={`Hoy: ${uso.porcentajeDia} % · Este mes: ${uso.porcentajeMes} %`}>
            <span className="ia-medidor-texto">Cupo de IA este mes</span>
            <div
              className="ia-medidor-barra"
              role="progressbar"
              aria-valuemin={0} aria-valuemax={100} aria-valuenow={uso.porcentajeMes}
              aria-label="Cupo de IA usado este mes"
              data-lleno={uso.porcentajeMes >= 85 ? 'si' : 'no'}
            >
              <span style={{ width: `${Math.max(2, uso.porcentajeMes)}%` }} />
            </div>
            <span className="ia-medidor-cifra">{uso.porcentajeMes} %</span>
          </div>
        )}
      </header>

      {motivoSinIA && <p className="ia-sin-ia" role="status">{motivoSinIA}</p>}
      {aviso && <p className="ia-aviso" role="alert">{aviso}</p>}
      <p className="ia-estado" role="status" aria-live="polite">
        {trabajando && (<><Loader2 size={14} className="ia-giro" aria-hidden="true" /> {mensaje}</>)}
      </p>

      {/* --- 1. Entender --- */}
      <div className="ia-paso">
        <div className="ia-paso-cabecera">
          <div>
            <h3>1 · Entender los recuadros</h3>
            <p>
              {sinAsignar > 0
                ? `${sinAsignar} ${sinAsignar === 1 ? 'recuadro está' : 'recuadros están'} sin asignar y se imprimiría${sinAsignar === 1 ? '' : 'n'} en blanco.`
                : entendido ? 'No queda ningún recuadro sin asignar.' : 'Todos los recuadros tienen un dato asignado.'}
            </p>
          </div>
          <button
            type="button" className="btn btn-secondary btn-sm"
            onClick={entender} disabled={ocupado || sinAsignar === 0 || motivoSinIA !== null}
            aria-busy={trabajando === 'entender'}
          >
            {trabajando === 'entender' ? <Loader2 size={14} className="ia-giro" aria-hidden="true" /> : <Sparkles size={14} aria-hidden="true" />}
            Entender con IA
          </button>
        </div>

        {entendido && (
          <div className="ia-resultado">
            {entendido.aplicadas.length > 0 && (
              <>
                <div className="ia-resultado-titulo">
                  <strong>La IA ha asignado {entendido.aplicadas.length} {entendido.aplicadas.length === 1 ? 'recuadro' : 'recuadros'}</strong>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={deshacerEntender} disabled={ocupado}>
                    <Undo2 size={13} aria-hidden="true" /> Deshacer
                  </button>
                </div>
                <ul className="ia-lista">
                  {entendido.aplicadas.map(c => (
                    <li key={c.id} className="ia-fila ia-fila--ok">
                      <Check size={14} aria-hidden="true" />
                      <span className="ia-fila-texto">«{c.texto || '(sin texto)'}»</span>
                      <span className="ia-fila-destino">{c.accion === 'fijo' ? 'es parte del diseño' : etiquetaDeClave(c.clave ?? '')}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}

            {entendido.sugerencias.length > 0 && (
              <>
                <div className="ia-resultado-titulo"><strong>Dudas: tú decides</strong></div>
                <ul className="ia-lista">
                  {entendido.sugerencias.map(p => (
                    <li key={p.id} className="ia-fila ia-fila--duda">
                      <span className="ia-fila-texto">«{p.texto || '(sin texto)'}»</span>
                      <span className="ia-fila-destino">{p.accion === 'fijo' ? 'parte del diseño' : etiquetaDeClave(p.clave ?? '')}?</span>
                      <span className="ia-fila-acciones">
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => aplicarSugerencia(p)} aria-label={`Aplicar: ${p.texto}`}>
                          <Check size={13} aria-hidden="true" /> Sí
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => descartarSugerencia(p)} aria-label={`Descartar: ${p.texto}`}>
                          <X size={13} aria-hidden="true" />
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}

            {entendido.aplicadas.length === 0 && entendido.sugerencias.length === 0 && (
              <p className="ia-nota-suave">
                La IA no ha estado lo bastante segura de ninguno. Puedes asignarlos tú desde el editor.
              </p>
            )}
            <p className="ia-nota-suave">
              {entendido.conImagen ? 'Ha mirado la página.' : 'Ha decidido sólo por el texto.'}
              {entendido.descartadas > 0 ? ` ${entendido.descartadas} propuestas no han pasado la comprobación y se han descartado.` : ''}
            </p>
          </div>
        )}
      </div>

      {/* --- 2. Parecido --- */}
      <div className="ia-paso">
        <div className="ia-paso-cabecera">
          <div>
            <h3>2 · Parecido con el original</h3>
            <p>Imprime la plantilla con los mismos datos del PDF que subiste y mide cuánto se parece.</p>
          </div>
          <button
            type="button" className="btn btn-secondary btn-sm"
            onClick={medir} disabled={ocupado}
            aria-busy={trabajando === 'medir'}
          >
            {trabajando === 'medir' ? <Loader2 size={14} className="ia-giro" aria-hidden="true" /> : <Gauge size={14} aria-hidden="true" />}
            {medida ? 'Medir otra vez' : 'Medir parecido'}
          </button>
        </div>

        {medida && (
          <div className="ia-resultado">
            <div className="ia-nota" data-nivel={nivelDeNota(medida.fidelidad.puntuacion)} data-caducada={notaCaducada ? 'si' : 'no'}>
              <span className="ia-nota-cifra">{porcentaje(medida.fidelidad.puntuacion)}<small> %</small></span>
              <div className="ia-nota-barra" aria-hidden="true"><span style={{ width: `${medida.fidelidad.puntuacion}%` }} /></div>
              <span className="ia-nota-texto">
                {medida.fidelidad.puntuacion >= 97 ? 'Prácticamente idéntica.'
                  : medida.fidelidad.puntuacion >= 90 ? 'Muy parecida: quedan detalles.'
                  : medida.fidelidad.puntuacion >= 75 ? 'Se reconoce, pero hay diferencias claras.'
                  : 'Todavía se parece poco.'}
              </span>
            </div>
            {notaCaducada && <p className="ia-nota-suave">Has cambiado la plantilla desde esta medida: vuelve a medir para ver la nota de ahora.</p>}

            {medida.mapaUrl && (
              <details className="ia-detalle">
                <summary><ChevronDown size={14} aria-hidden="true" /> Ver dónde se diferencia</summary>
                <div className="ia-mapa">
                  {/* Imagen generada en el navegador (data URL): next/image no aporta nada aquí. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={medida.mapaUrl} alt="Mapa de diferencias entre el original y la plantilla" />
                  <p className="ia-leyenda">
                    <span><i className="ia-punto ia-punto--falta" /> Falta en tu plantilla</span>
                    <span><i className="ia-punto ia-punto--sobra" /> Sobra en tu plantilla</span>
                    <span><i className="ia-punto ia-punto--igual" /> Coincide</span>
                  </p>
                </div>
              </details>
            )}

            <div className="ia-paso-cabecera ia-paso-cabecera--sub">
              <p>¿Quieres que la IA compare las dos páginas y pruebe a corregir lo que se pueda?</p>
              <button
                type="button" className="btn btn-primary btn-sm"
                onClick={ajustar} disabled={ocupado || notaCaducada || motivoSinIA !== null || medida.fidelidad.puntuacion >= 99.5}
                aria-busy={trabajando === 'ajustar'}
              >
                {trabajando === 'ajustar' ? <Loader2 size={14} className="ia-giro" aria-hidden="true" /> : <Sparkles size={14} aria-hidden="true" />}
                Ajustar con IA
              </button>
            </div>

            {sinAjustes && <p className="ia-nota-suave">La IA no ha visto nada que se pueda corregir con ajustes de estilo y posición.</p>}

            {ajuste && (
              <div className="ia-ajuste">
                <div className="ia-resultado-titulo">
                  <strong>
                    Parecido: {resumenDeFidelidad({ puntuacion: ajuste.verificacion.puntuacionInicial })}
                    {' → '}
                    {resumenDeFidelidad({ puntuacion: ajuste.verificacion.puntuacionFinal })}
                  </strong>
                  {ajuste.verificacion.resultados.some(r => r.aceptado) && (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={deshacerAjuste} disabled={ocupado}>
                      <Undo2 size={13} aria-hidden="true" /> Deshacer
                    </button>
                  )}
                </div>
                <ul className="ia-lista">
                  {ajuste.verificacion.resultados.map((r, i) => (
                    <li key={i} className={`ia-fila ${r.aceptado ? 'ia-fila--ok' : 'ia-fila--no'}`}>
                      {r.aceptado ? <Check size={14} aria-hidden="true" /> : <X size={14} aria-hidden="true" />}
                      <span className="ia-fila-texto">
                        {describirAjuste(r.ajuste)}
                        {r.ajuste.motivo ? <small> · {r.ajuste.motivo}</small> : null}
                      </span>
                      <span className="ia-fila-destino">
                        {r.aceptado ? 'mejora el parecido' : 'no mejoraba: descartado'}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="ia-nota-suave">
                  Cada ajuste se ha comprobado midiendo antes de quedarse. Los que no mejoraban el parecido no se han aplicado.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
