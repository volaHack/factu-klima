/**
 * EL CAMBIO DE TEMA CON SU ANIMACIÓN
 *
 * Al cambiar de esquema, el nuevo se abre como un círculo que crece desde
 * un punto de la pantalla (la esquina, o el botón que se ha tocado) hasta
 * cubrirla entera. Es la misma animación para el botón de dos posiciones y
 * para el selector de tres, y vive aquí para que no haya dos copias.
 *
 * Usa las View Transitions del navegador, que hacen una foto de la pantalla
 * antes y otra después del cambio. Donde no existen se superpone un velo del
 * color nuevo que se abre igual, y quien ha pedido menos movimiento no ve
 * animación: el esquema cambia sin más.
 */
import { guardarTema, type Tema } from './tema';

export type OrigenDeLaTransicion =
  | 'bottom-left-to-top-right'
  | 'top-right-to-bottom-left'
  | 'radial'
  | 'auto'
  | { x: number; y: number };

/** Mientras corre una transición no se admite otra: se solaparían las fotos. */
let enCurso = false;

/** El color del velo de reserva, el del fondo del esquema al que se va. */
function colorDelVelo(nuevo: Tema): string {
  if (nuevo === 'marca') return '#2a2229';
  const oscuro = nuevo === 'oscuro' || (nuevo === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  return oscuro ? '#0f1012' : '#f3f4f6';
}

function puntoDeOrigen(origen: OrigenDeLaTransicion): { x: number; y: number } {
  if (typeof origen === 'object') return origen;
  if (origen === 'top-right-to-bottom-left') return { x: window.innerWidth, y: 0 };
  if (origen === 'radial') return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  // Por defecto, la esquina inferior izquierda.
  return { x: 0, y: window.innerHeight };
}

export async function cambiarTemaConTransicion(
  nuevo: Tema,
  origen: OrigenDeLaTransicion = 'bottom-left-to-top-right',
): Promise<void> {
  if (enCurso) return;
  enCurso = true;

  try {
    const menosMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (menosMovimiento) {
      guardarTema(nuevo);
      return;
    }

    const { x, y } = puntoDeOrigen(origen);
    const radioFinal = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );

    // En una constante y no en el `if`: así TypeScript no estrecha `document`
    // a «nunca» en la rama de reserva (para él, el navegador siempre las tiene).
    const conViewTransitions = 'startViewTransition' in document;
    if (conViewTransitions) {
      try {
        const transicion = (
          document as unknown as {
            startViewTransition: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> };
          }
        ).startViewTransition(() => {
          guardarTema(nuevo);
        });

        await transicion.ready;

        const animacion = document.documentElement.animate(
          {
            clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radioFinal}px at ${x}px ${y}px)`],
          },
          {
            duration: 480,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            pseudoElement: '::view-transition-new(root)',
          },
        );
        await animacion.finished;
      } catch {
        guardarTema(nuevo);
      }
      return;
    }

    // Sin View Transitions: un velo del color nuevo que se abre y, al
    // terminar, deja paso a la pantalla ya cambiada.
    try {
      const velo = document.createElement('div');
      velo.style.position = 'fixed';
      velo.style.inset = '0';
      velo.style.zIndex = '999999';
      velo.style.pointerEvents = 'none';
      velo.style.backgroundColor = colorDelVelo(nuevo);
      velo.style.clipPath = `circle(0px at ${x}px ${y}px)`;
      velo.style.transition = 'clip-path 450ms cubic-bezier(0.22, 1, 0.36, 1)';
      document.body.appendChild(velo);

      // Forzar el cálculo de estilos para que la transición parta de cero.
      void velo.offsetHeight;
      velo.style.clipPath = `circle(${radioFinal}px at ${x}px ${y}px)`;

      await new Promise(resolver => setTimeout(resolver, 450));
      guardarTema(nuevo);
      velo.remove();
    } catch {
      guardarTema(nuevo);
    }
  } finally {
    enCurso = false;
  }
}
