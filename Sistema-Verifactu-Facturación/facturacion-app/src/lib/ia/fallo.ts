/**
 * POR QUÉ NO SE HA PODIDO RESPONDER
 *
 * Vive aparte de `cliente.ts` porque lo necesitan a la vez el cliente y el
 * presupuesto de gasto (`presupuesto.ts`), y cada uno importa al otro: en
 * el mismo fichero serían una importación circular.
 */

/** Por qué no se ha podido responder. Cada motivo tiene su código HTTP. */
export type MotivoFalloIA =
  | 'sin-configurar'
  | 'sin-contacto'
  | 'rechazado'
  | 'vacio'
  /** El PROVEEDOR dice que se le ha acabado el cupo (a nosotros, no al usuario). */
  | 'sin-cuota'
  /** Este USUARIO ha gastado lo que le toca (hoy, este mes, o en esta función). */
  | 'limite-usuario'
  /** La IA está apagada para todos: interruptor general o tope global del día. */
  | 'ia-apagada'
  /** Una sola petición demasiado grande para lo que se permite gastar. */
  | 'peticion-excesiva'
  /** No se ha podido comprobar el presupuesto, y sin comprobarlo no se gasta. */
  | 'presupuesto-no-disponible';

/** Qué tope se ha tocado y cuándo se renueva. */
export interface DetalleCuota {
  motivo: 'dia' | 'mes' | 'funcion' | 'global';
  /** Cuándo vuelve a haber cupo (ISO), si se sabe. */
  reinicio?: string;
  funcion?: string;
}

export class FalloIA extends Error {
  constructor(
    readonly motivo: MotivoFalloIA,
    /** Lo que se apunta en el registro, que puede llevar detalles internos. */
    readonly detalle?: string,
    /** Si el fallo es un tope de uso: cuál, para poder decírselo al usuario. */
    readonly cuota?: DetalleCuota,
  ) {
    super(detalle ?? motivo);
    this.name = 'FalloIA';
  }
}
