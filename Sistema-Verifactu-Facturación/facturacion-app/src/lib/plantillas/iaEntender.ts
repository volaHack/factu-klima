/**
 * «ENTENDER CON IA», LA PARTE DEL SERVIDOR
 *
 * SÓLO SERVIDOR: importa el cliente de IA, que lee variables de entorno.
 * El navegador usa `iaPropuestas.ts` (puro) y `iaCliente.ts`.
 *
 * Recibe lo que manda el navegador —una imagen de la página con los recuadros
 * numerados y la lista de recuadros sin asignar—, se lo enseña al modelo y
 * devuelve sólo lo que pasa el filtro de `iaPropuestas.ts`.
 *
 * Vive aparte de la ruta HTTP para poder probarlo sin servidor: la ruta sólo
 * pone la autenticación y los límites de peticiones.
 *
 * El navegador no es de fiar: lo que llega se vuelve a validar aquí (forma,
 * tamaños, tipos). Un candidato mal formado se ignora; un cuerpo absurdo se
 * rechaza entero.
 */

import { configuracionIA, esGratuita, FalloIA, generarTexto, modeloVision, type ConfiguracionIA } from '@/lib/ia/cliente';
import {
  clavesLibresDe, ESQUEMA_ENTENDER, instruccionesEntender, interpretarPropuestas, MAXIMO_CANDIDATOS,
  type CandidatoIA, type RespuestaEntender,
} from './iaPropuestas';

/** ~3 MB de imagen. El navegador la reduce antes de mandarla, así que sobra. */
export const MAXIMO_IMAGEN_BASE64 = 4_200_000;
const MAXIMO_USADAS = 300;

export class EntradaInvalida extends Error {}

export interface EntradaEntender {
  imagen?: { mime: string; base64: string };
  candidatos: CandidatoIA[];
  usadas: string[];
}

const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const numero = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** Lo que manda el navegador, convertido a lo que el servidor está dispuesto a usar. */
export function validarEntrada(cuerpo: unknown): EntradaEntender {
  const c = (cuerpo ?? {}) as { imagen?: unknown; candidatos?: unknown; usadas?: unknown };
  if (!Array.isArray(c.candidatos) || c.candidatos.length === 0) throw new EntradaInvalida('No hay recuadros que preguntar.');
  if (c.candidatos.length > MAXIMO_CANDIDATOS) throw new EntradaInvalida('Demasiados recuadros de una vez.');

  const candidatos: CandidatoIA[] = [];
  const numeros = new Set<number>();
  for (const bruto of c.candidatos) {
    const x = (bruto ?? {}) as Record<string, unknown>;
    const n = x.numero;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > MAXIMO_CANDIDATOS || numeros.has(n)) continue;
    const id = texto(x.id, 80);
    if (!id || (x.tipo !== 'texto' && x.tipo !== 'imagen')) continue;
    numeros.add(n);
    candidatos.push({
      id, numero: n, tipo: x.tipo,
      texto: texto(x.texto, 80), etiqueta: texto(x.etiqueta, 40),
      clave: null, confianza: 0,
      x: numero(x.x), y: numero(x.y), ancho: numero(x.ancho), alto: numero(x.alto),
    });
  }
  if (candidatos.length === 0) throw new EntradaInvalida('Los recuadros no son válidos.');

  const usadas = Array.isArray(c.usadas)
    ? c.usadas.filter((u): u is string => typeof u === 'string' && u.length <= 60).slice(0, MAXIMO_USADAS)
    : [];

  let imagen: EntradaEntender['imagen'];
  if (typeof c.imagen === 'string' && c.imagen) {
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(c.imagen);
    if (!m) throw new EntradaInvalida('La imagen no es válida.');
    if (m[2].length > MAXIMO_IMAGEN_BASE64) throw new EntradaInvalida('La imagen es demasiado grande.');
    imagen = { mime: m[1], base64: m[2] };
  }
  return { imagen, candidatos, usadas };
}

/** ¿Puede el modelo configurado ver una imagen? Uno local de sólo texto, no. */
export function puedeVer(config: ConfiguracionIA): boolean {
  return config.proveedor === 'gemini' || !!(process.env.IA_MODELO_VISION ?? '').trim() || !esGratuita(config);
}

export async function entenderConIA(usuario: string, entrada: EntradaEntender): Promise<RespuestaEntender> {
  const config = configuracionIA();
  if (!config) throw new FalloIA('sin-configurar');

  const conImagen = !!entrada.imagen && puedeVer(config);
  const libres = clavesLibresDe(entrada.usadas);
  const instrucciones = instruccionesEntender(entrada.candidatos, libres, conImagen);

  const respuesta = await generarTexto({
    control: { usuario, funcion: 'plantilla' },
    instrucciones,
    ...(conImagen ? { imagenes: [entrada.imagen!], modelo: modeloVision(config) } : {}),
    json: true,
    esquemaJson: ESQUEMA_ENTENDER,
    // Un recuadro son unos 40 tokens de respuesta: 40 recuadros caben de sobra.
    maximoTokens: 2_000,
    temperatura: 0,
    tiempoLimiteMs: 50_000,
  });

  return { ...interpretarPropuestas(respuesta, entrada.candidatos, libres), conImagen };
}
