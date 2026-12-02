/**
 * FUENTES DEL GENERADOR DE PDF
 *
 * pdfme incrusta las fuentes en el PDF, así que necesita el fichero .ttf de
 * cada variante que se use. Se sirven desde `/fuentes/` y se piden sólo la
 * primera vez que se genera un PDF: el service worker las guarda en caché,
 * de modo que a partir de ahí también funciona sin conexión.
 *
 * Se llevan dos familias porque el calco conserva la tipografía original del
 * membrete y los datos que pintamos encima tienen que pegar con ella: una
 * factura con el diseño en Times y los importes en una tipografía de palo
 * seco se nota a la primera.
 *
 * LA FAMILIA DE PALO SECO TIENE DOS VERSIONES
 * -------------------------------------------
 * Los nombres que ve la plantilla —`sans`, `sans-bold`, `sans-italic`— son
 * siempre los mismos, pero detrás puede haber dos tipografías:
 *
 *   - `roboto` (la de siempre): moderna y algo más ancha que Arial. Es la de
 *     las plantillas hechas desde cero y la de todas las guardadas antes de
 *     que existiera la otra, para que no cambien de aspecto de un día para
 *     otro.
 *   - `arial` (Liberation Sans): tiene EXACTAMENTE las medidas de letra de
 *     Arial y Helvetica. Casi todos los impresos de programas de gestión
 *     salen en una de las dos, y con Roboto cada línea de la tabla medía un
 *     poco más que en el original: la descripción saltaba de renglón donde
 *     el original no lo hacía y la tabla se salía de su recuadro. Con las
 *     mismas medidas, cada texto ocupa lo mismo que en el papel.
 *
 * Qué familia lleva una plantilla lo dice ella misma (`__familiaSans`); ver
 * `familiaSansDeItems` en `plantilla.ts`.
 */

import type { Font } from '@pdfme/common';

export type FamiliaSans = 'roboto' | 'arial';

const ARCHIVOS_SERIF: Record<string, string> = {
  'serif': '/fuentes/serif-regular.ttf',
  'serif-bold': '/fuentes/serif-bold.ttf',
  'serif-italic': '/fuentes/serif-italic.ttf',
};

const ARCHIVOS_SANS: Record<FamiliaSans, Record<string, string>> = {
  roboto: {
    'sans': '/fuentes/sans-regular.ttf',
    'sans-bold': '/fuentes/sans-bold.ttf',
    'sans-italic': '/fuentes/sans-italic.ttf',
  },
  arial: {
    'sans': '/fuentes/arial-regular.ttf',
    'sans-bold': '/fuentes/arial-bold.ttf',
    'sans-italic': '/fuentes/arial-italic.ttf',
  },
};

/** Los ficheros que se piden para una familia de palo seco dada. */
export function archivosDeFuentes(familia: FamiliaSans = 'roboto'): Record<string, string> {
  return { ...ARCHIVOS_SANS[familia], ...ARCHIVOS_SERIF };
}

/** La que usa pdfme cuando un campo no dice de qué fuente es. */
const FUENTE_DE_RESERVA = 'sans';

const cache: Partial<Record<FamiliaSans, Promise<Font>>> = {};

export class ErrorFuentes extends Error {}

export async function cargarFuentes(familia: FamiliaSans = 'roboto'): Promise<Font> {
  if (!cache[familia]) {
    const archivos = archivosDeFuentes(familia);
    const promesa = (async () => {
      const nombres = Object.keys(archivos);
      const datos = await Promise.all(
        nombres.map(async (nombre) => {
          const respuesta = await fetch(archivos[nombre]);
          if (!respuesta.ok) {
            throw new ErrorFuentes(
              `No se ha podido cargar la tipografía «${nombre}». Vuelve a intentarlo con conexión.`,
            );
          }
          return respuesta.arrayBuffer();
        }),
      );

      const fuentes: Font = {};
      nombres.forEach((nombre, i) => {
        fuentes[nombre] = { data: datos[i], fallback: nombre === FUENTE_DE_RESERVA };
      });
      return fuentes;
    })();
    cache[familia] = promesa;

    // Un fallo de red no puede dejar la promesa fallida guardada para
    // siempre: sin esto, el primer intento sin conexión rompería la
    // descarga de PDF durante el resto de la sesión.
    promesa.catch(() => { delete cache[familia]; });
  }
  return cache[familia]!;
}
