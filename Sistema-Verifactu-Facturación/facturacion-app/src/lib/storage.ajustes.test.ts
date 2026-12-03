import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Mock } from 'vitest';

// Caché local de ajustes, en memoria.
const cache: Record<string, unknown> = {};
vi.mock('@/lib/offlineDb', () => ({
  getAll: vi.fn(async () => []),
  getById: vi.fn(async (_s: string, k: string) => cache[k] ?? null),
  put: vi.fn(async (_s: string, v: { key: string }) => { cache[v.key] = v; }),
  putMany: vi.fn(async () => {}),
  remove: vi.fn(async () => {}),
  clearStore: vi.fn(async () => {}),
  enqueueSyncAction: vi.fn(async () => {}),
  isOfflineDbAvailable: vi.fn(async () => true),
  getMeta: vi.fn(async () => null),
  setMeta: vi.fn(async () => {}),
}));
vi.mock('@/lib/supabase/client', () => ({ createClient: vi.fn() }));

import { createClient } from '@/lib/supabase/client';
import { saveCompanySettings, getCompanySettings, deleteCategories, mapSettingsFromDb } from './storage';
import { escribirQuitandoColumnasQueFaltan } from './columnasQueFaltan';
import { DEFAULT_COMPANY_SETTINGS } from './constants';
import type { CompanySettings } from './types';

/** Supabase falso que guarda lo que se le escribe en company_settings. */
function supabaseFalso(fila: Record<string, unknown>, columnasQueNoExisten: string[] = []) {
  const escrituras: Record<string, unknown>[] = [];
  const cadena = () => {
    const obj = {
      select: () => obj, order: () => obj, eq: () => obj,
      limit: async () => ({ data: [fila], error: null }),
      maybeSingle: async () => ({ data: null, error: null }),
      update: (payload: Record<string, unknown>) => {
        const falta = Object.keys(payload).find(k => columnasQueNoExisten.includes(k));
        return {
          eq: async () => {
            if (falta) return { error: { code: 'PGRST204', message: `Could not find the '${falta}' column of 'company_settings' in the schema cache` } };
            escrituras.push(payload);
            Object.assign(fila, payload);
            return { error: null };
          },
        };
      },
      insert: async () => ({ error: null }),
    };
    return obj;
  };
  return {
    escrituras,
    cliente: {
      auth: { getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }), getSession: async () => ({ data: { session: null }, error: null }) },
      from: () => cadena(),
      rpc: async () => ({ data: false, error: null }),
    },
  };
}

const AJUSTES = { ...DEFAULT_COMPANY_SETTINGS, businessName: 'Ejemplo S.L.', nif: 'B12345674', sector: 'alimentacion' } as CompanySettings;

describe('las categorías no resucitan', () => {
  beforeEach(() => { vi.stubGlobal('navigator', { onLine: true }); for (const k of Object.keys(cache)) delete cache[k]; });
  afterEach(() => vi.unstubAllGlobals());

  it('un guardado con ajustes viejos (TPV, nueva factura…) no toca las categorías', async () => {
    const fila = { id: 's1', custom_categories: [{ id: 'frutas', name: 'Frutas', icon: 'Apple', hidden: true }] };
    cache.company = { key: 'company', ...fila };
    const sb = supabaseFalso(fila);
    (createClient as Mock).mockReturnValue(sb.cliente);

    // El TPV abierto desde antes del borrado guarda su contador con la lista vieja.
    await saveCompanySettings({ ...AJUSTES, customCategories: [], nextTpvNumber: 99 });

    expect(sb.escrituras[0]).not.toHaveProperty('custom_categories');
    expect(fila.custom_categories).toHaveLength(1);
    expect((cache.company as { custom_categories: unknown[] }).custom_categories).toHaveLength(1);
  });

  it('borrar categorías sí las escribe', async () => {
    const fila: Record<string, unknown> = { id: 's1', custom_categories: [] };
    cache.company = { key: 'company', ...fila, sector: 'alimentacion', business_name: 'Ejemplo S.L.', nif: 'B12345674' };
    const sb = supabaseFalso(fila);
    (createClient as Mock).mockReturnValue(sb.cliente);

    await deleteCategories(['frutas']);

    const escrita = sb.escrituras.at(-1)!.custom_categories as { id: string; hidden?: boolean }[];
    expect(escrita.find(c => c.id === 'frutas')?.hidden).toBe(true);
  });

  it('si falta una columna de otra cosa, las categorías se guardan igual', async () => {
    const fila: Record<string, unknown> = { id: 's1', custom_categories: [] };
    cache.company = { key: 'company', ...fila, sector: 'alimentacion' };
    const sb = supabaseFalso(fila, ['almacenes']);
    (createClient as Mock).mockReturnValue(sb.cliente);

    await deleteCategories(['frutas']);

    const ultima = sb.escrituras.at(-1)!;
    expect(ultima).not.toHaveProperty('almacenes');
    expect((ultima.custom_categories as unknown[]).length).toBe(1);
  });
});

describe('escribirQuitandoColumnasQueFaltan', () => {
  it('quita sólo las columnas que la base de datos no tiene', async () => {
    const vistos: string[][] = [];
    const r = await escribirQuitandoColumnasQueFaltan(async p => {
      vistos.push(Object.keys(p));
      if ('almacenes' in p) return { error: { message: "Could not find the 'almacenes' column of 'company_settings' in the schema cache" } };
      if ('tarifas' in p) return { error: { message: 'column "tarifas" of relation "company_settings" does not exist' } };
      return { error: null };
    }, { nif: 'x', almacenes: [], tarifas: [], custom_categories: [] });
    expect(r.error).toBeNull();
    expect(r.quitadas).toEqual(['almacenes', 'tarifas']);
    expect(vistos.at(-1)).toEqual(['nif', 'custom_categories']);
  });

  it('un error que no es de columna se devuelve tal cual', async () => {
    const r = await escribirQuitandoColumnasQueFaltan(async () => ({ error: { code: '42501', message: 'permission denied' } }), { a: 1 });
    expect(r.error?.code).toBe('42501');
    expect(r.quitadas).toEqual([]);
  });
});

describe('el tema de marca (lo enciende el administrador, la app sólo lo lee)', () => {
  beforeEach(() => { vi.stubGlobal('navigator', { onLine: true }); for (const k of Object.keys(cache)) delete cache[k]; });
  afterEach(() => vi.unstubAllGlobals());

  it('se lee de company_settings.tema_marca, y sólo si vale true', () => {
    expect(mapSettingsFromDb({ tema_marca: true }).temaMarca).toBe(true);
    expect(mapSettingsFromDb({ tema_marca: false }).temaMarca).toBe(false);
    expect(mapSettingsFromDb({}).temaMarca).toBe(false);
    expect(mapSettingsFromDb({ tema_marca: 'true' }).temaMarca).toBe(false);
  });

  it('guardar los ajustes no la escribe en la base de datos', async () => {
    const fila: Record<string, unknown> = { id: 's1', tema_marca: true, custom_categories: [] };
    cache.company = { key: 'company', ...fila };
    const sb = supabaseFalso(fila);
    (createClient as Mock).mockReturnValue(sb.cliente);

    await saveCompanySettings({ ...AJUSTES, tradeName: 'Otro nombre', temaMarca: false });

    expect(sb.escrituras[0]).not.toHaveProperty('tema_marca');
    expect(fila.tema_marca).toBe(true);
  });

  it('y la copia local la conserva: si no, la cuenta perdería su tema tras guardar los ajustes y recargar', async () => {
    const fila: Record<string, unknown> = { id: 's1', tema_marca: true, custom_categories: [] };
    cache.company = { key: 'company', ...fila };
    (createClient as Mock).mockReturnValue(supabaseFalso(fila).cliente);

    await saveCompanySettings({ ...AJUSTES, tradeName: 'Otro nombre' });

    const guardado = cache.company as Record<string, unknown>;
    expect(guardado.trade_name).toBe('Otro nombre');
    expect(guardado.tema_marca).toBe(true);
    expect(mapSettingsFromDb(guardado).temaMarca).toBe(true);
  });

  it('una cuenta sin la bandera no se la encuentra en la copia local después de guardar', async () => {
    const fila: Record<string, unknown> = { id: 's1', custom_categories: [] };
    cache.company = { key: 'company', ...fila };
    (createClient as Mock).mockReturnValue(supabaseFalso(fila).cliente);

    await saveCompanySettings({ ...AJUSTES });

    expect(cache.company).not.toHaveProperty('tema_marca');
  });

  it('si el servidor trae la bandera y la copia local aún no, se avisa: el tema aparece en esta carga y no en la siguiente', async () => {
    const fila: Record<string, unknown> = { id: 's1', tema_marca: true, custom_categories: [] };
    cache.company = { key: 'company', id: 's1', custom_categories: [] }; // la copia, de antes de encenderla
    (createClient as Mock).mockReturnValue(supabaseFalso(fila).cliente);
    const avisos: CompanySettings[] = [];
    vi.stubGlobal('window', { dispatchEvent: (e: CustomEvent<CompanySettings>) => { avisos.push(e.detail); return true; } });

    // Lo que se lee al momento es la copia local, sin la bandera…
    expect((await getCompanySettings()).temaMarca).toBe(false);
    // …y el refresco de fondo, al traerla, lo avisa.
    await vi.waitFor(() => expect(avisos).toHaveLength(1));
    expect(avisos[0].temaMarca).toBe(true);
    expect((cache.company as { tema_marca?: boolean }).tema_marca).toBe(true);
  });

  it('y si no ha cambiado, el refresco de fondo no avisa de nada', async () => {
    const fila: Record<string, unknown> = { id: 's1', tema_marca: true, custom_categories: [] };
    cache.company = { key: 'company', id: 's1', tema_marca: true, custom_categories: [] };
    (createClient as Mock).mockReturnValue(supabaseFalso(fila).cliente);
    const avisos: CompanySettings[] = [];
    vi.stubGlobal('window', { dispatchEvent: (e: CustomEvent<CompanySettings>) => { avisos.push(e.detail); return true; } });

    expect((await getCompanySettings()).temaMarca).toBe(true);
    // Se deja correr el refresco de fondo y se comprueba que no dijo nada.
    await new Promise(r => setTimeout(r, 50));
    expect(avisos).toHaveLength(0);
  });
});
