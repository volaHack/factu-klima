import { describe, expect, it } from 'vitest';
import { avisosDeGasto, preguntasPorPlan, type ClaveOpenRouter, type ResumenGasto } from './costeReal';

const RESUMEN: ResumenGasto = {
  hoy: { usd: 1, peticiones: 10 }, mes: { usd: 20, peticiones: 200 }, serieMes: [], porModeloMes: [],
  usuariosHoy: 1, usuariosMes: 3, topMes: [],
};
const CLAVE: ClaveOpenRouter = {
  etiqueta: '…a1b2', limite: 150, reinicio: 'monthly', restante: 130, usoDia: 1, usoSemana: 5, usoMes: 20, presupuestoQueManda: null,
};

describe('lo que la administración tiene que saber del gasto', () => {
  it('sin límite en la clave de OpenRouter, lo dice y propone cuál poner', () => {
    const avisos = avisosDeGasto({ clave: { ...CLAVE, limite: null, restante: null }, resumen: RESUMEN, modelos: [], globalMesUsd: 150, openRouter: true });
    expect(avisos[0]).toMatchObject({ tono: 'mal' });
    expect(avisos[0].texto).toMatch(/150\.00 \$.*mensual/);
  });

  it('un límite muy por encima del cortafuegos del programa también se avisa', () => {
    const avisos = avisosDeGasto({ clave: { ...CLAVE, limite: 1000, restante: 900 }, resumen: RESUMEN, modelos: [], globalMesUsd: 150, openRouter: true });
    expect(avisos.some(a => a.tono === 'aviso' && /por encima/.test(a.texto))).toBe(true);
  });

  it('si OpenRouter ha cobrado mucho más de lo apuntado, sospecha de otra app con la misma clave', () => {
    const avisos = avisosDeGasto({ clave: { ...CLAVE, usoMes: 60 }, resumen: RESUMEN, modelos: [], globalMesUsd: 150, openRouter: true });
    expect(avisos.some(a => /otro sitio/.test(a.texto))).toBe(true);
  });

  it('queda poco saldo en la clave: aviso rojo', () => {
    const avisos = avisosDeGasto({ clave: { ...CLAVE, restante: 5 }, resumen: RESUMEN, modelos: [], globalMesUsd: 150, openRouter: true });
    expect(avisos.some(a => a.tono === 'mal' && /Queda poco/.test(a.texto))).toBe(true);
  });

  it('un modelo usado para dos cosas no repite su aviso', () => {
    const m = { modelo: 'x', para: 'a', entrada: 2, salida: 8, topeEntrada: null, topeSalida: null, proveedores: 0, dentroDelTope: 0, fuente: 'desconocida' as const, preguntaTipica: 0.01 };
    const avisos = avisosDeGasto({ clave: CLAVE, resumen: RESUMEN, modelos: [m, { ...m, para: 'b' }], globalMesUsd: 150, openRouter: true });
    expect(avisos.filter(a => /precio de x/.test(a.texto))).toHaveLength(1);
  });

  it('cada plan da más preguntas que el anterior, y el día nunca pasa del tope por función', () => {
    const p = preguntasPorPlan(0.001);
    const orden = ['sin_plan', 'tpv', 'basico', 'pro', 'sin_limite'].map(n => p.find(x => x.nivel === n)!);
    for (let i = 1; i < orden.length; i++) expect(orden[i].preguntasMes!).toBeGreaterThan(orden[i - 1].preguntasMes!);
    for (const x of p) expect(x.preguntasDia).toBeLessThanOrEqual(200);
  });
});
