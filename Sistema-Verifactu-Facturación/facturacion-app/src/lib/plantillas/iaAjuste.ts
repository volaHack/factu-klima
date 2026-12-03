/**
 * AJUSTE AUTOMÁTICO CON IA, VERIFICADO POR MEDIDA
 *
 * Con la plantilla impresa con los datos del original, la nota de fidelidad
 * (`fidelidad.ts`) dice cuánto se parece y en qué zonas falla. Aquí un modelo
 * que VE las dos páginas propone arreglos concretos: «este texto es negrita en
 * el original», «éste va a la derecha», «éste está medio milímetro más abajo».
 *
 * EL MODELO PROPONE, LA MEDIDA DECIDE
 * -----------------------------------
 * Un modelo se equivoca con aplomo, y «mejorar el parecido» se puede medir.
 * Por eso nada de lo que propone se queda por haberlo propuesto:
 *
 *   1. Sólo puede tocar una lista cerrada de propiedades (negrita, cursiva,
 *      alineación, tamaño, desplazamiento), con un rango acotado cada una: no
 *      puede inventarse una propiedad, mover un texto medio folio ni cambiar
 *      una clave.
 *   2. Cada ajuste se prueba: se aplica, se vuelve a imprimir, se vuelve a
 *      medir. Si la nota no sube, se descarta, y así el modelo NO puede
 *      empeorar la plantilla aunque se equivoque en todo.
 *   3. Primero se prueban todos juntos (un solo paso si el modelo acertó). Si
 *      no suben, se prueban uno a uno y se quedan los que sí.
 *
 * `verificarAjustes` no sabe imprimir ni medir: recibe una función `medir` que
 * devuelve la nota de unos campos. Así se prueba sin navegador, y el mismo
 * bucle sirve para cualquier otra propuesta que se quiera verificar.
 */

import type { Fidelidad, ZonaFidelidad } from './fidelidad';
import type { Alineacion, CampoDetectado } from './tipos';

// ============================================================
// QUÉ SE LE ENSEÑA
// ============================================================

export const MAXIMO_CANDIDATOS_AJUSTE = 12;
export const MAXIMO_AJUSTES = 6;
/** Lo que se admite de tamaño de letra, en puntos. */
const TAMANO_MINIMO = 5;
const TAMANO_MAXIMO = 36;
/** Lo más que se puede mover un texto, en mm. */
export const DESPLAZAMIENTO_MAXIMO_MM = 3;
/** Lo más que se puede cambiar el tamaño de letra, en puntos. */
const CAMBIO_TAMANO_MAXIMO = 3;

export const PROPIEDADES_AJUSTABLES = ['negrita', 'cursiva', 'alineacion', 'tamano', 'dx', 'dy'] as const;
export type PropiedadAjustable = typeof PROPIEDADES_AJUSTABLES[number];

export interface CandidatoAjuste {
  id: string;
  numero: number;
  clave: string | null;
  texto: string;
  negrita: boolean;
  cursiva: boolean;
  alineacion: Alineacion;
  tamano: number;
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

const mm = (n: number) => Math.round(n * 10) / 10;
const recorta = (t: string, n: number) => t.replace(/\s+/g, ' ').trim().slice(0, n);

const seCruzan = (c: { x: number; y: number; ancho: number; alto: number }, z: ZonaFidelidad) =>
  c.x < z.x + z.ancho && c.x + c.ancho > z.x && c.y < z.y + z.alto && c.y + c.alto > z.y;

/**
 * Los campos que caen en las zonas que peor salen, de arriba abajo. Sólo los
 * de texto y con dato (los fijos están en el calco y no se imprimen de nuevo).
 */
export function candidatosDeAjuste(campos: CampoDetectado[], zonasMalas: ZonaFidelidad[]): CandidatoAjuste[] {
  return campos
    .filter(c => c.tipo === 'texto' && !c.fijo && c.clave !== null && zonasMalas.some(z => seCruzan(c, z)))
    .sort((a, b) => (a.y - b.y) || (a.x - b.x))
    .slice(0, MAXIMO_CANDIDATOS_AJUSTE)
    .map((c, i) => ({
      id: c.id, numero: i + 1, clave: c.clave, texto: recorta(c.valorOriginal, 60),
      negrita: c.negrita, cursiva: c.cursiva, alineacion: c.alineacion, tamano: mm(c.tamano),
      x: mm(c.x), y: mm(c.y), ancho: mm(c.ancho), alto: mm(c.alto),
    }));
}

export const ESQUEMA_AJUSTE = {
  type: 'object',
  properties: {
    ajustes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          campo: { type: 'integer' },
          propiedad: { type: 'string', enum: [...PROPIEDADES_AJUSTABLES] },
          valor: { type: 'string' },
          motivo: { type: 'string' },
        },
        required: ['campo', 'propiedad', 'valor'],
      },
    },
  },
  required: ['ajustes'],
};

export function instruccionesAjuste(candidatos: CandidatoAjuste[], zonas: ZonaFidelidad[], puntuacion: number): string {
  const lista = candidatos.map(c =>
    `${c.numero}. [${c.clave}] «${c.texto}» · ${c.negrita ? 'negrita' : 'normal'}${c.cursiva ? ' cursiva' : ''}`
    + ` · alineación ${c.alineacion} · ${c.tamano} pt · caja (${c.x}, ${c.y}) ${c.ancho}×${c.alto} mm`).join('\n');
  const malas = zonas.map(z =>
    `- zona (${z.x}, ${z.y}) ${z.ancho}×${z.alto} mm: faltan ${z.faltan} px de tinta, sobran ${z.sobran} px`).join('\n');

  return [
    'Te paso DOS imágenes de la misma página en una sola: a la IZQUIERDA el',
    'impreso ORIGINAL que subió el usuario y a la DERECHA lo que genera su plantilla',
    `con los mismos datos. Se parecen un ${puntuacion} % y quiero llegar al 100.`,
    '',
    'Las zonas donde más se nota la diferencia (en mm desde la esquina superior izquierda):',
    malas,
    '',
    'CAMPOS que están en esas zonas y que puedes ajustar:',
    lista,
    '',
    `Propón hasta ${MAXIMO_AJUSTES} ajustes, los que más acerquen la derecha a la izquierda. Sólo puedes tocar:`,
    '- `negrita` o `cursiva`: "true" o "false".',
    '- `alineacion`: "left", "center" o "right".',
    `- \`tamano\`: el tamaño de letra en puntos, como mucho ±${CAMBIO_TAMANO_MAXIMO} del actual.`,
    `- \`dx\` o \`dy\`: cuánto mover el texto, en mm (positivo = a la derecha / hacia abajo), como mucho ±${DESPLAZAMIENTO_MAXIMO_MM}.`,
    '',
    'REGLAS:',
    '- `campo` es el número de la lista. No inventes campos ni propiedades.',
    '- Propón sólo lo que VEAS diferente entre las dos imágenes. Si no ves nada que arreglar con esto, devuelve una lista vacía.',
    '- Cada ajuste se va a comprobar midiendo: no merece la pena proponer a ciegas.',
    '- `motivo`: una frase corta, en castellano, de lo que ves.',
    '',
    'Devuelve SOLO un objeto JSON: {"ajustes":[{"campo":1,"propiedad":"negrita","valor":"false","motivo":"…"}]}',
  ].join('\n');
}

// ============================================================
// QUÉ SE ACEPTA DE LO QUE CONTESTA
// ============================================================

export interface Ajuste {
  id: string;
  numero: number;
  propiedad: PropiedadAjustable;
  valor: boolean | string | number;
  motivo: string;
}

const ALINEACIONES = new Set<string>(['left', 'center', 'right']);

function leerValor(propiedad: PropiedadAjustable, bruto: unknown, c: CandidatoAjuste): boolean | string | number | null {
  const texto = typeof bruto === 'string' ? bruto.trim().toLowerCase() : typeof bruto === 'number' || typeof bruto === 'boolean' ? String(bruto) : '';
  switch (propiedad) {
    case 'negrita':
    case 'cursiva': {
      if (texto !== 'true' && texto !== 'false') return null;
      const valor = texto === 'true';
      // Sin cambio no es un ajuste.
      return valor === (propiedad === 'negrita' ? c.negrita : c.cursiva) ? null : valor;
    }
    case 'alineacion':
      return ALINEACIONES.has(texto) && texto !== c.alineacion ? texto : null;
    case 'tamano': {
      const n = Number(texto.replace(',', '.'));
      if (!Number.isFinite(n) || n < TAMANO_MINIMO || n > TAMANO_MAXIMO) return null;
      if (Math.abs(n - c.tamano) > CAMBIO_TAMANO_MAXIMO || Math.abs(n - c.tamano) < 0.05) return null;
      return Math.round(n * 100) / 100;
    }
    case 'dx':
    case 'dy': {
      const n = Number(texto.replace(',', '.'));
      if (!Number.isFinite(n) || Math.abs(n) > DESPLAZAMIENTO_MAXIMO_MM || Math.abs(n) < 0.05) return null;
      return Math.round(n * 100) / 100;
    }
  }
}

/**
 * Lo que contesta el modelo, filtrado. Nunca lanza: una respuesta rara es una
 * lista vacía. Como mucho `MAXIMO_AJUSTES`, y uno por campo y propiedad.
 */
export function interpretarAjustes(texto: string, candidatos: CandidatoAjuste[]): Ajuste[] {
  let datos: unknown;
  try { datos = JSON.parse(texto); } catch { return []; }
  const lista = Array.isArray(datos) ? datos : (datos as { ajustes?: unknown })?.ajustes;
  if (!Array.isArray(lista)) return [];

  const porNumero = new Map(candidatos.map(c => [c.numero, c]));
  const vistos = new Set<string>();
  const ajustes: Ajuste[] = [];
  for (const e of lista) {
    if (ajustes.length >= MAXIMO_AJUSTES) break;
    const x = (e ?? {}) as { campo?: unknown; propiedad?: unknown; valor?: unknown; motivo?: unknown };
    const candidato = typeof x.campo === 'number' ? porNumero.get(x.campo) : undefined;
    const propiedad = (PROPIEDADES_AJUSTABLES as readonly string[]).includes(String(x.propiedad)) ? x.propiedad as PropiedadAjustable : null;
    if (!candidato || !propiedad) continue;
    const clave = `${candidato.id}:${propiedad}`;
    if (vistos.has(clave)) continue;
    const valor = leerValor(propiedad, x.valor, candidato);
    if (valor === null) continue;
    vistos.add(clave);
    ajustes.push({
      id: candidato.id, numero: candidato.numero, propiedad, valor,
      motivo: typeof x.motivo === 'string' ? x.motivo.replace(/\s+/g, ' ').trim().slice(0, 140) : '',
    });
  }
  return ajustes;
}

/** Pone los ajustes sobre los campos, sin tocar los originales. */
export function aplicarAjustes(campos: CampoDetectado[], ajustes: Ajuste[]): CampoDetectado[] {
  return campos.map(campo => {
    const suyos = ajustes.filter(a => a.id === campo.id);
    if (suyos.length === 0) return campo;
    let c = { ...campo };
    for (const a of suyos) {
      switch (a.propiedad) {
        case 'negrita': c = { ...c, negrita: a.valor === true }; break;
        case 'cursiva': c = { ...c, cursiva: a.valor === true }; break;
        // Elegida «a mano»: si no, al recompilar la detección vuelve a imponer la suya.
        case 'alineacion': c = { ...c, alineacion: a.valor as Alineacion, alineacionManual: true }; break;
        case 'tamano': c = { ...c, tamano: a.valor as number }; break;
        case 'dx': c = { ...c, x: Math.round((c.x + (a.valor as number)) * 100) / 100 }; break;
        case 'dy': c = { ...c, y: Math.round((c.y + (a.valor as number)) * 100) / 100 }; break;
      }
    }
    return c;
  });
}

// ============================================================
// VERIFICAR: LA MEDIDA DECIDE
// ============================================================

/** Lo que tiene que subir la nota para dar por bueno un ajuste (puntos sobre 100). */
export const MARGEN_DE_MEJORA = 0.05;
/** Lo más que se imprime y se mide en una verificación: cada vez son segundos. */
export const MAXIMO_MEDIDAS = 8;

export interface ResultadoAjuste {
  ajuste: Ajuste;
  aceptado: boolean;
  /** Cuánto subió (o bajó) la nota al probarlo. */
  mejora: number;
}

export interface Verificacion {
  campos: CampoDetectado[];
  puntuacionInicial: number;
  puntuacionFinal: number;
  resultados: ResultadoAjuste[];
  /** Cuántas veces se imprimió y midió. */
  medidas: number;
}

export async function verificarAjustes(args: {
  campos: CampoDetectado[];
  ajustes: Ajuste[];
  /** Imprime la plantilla con estos campos y devuelve su nota (0–100). */
  medir: (campos: CampoDetectado[]) => Promise<number>;
  /** La nota de partida, si ya se tiene (ahorra una medida). */
  puntuacionInicial?: number;
}): Promise<Verificacion> {
  const { campos, ajustes, medir } = args;
  let medidas = 0;
  const medirContado = async (c: CampoDetectado[]) => { medidas++; return medir(c); };

  const inicial = args.puntuacionInicial ?? await medirContado(campos);
  if (ajustes.length === 0) {
    return { campos, puntuacionInicial: inicial, puntuacionFinal: inicial, resultados: [], medidas };
  }

  // 1. Todos juntos: si el modelo ha acertado, es un solo paso.
  const todos = aplicarAjustes(campos, ajustes);
  const conTodos = await medirContado(todos);
  if (conTodos >= inicial + MARGEN_DE_MEJORA) {
    const mejora = (conTodos - inicial) / ajustes.length;
    return {
      campos: todos, puntuacionInicial: inicial, puntuacionFinal: conTodos, medidas,
      resultados: ajustes.map(ajuste => ({ ajuste, aceptado: true, mejora })),
    };
  }

  // 2. Uno a uno: se quedan los que suben la nota, y cada uno se prueba sobre lo ya aceptado.
  let actual = campos;
  let nota = inicial;
  const resultados: ResultadoAjuste[] = [];
  for (const ajuste of ajustes) {
    if (medidas >= MAXIMO_MEDIDAS) { resultados.push({ ajuste, aceptado: false, mejora: 0 }); continue; }
    const candidato = aplicarAjustes(actual, [ajuste]);
    const nueva = await medirContado(candidato);
    const mejora = Math.round((nueva - nota) * 100) / 100;
    if (nueva >= nota + MARGEN_DE_MEJORA) {
      actual = candidato;
      nota = nueva;
      resultados.push({ ajuste, aceptado: true, mejora });
    } else {
      resultados.push({ ajuste, aceptado: false, mejora });
    }
  }
  return { campos: actual, puntuacionInicial: inicial, puntuacionFinal: nota, resultados, medidas };
}

/** Un resumen de la nota, para el aviso: «Fidelidad 94,1 → 96,3». */
export function resumenDeFidelidad(f: Pick<Fidelidad, 'puntuacion'>): string {
  return `${f.puntuacion.toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
}
