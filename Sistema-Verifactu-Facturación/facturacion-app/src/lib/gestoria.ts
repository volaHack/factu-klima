'use client';

import { createClient } from '@/lib/supabase/client';

/**
 * ACCESO DE LA GESTORÍA
 *
 * Dos caras del mismo asunto:
 *  - La empresa invita a su gestoría por email y puede retirarle el
 *    acceso cuando quiera (y volver a invitarla después).
 *  - La gestoría acepta o rechaza la invitación y, mientras la acepte,
 *    LEE las empresas que la han invitado. Sólo leer: las políticas de
 *    las migraciones 045 y 081 no le dan escritura en ninguna tabla.
 *
 * Aquí no hay ninguna comprobación de permisos: las hace la base de
 * datos. Si este archivo tuviera un fallo, lo peor que puede pasar es
 * que una consulta vuelva vacía — no que alguien vea lo que no debe.
 *
 * Lo que trae la 081 (el nombre de quien invita, rechazar) tiene su
 * respaldo: sin la migración aplicada, todo sigue como antes.
 */

export interface Acceso {
  id: string;
  propietario_user_id: string;
  gestoria_email: string;
  gestoria_user_id: string | null;
  estado: 'invitado' | 'activo' | 'revocado';
  creado_en: string;
  aceptado_en: string | null;
}

/** Una invitación que le ha llegado a la gestoría, con quién la manda. */
export interface Invitacion {
  id: string;
  creado_en: string;
  gestoria_email: string;
  /** Sin la migración 081 no se sabe todavía: null. */
  empresa: string | null;
  nif: string | null;
}

export interface EmpresaGestionada {
  userId: string;
  nombre: string;
  nif: string;
  accesoId: string;
  desde: string | null;
  /** IGIC (Canarias) o IVA: decide qué modelo y qué columnas se enseñan. */
  igic: boolean;
}

const db = () => createClient();

async function yo(): Promise<{ id: string; email: string } | null> {
  const { data } = await db().auth.getUser();
  const u = data?.user;
  return u ? { id: u.id, email: (u.email ?? '').toLowerCase() } : null;
}

/** El correo con el que ha entrado esta cuenta (el que tienen que escribir sus clientes). */
export async function miCorreo(): Promise<string> {
  return (await yo())?.email ?? '';
}

/** La base de datos todavía no tiene la función (migración sin aplicar). */
function faltaLaFuncion(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === 'PGRST202' || error.code === '42883' || /could not find the function|does not exist/i.test(error.message ?? '');
}

const mensajeDeAcceso = (m: string) => m.replace(/^.*ACCESO:\s*/, '');

export const CORREO_VALIDO = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;

// ============================================================
// COMO EMPRESA — a quién le he dado acceso
// ============================================================

export async function misAccesos(): Promise<Acceso[]> {
  const quien = await yo();
  if (!quien) return [];
  const { data, error } = await db()
    .from('accesos_gestoria')
    .select('*')
    .eq('propietario_user_id', quien.id)
    .neq('estado', 'revocado')
    .order('creado_en', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as Acceso[];
}

/**
 * Invitar a una gestoría por su correo.
 *
 * Si ya se la había invitado y se le retiró el acceso, la invitación se
 * renueva (la tabla sólo admite una fila por empresa y correo): antes
 * volver a invitar a la misma gestoría daba «Ya habías invitado a ese
 * correo» y no había forma de deshacer una retirada.
 */
export async function invitarGestoria(email: string): Promise<{ id: string; renovada: boolean }> {
  const quien = await yo();
  if (!quien) throw new Error('No hay sesión.');

  const limpio = email.trim().toLowerCase();
  if (!CORREO_VALIDO.test(limpio)) throw new Error('Ese correo no tiene buena pinta. Repásalo.');
  if (limpio === quien.email) throw new Error('Ese es tu propio correo: escribe el de tu gestoría.');

  const { data, error } = await db()
    .from('accesos_gestoria')
    .insert({ propietario_user_id: quien.id, gestoria_email: limpio })
    .select('id')
    .single();
  if (!error) return { id: (data as { id: string }).id, renovada: false };

  // 23505 = ya hay una fila para ese correo.
  if (error.code !== '23505') throw new Error(error.message);

  const { data: previa, error: errorPrevia } = await db()
    .from('accesos_gestoria')
    .select('id, estado')
    .eq('propietario_user_id', quien.id)
    .eq('gestoria_email', limpio)
    .maybeSingle();
  if (errorPrevia) throw new Error(errorPrevia.message);
  const fila = previa as { id: string; estado: Acceso['estado'] } | null;
  if (!fila) throw new Error('Ya habías invitado a ese correo.');
  if (fila.estado === 'activo') throw new Error('Esa gestoría ya tiene acceso a tus libros.');
  if (fila.estado === 'invitado') throw new Error('Ya habías invitado a ese correo: está pendiente de que lo acepte.');

  const { error: errorRenovar } = await db()
    .from('accesos_gestoria')
    .update({
      estado: 'invitado',
      gestoria_user_id: null,
      aceptado_en: null,
      revocado_en: null,
      creado_en: new Date().toISOString(),
    })
    .eq('id', fila.id)
    .eq('propietario_user_id', quien.id);
  if (errorRenovar) throw new Error(errorRenovar.message);
  return { id: fila.id, renovada: true };
}

/** Retirar el acceso es inmediato: la siguiente consulta de la gestoría ya no ve nada. */
export async function revocarAcceso(id: string): Promise<void> {
  const { error } = await db()
    .from('accesos_gestoria')
    .update({ estado: 'revocado', revocado_en: new Date().toISOString() })
    .eq('id', id);
  if (error) throw new Error(error.message);
}

/**
 * Avisar por correo a la gestoría de que la has invitado. Lo manda el
 * servidor (`/api/gestoria/avisar`), que comprueba que la invitación es
 * tuya y sigue pendiente.
 */
export async function avisarPorCorreo(accesoId: string): Promise<void> {
  const r = await fetch('/api/gestoria/avisar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ accesoId }),
  });
  const cuerpo = await r.json().catch(() => ({})) as { error?: string };
  if (!r.ok) throw new Error(cuerpo.error || 'No se ha podido mandar el correo.');
}

// ============================================================
// COMO GESTORÍA — qué empresas llevo
// ============================================================

export async function invitacionesPendientes(): Promise<Invitacion[]> {
  const { data, error } = await db().rpc('invitaciones_para_mi');
  if (!error) {
    return ((data ?? []) as { id: string; creado_en: string; gestoria_email: string; empresa_nombre: string | null; empresa_nif: string | null }[])
      .map(f => ({ id: f.id, creado_en: f.creado_en, gestoria_email: f.gestoria_email, empresa: f.empresa_nombre, nif: f.empresa_nif }));
  }
  if (!faltaLaFuncion(error)) throw new Error(error.message);

  // Sin la migración 081: las que deja ver la política, sin el nombre.
  const { data: filas, error: errorFilas } = await db()
    .from('accesos_gestoria')
    .select('*')
    .eq('estado', 'invitado')
    .order('creado_en', { ascending: false });
  if (errorFilas) throw new Error(errorFilas.message);
  // La política deja ver las dirigidas a mi correo y también las mías como
  // propietaria: esas últimas se descartan aquí.
  const quien = await yo();
  return ((filas ?? []) as Acceso[])
    .filter(a => a.propietario_user_id !== quien?.id)
    .map(a => ({ id: a.id, creado_en: a.creado_en, gestoria_email: a.gestoria_email, empresa: null, nif: null }));
}

export async function aceptarInvitacion(id: string): Promise<void> {
  const { error } = await db().rpc('aceptar_acceso_gestoria', { p_id: id });
  if (error) throw new Error(mensajeDeAcceso(error.message));
}

/** Rechazar una invitación, o dejar de llevar una empresa que ya se llevaba. */
export async function renunciarAcceso(id: string): Promise<void> {
  const { error } = await db().rpc('renunciar_acceso_gestoria', { p_id: id });
  if (!error) return;
  if (faltaLaFuncion(error)) {
    throw new Error('Esta opción todavía no está disponible. Pide a la empresa que te retire el acceso desde sus Ajustes.');
  }
  throw new Error(mensajeDeAcceso(error.message));
}

export async function empresasQueLlevo(): Promise<EmpresaGestionada[]> {
  const quien = await yo();
  if (!quien) return [];

  interface FilaAcceso { id: string; propietario_user_id: string; aceptado_en: string | null }
  interface FilaAjustes {
    user_id: string;
    business_name: string | null;
    trade_name: string | null;
    nif: string | null;
    igic_enabled: boolean | null;
  }

  const { data, error } = await db()
    .from('accesos_gestoria')
    .select('id, propietario_user_id, aceptado_en')
    .eq('gestoria_user_id', quien.id)
    .eq('estado', 'activo');
  if (error) throw new Error(error.message);

  // La propia cuenta no se lleva a sí misma (una fila así no debería existir).
  const accesos = ((data ?? []) as FilaAcceso[]).filter(a => a.propietario_user_id !== quien.id);
  if (!accesos.length) return [];

  const ids = accesos.map(a => a.propietario_user_id);
  const { data: filasAjustes } = await db()
    .from('company_settings')
    .select('user_id, business_name, trade_name, nif, igic_enabled, updated_at')
    .in('user_id', ids)
    .order('updated_at', { ascending: false });

  // Puede haber más de una fila de ajustes por cuenta (guardados offline
  // antiguos): vale la más reciente, como en el resto del programa.
  const porCuenta = new Map<string, FilaAjustes>();
  for (const fila of (filasAjustes ?? []) as FilaAjustes[]) {
    if (!porCuenta.has(fila.user_id)) porCuenta.set(fila.user_id, fila);
  }

  return accesos.map((a: FilaAcceso) => {
    const datos = porCuenta.get(a.propietario_user_id);
    return {
      userId: a.propietario_user_id,
      accesoId: a.id,
      desde: a.aceptado_en,
      nombre: datos?.trade_name?.trim() || datos?.business_name?.trim() || 'Empresa sin nombre',
      nif: datos?.nif?.trim() || '—',
      igic: Boolean(datos?.igic_enabled),
    };
  }).sort((x, y) => x.nombre.localeCompare(y.nombre, 'es'));
}
