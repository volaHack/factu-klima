import { describe, expect, it } from 'vitest';
import {
  avisoAprobacion, avisoDelDia, avisoFacturaRecibida, avisoPago, avisoVerifactu, cargaDe, corto, endpointValido,
  nombreDeAparato, rutaSegura,
} from './avisos';

describe('avisos push: textos', () => {
  it('recorta sin partir palabras y sin dejar comas colgando', () => {
    expect(corto('hola', 10)).toBe('hola');
    const r = corto('Instalaciones Martínez y Asociados, sociedad limitada profesional', 40);
    expect(r.length).toBeLessThanOrEqual(40);
    expect(r.endsWith('…')).toBe(true);
    expect(r).not.toMatch(/[,\s]…$/);
  });

  it('el pago lleva importe en el título y abre la factura', () => {
    const a = avisoPago({ numero: 'FAC-0042', cliente: 'Bar Pepe', total: 1234.5, facturaId: '0b9f5a0e-1c1d-4f53-8d3a-6a8a2c1f0b11' });
    expect(a.titulo).toBe('Te han pagado 1234,50 €'.replace('1234', (1234).toLocaleString('es-ES')));
    expect(a.cuerpo).toContain('FAC-0042 · Bar Pepe');
    expect(a.url).toBe('/facturas/0b9f5a0e-1c1d-4f53-8d3a-6a8a2c1f0b11');
    expect(a.urgente).toBe(true);
    expect(a.etiqueta).toBe('pago-FAC-0042');
  });

  it('aprobación y rechazo dicen quién y qué', () => {
    const si = avisoAprobacion({ documento: 'PED-7', cliente: 'Hostal Sol', aprobado: true, documentoId: 'abc' });
    expect(si.titulo).toBe('Hostal Sol ha aprobado PED-7');
    expect(si.url).toBe('/documentos/abc');
    const no = avisoAprobacion({ documento: 'PED-7', aprobado: false, comentario: 'Falta el transporte' });
    expect(no.titulo).toBe('Tu cliente ha rechazado PED-7');
    expect(no.cuerpo).toBe('«Falta el transporte»');
  });

  it('el buzón y Hacienda', () => {
    expect(avisoFacturaRecibida({ documentos: 3, remitente: 'Makro' }).titulo).toBe('Te han llegado 3 facturas');
    expect(avisoFacturaRecibida({ documentos: 1 }).url).toBe('/gastos/buzon');
    expect(avisoVerifactu({ rechazados: 1 }).titulo).toBe('Hacienda ha rechazado un registro');
    expect(avisoVerifactu({ rechazados: 4 }).titulo).toBe('Hacienda ha rechazado 4 registros');
  });

  it('el aviso del día resume el primero y cuenta los demás', () => {
    expect(avisoDelDia([])).toBeNull();
    expect(avisoDelDia(['  ', ''])).toBeNull();
    const a = avisoDelDia(['3 facturas vencidas', 'Modelo 303 en 5 días', 'Renueva el permiso del banco']);
    expect(a?.titulo).toBe('Tienes 3 avisos para hoy');
    expect(a?.cuerpo).toBe('3 facturas vencidas · y 2 más');
  });
});

describe('avisos push: seguridad', () => {
  it('sólo rutas de la propia app', () => {
    expect(rutaSegura('/facturas/1')).toBe('/facturas/1');
    expect(rutaSegura('//evil.com/x')).toBe('/dashboard');
    expect(rutaSegura('https://evil.com')).toBe('/dashboard');
    expect(rutaSegura('javascript:alert(1)')).toBe('/dashboard');
    expect(rutaSegura(null)).toBe('/dashboard');
  });

  it('sólo direcciones de los servicios de push de los navegadores', () => {
    expect(endpointValido('https://fcm.googleapis.com/fcm/send/abc:def')).toBe(true);
    expect(endpointValido('https://updates.push.services.mozilla.com/wpush/v2/gAAA')).toBe(true);
    expect(endpointValido('https://web.push.apple.com/QGx')).toBe(true);
    expect(endpointValido('https://wns2-par02p.notify.windows.com/w/?token=x')).toBe(true);
    // Lo demás no: ni otra web, ni la red interna, ni trucos con el nombre.
    expect(endpointValido('https://evil.com/fcm.googleapis.com')).toBe(false);
    expect(endpointValido('https://fcm.googleapis.com.evil.com/x')).toBe(false);
    expect(endpointValido('https://evilfcm.googleapis.com.attacker.net/x')).toBe(false);
    expect(endpointValido('http://fcm.googleapis.com/fcm/send/x')).toBe(false);
    expect(endpointValido('https://fcm.googleapis.com:8443/x')).toBe(false);
    expect(endpointValido('https://user:pw@fcm.googleapis.com/x')).toBe(false);
    expect(endpointValido('https://127.0.0.1/x')).toBe(false);
    expect(endpointValido('https://localhost/x')).toBe(false);
    expect(endpointValido(42)).toBe(false);
    expect(endpointValido(`https://fcm.googleapis.com/${'a'.repeat(1000)}`)).toBe(false);
  });

  it('la carga para el aparato es pequeña y con la ruta saneada', () => {
    const c = JSON.parse(cargaDe({ titulo: 't', cuerpo: 'b', url: '//fuera', etiqueta: 'g' }));
    expect(c).toEqual({ t: 't', b: 'b', u: '/dashboard', g: 'g' });
  });

  it('nombra el aparato por su navegador', () => {
    expect(nombreDeAparato('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36')).toBe('Android · Chrome');
    expect(nombreDeAparato('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1')).toBe('iPhone · Safari');
    expect(nombreDeAparato('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36 Edg/131.0')).toBe('Windows · Edge');
    expect(nombreDeAparato(null)).toBe('Aparato');
  });
});
