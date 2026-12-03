import { describe, it, expect, beforeEach } from 'vitest';
import { CLAVE_MARCA, CLAVE_TEMA } from './tema';
import { SIN_MARCA, declararMarca, leerMarca, marcaDeAjustes, reiniciarMarcaParaPruebas, suscribirseALaMarca } from './marca';

/** Un navegador mínimo, con el aviso de «ajustes guardados» que la marca escucha. */
function montarNavegador(guardado: Record<string, string> = {}) {
  const datos = new Map(Object.entries(guardado));
  const almacen = {
    getItem: (k: string) => datos.get(k) ?? null,
    setItem: (k: string, v: string) => { datos.set(k, v); },
    removeItem: (k: string) => { datos.delete(k); },
  };
  const raiz = { dataset: {} as Record<string, string> };
  const escuchas = new Map<string, Set<(e: Event) => void>>();
  const matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  Object.assign(globalThis, {
    window: {
      localStorage: almacen,
      matchMedia,
      addEventListener: (t: string, f: (e: Event) => void) => { (escuchas.get(t) ?? escuchas.set(t, new Set()).get(t)!).add(f); },
      removeEventListener: (t: string, f: (e: Event) => void) => { escuchas.get(t)?.delete(f); },
    },
    localStorage: almacen,
    matchMedia,
    document: { documentElement: raiz, querySelector: () => null },
  });
  const avisar = (t: string, detail: unknown) => escuchas.get(t)?.forEach(f => f({ detail } as unknown as Event));
  return { datos, raiz, escuchas, avisar };
}

describe('marcaDeAjustes', () => {
  it('sin el campo, o apagado, no hay tema de marca (y todas esas cuentas son el mismo valor)', () => {
    expect(marcaDeAjustes(null)).toBe(SIN_MARCA);
    expect(marcaDeAjustes({ logoUrl: 'data:x', tradeName: 'A' })).toBe(SIN_MARCA);
    expect(marcaDeAjustes({ temaMarca: false, logoUrl: 'data:x', tradeName: 'A' })).toBe(SIN_MARCA);
  });

  it('encendido, lleva el logotipo y el nombre comercial (o, si no hay, el de la empresa)', () => {
    expect(marcaDeAjustes({ temaMarca: true, logoUrl: 'data:x', tradeName: ' Casa Pepe ', businessName: 'Pepe, S.L.' }))
      .toEqual({ disponible: true, logoUrl: 'data:x', nombre: 'Casa Pepe' });
    expect(marcaDeAjustes({ temaMarca: true, logoUrl: '', tradeName: '', businessName: 'Pepe, S.L.' }))
      .toEqual({ disponible: true, logoUrl: '', nombre: 'Pepe, S.L.' });
  });
});

describe('declararMarca', () => {
  beforeEach(() => { reiniciarMarcaParaPruebas(); });

  it('al arrancar sólo se sabe lo que se recordó la última vez', () => {
    montarNavegador();
    expect(leerMarca()).toBe(SIN_MARCA);
    reiniciarMarcaParaPruebas();
    montarNavegador({ [CLAVE_MARCA]: '1' });
    expect(leerMarca()).toEqual({ disponible: true, logoUrl: '', nombre: '' });
  });

  it('al llegar los ajustes de una cuenta con marca, se recuerda y se avisa', () => {
    const { datos } = montarNavegador();
    let avisos = 0;
    suscribirseALaMarca(() => { avisos++; });
    declararMarca({ disponible: true, logoUrl: 'data:x', nombre: 'Casa Pepe' });
    expect(datos.get(CLAVE_MARCA)).toBe('1');
    expect(leerMarca().nombre).toBe('Casa Pepe');
    expect(avisos).toBe(1);
  });

  it('repetir lo mismo no avisa otra vez', () => {
    montarNavegador();
    let avisos = 0;
    suscribirseALaMarca(() => { avisos++; });
    const m = { disponible: true, logoUrl: 'data:x', nombre: 'Casa Pepe' };
    declararMarca(m);
    declararMarca({ ...m });
    expect(avisos).toBe(1);
  });

  it('si la cuenta pierde la marca, se olvida y la pantalla deja de verse en marca', () => {
    const { datos, raiz } = montarNavegador({ [CLAVE_MARCA]: '1', [CLAVE_TEMA]: 'marca' });
    raiz.dataset.theme = 'dark';
    raiz.dataset.marca = 'activa';
    declararMarca(SIN_MARCA);
    expect(datos.has(CLAVE_MARCA)).toBe(false);
    expect(raiz.dataset.marca).toBeUndefined();
    expect(raiz.dataset.theme).toBe('light');
  });

  it('si se llega a una cuenta con marca teniendo «marca» elegido de antes, se pinta en cuanto se sabe', () => {
    // Otra cuenta eligió marca en este navegador; la actual la tiene, pero el
    // guion de arranque aún no lo sabía.
    const { raiz } = montarNavegador({ [CLAVE_TEMA]: 'marca' });
    raiz.dataset.theme = 'light';
    declararMarca({ disponible: true, logoUrl: '', nombre: 'Casa Pepe' });
    expect(raiz.dataset.theme).toBe('dark');
    expect(raiz.dataset.marca).toBe('activa');
  });

  it('escucha los ajustes guardados mientras alguien mira, y deja de hacerlo al irse', () => {
    const { escuchas, avisar } = montarNavegador();
    const baja = suscribirseALaMarca(() => {});
    expect(escuchas.get('klima-settings-updated')?.size).toBe(1);
    avisar('klima-settings-updated', { temaMarca: true, logoUrl: 'data:nuevo', tradeName: 'Otra' });
    expect(leerMarca()).toEqual({ disponible: true, logoUrl: 'data:nuevo', nombre: 'Otra' });
    baja();
    expect(escuchas.get('klima-settings-updated')?.size).toBe(0);
  });
});
