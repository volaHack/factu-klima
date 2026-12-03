import { describe, expect, it } from 'vitest';
import type { ZonaFidelidad } from './fidelidad';
import {
  aplicarAjustes, candidatosDeAjuste, DESPLAZAMIENTO_MAXIMO_MM, instruccionesAjuste, interpretarAjustes, MARGEN_DE_MEJORA,
  MAXIMO_AJUSTES, MAXIMO_CANDIDATOS_AJUSTE, MAXIMO_MEDIDAS, verificarAjustes, type Ajuste, type CandidatoAjuste,
} from './iaAjuste';
import type { CampoDetectado } from './tipos';

/**
 * EL MODELO PROPONE, LA MEDIDA DECIDE
 *
 * Lo esencial: un modelo que se equivoca en todo NO PUEDE empeorar la
 * plantilla, porque cada ajuste se queda sólo si la nota medida sube.
 */

let n = 0;
function campo(cambios: Partial<CampoDetectado> = {}): CampoDetectado {
  n++;
  return {
    id: `c${n}`, clave: 'cliente_direccion', tipo: 'texto', fijo: false, valorOriginal: 'C/ Mayor 4', etiquetaCercana: '',
    x: 100, y: 25, ancho: 80, alto: 13, tamano: 9, alineacion: 'left', color: '#000000',
    negrita: true, cursiva: false, serif: false, interlineado: 1.2, confianza: 0.9, motivo: '',
    ...cambios,
  };
}
const zona = (cambios: Partial<ZonaFidelidad> = {}): ZonaFidelidad => ({
  fila: 0, columna: 2, x: 105, y: 0, ancho: 52, alto: 49.5, tintaOriginal: 5000, faltan: 3000, sobran: 600, desacuerdo: 0.4, ...cambios,
});

describe('candidatosDeAjuste', () => {
  it('sólo los campos con dato que caen en una zona mala', () => {
    const dentro = campo({ y: 25 });
    const fuera = campo({ y: 200 });
    const fijo = campo({ fijo: true });
    const sinClave = campo({ clave: null });
    const imagen = campo({ tipo: 'imagen' });
    const c = candidatosDeAjuste([dentro, fuera, fijo, sinClave, imagen], [zona()]);
    expect(c.map(x => x.id)).toEqual([dentro.id]);
  });

  it('los numera de arriba abajo y limita cuántos', () => {
    const muchos = Array.from({ length: MAXIMO_CANDIDATOS_AJUSTE + 5 }, (_, i) => campo({ y: 1 + i * 0.1 }));
    const c = candidatosDeAjuste(muchos, [zona()]);
    expect(c).toHaveLength(MAXIMO_CANDIDATOS_AJUSTE);
    expect(c.map(x => x.numero)).toEqual(Array.from({ length: MAXIMO_CANDIDATOS_AJUSTE }, (_, i) => i + 1));
  });
});

describe('interpretarAjustes', () => {
  const c = (extra: Partial<CandidatoAjuste> = {}): CandidatoAjuste => ({
    id: 'a', numero: 1, clave: 'cliente_direccion', texto: 'C/ Mayor 4', negrita: true, cursiva: false,
    alineacion: 'left', tamano: 9, x: 100, y: 25, ancho: 80, alto: 13, ...extra,
  });
  const json = (ajustes: unknown[]) => JSON.stringify({ ajustes });

  it('acepta un ajuste válido de cada tipo', () => {
    const r = interpretarAjustes(json([
      { campo: 1, propiedad: 'negrita', valor: 'false', motivo: 'en el original es normal' },
      { campo: 1, propiedad: 'alineacion', valor: 'right' },
      { campo: 1, propiedad: 'tamano', valor: '10' },
      { campo: 1, propiedad: 'dx', valor: '-0.5' },
      { campo: 1, propiedad: 'dy', valor: '1,2' },
      { campo: 1, propiedad: 'cursiva', valor: 'true' },
    ]), [c()]);
    expect(r.map(a => [a.propiedad, a.valor])).toEqual([
      ['negrita', false], ['alineacion', 'right'], ['tamano', 10], ['dx', -0.5], ['dy', 1.2], ['cursiva', true],
    ]);
  });

  it('descarta una propiedad que no existe o un campo que no existe', () => {
    const r = interpretarAjustes(json([
      { campo: 1, propiedad: 'clave', valor: 'empresa_nif' },
      { campo: 1, propiedad: 'color', valor: 'red' },
      { campo: 99, propiedad: 'negrita', valor: 'false' },
      { campo: 'uno', propiedad: 'negrita', valor: 'false' },
    ]), [c()]);
    expect(r).toEqual([]);
  });

  it('un ajuste que no cambia nada no es un ajuste', () => {
    const r = interpretarAjustes(json([
      { campo: 1, propiedad: 'negrita', valor: 'true' },      // ya es negrita
      { campo: 1, propiedad: 'alineacion', valor: 'left' },   // ya es izquierda
      { campo: 1, propiedad: 'tamano', valor: '9' },          // ya mide 9
      { campo: 1, propiedad: 'dx', valor: '0' },
    ]), [c()]);
    expect(r).toEqual([]);
  });

  it('acota los rangos: no mueve un texto medio folio ni lo hace enorme', () => {
    const r = interpretarAjustes(json([
      { campo: 1, propiedad: 'dx', valor: String(DESPLAZAMIENTO_MAXIMO_MM + 0.1) },
      { campo: 1, propiedad: 'dy', valor: '-50' },
      { campo: 1, propiedad: 'tamano', valor: '14' },    // +5 pt: demasiado
      { campo: 1, propiedad: 'tamano', valor: '3' },     // ilegible
      { campo: 1, propiedad: 'dx', valor: String(DESPLAZAMIENTO_MAXIMO_MM) },   // en el límite: vale
    ]), [c()]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ propiedad: 'dx', valor: DESPLAZAMIENTO_MAXIMO_MM });
  });

  it('valores que no son lo que dicen', () => {
    const r = interpretarAjustes(json([
      { campo: 1, propiedad: 'negrita', valor: 'quizá' },
      { campo: 1, propiedad: 'alineacion', valor: 'justify' },
      { campo: 1, propiedad: 'tamano', valor: 'grande' },
      { campo: 1, propiedad: 'dx', valor: 'NaN' },
      { campo: 1, propiedad: 'dy', valor: null },
    ]), [c()]);
    expect(r).toEqual([]);
  });

  it('uno por campo y propiedad, y como mucho el máximo', () => {
    const repetido = interpretarAjustes(json([
      { campo: 1, propiedad: 'dx', valor: '1' },
      { campo: 1, propiedad: 'dx', valor: '2' },
    ]), [c()]);
    expect(repetido).toHaveLength(1);
    const muchos = interpretarAjustes(json(Array.from({ length: 30 }, (_, i) => ({ campo: i + 1, propiedad: 'dx', valor: '1' }))),
      Array.from({ length: 30 }, (_, i) => c({ id: `c${i}`, numero: i + 1 })));
    expect(muchos).toHaveLength(MAXIMO_AJUSTES);
  });

  it('una respuesta que no es JSON, o con otra forma, es una lista vacía', () => {
    for (const t of ['no sé', '', '{"otra":1}', 'null', '[1,2]']) expect(interpretarAjustes(t, [c()])).toEqual([]);
  });

  it('acepta también una lista suelta', () => {
    expect(interpretarAjustes(JSON.stringify([{ campo: 1, propiedad: 'negrita', valor: 'false' }]), [c()])).toHaveLength(1);
  });

  it('acepta booleanos y números reales, no sólo cadenas', () => {
    const r = interpretarAjustes(json([{ campo: 1, propiedad: 'negrita', valor: false }, { campo: 1, propiedad: 'dx', valor: 1.5 }]), [c()]);
    expect(r.map(a => a.valor)).toEqual([false, 1.5]);
  });
});

describe('aplicarAjustes', () => {
  const aj = (a: Partial<Ajuste> & { id: string; propiedad: Ajuste['propiedad']; valor: Ajuste['valor'] }): Ajuste => ({ numero: 1, motivo: '', ...a });

  it('cambia sólo lo pedido y no toca los originales', () => {
    const original = campo({ x: 100, y: 25, negrita: true });
    const [r] = aplicarAjustes([original], [aj({ id: original.id, propiedad: 'negrita', valor: false }), aj({ id: original.id, propiedad: 'dx', valor: 1.5 }), aj({ id: original.id, propiedad: 'dy', valor: -0.5 })]);
    expect(r).toMatchObject({ negrita: false, x: 101.5, y: 24.5, tamano: 9 });
    expect(original).toMatchObject({ negrita: true, x: 100, y: 25 });
  });

  it('la alineación queda como «elegida a mano» para que la detección no la deshaga', () => {
    const c = campo();
    const [r] = aplicarAjustes([c], [aj({ id: c.id, propiedad: 'alineacion', valor: 'right' })]);
    expect(r).toMatchObject({ alineacion: 'right', alineacionManual: true });
  });

  it('un campo sin ajustes se devuelve tal cual', () => {
    const c = campo();
    expect(aplicarAjustes([c], [])[0]).toBe(c);
  });
});

describe('verificarAjustes: la medida decide', () => {
  const ajuste = (id: string, propiedad: Ajuste['propiedad'], valor: Ajuste['valor']): Ajuste => ({ id, numero: 1, propiedad, valor, motivo: '' });

  /** Una «impresora» de mentira: cada campo tiene su valor ideal y la nota baja con la distancia. */
  const medidorIdeal = (ideal: Record<string, Partial<CampoDetectado>>) => {
    let llamadas = 0;
    const medir = async (campos: CampoDetectado[]) => {
      llamadas++;
      let nota = 90;
      for (const c of campos) {
        const i = ideal[c.id];
        if (!i) continue;
        if (i.negrita !== undefined && c.negrita !== i.negrita) nota -= 3;
        if (i.alineacion !== undefined && c.alineacion !== i.alineacion) nota -= 2;
        if (i.x !== undefined) nota -= Math.min(3, Math.abs(c.x - i.x));
      }
      return nota;
    };
    return { medir, llamadas: () => llamadas };
  };

  it('si el modelo acierta en todo, se aceptan todos con una sola medida extra', async () => {
    const a = campo({ negrita: true, alineacion: 'left' });
    const { medir, llamadas } = medidorIdeal({ [a.id]: { negrita: false, alineacion: 'right' } });
    const v = await verificarAjustes({ campos: [a], ajustes: [ajuste(a.id, 'negrita', false), ajuste(a.id, 'alineacion', 'right')], medir });
    expect(v.puntuacionInicial).toBe(85);
    expect(v.puntuacionFinal).toBe(90);
    expect(v.resultados.every(r => r.aceptado)).toBe(true);
    expect(v.campos[0]).toMatchObject({ negrita: false, alineacion: 'right' });
    expect(llamadas()).toBe(2); // la inicial y la de «todos juntos»
  });

  it('UN MODELO QUE SE EQUIVOCA EN TODO NO PUEDE EMPEORAR LA PLANTILLA', async () => {
    const a = campo({ negrita: true, alineacion: 'left', x: 100 });
    // El ideal es el que ya hay: cualquier ajuste empeora.
    const { medir } = medidorIdeal({ [a.id]: { negrita: true, alineacion: 'left', x: 100 } });
    const v = await verificarAjustes({
      campos: [a],
      ajustes: [ajuste(a.id, 'negrita', false), ajuste(a.id, 'alineacion', 'right'), ajuste(a.id, 'dx', 2)],
      medir,
    });
    expect(v.resultados.every(r => !r.aceptado)).toBe(true);
    expect(v.puntuacionFinal).toBe(v.puntuacionInicial);
    expect(v.campos[0]).toEqual(a);
    expect(v.resultados.every(r => r.mejora <= 0)).toBe(true);
  });

  it('si acierta en unos y falla en otros, se queda sólo con los buenos', async () => {
    const a = campo({ negrita: true, alineacion: 'left', x: 100 });
    const { medir } = medidorIdeal({ [a.id]: { negrita: false, alineacion: 'left', x: 100 } });
    const v = await verificarAjustes({
      campos: [a],
      ajustes: [ajuste(a.id, 'negrita', false), ajuste(a.id, 'alineacion', 'right'), ajuste(a.id, 'dx', 2)],
      medir,
    });
    expect(v.resultados.map(r => [r.ajuste.propiedad, r.aceptado])).toEqual([['negrita', true], ['alineacion', false], ['dx', false]]);
    expect(v.campos[0]).toMatchObject({ negrita: false, alineacion: 'left', x: 100 });
    expect(v.puntuacionFinal).toBeGreaterThan(v.puntuacionInicial);
  });

  it('cada ajuste se prueba sobre lo ya aceptado, no sobre lo de partida', async () => {
    const a = campo({ x: 100 });
    // Mover 2 mm ayuda, y mover otros 2 más (4 en total) ya pasa de largo.
    const medir = async (campos: CampoDetectado[]) => 90 - Math.abs(campos[0].x - 102);
    const v = await verificarAjustes({ campos: [a], ajustes: [ajuste(a.id, 'dx', 2), ajuste(a.id, 'dx', 2)], medir });
    // «Todos juntos» lleva a 104 (peor que 102): se cae al uno a uno.
    expect(v.campos[0].x).toBe(102);
  });

  it('una mejora por debajo del margen no cuenta (ruido de medida)', async () => {
    const a = campo();
    const v = await verificarAjustes({
      campos: [a], ajustes: [ajuste(a.id, 'negrita', false)],
      medir: async cs => (cs[0].negrita ? 90 : 90 + MARGEN_DE_MEJORA / 2),
    });
    expect(v.resultados[0].aceptado).toBe(false);
    expect(v.campos[0].negrita).toBe(true);
  });

  it('sin ajustes no imprime más que lo necesario', async () => {
    const a = campo();
    let llamadas = 0;
    const v = await verificarAjustes({ campos: [a], ajustes: [], medir: async () => { llamadas++; return 90; } });
    expect(v.resultados).toEqual([]);
    expect(llamadas).toBe(1);
    // Con la nota de partida conocida, ni una.
    llamadas = 0;
    await verificarAjustes({ campos: [a], ajustes: [], medir: async () => { llamadas++; return 90; }, puntuacionInicial: 90 });
    expect(llamadas).toBe(0);
  });

  it('no imprime sin fin: hay un máximo de medidas', async () => {
    const a = campo({ x: 100 });
    let llamadas = 0;
    const ajustes = Array.from({ length: MAXIMO_AJUSTES }, (_, i) => ajuste(a.id, 'dx', 0.1 + i * 0.1));
    const v = await verificarAjustes({ campos: [a], ajustes, medir: async () => { llamadas++; return 80; } });
    expect(llamadas).toBeLessThanOrEqual(MAXIMO_MEDIDAS);
    expect(v.medidas).toBeLessThanOrEqual(MAXIMO_MEDIDAS);
    expect(v.resultados).toHaveLength(ajustes.length);
  });

  it('con la nota de partida ya conocida, se ahorra esa medida', async () => {
    const a = campo({ negrita: true });
    let llamadas = 0;
    await verificarAjustes({
      campos: [a], ajustes: [ajuste(a.id, 'negrita', false)], puntuacionInicial: 85,
      medir: async cs => { llamadas++; return cs[0].negrita ? 85 : 90; },
    });
    expect(llamadas).toBe(1);
  });
});

describe('instruccionesAjuste', () => {
  const candidato: CandidatoAjuste = {
    id: 'a', numero: 1, clave: 'cliente_direccion', texto: 'C/ Mayor 4', negrita: true, cursiva: false,
    alineacion: 'left', tamano: 9, x: 100, y: 25, ancho: 80, alto: 13,
  };

  it('lleva la nota, las zonas malas y los campos con su estado actual', () => {
    const t = instruccionesAjuste([candidato], [zona()], 94.1);
    expect(t).toContain('94.1 %');
    expect(t).toContain('faltan 3000');
    expect(t).toContain('1. [cliente_direccion] «C/ Mayor 4» · negrita');
  });

  it('dice qué se puede tocar y con qué límites, y que cada ajuste se medirá', () => {
    const t = instruccionesAjuste([candidato], [zona()], 90);
    for (const p of ['negrita', 'alineacion', 'tamano', 'dx', 'dy']) expect(t).toContain(p);
    expect(t).toContain(`±${DESPLAZAMIENTO_MAXIMO_MM}`);
    expect(t).toMatch(/comprobar midiendo/);
  });
});
