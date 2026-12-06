/**
 * DEJAR LA CUENTA EN ESTE DISPOSITIVO
 *
 * Lo que hay que hacer antes de que en este navegador deje de estar la
 * cuenta actual: al cerrar sesión y al cambiar a otra de tus empresas. Si
 * no, la siguiente se encontraría la caché y la cola sin conexión de la
 * anterior.
 */

import { cerrarPerfil } from '@/lib/perfilesCliente';
import { terminarSesionDeEsteEquipo } from '@/lib/sesionesPerfiles';
import { clearOfflineCache, getSyncQueueCount } from '@/lib/offlineDb';
import { processSyncQueue } from '@/lib/syncEngine';
import { olvidarPantallas } from '@/lib/pwa/sinConexion';
import { soltarAvisos } from '@/lib/push/cliente';

const conTope = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<void>(listo => setTimeout(listo, ms))]);

/**
 * LO QUE AÚN NO HA SUBIDO NO SE TIRA SIN AVISAR
 *
 * Salir vacía la caché del dispositivo. La cola de lo hecho sin conexión ya
 * no se vacía (ver `vaciarTodo` en offlineDb), pero mientras no suba sólo
 * existe en este equipo. Primero se intenta subir; si no se puede, se avisa.
 * Devuelve si se puede seguir.
 */
export async function subirPendientesOPreguntar(queSeHace: string): Promise<boolean> {
  try {
    let pendientes = await getSyncQueueCount();
    if (pendientes > 0 && navigator.onLine) {
      await conTope(processSyncQueue(), 8000);
      pendientes = await getSyncQueueCount();
    }
    if (pendientes > 0) {
      // Ya no se pierden (la cola sobrevive a salir y es de esta cuenta),
      // pero sólo están en ESTE equipo hasta que suban: si se rompe o se
      // pierde antes, se van con él.
      return confirm(
        `Hay ${pendientes} ${pendientes === 1 ? 'cambio hecho' : 'cambios hechos'} sin conexión que todavía no ` +
        `${pendientes === 1 ? 'se ha' : 'se han'} subido (ventas, albaranes o fichas).\n\n` +
        `Si ${queSeHace} ahora, se quedan guardados sólo en este equipo y subirán cuando vuelvas a entrar ` +
        `con esta cuenta y haya conexión. Lo seguro es esperar a tener conexión.\n\n¿Seguir igualmente?`,
      );
    }
  } catch {
    // Si ni siquiera se puede mirar la cola, se sigue: el botón no puede
    // quedarse sin hacer nada.
  }
  return true;
}

/** Quien trabajaba con perfil deja de salir como «trabajando ahora», y fuera las pantallas guardadas y los avisos. */
export async function soltarPerfilYPantallas(perfilActivo: boolean, cuentaPerfiles: string | null): Promise<void> {
  // Las pantallas guardadas para usar sin conexión llevan datos de esta cuenta.
  void olvidarPantallas().catch(() => {});
  // Los avisos push de esta cuenta dejan de llegar a este aparato. Antes de
  // soltar la sesión: el servidor sólo borra el aparato con ella. Si se
  // entra con otra cuenta, la app lo vuelve a apuntar a la nueva sola.
  await conTope(soltarAvisos().catch(() => {}), 2500);
  if (perfilActivo) {
    cerrarPerfil();
    // Antes de soltar la sesión de Supabase: después ya no se podría borrar la fila.
    await conTope(terminarSesionDeEsteEquipo(cuentaPerfiles), 2000);
  }
}

/**
 * Vacía la caché sin conexión. Con un tope: `clearOfflineCache` abre
 * IndexedDB, y una conexión que otra pestaña deje bloqueada no rechaza la
 * promesa, se queda esperando para siempre.
 */
export async function vaciarCache(): Promise<void> {
  try {
    await conTope(clearOfflineCache(), 3000);
  } catch {
    // Una caché que no se deja borrar tampoco puede dejarte dentro.
  }
}
