import { describe, expect, it } from 'vitest';
import { isPublicRoute } from './publicRoutes';

describe('isPublicRoute', () => {
  it('las páginas públicas de siempre', () => {
    for (const r of ['/', '/precios', '/instalar', '/login', '/legal/privacidad', '/aprobar/abc']) {
      expect(isPublicRoute(r), r).toBe(true);
    }
  });

  it('el formulario de información es público', () => {
    expect(isPublicRoute('/info')).toBe(true);
    expect(isPublicRoute('/info/gracias')).toBe(true);
  });

  it('pero /informes sigue siendo de la aplicación', () => {
    expect(isPublicRoute('/informes')).toBe(false);
    expect(isPublicRoute('/informes/trimestre')).toBe(false);
    expect(isPublicRoute('/dashboard')).toBe(false);
  });
});
