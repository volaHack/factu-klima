/**
 * CUÁNTO PUEDE GASTAR CADA USUARIO DE IA (EN DINERO DE VERDAD)
 *
 * La IA la pagamos nosotros, a OpenRouter, por token y a un precio que
 * cambia con el modelo y con el proveedor que lo sirva. Por eso aquí todo
 * se cuenta en lo que se paga: MILLONÉSIMAS DE DÓLAR (micro-$; 1 $ =
 * 1.000.000). Donde el código dice «créditos», son micro-$.
 *
 *  1. UN PRESUPUESTO POR USUARIO, por día y por mes, en dólares, según el
 *     plan. Cambiar a un modelo más caro gasta el cupo antes; a uno más
 *     barato, después: el cupo es lo que cuesta, no lo que se pregunta.
 *  2. RESERVAR ANTES, LIQUIDAR DESPUÉS. Antes de llamar se reserva el peor
 *     caso al precio MÁXIMO que se le permite a OpenRouter (`precios.ts`);
 *     si no cabe, no se llama. Al volver se cobra lo que OpenRouter dice
 *     que costó (`usage.cost`). La comprobación y la reserva son una sola
 *     operación atómica en la base de datos (migración 086).
 *  3. UN TOPE POR PETICIÓN: una sola no puede comerse un día entero.
 *  4. UN TOPE POR FUNCIÓN: tantas lecturas de plantilla al día, sobre
 *     dinero o no. Es lo que frena un bucle.
 *  5. UN CORTAFUEGOS GLOBAL por día y por mes (todos los usuarios juntos),
 *     y un interruptor (`IA_APAGADA=1`) que apaga la IA entera al instante.
 *  6. Y FUERA DE AQUÍ, el último seguro: el límite de la clave en OpenRouter
 *     (ver el panel de administración, pestaña «Coste real»).
 *
 * FALLA CERRADO: si no se puede comprobar el presupuesto, un modelo de pago
 * NO se llama. Un modelo local, que no cuesta nada, sí.
 *
 * LOS NÚMEROS
 * -----------
 * Pensados para que el peor mes de un usuario cueste como mucho un 3-4 %
 * de su cuota (29-119 €/mes) y para que nadie que use el programa con
 * normalidad lo toque: con el modelo actual una pregunta a la Asistencia
 * cuesta en torno a una décima de céntimo, así que el plan Básico da para
 * cientos al mes. Se escalan todos a la vez con `IA_FACTOR_TOPES`.
 */

import type { PlanId } from '../plans';
import { estadoEfectivo, type FilaSuscripcion } from '../suscripcion';
import { FalloIA, type DetalleCuota } from './fallo';
import { microDe, microDeDolares, type Tarifa } from './precios';

// ============================================================
// QUIÉN GASTA Y EN QUÉ
// ============================================================

/** Cada cosa que gasta IA. Tiene su propio tope diario de peticiones. */
export const FUNCIONES_IA = ['ayuda', 'ticket', 'voz', 'plantilla', 'plantilla_ajuste'] as const;
export type FuncionIA = typeof FUNCIONES_IA[number];

/** A nombre de quién se apunta el gasto, y en qué. Sin esto no se llama al modelo. */
export interface ControlGasto {
  usuario: string;
  funcion: FuncionIA;
}

// ============================================================
// LOS TOPES (en micro-$)
// ============================================================

/** Un dólar en micro-$. */
export const USD = 1_000_000;

/** Lo más que se acepta reservar para UNA petición: 0,15 $. */
export const MAXIMO_CREDITOS_POR_PETICION = 150_000;

export interface Topes {
  dia: number;
  mes: number;
  /** Lo que gastan todos juntos en un día. */
  global: number;
  /** Lo que gastan todos juntos en un mes. */
  globalMes: number;
  /** Peticiones por día de cada función. */
  peticionesFuncionDia: Record<FuncionIA, number>;
}

export type NivelIA = PlanId | 'sin_plan' | 'admin';

/**
 * Dólares por día y por mes de cada plan. El día deja gastar de una vez
 * una quinta parte del mes: un día de mucho trabajo cabe, un bucle no.
 * La administración usa el programa para probarlo todo: el cupo más alto.
 */
export const TOPES_USD_POR_NIVEL: Record<NivelIA, { dia: number; mes: number }> = {
  sin_plan: { dia: 0.10, mes: 0.30 },
  tpv: { dia: 0.20, mes: 1.00 },
  basico: { dia: 0.30, mes: 1.50 },
  pro: { dia: 0.50, mes: 2.50 },
  sin_limite: { dia: 0.80, mes: 4.00 },
  admin: { dia: 2.00, mes: 10.00 },
};

export const PETICIONES_POR_FUNCION_DIA: Record<FuncionIA, number> = {
  ayuda: 200,
  ticket: 100,
  voz: 100,
  plantilla: 12,
  plantilla_ajuste: 24,
};

/** Todos los usuarios juntos: 10 $ al día y 150 $ al mes, salvo que se diga otra cosa. */
export const TOPE_GLOBAL_DIA_USD = 10;
export const TOPE_GLOBAL_MES_USD = 150;

function numeroDeEntorno(valor: string | undefined): number | null {
  const n = Number((valor ?? '').trim());
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function nivelDe(estado: { activa: boolean; planId: PlanId | null }, esAdmin = false): NivelIA {
  if (esAdmin) return 'admin';
  return estado.activa && estado.planId ? estado.planId : 'sin_plan';
}

export function topesPara(
  estado: { activa: boolean; planId: PlanId | null },
  env: Record<string, string | undefined> = process.env,
  esAdmin = false,
): Topes {
  const base = TOPES_USD_POR_NIVEL[nivelDe(estado, esAdmin)] ?? TOPES_USD_POR_NIVEL.sin_plan;
  const factor = numeroDeEntorno(env.IA_FACTOR_TOPES) ?? 1;
  return {
    dia: Math.floor(base.dia * factor * USD),
    mes: Math.floor(base.mes * factor * USD),
    global: Math.floor((numeroDeEntorno(env.IA_TOPE_GLOBAL_DIA_USD) ?? TOPE_GLOBAL_DIA_USD) * USD),
    globalMes: Math.floor((numeroDeEntorno(env.IA_TOPE_GLOBAL_MES_USD) ?? TOPE_GLOBAL_MES_USD) * USD),
    peticionesFuncionDia: { ...PETICIONES_POR_FUNCION_DIA },
  };
}

/** `IA_APAGADA=1` apaga la IA para todos, sin tocar código. */
export function iaApagada(env: Record<string, string | undefined> = process.env): boolean {
  return /^(1|true|si|sí|yes|on)$/i.test((env.IA_APAGADA ?? '').trim());
}

/**
 * Sólo en desarrollo: trabajar con un modelo de pago sin tener la clave de
 * servicio de Supabase a mano. En producción se ignora a propósito.
 */
function sinControlEnDesarrollo(env: Record<string, string | undefined> = process.env): boolean {
  return env.NODE_ENV !== 'production' && /^(1|true|si|sí|yes|on)$/i.test((env.IA_PRESUPUESTO_DESACTIVADO ?? '').trim());
}

// ============================================================
// CUÁNTO CUESTA UNA PETICIÓN (ESTIMADO Y REAL)
// ============================================================

/**
 * Caracteres por token que se suponen al ESTIMAR. Pesimista a propósito: los
 * importes, fechas y códigos se trocean mucho (medido: 16.000 caracteres de
 * una factura fueron 8.425 tokens, casi dos caracteres por token). Estimar de
 * menos dejaría pasar lo que no debe; estimar de más sólo reserva un poco más
 * y se devuelve al liquidar.
 */
const CARACTERES_POR_TOKEN = 2;
const TOKENS_IMAGEN_MIN = 800;
const TOKENS_IMAGEN_MAX = 4_000;
/** Los bytes de base64 por token de una imagen (grosso modo). */
const BASE64_POR_TOKEN_IMAGEN = 300;
/** El audio de Gemini son unos 32 tokens por segundo; un WAV a 16 kHz en base64, ~43 KB/s. */
const BASE64_POR_TOKEN_AUDIO = 1_300;

export function estimarEntrada(x: {
  instrucciones?: string;
  imagenes?: { base64: string }[];
  audioBase64?: string;
}): number {
  const texto = Math.ceil((x.instrucciones ?? '').length / CARACTERES_POR_TOKEN);
  const imagenes = (x.imagenes ?? []).reduce(
    (suma, i) => suma + Math.min(TOKENS_IMAGEN_MAX, Math.max(TOKENS_IMAGEN_MIN, Math.ceil(i.base64.length / BASE64_POR_TOKEN_IMAGEN))),
    0,
  );
  const audio = x.audioBase64 ? Math.ceil(x.audioBase64.length / BASE64_POR_TOKEN_AUDIO) : 0;
  return texto + imagenes + audio;
}

/** El peor caso de una petición, en micro-$: todo lo que entra más lo máximo que puede contestar, al precio máximo. */
export function reservaDe(entrada: number, salidaMaxima: number, tarifa: Tarifa): number {
  return microDe({ entrada, salida: salidaMaxima }, tarifa);
}

export interface UsoTokens {
  entrada: number;
  /** Incluye lo que el modelo piensa: se cobra como salida. */
  salida: number;
  /** Lo que el proveedor dice que ha costado, en DÓLARES (OpenRouter: `usage.cost`). */
  coste?: number;
  /** El modelo que contestó de verdad (si saltó el de reserva, ése). */
  modelo?: string;
}

/** Lo gastado, en micro-$: lo que dice el proveedor si lo dice; si no, los tokens a la tarifa. */
export function creditosDeUso(uso: UsoTokens, tarifa: Tarifa): number {
  if (typeof uso.coste === 'number' && Number.isFinite(uso.coste) && uso.coste >= 0) return microDeDolares(uso.coste);
  return microDe(uso, tarifa);
}

const entero = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : null;

/**
 * Lo que el proveedor dice que ha gastado. Cada uno lo da a su manera:
 * Gemini en `usageMetadata` (y lo que PIENSA va aparte y se cobra como
 * salida); los compatibles con OpenAI en `usage`, y OpenRouter añade el
 * coste exacto (`usage.cost`, en dólares) y el modelo que contestó. `null`
 * si no lo dice, y entonces se liquida con lo estimado, no con cero.
 */
export function usoDeRespuesta(datos: unknown, proveedor: 'local' | 'gemini'): UsoTokens | null {
  const d = (datos ?? {}) as {
    model?: unknown;
    usage?: { prompt_tokens?: unknown; completion_tokens?: unknown; cost?: unknown };
    usageMetadata?: { promptTokenCount?: unknown; candidatesTokenCount?: unknown; thoughtsTokenCount?: unknown };
  };
  if (proveedor === 'gemini') {
    const m = d.usageMetadata;
    const entrada = entero(m?.promptTokenCount);
    if (entrada === null) return null;
    return { entrada, salida: (entero(m?.candidatesTokenCount) ?? 0) + (entero(m?.thoughtsTokenCount) ?? 0) };
  }
  const entrada = entero(d.usage?.prompt_tokens);
  const salida = entero(d.usage?.completion_tokens);
  if (entrada === null || salida === null) return null;
  const coste = typeof d.usage?.cost === 'number' && Number.isFinite(d.usage.cost) && d.usage.cost >= 0 ? d.usage.cost : undefined;
  const modelo = typeof d.model === 'string' && d.model ? d.model.slice(0, 120) : undefined;
  return { entrada, salida, ...(coste !== undefined ? { coste } : {}), ...(modelo ? { modelo } : {}) };
}

/** Lo que se estima de una respuesta que no dijo su consumo. */
export function estimarSalida(texto: string): number {
  return Math.ceil(texto.length / CARACTERES_POR_TOKEN);
}

// ============================================================
// DÓNDE SE CUENTA (LA BASE DE DATOS, O UNA DE MENTIRA EN LAS PRUEBAS)
// ============================================================

export interface ResultadoReserva {
  ok: boolean;
  motivo?: 'dia' | 'mes' | 'funcion' | 'global';
  /** El día (hora de Madrid) al que se ha cargado: la liquidación va al mismo. */
  dia: string;
  usadoDia: number;
  usadoMes: number;
  reinicioDia?: string;
  reinicioMes?: string;
}

/** Peticiones y micro-$ de una función. */
export interface UsoFuncion { p: number; m: number }

export interface Consumo {
  usadoDia: number;
  usadoMes: number;
  reinicioDia?: string;
  reinicioMes?: string;
  porFuncionHoy?: Partial<Record<string, UsoFuncion>>;
  porFuncionMes?: Partial<Record<string, UsoFuncion>>;
  /** Lo gastado cada día del mes (micro-$). */
  serieMes?: { dia: string; micro: number }[];
}

export interface AlmacenPresupuesto {
  topesDe(usuario: string): Promise<Topes & { nivel?: NivelIA }>;
  reservar(a: { usuario: string; funcion: FuncionIA; creditos: number; topes: Topes }): Promise<ResultadoReserva>;
  liquidar(a: { usuario: string; dia: string; funcion: FuncionIA; modelo?: string; reservado: number; real: number }): Promise<void>;
  consumo(usuario: string): Promise<Consumo>;
}

const deObjeto = (v: unknown): Partial<Record<string, UsoFuncion>> => {
  if (!v || typeof v !== 'object') return {};
  const salida: Partial<Record<string, UsoFuncion>> = {};
  for (const [k, x] of Object.entries(v as Record<string, { p?: unknown; m?: unknown }>)) {
    salida[k] = { p: Number(x?.p ?? 0) || 0, m: Number(x?.m ?? 0) || 0 };
  }
  return salida;
};

/** El de verdad: las funciones de la migración 086, con la clave de servicio. */
export function almacenSupabase(): AlmacenPresupuesto {
  const servicio = async () => (await import('@/lib/supabase/servicio')).supabaseServicio();
  return {
    async topesDe(usuario) {
      const db = await servicio();
      const [sus, adm] = await Promise.all([
        db.from('suscripciones')
          .select('origen, plan_id, estado, cortesia_hasta, periodo_fin, cancela_al_final')
          .eq('user_id', usuario)
          .maybeSingle(),
        db.from('administradores').select('user_id').eq('user_id', usuario).maybeSingle(),
      ]);
      if (sus.error) throw new Error(`suscripcion: ${sus.error.message}`);
      const estado = estadoEfectivo((sus.data as FilaSuscripcion | null) ?? null);
      // Si no se puede saber si es admin, se le trata como a cualquiera (el lado prudente).
      const esAdmin = !adm.error && !!adm.data;
      return { ...topesPara(estado, process.env, esAdmin), nivel: nivelDe(estado, esAdmin) };
    },
    async reservar({ usuario, funcion, creditos, topes }) {
      const db = await servicio();
      const { data, error } = await db.rpc('fn_ia_gasto_reservar', {
        p_user: usuario,
        p_funcion: funcion,
        p_micro: creditos,
        p_tope_dia: topes.dia,
        p_tope_mes: topes.mes,
        p_tope_global_dia: topes.global,
        p_tope_global_mes: topes.globalMes,
        p_tope_funcion_dia: topes.peticionesFuncionDia[funcion],
      });
      if (error || !data) throw new Error(`reservar: ${error?.message ?? 'sin respuesta'}`);
      const r = data as Record<string, unknown>;
      return {
        ok: r.ok === true,
        motivo: r.motivo as ResultadoReserva['motivo'],
        dia: String(r.dia),
        usadoDia: Number(r.usado_dia ?? 0),
        usadoMes: Number(r.usado_mes ?? 0),
        reinicioDia: r.reinicio_dia ? String(r.reinicio_dia) : undefined,
        reinicioMes: r.reinicio_mes ? String(r.reinicio_mes) : undefined,
      };
    },
    async liquidar({ usuario, dia, funcion, modelo, reservado, real }) {
      const db = await servicio();
      const { error } = await db.rpc('fn_ia_gasto_liquidar', {
        p_user: usuario, p_dia: dia, p_funcion: funcion, p_modelo: modelo ?? '', p_reservado: reservado, p_real: real,
      });
      if (error) throw new Error(`liquidar: ${error.message}`);
    },
    async consumo(usuario) {
      const db = await servicio();
      const { data, error } = await db.rpc('fn_ia_gasto_consumo', { p_user: usuario });
      if (error || !data) throw new Error(`consumo: ${error?.message ?? 'sin respuesta'}`);
      const r = data as Record<string, unknown>;
      return {
        usadoDia: Number(r.usado_dia ?? 0),
        usadoMes: Number(r.usado_mes ?? 0),
        reinicioDia: r.reinicio_dia ? String(r.reinicio_dia) : undefined,
        reinicioMes: r.reinicio_mes ? String(r.reinicio_mes) : undefined,
        porFuncionHoy: deObjeto(r.por_funcion_hoy),
        porFuncionMes: deObjeto(r.por_funcion_mes),
        serieMes: Array.isArray(r.serie_mes)
          ? (r.serie_mes as { dia?: unknown; micro?: unknown }[]).map(x => ({ dia: String(x.dia), micro: Number(x.micro ?? 0) || 0 }))
          : [],
      };
    },
  };
}

let almacenActual: AlmacenPresupuesto | null = null;

/** Para las pruebas: cambiar dónde se cuenta. `null` vuelve al de verdad. */
export function fijarAlmacen(almacen: AlmacenPresupuesto | null): void {
  almacenActual = almacen;
}

function almacen(): AlmacenPresupuesto {
  return (almacenActual ??= almacenSupabase());
}

// ============================================================
// RESERVAR Y LIQUIDAR
// ============================================================

/** Lo que hay que devolver al liquidar. `dia` es `null` si no se reservó nada. */
export interface Reserva {
  usuario: string;
  funcion: FuncionIA;
  dia: string | null;
  reservado: number;
}

/**
 * Pide sitio en el presupuesto ANTES de llamar al modelo. Si no lo hay, lanza
 * un `FalloIA` que dice cuál es el tope y cuándo se renueva.
 *
 * `gratuito`: el modelo es local y no cuesta nada. Se cuenta igual, pero si
 * no se puede comprobar el presupuesto se sigue adelante.
 */
export async function reservarGasto(
  control: ControlGasto,
  creditos: number,
  opciones: { gratuito?: boolean } = {},
): Promise<Reserva> {
  const sinReserva: Reserva = { usuario: control.usuario, funcion: control.funcion, dia: null, reservado: 0 };

  if (iaApagada()) throw new FalloIA('ia-apagada', 'IA_APAGADA');
  if (!control.usuario) throw new FalloIA('presupuesto-no-disponible', 'sin usuario al que cargar el gasto');
  if (!Number.isFinite(creditos) || creditos < 0) throw new FalloIA('peticion-excesiva', `importe no válido: ${creditos}`);
  if (creditos > MAXIMO_CREDITOS_POR_PETICION) {
    throw new FalloIA('peticion-excesiva', `reserva de ${creditos} micro-$, máximo ${MAXIMO_CREDITOS_POR_PETICION}`);
  }
  if (sinControlEnDesarrollo()) return sinReserva;

  let resultado: ResultadoReserva;
  try {
    const a = almacen();
    const topes = await a.topesDe(control.usuario);
    resultado = await a.reservar({ usuario: control.usuario, funcion: control.funcion, creditos, topes });
  } catch (err) {
    const detalle = err instanceof Error ? err.message : String(err);
    // Un modelo local no cuesta nada: no se le cierra la puerta por no poder contar.
    if (opciones.gratuito) return sinReserva;
    // Uno de pago sí: sin poder contar, no se gasta.
    console.error('[ia/presupuesto] no se puede comprobar el presupuesto:', detalle);
    throw new FalloIA('presupuesto-no-disponible', detalle);
  }

  if (!resultado.ok) {
    const motivo = resultado.motivo ?? 'dia';
    const cuota: DetalleCuota = {
      motivo,
      funcion: control.funcion,
      reinicio: motivo === 'mes' ? resultado.reinicioMes : resultado.reinicioDia,
    };
    // El cortafuegos general no es «tu» límite: la IA está apagada para todos.
    throw new FalloIA(motivo === 'global' ? 'ia-apagada' : 'limite-usuario', `tope ${motivo}`, cuota);
  }
  return { usuario: control.usuario, funcion: control.funcion, dia: resultado.dia, reservado: creditos };
}

/**
 * Ajusta lo reservado a lo gastado de verdad, y lo apunta al modelo que
 * contestó. `real = 0` devuelve todo (la petición falló y no costó nada);
 * `real = null` deja lo reservado entero. Nunca lanza: si no se puede
 * liquidar queda cobrado el peor caso, que es el lado seguro.
 */
export async function liquidarGasto(reserva: Reserva | null, real: number | null, modelo?: string): Promise<void> {
  if (!reserva || reserva.dia === null || real === null) return;
  const gastado = Math.max(0, Math.ceil(real));
  // Igual que lo reservado y sin modelo que apuntar: no hay nada que cambiar.
  if (gastado === reserva.reservado && (!modelo || gastado === 0)) return;
  try {
    await almacen().liquidar({
      usuario: reserva.usuario, dia: reserva.dia, funcion: reserva.funcion, modelo, reservado: reserva.reservado, real: gastado,
    });
  } catch (err) {
    console.error('[ia/presupuesto] no se ha podido liquidar:', err instanceof Error ? err.message : err);
  }
}

// ============================================================
// LO QUE SE LE DICE AL USUARIO
// ============================================================

const FORMATO_FECHA = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', timeZone: 'Europe/Madrid' });
const FORMATO_HORA = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' });

const NOMBRE_FUNCION: Record<FuncionIA, string> = {
  ayuda: 'la ayuda',
  ticket: 'la lectura de tickets',
  voz: 'las notas de voz',
  plantilla: 'el reconocimiento de plantillas',
  plantilla_ajuste: 'el ajuste automático de plantillas',
};

/** El aviso que ve quien se ha pasado, con cuándo vuelve a poder usarlo. */
export function mensajeDeCuota(cuota: DetalleCuota | undefined): string {
  const cuando = (reinicio?: string, dia = false) => {
    const f = reinicio ? new Date(reinicio) : null;
    if (!f || Number.isNaN(f.getTime())) return dia ? 'mañana' : 'el mes que viene';
    return dia ? `mañana a partir de las ${FORMATO_HORA.format(f)}` : `el ${FORMATO_FECHA.format(f)}`;
  };
  switch (cuota?.motivo) {
    case 'mes':
      return `Has usado todo el cupo de IA de este mes. Se renueva ${cuando(cuota.reinicio)}; con un plan superior tienes más.`;
    case 'funcion': {
      const que = cuota.funcion && cuota.funcion in NOMBRE_FUNCION ? NOMBRE_FUNCION[cuota.funcion as FuncionIA] : 'esta función';
      return `Has usado ${que} muchas veces hoy. Vuelve a probar ${cuando(cuota.reinicio, true)}.`;
    }
    default:
      return `Has llegado al límite de IA de hoy. Se renueva ${cuando(cuota?.reinicio, true)}.`;
  }
}

// ============================================================
// EL MEDIDOR (lo que ve el usuario en «Límites de uso»)
//
// Al usuario se le enseñan PORCENTAJES, cuándo se renueva cada cupo,
// cuántas veces ha usado cada función y cuántas preguntas le quedan, más
// o menos. Nunca dólares ni lo que cuesta el modelo: eso es cosa nuestra.
// ============================================================

export interface MedidorIA {
  usadoDia: number;
  topeDia: number;
  usadoMes: number;
  topeMes: number;
  /** 0–100. */
  porcentajeDia: number;
  porcentajeMes: number;
  reinicioDia?: string;
  reinicioMes?: string;
  apagada: boolean;
  nivel?: NivelIA;
  funciones: { funcion: FuncionIA; nombre: string; hoy: number; tope: number; mes: number }[];
  /** Cada día del mes, en % del cupo de un día. */
  serieMes: { dia: string; porcentaje: number }[];
  /** Coste medio de una pregunta de la Asistencia este mes (micro-$), si hay bastantes para fiarse. */
  costeMedioPregunta: number | null;
}

/** Lo que se le enseña al usuario: lo mismo sin una sola cifra en dinero. */
export interface MedidorPublico {
  porcentajeDia: number;
  porcentajeMes: number;
  reinicioDia?: string;
  reinicioMes?: string;
  apagada: boolean;
  plan: string;
  funciones: { funcion: FuncionIA; nombre: string; hoy: number; tope: number; mes: number }[];
  serieMes: { dia: string; porcentaje: number }[];
  /** Preguntas a la Asistencia que caben, más o menos, en lo que queda (hoy y este mes). */
  quedanHoy: number | null;
  quedanMes: number | null;
}

const NOMBRE_CORTO: Record<FuncionIA, string> = {
  ayuda: 'Asistencia',
  ticket: 'Lectura de tickets',
  voz: 'Notas de voz',
  plantilla: 'Reconocer plantillas',
  plantilla_ajuste: 'Ajustar plantillas',
};

const NOMBRE_NIVEL: Record<NivelIA, string> = {
  sin_plan: 'Prueba', tpv: 'TPV', basico: 'Básico', pro: 'Pro', sin_limite: 'Sin límite', admin: 'Administración',
};

const pct = (usado: number, tope: number) => (tope > 0 ? Math.min(100, Math.round((usado / tope) * 100)) : 100);

export async function medidorDe(usuario: string): Promise<MedidorIA> {
  const a = almacen();
  const [topes, consumo] = await Promise.all([a.topesDe(usuario), a.consumo(usuario)]);
  const hoy = consumo.porFuncionHoy ?? {};
  const mes = consumo.porFuncionMes ?? {};
  const ayudaMes = mes.ayuda;
  return {
    usadoDia: consumo.usadoDia,
    topeDia: topes.dia,
    usadoMes: consumo.usadoMes,
    topeMes: topes.mes,
    porcentajeDia: pct(consumo.usadoDia, topes.dia),
    porcentajeMes: pct(consumo.usadoMes, topes.mes),
    reinicioDia: consumo.reinicioDia,
    reinicioMes: consumo.reinicioMes,
    apagada: iaApagada(),
    nivel: topes.nivel,
    funciones: FUNCIONES_IA.map(f => ({
      funcion: f, nombre: NOMBRE_CORTO[f], hoy: hoy[f]?.p ?? 0, tope: topes.peticionesFuncionDia[f], mes: mes[f]?.p ?? 0,
    })),
    serieMes: (consumo.serieMes ?? []).map(d => ({ dia: d.dia, porcentaje: pct(d.micro, topes.dia) })),
    costeMedioPregunta: ayudaMes && ayudaMes.p >= 3 && ayudaMes.m > 0 ? Math.ceil(ayudaMes.m / ayudaMes.p) : null,
  };
}

/**
 * Lo que se le enseña al usuario. `costeTipico`: lo que suele costar una
 * pregunta con el modelo de ahora (micro-$), para cuando aún no hay
 * bastantes preguntas suyas para sacar la media.
 */
export function medidorPublico(m: MedidorIA, costeTipico: number | null): MedidorPublico {
  const coste = m.costeMedioPregunta ?? costeTipico;
  const ayuda = m.funciones.find(f => f.funcion === 'ayuda');
  const caben = (queda: number) => (coste && coste > 0 ? Math.max(0, Math.floor(queda / coste)) : null);
  const porTopeHoy = ayuda ? Math.max(0, ayuda.tope - ayuda.hoy) : Infinity;
  const hoy = caben(m.topeDia - m.usadoDia);
  const mes = caben(m.topeMes - m.usadoMes);
  return {
    porcentajeDia: m.porcentajeDia,
    porcentajeMes: m.porcentajeMes,
    reinicioDia: m.reinicioDia,
    reinicioMes: m.reinicioMes,
    apagada: m.apagada,
    plan: NOMBRE_NIVEL[m.nivel ?? 'sin_plan'],
    funciones: m.funciones,
    serieMes: m.serieMes,
    quedanHoy: hoy === null ? null : Math.min(hoy, porTopeHoy, mes ?? Infinity),
    quedanMes: mes,
  };
}
