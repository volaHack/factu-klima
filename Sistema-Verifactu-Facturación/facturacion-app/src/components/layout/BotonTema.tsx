'use client';

import { useSyncExternalStore } from 'react';
import { ThemeTogglerButton } from '@/components/animate-ui/components/buttons/theme-toggler';
import SelectorTemaMarca from '@/components/layout/SelectorTemaMarca';
import { SIN_MARCA, leerMarca, suscribirseALaMarca } from '@/lib/marca';

/**
 * El interruptor de tema de la barra superior.
 *
 * Lo normal es el botón de dos posiciones, claro y oscuro, con la animación
 * de expansión diagonal desde la esquina inferior izquierda hasta la
 * superior derecha de la pantalla. Las cuentas con tema de marca (ver
 * `lib/marca.ts`) tienen en su lugar el selector de tres posiciones, con su
 * logotipo entre el claro y el oscuro.
 */
export default function BotonTema() {
  const marca = useSyncExternalStore(suscribirseALaMarca, leerMarca, () => SIN_MARCA);
  if (marca.disponible) return <SelectorTemaMarca />;
  return (
    <ThemeTogglerButton
      direction="bottom-left-to-top-right"
      variant="default"
      size="md"
      modes={['light', 'dark']}
    />
  );
}
