/**
 * CUÁNTO PUEDE GASTAR CADA USUARIO DE IA
 *
 * La IA la pagamos nosotros, por token. Un límite de «peticiones por hora»
 * no protege lo que cuesta: una pregunta con 60.000 caracteres de contexto
 * vale cien veces más que una de tres líneas, y un bucle en el navegador de
 * alguien lanza mil. Esto es lo que hacen los servicios que revenden IA:
 *
 *  1. UN PRESUPUESTO POR USUARIO, por día y por mes, en «créditos»: tokens
 *     ponderados, donde un token de salida cuenta como cuatro de entrada
 *     porque cuesta eso. Los topes dependen del plan contratado.
 *  2. RESERVAR ANTES, LIQUIDAR DESPUÉS. Antes de llamar al modelo se
 *     reserva el peor caso (lo que entra más lo máximo que puede contestar);
 *     si no cabe, no se llama. Al volver se ajusta al consumo REAL que
 *     informa el proveedor. Reservar antes es lo que impide que diez
 *     peticiones simultáneas se cuelen por la misma rendija (la comprobación
 *     y la reserva son una sola operación atómica en la base de datos).
 *  3. UN TOPE POR PETICIÓN: una sola no puede comerse un día entero.
 *  4. UN TOPE POR FUNCIÓN: tantas lecturas de plantilla al día, sobren
 *     créditos o no. Es lo que frena un bucle.
 *  5. UN CORTAFUEGOS GLOBAL: un tope de gasto de TODOS los usuarios por día
 *     y un interruptor (`IA_APAGADA=1`) que apaga la IA entera al instante.
 *
 * FALLA CERRADO
 * -------------
 * Si no se puede comprobar el presupuesto (la base de datos no contesta, no
 * hay clave de servicio), un modelo de pago NO se llama. Lo contrario es lo
 * que hace `checkRateLimit`, y está bien para un límite de peticiones; para
 * dinero no: justo cuando algo falla es cuando más puede gastarse. Un modelo
 * local, que no cuesta nada, sí sigue funcionando.
 *
 * LO QUE NO ESTÁ AQUÍ
 * -------------------
 * La base de datos sólo cuenta y decide con los topes que se le dicen
 * (migración 084). Los topes viven en este fichero, así que cambiar uno no
 * toca la base de datos.
 *
 * LOS NÚMEROS SON PUNTO DE PARTIDA
 * --------------------------------
 * Están pensados para que el peor mes de un usuario cueste unos pocos euros
 * frente a una cuota de 29-119 €. Lo que cuesta de verdad un crédito depende
 * del modelo y del precio del proveedor, que cambian: contrástalos con la
 * factura real y, si hace falta, escala todos a la vez con `IA_FACTOR_TOPES`.
 */

import type { PlanId } from '../plans';
import { estadoEfectivo, type FilaSuscripcion } from '../suscripcion';
import { FalloIA, type DetalleCuota } from './fallo';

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
// LOS TOPES
// ============================================================

/** Un token de salida cuesta unas cuatro veces uno de entrada. */
export const PESO_SALIDA = 4;

/** Lo más que se acepta reservar para UNA petición (créditos). */
export const MAXIMO_CREDITOS_POR_PETICION = 150_000;

export interface Topes {
  dia: number;
  mes: number;
  /** Lo que gastan todos juntos en un día. */
  global: number;
  /** Peticiones por día de cada función. */
  peticionesFuncionDia: Record<FuncionIA, number>;
}

type Nivel = PlanId | 'sin_plan';

/** Créditos por día y por mes de cada plan. Sin suscripción activa, sólo para probar. */
const TOPES_POR_NIVEL: Record<Nivel, { dia: number; mes: number }> = {
  sin_plan: { dia: 100_000, mes: 400_000 },
  tpv: { dia: 400_000, mes: 2_000_000 },
  basico: { dia: 600_000, mes: 3_000_000 },
  pro: { dia: 1_200_000, mes: 6_000_000 },
  sin_limite: { dia: 3_000_000, mes: 15_000_000 },
};

const PETICIONES_POR_FUNCION_DIA: Record<FuncionIA, number> = {
  ayuda: 200,
  ticket: 100,
  voz: 100,
  plantilla: 12,
  plantilla_ajuste: 24,
};

/** Todos los usuarios juntos, por día. */
export const TOPE_GLOBAL_DIA_DEFECTO = 40_000_000;

function numeroDeEntorno(valor: string | undefined): number | null {
  const n = Number((valor ?? '').trim());
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function topesPara(
  estado: { activa: boolean; planId: PlanId | null },
  env: Record<string, string | undefined> = process.env,
): Topes {
  const nivel: Nivel = estado.activa && estado.planId ? estado.planId : 'sin_plan';
  const base = TOPES_POR_NIVEL[nivel] ?? TOPES_POR_NIVEL.sin_plan;
  const factor = numeroDeEntorno(env.IA_FACTOR_TOPES) ?? 1;
  return {
    dia: Math.floor(base.dia * factor),
    mes: Math.floor(base.mes * factor),
    global: Math.floor(numeroDeEntorno(env.IA_TOPE_GLOBAL_DIA) ?? TOPE_GLOBAL_DIA_DEFECTO),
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

/** El peor caso de una petición: todo lo que entra más lo máximo que puede contestar. */
export function reservaDe(entrada: number, salidaMaxima: number): number {
  return Math.ceil(entrada + PESO_SALIDA * salidaMaxima);
}

export interface UsoTokens {
  entrada: number;
  /** Incluye lo que el modelo piensa: se cobra como salida. */
  salida: number;
}

export function creditosDeUso(uso: UsoTokens): number {
  return Math.ceil(uso.entrada + PESO_SALIDA * uso.salida);
}

const entero = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : null;

/**
 * Lo que el proveedor dice que ha gastado. Cada uno lo da a su manera:
 * Gemini en `usageMetadata` (y lo que PIENSA va aparte y se cobra como
 * salida); los compatibles con OpenAI en `usage`. `null` si no lo dice, y
 * entonces se liquida con lo estimado, no con cero.
 */
export function usoDeRespuesta(datos: unknown, proveedor: 'local' | 'gemini'): UsoTokens | null {
  const d = (datos ?? {}) as {
    usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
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
  return { entrada, salida };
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

export interface Consumo {
  usadoDia: number;
  usadoMes: number;
  reinicioDia?: string;
  reinicioMes?: string;
}

export interface AlmacenPresupuesto {
  topesDe(usuario: string): Promise<Topes>;
  reservar(a: { usuario: string; funcion: FuncionIA; creditos: number; topes: Topes }): Promise<ResultadoReserva>;
  liquidar(a: { usuario: string; dia: string; funcion: FuncionIA; reservado: number; real: number }): Promise<void>;
  consumo(usuario: string): Promise<Consumo>;
}

/** El de verdad: las funciones de la migración 084, con la clave de servicio. */
export function almacenSupabase(): AlmacenPresupuesto {
  const servicio = async () => (await import('@/lib/supabase/servicio')).supabaseServicio();
  return {
    async topesDe(usuario) {
      const db = await servicio();
      const { data, error } = await db
        .from('suscripciones')
        .select('origen, plan_id, estado, cortesia_hasta, periodo_fin, cancela_al_final')
        .eq('user_id', usuario)
        .maybeSingle();
      if (error) throw new Error(`suscripcion: ${error.message}`);
      return topesPara(estadoEfectivo((data as FilaSuscripcion | null) ?? null));
    },
    async reservar({ usuario, funcion, creditos, topes }) {
      const db = await servicio();
      const { data, error } = await db.rpc('fn_ia_reservar', {
        p_user: usuario,
        p_funcion: funcion,
        p_creditos: creditos,
        p_tope_dia: topes.dia,
        p_tope_mes: topes.mes,
        p_tope_global: topes.global,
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
    async liquidar({ usuario, dia, funcion, reservado, real }) {
      const db = await servicio();
      const { error } = await db.rpc('fn_ia_liquidar', {
        p_user: usuario, p_dia: dia, p_funcion: funcion, p_reservado: reservado, p_real: real,
      });
      if (error) throw new Error(`liquidar: ${error.message}`);
    },
    async consumo(usuario) {
      const db = await servicio();
      const { data, error } = await db.rpc('fn_ia_consumo', { p_user: usuario });
      if (error || !data) throw new Error(`consumo: ${error?.message ?? 'sin respuesta'}`);
      const r = data as Record<string, unknown>;
      return {
        usadoDia: Number(r.usado_dia ?? 0),
        usadoMes: Number(r.usado_mes ?? 0),
        reinicioDia: r.reinicio_dia ? String(r.reinicio_dia) : undefined,
        reinicioMes: r.reinicio_mes ? String(r.reinicio_mes) : undefined,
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
  if (!Number.isFinite(creditos) || creditos < 0) throw new FalloIA('peticion-excesiva', `créditos no válidos: ${creditos}`);
  if (creditos > MAXIMO_CREDITOS_POR_PETICION) {
    throw new FalloIA('peticion-excesiva', `reserva de ${creditos} créditos, máximo ${MAXIMO_CREDITOS_POR_PETICION}`);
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
 * Ajusta lo reservado a lo gastado de verdad. `real = 0` devuelve todo (la
 * petición falló y no costó nada); `real = null` deja lo reservado entero.
 * Nunca lanza: si no se puede liquidar queda cobrado el peor caso, que es
 * el lado seguro.
 */
export async function liquidarGasto(reserva: Reserva | null, real: number | null): Promise<void> {
  if (!reserva || reserva.dia === null || real === null) return;
  const gastado = Math.max(0, Math.ceil(real));
  if (gastado === reserva.reservado) return;
  try {
    await almacen().liquidar({
      usuario: reserva.usuario, dia: reserva.dia, funcion: reserva.funcion, reservado: reserva.reservado, real: gastado,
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
// EL MEDIDOR (lo que ve el usuario)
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
}

export async function medidorDe(usuario: string): Promise<MedidorIA> {
  const a = almacen();
  const [topes, consumo] = await Promise.all([a.topesDe(usuario), a.consumo(usuario)]);
  const pct = (usado: number, tope: number) => (tope > 0 ? Math.min(100, Math.round((usado / tope) * 100)) : 100);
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
  };
}
