/**
 * «AJUSTAR CON IA», LA PARTE DEL SERVIDOR
 *
 * Recibe una imagen con el original y lo generado lado a lado, las zonas donde
 * más difieren y los campos que caen en ellas, y devuelve los ajustes que
 * propone el modelo, ya filtrados (ver `iaAjuste.ts`). NO los aplica ni los
 * verifica: eso lo hace el navegador, que es quien puede imprimir y medir.
 *
 * SÓLO SERVIDOR (importa el cliente de IA). El navegador usa `iaAjuste.ts`.
 *
 * Aquí la imagen es imprescindible —lo que se pide es comparar dos páginas—,
 * así que sin un modelo que vea no hay nada que hacer, y se dice.
 */

import { configuracionIA, FalloIA, generarTexto, modeloVision } from '@/lib/ia/cliente';
import {
  ESQUEMA_AJUSTE, instruccionesAjuste, interpretarAjustes, MAXIMO_CANDIDATOS_AJUSTE,
  type Ajuste, type CandidatoAjuste,
} from './iaAjuste';
import type { ZonaFidelidad } from './fidelidad';
import { EntradaInvalida, MAXIMO_IMAGEN_BASE64, puedeVer } from './iaEntender';
import type { Alineacion } from './tipos';

export { EntradaInvalida };

const MAXIMO_ZONAS = 6;

export interface EntradaAjustar {
  imagen: { mime: string; base64: string };
  puntuacion: number;
  zonas: ZonaFidelidad[];
  candidatos: CandidatoAjuste[];
}

const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const num = (v: unknown, min: number, max: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null;

export function validarEntradaAjustar(cuerpo: unknown): EntradaAjustar {
  const c = (cuerpo ?? {}) as Record<string, unknown>;

  const m = typeof c.imagen === 'string' ? /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(c.imagen) : null;
  if (!m) throw new EntradaInvalida('Hace falta la imagen de comparación.');
  if (m[2].length > MAXIMO_IMAGEN_BASE64) throw new EntradaInvalida('La imagen es demasiado grande.');

  const puntuacion = num(c.puntuacion, 0, 100);
  if (puntuacion === null) throw new EntradaInvalida('Falta la nota de fidelidad.');

  if (!Array.isArray(c.candidatos) || c.candidatos.length === 0) throw new EntradaInvalida('No hay campos que ajustar.');
  if (c.candidatos.length > MAXIMO_CANDIDATOS_AJUSTE) throw new EntradaInvalida('Demasiados campos de una vez.');
  const candidatos: CandidatoAjuste[] = [];
  const numeros = new Set<number>();
  for (const bruto of c.candidatos) {
    const x = (bruto ?? {}) as Record<string, unknown>;
    const n = x.numero;
    const id = texto(x.id, 80);
    const tamano = num(x.tamano, 3, 60);
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > MAXIMO_CANDIDATOS_AJUSTE || numeros.has(n) || !id || tamano === null) continue;
    if (!['left', 'center', 'right'].includes(String(x.alineacion))) continue;
    numeros.add(n);
    candidatos.push({
      id, numero: n, clave: texto(x.clave, 60) || null, texto: texto(x.texto, 60),
      negrita: x.negrita === true, cursiva: x.cursiva === true, alineacion: x.alineacion as Alineacion, tamano,
      x: num(x.x, -50, 400) ?? 0, y: num(x.y, -50, 500) ?? 0, ancho: num(x.ancho, 0, 400) ?? 0, alto: num(x.alto, 0, 500) ?? 0,
    });
  }
  if (candidatos.length === 0) throw new EntradaInvalida('Los campos no son válidos.');

  const zonas: ZonaFidelidad[] = [];
  for (const bruto of Array.isArray(c.zonas) ? c.zonas.slice(0, MAXIMO_ZONAS) : []) {
    const z = (bruto ?? {}) as Record<string, unknown>;
    const x = num(z.x, -50, 400), y = num(z.y, -50, 500), ancho = num(z.ancho, 0, 400), alto = num(z.alto, 0, 500);
    if (x === null || y === null || ancho === null || alto === null) continue;
    zonas.push({
      fila: 0, columna: 0, x, y, ancho, alto,
      tintaOriginal: num(z.tintaOriginal, 0, 1e9) ?? 0, faltan: num(z.faltan, 0, 1e9) ?? 0, sobran: num(z.sobran, 0, 1e9) ?? 0, desacuerdo: 0,
    });
  }
  return { imagen: { mime: m[1], base64: m[2] }, puntuacion, zonas, candidatos };
}

/** El modelo no puede ver: no hay nada que comparar. */
export class SinVision extends Error {}

export async function ajustarConIA(usuario: string, entrada: EntradaAjustar): Promise<{ ajustes: Ajuste[] }> {
  const config = configuracionIA();
  if (!config) throw new FalloIA('sin-configurar');
  if (!puedeVer(config)) throw new SinVision('El ajuste automático necesita un modelo de IA que vea imágenes.');

  const respuesta = await generarTexto({
    control: { usuario, funcion: 'plantilla_ajuste' },
    instrucciones: instruccionesAjuste(entrada.candidatos, entrada.zonas, entrada.puntuacion),
    imagenes: [entrada.imagen],
    modelo: modeloVision(config),
    json: true,
    esquemaJson: ESQUEMA_AJUSTE,
    maximoTokens: 1_500,
    temperatura: 0,
    tiempoLimiteMs: 50_000,
  });
  return { ajustes: interpretarAjustes(respuesta, entrada.candidatos) };
}
