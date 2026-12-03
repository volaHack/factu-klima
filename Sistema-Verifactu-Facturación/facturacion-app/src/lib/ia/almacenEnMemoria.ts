/**
 * EL PRESUPUESTO DE IA EN MEMORIA
 *
 * Hace lo mismo que `fn_ia_reservar` / `fn_ia_liquidar` de la migración 084
 * —los mismos rechazos, en el mismo orden— pero sin base de datos. Es lo que
 * usan las pruebas, y sirve para ver cómo se comporta un tope sin montar nada.
 *
 * NO es para producción: el contador vive en este proceso y se pierde al
 * reiniciar. En un servidor sin estado (Vercel) cada petición vería uno
 * distinto.
 */

import type { AlmacenPresupuesto, Consumo, FuncionIA, ResultadoReserva, Topes } from './presupuesto';
import { topesPara } from './presupuesto';

const FORMATO_DIA = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }); // AAAA-MM-DD

export interface AlmacenDePrueba extends AlmacenPresupuesto {
  /** Lo gastado hoy por un usuario. */
  gastadoHoy(usuario: string): number;
  /** Peticiones de una función hoy. */
  peticionesHoy(usuario: string, funcion: FuncionIA): number;
  gastadoGlobalHoy(): number;
  /** Hace que toda llamada falle (la base de datos «caída»). */
  romper(rota?: boolean): void;
  /** Cuántas veces se ha reservado. */
  reservas(): number;
}

export function almacenEnMemoria(opciones: {
  topes?: Partial<Topes>;
  ahora?: () => Date;
  /** Planes por usuario; el que no esté, sin suscripción. */
  activa?: boolean;
} = {}): AlmacenDePrueba {
  const ahora = opciones.ahora ?? (() => new Date());
  const hoy = () => FORMATO_DIA.format(ahora());
  const usuarios = new Map<string, Map<string, { creditos: number; fun: Map<string, { p: number; c: number }> }>>();
  const global = new Map<string, number>();
  let rota = false;
  let nReservas = 0;

  const fila = (usuario: string, dia: string) => {
    const dias = usuarios.get(usuario) ?? new Map();
    usuarios.set(usuario, dias);
    const f = dias.get(dia) ?? { creditos: 0, fun: new Map() };
    dias.set(dia, f);
    return f;
  };
  const delMes = (usuario: string, dia: string) => {
    const mes = dia.slice(0, 7);
    let suma = 0;
    for (const [d, f] of usuarios.get(usuario) ?? []) if (d.startsWith(mes) && d <= dia) suma += f.creditos;
    return suma;
  };
  const comprobar = () => { if (rota) throw new Error('base de datos caída'); };

  return {
    async topesDe() {
      comprobar();
      const base = topesPara({ activa: opciones.activa ?? true, planId: 'basico' });
      return { ...base, ...opciones.topes, peticionesFuncionDia: { ...base.peticionesFuncionDia, ...opciones.topes?.peticionesFuncionDia } };
    },
    async reservar({ usuario, funcion, creditos, topes }): Promise<ResultadoReserva> {
      comprobar();
      nReservas++;
      const dia = hoy();
      const f = fila(usuario, dia);
      const usadoDia = f.creditos;
      const usadoMes = delMes(usuario, dia);
      const usadoGlobal = global.get(dia) ?? 0;
      const peticionesFuncion = f.fun.get(funcion)?.p ?? 0;
      const estado = { dia, usadoDia, usadoMes };
      // El mismo orden que la función SQL.
      if (usadoGlobal + creditos > topes.global) return { ok: false, motivo: 'global', ...estado };
      if (usadoDia + creditos > topes.dia) return { ok: false, motivo: 'dia', ...estado };
      if (usadoMes + creditos > topes.mes) return { ok: false, motivo: 'mes', ...estado };
      const tope = topes.peticionesFuncionDia[funcion];
      if (tope !== undefined && peticionesFuncion + 1 > tope) return { ok: false, motivo: 'funcion', ...estado };
      f.creditos += creditos;
      f.fun.set(funcion, { p: peticionesFuncion + 1, c: (f.fun.get(funcion)?.c ?? 0) + creditos });
      global.set(dia, usadoGlobal + creditos);
      return { ok: true, dia, usadoDia: usadoDia + creditos, usadoMes: usadoMes + creditos };
    },
    async liquidar({ usuario, dia, funcion, reservado, real }) {
      comprobar();
      const delta = real - reservado;
      if (delta === 0) return;
      const f = fila(usuario, dia);
      f.creditos = Math.max(0, f.creditos + delta);
      const previa = f.fun.get(funcion) ?? { p: 0, c: 0 };
      f.fun.set(funcion, { p: previa.p, c: Math.max(0, previa.c + delta) });
      global.set(dia, Math.max(0, (global.get(dia) ?? 0) + delta));
    },
    async consumo(usuario): Promise<Consumo> {
      comprobar();
      const dia = hoy();
      return { usadoDia: fila(usuario, dia).creditos, usadoMes: delMes(usuario, dia) };
    },
    gastadoHoy: usuario => fila(usuario, hoy()).creditos,
    peticionesHoy: (usuario, funcion) => fila(usuario, hoy()).fun.get(funcion)?.p ?? 0,
    gastadoGlobalHoy: () => global.get(hoy()) ?? 0,
    romper: (r = true) => { rota = r; },
    reservas: () => nReservas,
  };
}
