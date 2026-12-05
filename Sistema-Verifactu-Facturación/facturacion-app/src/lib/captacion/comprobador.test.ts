import { describe, expect, it } from 'vitest';
import { PREGUNTAS, preguntasPara, siguientePregunta, veredicto, type Respuestas } from './comprobador';
import { FECHA_VERIFACTU_TEXTO } from '../ventas/solicitudes';

describe('el orden de las preguntas', () => {
  it('empieza por cómo factura y no pregunta más si no usa un programa', () => {
    expect(siguientePregunta({})).toBe('como');
    expect(preguntasPara({ como: 'excel' })).toEqual(['como']);
    expect(preguntasPara({ como: 'mano' })).toEqual(['como']);
  });

  it('con un programa pregunta por alterar facturas, la declaración y el QR', () => {
    expect(siguientePregunta({ como: 'programa' })).toBe('borrar');
    expect(siguientePregunta({ como: 'programa', borrar: 'no' })).toBe('declaracion');
    expect(siguientePregunta({ como: 'programa', borrar: 'no', declaracion: 'si' })).toBe('qr');
  });

  it('si deja alterar facturas, para ahí', () => {
    expect(siguientePregunta({ como: 'programa', borrar: 'si' })).toBeNull();
  });

  it('cada pregunta tiene texto, ayuda y opciones', () => {
    for (const p of Object.values(PREGUNTAS)) {
      expect(p.texto.length).toBeGreaterThan(10);
      expect(p.ayuda.length).toBeGreaterThan(10);
      expect(p.opciones.length).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('el veredicto', () => {
  it('no hay veredicto mientras falten respuestas', () => {
    expect(veredicto({})).toBeNull();
    expect(veredicto({ como: 'programa', borrar: 'no' })).toBeNull();
  });

  it('a mano: no le afecta', () => {
    expect(veredicto({ como: 'mano' })?.nivel).toBe('no-afecta');
  });

  it('Excel o Word: no cumple, con la fecha', () => {
    const v = veredicto({ como: 'excel' });
    expect(v?.nivel).toBe('no-cumple');
    expect(v?.texto).toContain(FECHA_VERIFACTU_TEXTO);
    expect(v?.multa).toBe(false);
  });

  it('un programa que deja alterar facturas: no cumple y aplica la multa', () => {
    const v = veredicto({ como: 'programa', borrar: 'si' });
    expect(v?.nivel).toBe('no-cumple');
    expect(v?.multa).toBe(true);
  });

  it('sin declaración responsable: riesgo, aunque lo demás esté bien', () => {
    const v = veredicto({ como: 'programa', borrar: 'no', declaracion: 'no', qr: 'si' });
    expect(v?.nivel).toBe('riesgo');
    expect(v?.multa).toBe(true);
  });

  it('con dudas: que pregunte al proveedor (y con las tres preguntas)', () => {
    const v = veredicto({ como: 'programa', borrar: 'nose', declaracion: 'si', qr: 'si' });
    expect(v?.nivel).toBe('preguntar');
    expect(v?.pasos).toHaveLength(3);
    expect(veredicto({ como: 'programa', borrar: 'no', declaracion: 'nose', qr: 'no' })?.nivel).toBe('preguntar');
  });

  it('sin alterar, con declaración: encaminado; y si falta el QR lo dice', () => {
    const r: Respuestas = { como: 'programa', borrar: 'no', declaracion: 'si' };
    expect(veredicto({ ...r, qr: 'si' })?.nivel).toBe('encaminado');
    const sinQr = veredicto({ ...r, qr: 'no' });
    expect(sinQr?.nivel).toBe('encaminado');
    expect(sinQr?.texto).toMatch(/QR/);
  });
});
