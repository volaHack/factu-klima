import { describe, expect, it } from 'vitest';
import { diasHasta, movilEspanol, normalizarTelefono, pasoQueToca, validarSolicitud } from './solicitudes';

const base = {
  nombre: 'Lucía Pérez',
  negocio: 'Taller Arrecife S.L.',
  correo: '  Lucia@Ejemplo.ES ',
  telefono: '+34 600 11 22 33',
  tipo: 'sociedad',
  facturaCon: 'excel',
  consiente: true,
  origen: 'tarjeta-lanzarote',
};

describe('validarSolicitud', () => {
  it('acepta una solicitud correcta y la deja limpia', () => {
    const v = validarSolicitud(base);
    expect(v).toEqual({
      ok: true,
      datos: {
        nombre: 'Lucía Pérez', negocio: 'Taller Arrecife S.L.', correo: 'lucia@ejemplo.es',
        telefono: '600 11 22 33', tipo: 'sociedad', facturaCon: 'excel', origen: 'tarjeta-lanzarote',
      },
    });
  });

  it('si el campo trampa viene relleno, es un programa', () => {
    expect(validarSolicitud({ ...base, web: 'http://spam' })).toEqual({ ok: 'robot' });
  });

  it('sin la casilla marcada no se manda nada', () => {
    const v = validarSolicitud({ ...base, consiente: false });
    expect(v.ok).toBe(false);
    expect(v.ok === false && v.campo).toBe('consiente');
    expect(validarSolicitud({ ...base, consiente: 'true' }).ok).toBe(false);
  });

  it('no deja meter enlaces ni HTML en nombre o negocio (no es un buzón para mandar lo que se quiera)', () => {
    for (const malo of ['Gana dinero www.timo.xyz', 'Pulsa https://x.ru', 'Mira bit.ly/abc', '<a href=x>hola</a>', 'yo@correo.com', '**urgente**']) {
      const v = validarSolicitud({ ...base, negocio: malo });
      expect(v.ok, malo).toBe(false);
    }
    expect(validarSolicitud({ ...base, nombre: 'Juan https://phish.example' }).ok).toBe(false);
  });

  it('quita caracteres invisibles y espacios de más', () => {
    const v = validarSolicitud({ ...base, nombre: ` Ana${String.fromCharCode(0x200b)}   María${String.fromCharCode(10)}` });
    expect(v.ok === true && v.datos.nombre).toBe('Ana María');
  });

  it('rechaza correos que no lo son', () => {
    for (const malo of ['', 'sin-arroba', 'a@b', 'a b@c.es', 'x@y.es,z@w.es']) {
      expect(validarSolicitud({ ...base, correo: malo }).ok, malo).toBe(false);
    }
  });

  it('el teléfono es opcional', () => {
    const v = validarSolicitud({ ...base, telefono: '' });
    expect(v.ok === true && v.datos.telefono).toBeNull();
  });

  it('tipo y forma de facturar tienen que ser de la lista', () => {
    expect(validarSolicitud({ ...base, tipo: 'cooperativa' }).ok).toBe(false);
    expect(validarSolicitud({ ...base, facturaCon: 'magia' }).ok).toBe(false);
  });

  it('el origen sólo admite letras, números y guiones', () => {
    const v = validarSolicitud({ ...base, origen: '<script>' });
    expect(v.ok === true && v.datos.origen).toBeNull();
  });
});

describe('teléfonos', () => {
  it('normaliza los españoles y deja los de fuera con prefijo', () => {
    expect(normalizarTelefono('0034 928 80 22 40')).toBe('928 80 22 40');
    expect(normalizarTelefono('600112233')).toBe('600 11 22 33');
    expect(normalizarTelefono('+44 7700 900123')).toBe('+447700900123');
    expect(normalizarTelefono('12')).toEqual({ error: expect.any(String) });
    expect(normalizarTelefono('llámame')).toEqual({ error: expect.any(String) });
  });

  it('sólo los móviles admiten WhatsApp', () => {
    expect(movilEspanol('600 11 22 33')).toBe('600112233');
    expect(movilEspanol('928 80 22 40')).toBeNull();
    expect(movilEspanol(null)).toBeNull();
  });
});

describe('pasoQueToca', () => {
  const envio = '2026-12-01T09:20:00Z';
  const dentro = (horas: number) => new Date(Date.parse(envio) + horas * 3_600_000);
  const s = { paso: 0, ultimo_envio_en: envio, baja_en: null, cuenta_en: null };

  it('el primer seguimiento, a los 2 días (con margen para la hora de la tarea)', () => {
    expect(pasoQueToca(s, dentro(24))).toBeNull();
    expect(pasoQueToca(s, dentro(43))).toBe(1);
  });

  it('el último, 4 días después del primero', () => {
    const s1 = { ...s, paso: 1 };
    expect(pasoQueToca(s1, dentro(48))).toBeNull();
    expect(pasoQueToca(s1, dentro(91))).toBe(2);
  });

  it('nunca más de tres correos', () => {
    expect(pasoQueToca({ ...s, paso: 2 }, dentro(24 * 30))).toBeNull();
  });

  it('nada si se dio de baja, si ya tiene cuenta o si el primero no salió', () => {
    expect(pasoQueToca({ ...s, baja_en: envio }, dentro(100))).toBeNull();
    expect(pasoQueToca({ ...s, cuenta_en: envio }, dentro(100))).toBeNull();
    expect(pasoQueToca({ ...s, ultimo_envio_en: null }, dentro(100))).toBeNull();
  });
});

describe('diasHasta', () => {
  it('cuenta en la hora de Canarias', () => {
    expect(diasHasta('2027-01-01', new Date('2026-12-01T10:00:00Z'))).toBe(31);
    // A las 23:30 del 31 en las islas aún queda un día.
    expect(diasHasta('2027-01-01', new Date('2026-12-31T23:30:00Z'))).toBe(1);
    expect(diasHasta('2027-01-01', new Date('2027-01-02T08:00:00Z'))).toBe(-1);
  });
});
