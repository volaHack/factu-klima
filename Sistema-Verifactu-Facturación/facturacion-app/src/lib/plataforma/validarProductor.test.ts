import { describe, expect, it } from 'vitest';
import {
  avisoNombreProductor, columnasDelProductor, normalizarWhatsapp, pendientesDeclaracion, erroresDelProductor, productorDesdeJson,
  type ProductorFormulario,
} from './validarProductor';

const base: ProductorFormulario = {
  nombre: 'GARCIA LOPEZ ALEXANDER', nif: '78837942Z', domicilio: '', email: '', soporte_email: '', whatsapp: '',
  sistema_nombre: 'FactuKlima', sistema_id: 'FK', sistema_version: '1.0', lugar: '', fecha: '',
};

describe('erroresDelProductor', () => {
  it('con un NIF bueno no hay nada que decir', () => {
    expect(erroresDelProductor(base)).toEqual({});
  });
  it('avisa de un NIF con la letra mal, del correo y del código', () => {
    const e = erroresDelProductor({ ...base, nif: '78837942A', email: 'no-es-correo', sistema_id: 'F' });
    expect(Object.keys(e).sort()).toEqual(['email', 'nif', 'sistema_id']);
  });
  it('vacío se puede guardar (se va rellenando poco a poco)', () => {
    expect(erroresDelProductor({ ...base, nombre: '', nif: '' })).toEqual({});
  });
});

describe('avisoNombreProductor', () => {
  it('con DNI y sólo el nombre de pila avisa: es el rechazo 1110', () => {
    expect(avisoNombreProductor({ nombre: 'Alexander', nif: '78837942Z' })).toMatch(/apellidos/);
  });
  it('con apellidos y nombre, nada', () => {
    expect(avisoNombreProductor({ nombre: 'GARCIA LOPEZ ALEXANDER', nif: '78837942Z' })).toBeNull();
  });
  it('una sociedad puede tener una sola palabra', () => {
    expect(avisoNombreProductor({ nombre: 'KLIMASOFT', nif: 'B12345674' })).toBeNull();
  });
});

describe('columnasDelProductor', () => {
  it('limpia el NIF y pone los valores por defecto del sistema', () => {
    const c = columnasDelProductor({ ...base, nif: ' 78837942-z ', sistema_nombre: '', sistema_id: '', sistema_version: '' });
    expect(c.productor_nif).toBe('78837942Z');
    expect(c.sistema_nombre).toBe('FactuKlima');
    expect(c.sistema_id).toBe('FK');
    expect(c.declaracion_fecha).toBeNull();
  });
  it('lo que llega por la API se lee como texto', () => {
    expect(productorDesdeJson({ nombre: 'X', nif: 5 })?.nif).toBe('');
    expect(productorDesdeJson(null)).toBeNull();
  });
});

describe('pendientesDeclaracion', () => {
  const firmada = { nombre: 'KLIMASOFT SL', nif: 'B12345674', domicilio: 'Calle Mayor 10, 35001 Las Palmas de Gran Canaria', lugar: 'Las Palmas de Gran Canaria', fecha: '2026-10-05' };
  it('con todo puesto, nada pendiente', () => {
    expect(pendientesDeclaracion(firmada)).toEqual([]);
  });
  it('una calle sin código postal ni municipio no es una dirección completa', () => {
    expect(pendientesDeclaracion({ ...firmada, domicilio: 'Calle la cuesta n10' })).toEqual([expect.stringMatching(/código postal/)]);
  });
  it('sin lugar no está firmada aunque tenga fecha', () => {
    expect(pendientesDeclaracion({ ...firmada, lugar: '' })).toEqual(['el lugar de firma']);
  });
});

describe('el WhatsApp de ventas', () => {
  it('deja el número como lo pide wa.me: cifras y prefijo', () => {
    expect(normalizarWhatsapp('600 000 000')).toBe('34600000000');
    expect(normalizarWhatsapp('+34 600-00-00-00')).toBe('34600000000');
    expect(normalizarWhatsapp('0034600000000')).toBe('34600000000');
    expect(normalizarWhatsapp('+351 912 345 678')).toBe('351912345678');
  });

  it('no acepta lo que no es un móvil', () => {
    expect(normalizarWhatsapp('928 00 00 00')).toBeNull();
    expect(normalizarWhatsapp('12345')).toBeNull();
    expect(normalizarWhatsapp('abc')).toBeNull();
  });

  it('vacío es «sin botón»; mal puesto, un error', () => {
    expect(erroresDelProductor(base).whatsapp).toBeUndefined();
    expect(columnasDelProductor(base).contacto_whatsapp).toBeNull();
    expect(erroresDelProductor({ ...base, whatsapp: '123' }).whatsapp).toMatch(/móvil/);
    expect(columnasDelProductor({ ...base, whatsapp: '600 000 000' }).contacto_whatsapp).toBe('34600000000');
    expect(productorDesdeJson({ whatsapp: '600000000' })?.whatsapp).toBe('600000000');
  });
});
