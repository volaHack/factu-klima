/**
 * EL COSTE REAL DE LA IA, PARA QUIEN LA PAGA
 *
 * Lo que ve la administración en «Límites de uso → Coste real»: lo gastado
 * por todos (hoy y este mes, por modelo y por cuenta), lo que dice la propia
 * OpenRouter de la clave (su límite, cuánto queda, cuándo se renueva), cuánto
 * cuesta cada modelo que se usa y cuántas preguntas da cada plan con él, y
 * avisos si algo no cuadra.
 *
 * Nunca sale de aquí la clave: de OpenRouter sólo se devuelven cifras.
 */

// Sólo lo importa la ruta de administración (lee la clave de OpenRouter del entorno del servidor).
import { configuracionIA, esGratuita, MODELO_RESERVA_OPENROUTER, modeloVision } from './cliente';
import { esOpenRouter, microDe, tarifaDe, toleranciaPrecio, type TarifaModelo } from './precios';
import {
  PETICIONES_POR_FUNCION_DIA, TOPES_USD_POR_NIVEL, topesPara, USD, type NivelIA,
} from './presupuesto';
import { configuracionVoz } from './voz';

export interface ClaveOpenRouter {
  etiqueta: string | null;
  limite: number | null;
  reinicio: string | null;
  restante: number | null;
  usoDia: number;
  usoSemana: number;
  usoMes: number;
  presupuestoQueManda: { ambito: string; limite: number; gastado: number; restante: number; reinicio: string | null; renuevaEl: string | null } | null;
}

export interface ModeloEnUso {
  modelo: string;
  para: string;
  /** Dólares por millón de tokens. */
  entrada: number;
  salida: number;
  topeEntrada: number | null;
  topeSalida: number | null;
  proveedores: number;
  dentroDelTope: number;
  fuente: TarifaModelo['fuente'];
  /** Lo que cuesta una pregunta típica a la Asistencia, en dólares. */
  preguntaTipica: number;
}

const usd = (micro: number) => Math.round(micro) / USD;
const porMillon = (porToken: number) => Math.round(porToken * 1e6 * 1e4) / 1e4;

/** Lo que dice OpenRouter de la clave con la que llamamos (`GET /key`). `null` si no se puede saber. */
export async function claveOpenRouter(): Promise<ClaveOpenRouter | null> {
  const config = configuracionIA();
  if (!config || !esOpenRouter(config.baseUrl) || !config.clave) return null;
  try {
    const r = await fetch(`${config.baseUrl}/key`, {
      headers: { Authorization: `Bearer ${config.clave}` },
      signal: AbortSignal.timeout(5_000),
      cache: 'no-store',
    });
    if (!r.ok) return null;
    const { data: d } = await r.json() as { data?: Record<string, unknown> };
    if (!d) return null;
    const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    const eb = d.effective_budget as Record<string, unknown> | null | undefined;
    return {
      // La etiqueta de OpenRouter es un trozo de la clave: sólo el final, nunca más.
      etiqueta: typeof d.label === 'string' ? `…${d.label.slice(-4)}` : null,
      limite: n(d.limit),
      reinicio: typeof d.limit_reset === 'string' ? d.limit_reset : null,
      restante: n(d.limit_remaining),
      usoDia: n(d.usage_daily) ?? 0,
      usoSemana: n(d.usage_weekly) ?? 0,
      usoMes: n(d.usage_monthly) ?? 0,
      presupuestoQueManda: eb ? {
        ambito: String(eb.scope ?? ''),
        limite: n(eb.limit_usd) ?? 0,
        gastado: n(eb.spend_usd) ?? 0,
        restante: n(eb.remaining_usd) ?? 0,
        reinicio: typeof eb.reset_interval === 'string' ? eb.reset_interval : null,
        renuevaEl: typeof eb.resets_at === 'string' ? eb.resets_at : null,
      } : null,
    };
  } catch {
    return null;
  }
}

/** Los modelos que puede usar el programa ahora mismo, con su precio y lo que cuesta una pregunta. */
export async function modelosEnUso(): Promise<ModeloEnUso[]> {
  const config = configuracionIA();
  if (!config) return [];
  const servidor = { baseUrl: config.baseUrl, proveedor: config.proveedor, gratuito: esGratuita(config) };
  const lista: { modelo: string; para: string }[] = [{ modelo: config.modelo, para: 'Asistencia, tickets y plantillas' }];
  const vision = modeloVision(config);
  if (vision !== config.modelo) lista.push({ modelo: vision, para: 'Imágenes (tickets, plantillas)' });
  if (esOpenRouter(config.baseUrl)) lista.push({ modelo: MODELO_RESERVA_OPENROUTER, para: 'Reserva si el principal falla' });
  const voz = configuracionVoz();
  for (const m of voz?.modelos ?? (voz ? [voz.modelo] : [])) lista.push({ modelo: m, para: 'Notas de voz' });
  const unicos = lista.filter((x, i) => lista.findIndex(y => y.modelo === x.modelo && y.para === x.para) === i);

  return Promise.all(unicos.map(async ({ modelo, para }) => {
    const t = await tarifaDe(modelo, servidor);
    return {
      modelo, para,
      entrada: porMillon(t.referencia.entrada), salida: porMillon(t.referencia.salida),
      topeEntrada: t.tope ? porMillon(t.tope.entrada) : null, topeSalida: t.tope ? porMillon(t.tope.salida) : null,
      proveedores: t.proveedores, dentroDelTope: t.dentroDelTope, fuente: t.fuente,
      preguntaTipica: usd(microDe({ entrada: 6_000, salida: 350 }, t.referencia)),
    };
  }));
}

/** Cuántas preguntas típicas da cada plan al día y al mes con el modelo principal. */
export function preguntasPorPlan(preguntaTipicaUsd: number) {
  const niveles: NivelIA[] = ['sin_plan', 'tpv', 'basico', 'pro', 'sin_limite', 'admin'];
  return niveles.map(nivel => {
    const t = topesPara({ activa: nivel !== 'sin_plan' && nivel !== 'admin', planId: nivel === 'sin_plan' || nivel === 'admin' ? null : nivel }, process.env, nivel === 'admin');
    const cabe = (micro: number) => (preguntaTipicaUsd > 0 ? Math.floor(usd(micro) / preguntaTipicaUsd) : null);
    return {
      nivel, diaUsd: usd(t.dia), mesUsd: usd(t.mes),
      preguntasDia: Math.min(cabe(t.dia) ?? Infinity, PETICIONES_POR_FUNCION_DIA.ayuda),
      preguntasMes: cabe(t.mes),
    };
  });
}

export interface ResumenGasto {
  hoy: { usd: number; peticiones: number };
  mes: { usd: number; peticiones: number };
  serieMes: { dia: string; usd: number; peticiones: number }[];
  porModeloMes: { modelo: string; usd: number; peticiones: number }[];
  usuariosHoy: number;
  usuariosMes: number;
  topMes: { email: string | null; usd: number; peticiones: number }[];
}

export async function resumenGasto(): Promise<ResumenGasto> {
  const { supabaseServicio } = await import('@/lib/supabase/servicio');
  const { data, error } = await supabaseServicio().rpc('fn_ia_gasto_resumen');
  if (error || !data) throw new Error(`resumen: ${error?.message ?? 'sin respuesta'}`);
  const r = data as Record<string, unknown>;
  const obj = (v: unknown) => (v && typeof v === 'object' ? v as Record<string, unknown> : {});
  const num = (v: unknown) => Number(v ?? 0) || 0;
  return {
    hoy: { usd: usd(num(obj(r.hoy).micro)), peticiones: num(obj(r.hoy).peticiones) },
    mes: { usd: usd(num(obj(r.mes).micro)), peticiones: num(obj(r.mes).peticiones) },
    serieMes: (Array.isArray(r.serie_mes) ? r.serie_mes : []).map((d: Record<string, unknown>) => ({ dia: String(d.dia), usd: usd(num(d.micro)), peticiones: num(d.peticiones) })),
    porModeloMes: Object.entries(obj(r.por_modelo_mes))
      .map(([modelo, v]) => ({ modelo, usd: usd(num(obj(v).m)), peticiones: num(obj(v).p) }))
      .sort((a, b) => b.usd - a.usd),
    usuariosHoy: num(r.usuarios_hoy),
    usuariosMes: num(r.usuarios_mes),
    topMes: (Array.isArray(r.top_mes) ? r.top_mes : []).map((u: Record<string, unknown>) => ({
      email: typeof u.email === 'string' ? u.email : null, usd: usd(num(u.micro)), peticiones: num(u.peticiones),
    })),
  };
}

export interface Aviso { tono: 'bien' | 'aviso' | 'mal'; texto: string }

/** Lo que no cuadra entre lo que contamos y lo que dice OpenRouter, en frases. */
export function avisosDeGasto(x: { clave: ClaveOpenRouter | null; resumen: ResumenGasto; modelos: ModeloEnUso[]; globalMesUsd: number; openRouter: boolean }): Aviso[] {
  const avisos: Aviso[] = [];
  const euros = (n: number) => `${n.toFixed(2)} $`;
  if (x.openRouter && !x.clave) {
    avisos.push({ tono: 'aviso', texto: 'No se ha podido leer el estado de la clave en OpenRouter. Revisa que IA_API_KEY sea la de OpenRouter.' });
  }
  if (x.clave) {
    if (x.clave.limite === null) {
      avisos.push({ tono: 'mal', texto: `La clave no tiene límite en OpenRouter. Ponle uno de ${euros(x.globalMesUsd)} con renovación mensual: es el último seguro si algo falla aquí.` });
    } else if (x.clave.limite > x.globalMesUsd * 1.25) {
      avisos.push({ tono: 'aviso', texto: `El límite de la clave (${euros(x.clave.limite)}) está muy por encima del cortafuegos del programa (${euros(x.globalMesUsd)} al mes). Bájalo a ${euros(x.globalMesUsd)} para que OpenRouter corte antes de que te sorprenda la factura.` });
    } else {
      avisos.push({ tono: 'bien', texto: `La clave tiene límite en OpenRouter (${euros(x.clave.limite)}${x.clave.reinicio ? `, se renueva ${({ daily: 'cada día', weekly: 'cada semana', monthly: 'cada mes' } as Record<string, string>)[x.clave.reinicio] ?? x.clave.reinicio}` : ', sin renovación'}).` });
    }
    if (x.clave.limite !== null && x.clave.restante !== null && x.clave.restante < x.clave.limite * 0.15) {
      avisos.push({ tono: 'mal', texto: `Queda poco en la clave: ${euros(x.clave.restante)} de ${euros(x.clave.limite)}. Cuando se acabe, la IA dejará de responder a todos.` });
    }
    // OpenRouter cuenta el mes en UTC y nosotros en hora de Madrid: sólo se avisa de diferencias grandes.
    const diferencia = x.clave.usoMes - x.resumen.mes.usd;
    if (x.clave.usoMes > 0.5 && diferencia > Math.max(0.5, x.resumen.mes.usd * 0.25)) {
      avisos.push({ tono: 'aviso', texto: `OpenRouter dice que esta clave ha gastado ${euros(x.clave.usoMes)} este mes y el programa sólo ha apuntado ${euros(x.resumen.mes.usd)}. ¿Usas la misma clave en otro sitio? Lo mejor es una clave sólo para KlimaFacturas.` });
    }
  }
  const vistos = new Set<string>();
  for (const m of x.modelos) {
    if (vistos.has(m.modelo)) continue;
    vistos.add(m.modelo);
    if (m.fuente === 'desconocida') avisos.push({ tono: 'aviso', texto: `No se sabe el precio de ${m.modelo}: se reserva con una tarifa prudente y no se le pone precio máximo.` });
    else if (m.fuente === 'openrouter' && m.proveedores > m.dentroDelTope) {
      avisos.push({ tono: 'bien', texto: `${m.modelo}: ${m.proveedores - m.dentroDelTope} de ${m.proveedores} proveedores quedan fuera por caros; OpenRouter no puede mandar ahí tus peticiones.` });
    }
  }
  return avisos;
}

/** Todo junto, para la pestaña «Coste real». */
export async function costeReal() {
  const config = configuracionIA();
  const [resumen, clave, modelos] = await Promise.all([resumenGasto(), claveOpenRouter(), modelosEnUso()]);
  const t = topesPara({ activa: true, planId: 'basico' });
  const globalMesUsd = usd(t.globalMes);
  const principal = modelos[0];
  return {
    resumen,
    clave,
    modelos,
    planes: preguntasPorPlan(principal?.preguntaTipica ?? 0),
    ajustes: {
      globalDiaUsd: usd(t.global),
      globalMesUsd,
      factor: Number(process.env.IA_FACTOR_TOPES) > 0 ? Number(process.env.IA_FACTOR_TOPES) : 1,
      tolerancia: toleranciaPrecio(),
      precioManual: (process.env.IA_PRECIO_MAXIMO_USD_M ?? '').trim() || null,
      apagada: /^(1|true|si|sí|yes|on)$/i.test((process.env.IA_APAGADA ?? '').trim()),
      topesUsd: TOPES_USD_POR_NIVEL,
    },
    avisos: avisosDeGasto({ clave, resumen, modelos, globalMesUsd, openRouter: !!config && esOpenRouter(config.baseUrl) }),
  };
}
