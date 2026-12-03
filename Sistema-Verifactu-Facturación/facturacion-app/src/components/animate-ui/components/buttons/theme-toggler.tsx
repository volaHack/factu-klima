'use client';

import React, { useSyncExternalStore } from 'react';
import { Sun, Moon, Laptop } from 'lucide-react';
import {
  leerTemaEfectivo,
  leerTemaEnServidor,
  suscribirseAlTema,
  temaGuardado,
  type Tema,
} from '@/lib/tema';
import { cambiarTemaConTransicion } from '@/lib/transicionTema';

export interface ThemeTogglerButtonProps {
  variant?: 'default' | 'ghost' | 'outline' | 'minimal' | 'icon';
  size?: 'sm' | 'md' | 'lg';
  direction?: 'bottom-left-to-top-right' | 'top-right-to-bottom-left' | 'radial' | 'auto';
  modes?: ('light' | 'dark' | 'system')[];
  className?: string;
  style?: React.CSSProperties;
  showLabel?: boolean;
}

/** «Montado» no cambia nunca después de hidratar: no hay nada a lo que suscribirse. */
const sinSuscripcion = () => () => {};

export const ThemeTogglerButton: React.FC<ThemeTogglerButtonProps> = ({
  variant = 'default',
  size = 'md',
  direction = 'bottom-left-to-top-right',
  modes = ['light', 'dark'],
  className = '',
  style = {},
  showLabel = false,
}) => {
  const temaEfectivoActual = useSyncExternalStore(
    suscribirseAlTema,
    leerTemaEfectivo,
    leerTemaEnServidor
  );

  // En el servidor no hay tema guardado: se pinta el de por defecto y el
  // del usuario entra al hidratar. Con useSyncExternalStore y no con un
  // useState + useEffect, que es un cambio de estado en cascada que el
  // compilador de React rechaza; es el mismo patrón que `ui/Portal.tsx`.
  const mounted = React.useSyncExternalStore(
    sinSuscripcion,
    () => true,
    () => false,
  );

  const modoDefecto: Tema = modes.includes('system') ? 'auto' : 'claro';
  const temaGuardadoActual: Tema = mounted ? temaGuardado() : modoDefecto;
  const esOscuro = mounted ? temaEfectivoActual === 'oscuro' : false;

  // La animación del cambio (el círculo que se abre) vive en
  // `lib/transicionTema.ts`: es la misma para este botón y para el selector
  // de tres posiciones de las cuentas con tema de marca.
  const executeThemeTransition = (nuevoTema: Tema) => cambiarTemaConTransicion(nuevoTema, direction);

  const handleToggle = () => {
    // En «automático» sin que «system» sea uno de los modos del botón, se
    // parte de lo que se está viendo: si no, el primer toque pasaba a
    // claro y, con el sistema en claro, el botón parecía no hacer nada.
    const modoActual =
      temaGuardadoActual === 'auto'
        ? (modes.includes('system') ? 'system' : esOscuro ? 'dark' : 'light')
        : temaGuardadoActual === 'oscuro'
        ? 'dark'
        : 'light';

    const indexActual = modes.indexOf(modoActual);
    const siguienteIndex = (indexActual + 1) % modes.length;
    const siguienteModo = modes[siguienteIndex];

    const siguienteTema: Tema =
      siguienteModo === 'system'
        ? 'auto'
        : siguienteModo === 'dark'
        ? 'oscuro'
        : 'claro';

    executeThemeTransition(siguienteTema);
  };

  const sizePixels = size === 'sm' ? 32 : size === 'lg' ? 44 : 36;
  const iconSize = size === 'sm' ? 15 : size === 'lg' ? 20 : 17;

  return (
    <button
      type="button"
      suppressHydrationWarning
      className={`tema-boton ${className}`}
      onClick={handleToggle}
      aria-label={
        esOscuro ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'
      }
      title={
        temaGuardadoActual === 'auto'
          ? 'Tema del sistema (automático)'
          : esOscuro
          ? 'Modo oscuro'
          : 'Modo claro'
      }
      style={{
        width: showLabel ? 'auto' : `${sizePixels}px`,
        height: `${sizePixels}px`,
        padding: showLabel ? '0 12px' : undefined,
        gap: showLabel ? '8px' : undefined,
        borderRadius: variant === 'minimal' ? '9999px' : undefined,
        ...style,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transform: 'rotate(0deg)',
          transition: 'transform 0.4s cubic-bezier(0.34, 1.56, 0.64, 1)',
        }}
      >
        {/* El portátil sólo cuando «sistema» es una opción del botón; si
            no, se enseña el sol o la luna, que es lo que se entiende. */}
        {temaGuardadoActual === 'auto' && modes.includes('system') ? (
          <Laptop size={iconSize} />
        ) : esOscuro ? (
          <Sun size={iconSize} />
        ) : (
          <Moon size={iconSize} />
        )}
      </div>

      {showLabel && (
        <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>
          {temaGuardadoActual === 'auto' && modes.includes('system')
            ? 'Sistema'
            : esOscuro
            ? 'Oscuro'
            : 'Claro'}
        </span>
      )}
    </button>
  );
};

export interface ThemeTogglerButtonDemoProps {
  variant?: ThemeTogglerButtonProps['variant'];
  size?: ThemeTogglerButtonProps['size'];
  direction?: ThemeTogglerButtonProps['direction'];
  system?: boolean;
}

export default function ThemeTogglerButtonDemo({
  variant = 'default',
  size = 'md',
  direction = 'bottom-left-to-top-right',
  system = false,
}: ThemeTogglerButtonDemoProps) {
  return (
    <ThemeTogglerButton
      variant={variant}
      size={size}
      direction={direction}
      modes={system ? ['light', 'dark', 'system'] : ['light', 'dark']}
    />
  );
}
