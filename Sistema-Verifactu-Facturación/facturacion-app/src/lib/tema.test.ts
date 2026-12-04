import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  CLAVE_MARCA,
  CLAVE_TEMA,
  GUION_ANTI_FOGONAZO,
  aplicarTema,
  marcaRecordada,
  temaEfectivo,
  temaGuardado,
  temaVisible,
} from './tema';

/** El navegador mínimo que usan `tema.ts` y su guion: almacenamiento, <html>, meta y sistema. */
function montarNavegador(opciones: { guardado?: Record<string, string>; sistemaOscuro?: boolean } = {}) {
  const datos = new Map(Object.entries(opciones.guardado ?? {}));
  const almacen = {
    getItem: (k: string) => datos.get(k) ?? null,
    setItem: (k: string, v: string) => { datos.set(k, v); },
    removeItem: (k: string) => { datos.delete(k); },
  };
  const raiz = { dataset: {} as Record<string, string> };
  const meta = { contenido: '', setAttribute(_: string, v: string) { this.contenido = v; } };
  const matchMedia = () => ({ matches: opciones.sistemaOscuro ?? false, addEventListener() {}, removeEventListener() {} });
  Object.assign(globalThis, {
    window: { localStorage: almacen, matchMedia, addEventListener() {}, removeEventListener() {} },
    localStorage: almacen,
    matchMedia,
    document: { documentElement: raiz, querySelector: () => meta },
  });
  return { raiz, meta, datos };
}

/** Lo que deja el guion anti-fogonazo en el <html>. */
function correrGuion() {
  new Function(GUION_ANTI_FOGONAZO)();
  return (globalThis as unknown as { document: { documentElement: { dataset: Record<string, string> } } })
    .document.documentElement.dataset;
}

describe('tema de marca', () => {
  beforeEach(() => { montarNavegador(); });

  it('un «marca» guardado sólo cuenta si la cuenta lo tiene', () => {
    montarNavegador({ guardado: { [CLAVE_TEMA]: 'marca' } });
    expect(marcaRecordada()).toBe(false);
    expect(temaGuardado()).toBe('auto');

    montarNavegador({ guardado: { [CLAVE_TEMA]: 'marca', [CLAVE_MARCA]: '1' } });
    expect(marcaRecordada()).toBe(true);
    expect(temaGuardado()).toBe('marca');
  });

  it('es un oscuro suavizado: se pinta con la paleta oscura, y se ve como «marca»', () => {
    expect(temaEfectivo('marca')).toBe('oscuro');
    expect(temaVisible('marca')).toBe('marca');
    expect(temaVisible('claro')).toBe('claro');
    expect(temaVisible('oscuro')).toBe('oscuro');
  });

  it('aplicarTema(marca) estampa dark + data-marca y colorea la barra del sistema', () => {
    const { raiz, meta } = montarNavegador({ guardado: { [CLAVE_MARCA]: '1' } });
    aplicarTema('marca');
    expect(raiz.dataset.theme).toBe('dark');
    expect(raiz.dataset.marca).toBe('activa');
    expect(meta.contenido).toBe('#302830');
  });

  it('en una cuenta sin tema de marca, pedirlo no hace nada: sigue al sistema', () => {
    const { raiz } = montarNavegador({ sistemaOscuro: false });
    aplicarTema('marca');
    expect(raiz.dataset.theme).toBe('light');
    expect(raiz.dataset.marca).toBeUndefined();
  });

  it('salir de «marca» quita data-marca', () => {
    const { raiz } = montarNavegador({ guardado: { [CLAVE_MARCA]: '1' } });
    aplicarTema('marca');
    aplicarTema('claro');
    expect(raiz.dataset.theme).toBe('light');
    expect(raiz.dataset.marca).toBeUndefined();
    aplicarTema('marca');
    aplicarTema('oscuro');
    expect(raiz.dataset.theme).toBe('dark');
    expect(raiz.dataset.marca).toBeUndefined();
  });
});

describe('guion anti-fogonazo', () => {
  it('marca recordada y elegida: nace ya en marca, sin fogonazo', () => {
    montarNavegador({ guardado: { [CLAVE_TEMA]: 'marca', [CLAVE_MARCA]: '1' }, sistemaOscuro: false });
    const d = correrGuion();
    expect(d.theme).toBe('dark');
    expect(d.marca).toBe('activa');
  });

  it('«marca» guardado pero la cuenta no la tiene: sigue al sistema, sin marca', () => {
    montarNavegador({ guardado: { [CLAVE_TEMA]: 'marca' }, sistemaOscuro: false });
    expect(correrGuion()).toEqual({ theme: 'light' });
    montarNavegador({ guardado: { [CLAVE_TEMA]: 'marca' }, sistemaOscuro: true });
    expect(correrGuion()).toEqual({ theme: 'dark' });
  });

  it('la cuenta tiene marca pero se ha elegido claro u oscuro: se respeta', () => {
    montarNavegador({ guardado: { [CLAVE_TEMA]: 'claro', [CLAVE_MARCA]: '1' }, sistemaOscuro: true });
    expect(correrGuion()).toEqual({ theme: 'light' });
    montarNavegador({ guardado: { [CLAVE_TEMA]: 'oscuro', [CLAVE_MARCA]: '1' }, sistemaOscuro: false });
    expect(correrGuion()).toEqual({ theme: 'dark' });
  });

  it('sin nada guardado, el del sistema (como antes)', () => {
    montarNavegador({ sistemaOscuro: true });
    expect(correrGuion()).toEqual({ theme: 'dark' });
    montarNavegador({ sistemaOscuro: false });
    expect(correrGuion()).toEqual({ theme: 'light' });
  });
});

describe('guion anti-fogonazo · marca del movimiento de las páginas públicas', () => {
  afterEach(() => {
    vi.useRealTimers();
    delete (globalThis as { location?: unknown }).location;
  });

  it('en la home marca data-estudio=on y, si nadie la recoge, la apaga sola', () => {
    vi.useFakeTimers();
    montarNavegador();
    Object.assign(globalThis, { location: { pathname: '/' } });
    const dataset = correrGuion();
    expect(dataset.estudio).toBe('on');
    vi.advanceTimersByTime(4000);
    expect(dataset.estudio).toBe('off');
  });

  it('si el movimiento ya arrancó (listo), el plazo no la toca', () => {
    vi.useFakeTimers();
    montarNavegador();
    Object.assign(globalThis, { location: { pathname: '/' } });
    const dataset = correrGuion();
    dataset.estudio = 'listo';
    vi.advanceTimersByTime(4000);
    expect(dataset.estudio).toBe('listo');
  });

  it('también en /precios e /instalar (con o sin barra final)', () => {
    for (const pathname of ['/precios', '/instalar', '/instalar/']) {
      montarNavegador();
      Object.assign(globalThis, { location: { pathname } });
      expect(correrGuion().estudio).toBe('on');
    }
  });

  it('en el resto de páginas, o pidiendo menos movimiento, no marca nada', () => {
    for (const pathname of ['/login', '/precios/otra', '/preciosx', '/panel']) {
      montarNavegador();
      Object.assign(globalThis, { location: { pathname } });
      expect(correrGuion().estudio).toBeUndefined();
    }

    // El mock responde lo mismo a cualquier media query: con «oscuro»
    // también dice que sí a prefers-reduced-motion.
    montarNavegador({ sistemaOscuro: true });
    Object.assign(globalThis, { location: { pathname: '/' } });
    expect(correrGuion()).toEqual({ theme: 'dark' });
  });

  it('sin `location` (o si algo falla) el tema se aplica igual', () => {
    montarNavegador({ sistemaOscuro: true });
    expect(correrGuion()).toEqual({ theme: 'dark' });
  });
});
