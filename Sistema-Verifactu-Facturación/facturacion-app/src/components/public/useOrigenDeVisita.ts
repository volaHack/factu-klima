'use client';

import { useSyncExternalStore } from 'react';
import { origenDeVisita } from '@/lib/captacion/origen';

/**
 * De dónde viene esta visita (`instagram`, `google`, `instagram-bio-reel-iva`…)
 * o `null`. Ver `lib/captacion/origen.ts`: se lee de la dirección y de la
 * página de procedencia en el momento, sin guardar nada en el navegador.
 *
 * `useSyncExternalStore` y no un efecto con `setState`: en el servidor (y
 * durante la hidratación) vale `null`, igual que el HTML servido, y en
 * cuanto hidrata React vuelve a pintar con lo del navegador. No hay nada a
 * lo que suscribirse: la dirección de entrada no cambia mientras se mira.
 */
const sinCambios = () => () => {};

export function useOrigenDeVisita(): string | null {
  return useSyncExternalStore(
    sinCambios,
    () => origenDeVisita(window.location.href, document.referrer),
    () => null,
  );
}
