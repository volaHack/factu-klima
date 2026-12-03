/**
 * LA MARCA DE LA CUENTA: SI TIENE TEMA PROPIO Y CON QUÉ LOGOTIPO
 *
 * El tema de marca (un esquema entre el claro y el oscuro con el logotipo de
 * la empresa de fondo, ver `tema.ts`) no es de todas las cuentas: se
 * enciende por cuenta con `company_settings.tema_marca`. Quien lo enciende
 * es quien administra la plataforma —no hay pantalla para ello—, porque es
 * un acabado a medida para un cliente y no una opción que todo el mundo deba
 * ver en su selector.
 *
 * Este módulo es el único sitio donde se sabe si la cuenta lo tiene. Lo
 * leen el selector (para ofrecer o no la tercera posición) y el fondo (para
 * saber qué logotipo pintar), y se actualiza cuando llegan los ajustes de la
 * empresa o cuando se guardan en Ajustes.
 */
import type { CompanySettings } from './types';
import { CLAVE_MARCA, avisarCambioDeTema, aplicarTema, marcaRecordada, temaGuardado } from './tema';

export type MarcaDeLaCuenta = {
  /** ¿Tiene la cuenta tema de marca? */
  disponible: boolean;
  /** El logotipo de la empresa (normalmente una URL `data:`). */
  logoUrl: string;
  /** El nombre con el que se anuncia («Rogar Distribuciones»): para el título del botón. */
  nombre: string;
};

/** Lo que se ve en el servidor y antes de saber nada de la cuenta. */
export const SIN_MARCA: MarcaDeLaCuenta = Object.freeze({ disponible: false, logoUrl: '', nombre: '' });

type AjustesDeMarca = Pick<CompanySettings, 'temaMarca' | 'logoUrl' | 'tradeName' | 'businessName'>;

/** De los ajustes de la empresa a lo que se necesita aquí. */
export function marcaDeAjustes(ajustes: Partial<AjustesDeMarca> | null | undefined): MarcaDeLaCuenta {
  // Quien no tiene tema de marca no necesita su logotipo ni su nombre aquí:
  // todas las cuentas iguales son el mismo valor, y no se avisa de nada.
  if (!ajustes || ajustes.temaMarca !== true) return SIN_MARCA;
  // Sin logotipo no hay fondo que pintar: el tema se ofrece igualmente, con
  // los colores y sin el dibujo, para que quien lo tiene no lo pierda por
  // haber borrado la imagen.
  return {
    disponible: true,
    logoUrl: typeof ajustes.logoUrl === 'string' ? ajustes.logoUrl : '',
    nombre: (ajustes.tradeName || ajustes.businessName || '').trim(),
  };
}

let actual: MarcaDeLaCuenta | null = null;
const oyentes = new Set<() => void>();

/** Al arrancar, lo único que se sabe es lo que se recordó la última vez. */
function inicial(): MarcaDeLaCuenta {
  return marcaRecordada() ? { disponible: true, logoUrl: '', nombre: '' } : SIN_MARCA;
}

/** Lo que lee `useSyncExternalStore` en el navegador. */
export function leerMarca(): MarcaDeLaCuenta {
  if (actual === null) actual = inicial();
  return actual;
}

const iguales = (a: MarcaDeLaCuenta, b: MarcaDeLaCuenta) =>
  a.disponible === b.disponible && a.logoUrl === b.logoUrl && a.nombre === b.nombre;

/**
 * Apunta lo que dicen los ajustes de la empresa.
 *
 * Además de avisar a quien mira, recuerda en el navegador si la cuenta tiene
 * tema de marca (para que la próxima carga lo pinte antes de que lleguen los
 * ajustes) y vuelve a estampar el tema: si la cuenta lo ha perdido mientras
 * se estaba usando, la pantalla deja de verse en marca al instante.
 */
export function declararMarca(nueva: MarcaDeLaCuenta): void {
  const previa = leerMarca();
  const recordada = marcaRecordada();
  if (iguales(previa, nueva) && recordada === nueva.disponible) return;
  actual = nueva;
  try {
    if (nueva.disponible) localStorage.setItem(CLAVE_MARCA, '1');
    else localStorage.removeItem(CLAVE_MARCA);
  } catch { /* sin almacenamiento: vale para esta sesión */ }
  if (recordada !== nueva.disponible) {
    aplicarTema(temaGuardado());
    avisarCambioDeTema();
  }
  for (const avisar of oyentes) avisar();
}

/**
 * Para `useSyncExternalStore`. Mientras haya alguien mirando, se escuchan
 * los ajustes que se guardan (el aviso que ya usa el menú lateral), de modo
 * que quitar o cambiar el logotipo se ve sin recargar.
 */
export function suscribirseALaMarca(alCambiar: () => void): () => void {
  oyentes.add(alCambiar);
  const alGuardar = (e: Event) => {
    const detalle = (e as CustomEvent<CompanySettings | undefined>).detail;
    if (detalle) declararMarca(marcaDeAjustes(detalle));
  };
  window.addEventListener('klima-settings-updated', alGuardar);
  return () => {
    oyentes.delete(alCambiar);
    window.removeEventListener('klima-settings-updated', alGuardar);
  };
}

/** Sólo para las pruebas: vuelve a lo que se sabe al arrancar. */
export function reiniciarMarcaParaPruebas(): void {
  actual = null;
  oyentes.clear();
}
