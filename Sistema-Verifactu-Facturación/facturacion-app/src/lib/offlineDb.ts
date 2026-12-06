// ============================================================
// OFFLINE DATABASE — IndexedDB Storage Layer
// Stores: invoices, clients, products, settings, syncQueue
// No external dependencies — uses native IndexedDB API
// ============================================================

const DB_NAME = 'facturacion-offline';
const DB_VERSION = 18;

export type SyncAction = 'upsert' | 'delete';
export type SyncTable = 'invoices' | 'clients' | 'products' | 'company_settings' |
  'invoice_line_items' | 'invoice_tax_breakdown' | 'order_approvals' |
  'order_approval_items' | 'user_profiles' | 'pos_sessions' | 'pos_movimientos' |
  'albaranes' | 'albaran_line_items' |
  'devoluciones' | 'devolucion_line_items' |
  'abonos' | 'abono_aplicaciones' | 'document_templates' | 'vendedores' |
  'almacenes' | 'traspasos' | 'traspaso_line_items' | 'regularizaciones_stock' |
  'cobros_pagos' | 'gastos' | 'vehiculos' | 'obras' | 'ordenes_trabajo' | 'lotes' | 'rappels' | 'grupos_clientes' | 'rutas_reparto' | 'numeros_serie' | 'escandallos' | 'ofertas';

export interface SyncQueueItem {
  id: string;
  action: SyncAction;
  table: SyncTable;
  data: Record<string, unknown>;
  timestamp: number;
  retries: number;
  /** Último intento fallido: se usa para espaciar los reintentos (backoff). */
  lastAttemptAt?: number;
  /**
   * La cuenta que hizo el cambio. La cola sobrevive a cerrar sesión (ver
   * `vaciarTodo`), así que cada cambio dice de quién es: sólo se sube con
   * la sesión de esa cuenta. Los de antes de esto no lo llevan y se tratan
   * como de quien esté dentro, que es como se trataban.
   */
  owner?: string;
}

/**
 * LA BANDEJA DE ERRORES
 *
 * Lo que el servidor rechaza de forma definitiva (un número repetido, una
 * regla antifraude, una suscripción vencida) ya no se tira: pasa aquí con
 * todo lo que llevaba —la fila y sus líneas— para poder revisarlo,
 * descargarlo o volver a intentarlo. Sólo sale de aquí si alguien lo
 * descarta a mano.
 */
export interface SyncErrorEntry {
  id: string;
  /** El cambio que falló, entero. */
  item: SyncQueueItem;
  /** Lo que iba con él (las líneas y el desglose de una factura). */
  hijos: SyncQueueItem[];
  motivo: string;
  codigo: string | null;
  at: number;
  owner?: string;
}

// ============================================================
// DB CONNECTION
// ============================================================

let dbInstance: IDBDatabase | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbInstance) return Promise.resolve(dbInstance);

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;

      // Entity stores (keyed by id)
      if (!db.objectStoreNames.contains('invoices')) {
        db.createObjectStore('invoices', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('clients')) {
        db.createObjectStore('clients', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('products')) {
        db.createObjectStore('products', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains('userProfiles')) {
        db.createObjectStore('userProfiles', { keyPath: 'id' });
      }

      // Sync queue
      if (!db.objectStoreNames.contains('syncQueue')) {
        const syncStore = db.createObjectStore('syncQueue', { keyPath: 'id' });
        syncStore.createIndex('timestamp', 'timestamp', { unique: false });
      }

      // Metadata store for last sync times, etc.
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }

      // Stores nuevas (v2) — migración no destructiva: sólo se crean si faltan.
      if (!db.objectStoreNames.contains('pos_sessions')) {
        db.createObjectStore('pos_sessions', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('open_checks')) {
        db.createObjectStore('open_checks', { keyPath: 'id' });
      }

      // Stores nuevas (v3) — albaranes, devoluciones y abonos (offline-first).
      for (const storeName of [
        'albaranes',
        'albaran_line_items',
        'devoluciones',
        'devolucion_line_items',
        'abonos',
        'abono_aplicaciones',
      ]) {
        if (!db.objectStoreNames.contains(storeName)) {
          db.createObjectStore(storeName, { keyPath: 'id' });
        }
      }

      // Store nueva (v4) — plantillas de documento. Guardarlas en local es lo
      // que permite descargar el PDF de una factura sin conexión: el diseño
      // ya está en el dispositivo.
      if (!db.objectStoreNames.contains('document_templates')) {
        db.createObjectStore('document_templates', { keyPath: 'id' });
      }

      // Store nueva (v5) — vendedores
      if (!db.objectStoreNames.contains('vendedores')) {
        db.createObjectStore('vendedores', { keyPath: 'id' });
      }

      // Stores nuevas (v6) — almacenes, traspasos, regularizaciones
      for (const storeName of [
        'almacenes',
        'traspasos',
        'traspaso_line_items',
        'regularizaciones_stock',
      ]) {
        if (!db.objectStoreNames.contains(storeName)) {
          db.createObjectStore(storeName, { keyPath: 'id' });
        }
      }

      // Store nueva (v7) — cobros y pagos (tesorería)
      if (!db.objectStoreNames.contains('cobros_pagos')) {
        db.createObjectStore('cobros_pagos', { keyPath: 'id' });
      }

      // Stores nuevas (v8) — gastos y vehículos
      for (const storeName of ['gastos', 'vehiculos']) {
        if (!db.objectStoreNames.contains(storeName)) {
          db.createObjectStore(storeName, { keyPath: 'id' });
        }
      }

      // Store nueva (v9) — obras y expedientes
      if (!db.objectStoreNames.contains('obras')) {
        db.createObjectStore('obras', { keyPath: 'id' });
      }

      // Store nueva (v10) — órdenes de trabajo
      if (!db.objectStoreNames.contains('ordenes_trabajo')) {
        db.createObjectStore('ordenes_trabajo', { keyPath: 'id' });
      }

      // Store nueva (v11) — lotes y trazabilidad
      if (!db.objectStoreNames.contains('lotes')) {
        db.createObjectStore('lotes', { keyPath: 'id' });
      }

      // Store nueva (v12) — rappels por volumen
      // El TPV necesita las ofertas aunque se caiga la línea: una promoción
      // que deja de aplicarse porque no hay internet es un cliente al que se
      // le cobra de más en la caja.
      if (!db.objectStoreNames.contains('ofertas')) {
        db.createObjectStore('ofertas', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('rappels')) {
        db.createObjectStore('rappels', { keyPath: 'id' });
      }

      // Store nueva (v13) — grupos y cadenas de clientes
      if (!db.objectStoreNames.contains('grupos_clientes')) {
        db.createObjectStore('grupos_clientes', { keyPath: 'id' });
      }

      // Store nueva (v14) — rutas de reparto
      if (!db.objectStoreNames.contains('rutas_reparto')) {
        db.createObjectStore('rutas_reparto', { keyPath: 'id' });
      }

      // Store nueva (v15) — números de serie
      if (!db.objectStoreNames.contains('numeros_serie')) {
        db.createObjectStore('numeros_serie', { keyPath: 'id' });
      }

      // Store nueva (v16) — escandallos de fabricación
      if (!db.objectStoreNames.contains('escandallos')) {
        db.createObjectStore('escandallos', { keyPath: 'id' });
      }

      // Store nueva (v17) — bandeja de errores de sincronización
      if (!db.objectStoreNames.contains(STORE_ERRORES)) {
        db.createObjectStore(STORE_ERRORES, { keyPath: 'id' });
      }

      // Store nueva (v18) — entradas y retiradas de dinero de la caja del TPV
      if (!db.objectStoreNames.contains('pos_movimientos')) {
        db.createObjectStore('pos_movimientos', { keyPath: 'id' });
      }
    };

    request.onsuccess = (event) => {
      dbInstance = (event.target as IDBOpenDBRequest).result;
      resolve(dbInstance);
    };

    request.onerror = () => {
      reject(request.error);
    };
  });
}

// ============================================================
// GENERIC CRUD HELPERS
// ============================================================

// ============================================================
// DE QUIÉN ES ESTA CACHÉ
// ============================================================
//
// La caché vive en el navegador, no en la cuenta. Si en el mismo
// ordenador entra otra cuenta, lo que hay aquí es de la anterior: sus
// facturas, sus clientes, sus gastos. Y como toda lectura mira aquí
// primero, la nueva cuenta los veía —y la Asistencia IA se los contaba—
// hasta que el refresco en segundo plano los sustituía, si es que lo
// hacía.
//
// Vaciarla al cerrar sesión no basta: la sesión también se acaba por
// caducidad, por la ruta /auth/signout o porque el vaciado tarda más que
// su tope de tres segundos, y en ninguno de esos casos se vaciaba. Así
// que la comprobación va aquí, en el único sitio por el que pasa TODA
// lectura y escritura: la caché apunta de quién es, y si quien pregunta
// es otro, se vacía entera antes de devolver nada.

const CLAVE_DUENIO = 'duenio-de-la-cache';
let duenioComprobado: string | null = null;
let comprobando: Promise<void> | null = null;

/** El usuario de la sesión que hay en este navegador, sin ir a la red. */
async function usuarioDeLaSesion(): Promise<string | null> {
  try {
    const { createClient } = await import('./supabase/client');
    const { data } = await createClient().auth.getSession();
    return data.session?.user?.id ?? null;
  } catch {
    return null;
  }
}

/**
 * Lo que NUNCA se vacía: la cola de lo que aún no ha subido y la bandeja
 * de errores. Ahí puede haber facturas, tickets o cobros que sólo existen en
 * este equipo; borrarlos al cerrar sesión, al caducar o revocar la sesión o
 * al entrar otra cuenta era perderlos. Cada cambio lleva su dueño (`owner`)
 * y sólo se sube, se ve o se cuenta con la sesión de esa cuenta.
 */
export const STORE_ERRORES = 'syncErrores';
const NUNCA_SE_VACIAN = new Set(['syncQueue', STORE_ERRORES]);

function vaciarTodo(db: IDBDatabase): Promise<void> {
  // TODAS las tablas que haya en la base, no una lista escrita a mano: la
  // lista se quedó en 16 mientras la base crecía, y lo que no estaba en
  // ella —vendedores, almacenes, gastos, obras, lotes…— sobrevivía a la
  // limpieza y pasaba a la siguiente cuenta. Salvo la cola y la bandeja.
  const nombres = Array.from(db.objectStoreNames).filter(n => !NUNCA_SE_VACIAN.has(n));
  if (nombres.length === 0) return Promise.resolve();
  const tx = db.transaction(nombres, 'readwrite');
  for (const nombre of nombres) tx.objectStore(nombre).clear();
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function leerDuenio(db: IDBDatabase): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const req = db.transaction('meta', 'readonly').objectStore('meta').get(CLAVE_DUENIO);
      req.onsuccess = () => resolve((req.result as { value?: string } | undefined)?.value ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function apuntarDuenio(db: IDBDatabase, usuario: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('meta', 'readwrite');
    tx.objectStore('meta').put({ key: CLAVE_DUENIO, value: usuario });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/**
 * Deja la caché en manos de la cuenta que hay ahora.
 *
 * Sin sesión no se toca nada: no hay a quién comparar, y las pantallas
 * que leen de aquí están detrás del login.
 *
 * Una caché sin dueño apuntado —la de antes de esto— se queda para quien
 * entra, SIN vaciarla. Vaciarla sería más estricto, pero en la cola de
 * sincronización puede haber cambios hechos sin conexión que aún no han
 * subido, y borrarlos al desplegar esto sería perder trabajo. Cerrar
 * sesión ya vaciaba la caché, así que la que queda sin dueño es, casi
 * siempre, de quien sigue dentro.
 */
async function comprobarDuenio(db: IDBDatabase): Promise<void> {
  const usuario = await usuarioDeLaSesion();
  if (!usuario || usuario === duenioComprobado) return;

  if (!comprobando) {
    comprobando = (async () => {
      const apuntado = await leerDuenio(db);
      if (apuntado !== usuario) {
        if (apuntado !== null) await vaciarTodo(db);
        await apuntarDuenio(db, usuario);
      }
      duenioComprobado = usuario;
    })().finally(() => { comprobando = null; });
  }
  await comprobando;
}

/** Para las pruebas: olvida qué cuenta se comprobó. */
export function _olvidarDuenioComprobado(): void {
  duenioComprobado = null;
}

/** Para las pruebas: suelta la conexión para abrir una base nueva. */
export function _cerrarParaPruebas(): void {
  dbInstance?.close();
  dbInstance = null;
}

async function getStore(storeName: string, mode: IDBTransactionMode = 'readonly'): Promise<IDBObjectStore> {
  const db = await openDB();
  await comprobarDuenio(db);
  const tx = db.transaction(storeName, mode);
  return tx.objectStore(storeName);
}

function promisifyRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// ============================================================
// ENTITY OPERATIONS
// ============================================================

export async function getAll<T>(storeName: string): Promise<T[]> {
  const store = await getStore(storeName);
  return promisifyRequest<T[]>(store.getAll());
}

export async function getById<T>(storeName: string, id: string): Promise<T | undefined> {
  const store = await getStore(storeName);
  const result = await promisifyRequest<T | undefined>(store.get(id));
  return result;
}

export async function put<T>(storeName: string, data: T): Promise<void> {
  const store = await getStore(storeName, 'readwrite');
  await promisifyRequest(store.put(data));
}

export async function putMany<T>(storeName: string, items: T[]): Promise<void> {
  const db = await openDB();
  await comprobarDuenio(db);
  const tx = db.transaction(storeName, 'readwrite');
  const store = tx.objectStore(storeName);
  for (const item of items) {
    store.put(item);
  }
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function remove(storeName: string, id: string): Promise<void> {
  const store = await getStore(storeName, 'readwrite');
  await promisifyRequest(store.delete(id));
}


/**
 * Limpia toda la caché local de IndexedDB. Se llama al cerrar sesión para
 * que un dispositivo compartido entre varias empresas no siga mostrando
 * datos de la sesión anterior mientras está offline.
 */
export async function clearOfflineCache(): Promise<void> {
  // Todas las tablas que existan, no ALL_STORE_NAMES: esa lista se quedó
  // corta y lo que no estaba en ella sobrevivía al cierre de sesión.
  const db = await openDB();
  await vaciarTodo(db);
  duenioComprobado = null;
}

export async function clearStore(storeName: string): Promise<void> {
  const store = await getStore(storeName, 'readwrite');
  await promisifyRequest(store.clear());
}

// ============================================================
// SYNC QUEUE OPERATIONS
// ============================================================

export async function enqueueSyncAction(
  action: SyncAction,
  table: SyncTable,
  data: Record<string, unknown>,
): Promise<void> {
  const owner = duenioComprobado ?? await usuarioDeLaSesion();
  const item: SyncQueueItem = {
    id: `${table}_${data.id || 'settings'}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    action,
    table,
    data,
    timestamp: Date.now(),
    retries: 0,
    ...(owner ? { owner } : {}),
  };
  await put('syncQueue', item);
  // Aviso al motor de sincronización (syncEngine lo escucha). Va por un
  // evento y no por una llamada porque syncEngine ya importa este módulo.
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENTO_COLA));
}

/** Se dispara cada vez que entra algo en la cola de sincronización. */
export const EVENTO_COLA = 'klima:cola-sincronizacion';

/** ¿Es de esta cuenta? Lo de antes de apuntar dueño, de quien esté dentro. */
export function esDe(owner: string | undefined, usuario: string | null): boolean {
  return !owner || !usuario || owner === usuario;
}

/** La cola de la cuenta que hay ahora (sin sesión: toda). */
export async function getSyncQueue(): Promise<SyncQueueItem[]> {
  const db = await openDB();
  const usuario = duenioComprobado ?? await usuarioDeLaSesion();
  const tx = db.transaction('syncQueue', 'readonly');
  const store = tx.objectStore('syncQueue');
  const index = store.index('timestamp');
  const todos = await promisifyRequest<SyncQueueItem[]>(index.getAll());
  return todos.filter(i => esDe(i.owner, usuario));
}

export async function removeSyncItem(id: string): Promise<void> {
  await remove('syncQueue', id);
}

export async function updateSyncItem(item: SyncQueueItem): Promise<void> {
  await put('syncQueue', item);
}

export async function getSyncQueueCount(): Promise<number> {
  return (await getSyncQueue()).length;
}

// ============================================================
// BANDEJA DE ERRORES
// ============================================================

/**
 * Pasa a la bandeja un cambio rechazado y lo que iba con él, y los saca de
 * la cola en la MISMA transacción: o queda en un sitio o en el otro, nunca
 * en ninguno (un corte de luz a mitad no lo pierde).
 */
export async function moverAErrores(entrada: SyncErrorEntry): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(['syncQueue', STORE_ERRORES], 'readwrite');
  tx.objectStore(STORE_ERRORES).put(entrada);
  const cola = tx.objectStore('syncQueue');
  cola.delete(entrada.item.id);
  for (const h of entrada.hijos) cola.delete(h.id);
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/** La bandeja de la cuenta que hay ahora, lo más reciente primero. */
export async function getSyncErrores(): Promise<SyncErrorEntry[]> {
  const db = await openDB();
  const usuario = duenioComprobado ?? await usuarioDeLaSesion();
  const todos = await promisifyRequest<SyncErrorEntry[]>(
    db.transaction(STORE_ERRORES, 'readonly').objectStore(STORE_ERRORES).getAll(),
  );
  return todos.filter(e => esDe(e.owner, usuario)).sort((a, b) => b.at - a.at);
}

/** Vuelve a meter en la cola un error de la bandeja (para reintentarlo). */
export async function reintentarError(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(['syncQueue', STORE_ERRORES], 'readwrite');
  const bandeja = tx.objectStore(STORE_ERRORES);
  const req = bandeja.get(id);
  req.onsuccess = () => {
    const e = req.result as SyncErrorEntry | undefined;
    if (!e) return;
    const cola = tx.objectStore('syncQueue');
    // Los hijos primero en el tiempo: el motor sube la factura con ellos.
    for (const h of e.hijos) cola.put({ ...h, retries: 0, lastAttemptAt: undefined });
    cola.put({ ...e.item, retries: 0, lastAttemptAt: undefined, timestamp: Date.now() });
    bandeja.delete(id);
  };
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/** Lo único que borra de la bandeja: que alguien lo descarte a mano. */
export async function descartarError(id: string): Promise<void> {
  const db = await openDB();
  await promisifyRequest(db.transaction(STORE_ERRORES, 'readwrite').objectStore(STORE_ERRORES).delete(id));
}

// ============================================================
// METADATA (last sync, etc.)
// ============================================================

export async function getMeta(key: string): Promise<unknown | undefined> {
  const store = await getStore('meta');
  const result = await promisifyRequest<{ key: string; value: unknown } | undefined>(store.get(key));
  return result?.value;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await put('meta', { key, value });
}

// ============================================================
// DEVICE SUFFIX (numeración offline)
// ============================================================

let cachedDeviceSuffix: string | null = null;

/**
 * Sufijo corto y estable por dispositivo (4 caracteres, ej. `F3K2`), usado
 * para numerar tickets offline sin colisionar entre varias cajas: el número
 * es SERIE-AÑO-0000-SUFIJO. El servidor lo descarta al renumerar si el
 * correlativo ya lo ocupa otro dispositivo. Se persiste en `meta` para que
 * todas las ventas offline del mismo terminal compartan sufijo.
 */
export async function getDeviceSuffix(): Promise<string> {
  if (cachedDeviceSuffix) return cachedDeviceSuffix;
  const existing = await getMeta('deviceSuffix');
  if (typeof existing === 'string' && existing) {
    cachedDeviceSuffix = existing;
    return existing;
  }
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  await setMeta('deviceSuffix', suffix);
  cachedDeviceSuffix = suffix;
  return suffix;
}

// ============================================================
// FULL DB INIT CHECK
// ============================================================

export async function isOfflineDbAvailable(): Promise<boolean> {
  try {
    if (typeof indexedDB === 'undefined') return false;
    await openDB();
    return true;
  } catch {
    return false;
  }
}
