'use client';

import { useSyncExternalStore, useState, useEffect, useRef, type KeyboardEvent, type CSSProperties } from 'react';
import { Sun, Moon, Sparkles } from 'lucide-react';
import { leerTemaEnServidor, leerTemaVisible, suscribirseAlTema, type Tema } from '@/lib/tema';
import { cambiarTemaConTransicion } from '@/lib/transicionTema';
import { obtenerMosaico } from '@/lib/marcaFondo';
import { SIN_MARCA, leerMarca, suscribirseALaMarca } from '@/lib/marca';

type Posicion = 'claro' | 'marca' | 'oscuro';
const POSICIONES: Posicion[] = ['claro', 'marca', 'oscuro'];
const TEMA_DE: Record<Posicion, Tema> = { claro: 'claro', marca: 'marca', oscuro: 'oscuro' };

/** «Montado» no cambia nunca después de hidratar: no hay nada a lo que suscribirse. */
const sinSuscripcion = () => () => {};

/**
 * EL SELECTOR DE TRES POSICIONES: CLARO · MARCA · OSCURO
 *
 * Sustituye al botón de dos posiciones en las cuentas con tema de marca. La
 * posición del medio lleva el logotipo de la empresa —pintado del color del
 * texto, para que se lea igual sobre claro que sobre oscuro— y deja ver, con
 * sólo mirar el selector, que ahí hay algo hecho para esa cuenta.
 *
 * Es un grupo de radios y no un botón que va rotando: con tres estados, quien
 * mira necesita ver cuál es el actual y poder saltar al que quiere sin pasar
 * por el del medio.
 */
export default function SelectorTemaMarca() {
  const visible = useSyncExternalStore(suscribirseAlTema, leerTemaVisible, leerTemaEnServidor);
  const marca = useSyncExternalStore(suscribirseALaMarca, leerMarca, () => SIN_MARCA);
  const montado = useSyncExternalStore(sinSuscripcion, () => true, () => false);
  const grupo = useRef<HTMLDivElement>(null);

  // La silueta del logotipo para la miniatura del medio. Sale del mismo
  // proceso que el fondo (se prepara una sola vez); aquí sólo se usa la
  // miniatura.
  const [miniatura, setMiniatura] = useState<{ para: string; url: string } | null>(null);
  useEffect(() => {
    if (!marca.logoUrl) return;
    let vivo = true;
    obtenerMosaico(marca.logoUrl).then(m => {
      if (m && vivo) setMiniatura({ para: marca.logoUrl, url: m.miniatura });
    });
    return () => { vivo = false; };
  }, [marca.logoUrl]);
  const urlMiniatura = miniatura && miniatura.para === marca.logoUrl ? miniatura.url : null;

  // Antes de hidratar no se sabe qué hay guardado: se pinta el claro.
  const actual: Posicion = montado ? visible : 'claro';
  const nombre = marca.nombre || 'la empresa';

  const elegir = (posicion: Posicion, origen?: HTMLElement | null) => {
    if (posicion === actual) return;
    const caja = origen?.getBoundingClientRect();
    void cambiarTemaConTransicion(
      TEMA_DE[posicion],
      caja ? { x: caja.left + caja.width / 2, y: caja.top + caja.height / 2 } : 'top-right-to-bottom-left',
    );
  };

  // Flechas, como en cualquier grupo de radios: se mueve y se elige a la vez.
  const alTeclear = (e: KeyboardEvent<HTMLDivElement>) => {
    const paso = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!paso) return;
    e.preventDefault();
    const siguiente = POSICIONES[(POSICIONES.indexOf(actual) + paso + POSICIONES.length) % POSICIONES.length];
    const boton = grupo.current?.querySelector<HTMLElement>(`[data-posicion="${siguiente}"]`);
    elegir(siguiente, boton);
    boton?.focus();
  };

  const rotulo: Record<Posicion, string> = {
    claro: 'Tema claro',
    marca: `Tema ${nombre}`,
    oscuro: 'Tema oscuro',
  };

  return (
    <div
      ref={grupo}
      className="tema-trio"
      role="radiogroup"
      aria-label="Tema de la aplicación"
      data-posicion={actual}
      onKeyDown={alTeclear}
      suppressHydrationWarning
    >
      <span className="tema-trio-pulgar" aria-hidden="true" />
      {POSICIONES.map(posicion => (
        <button
          key={posicion}
          type="button"
          role="radio"
          aria-checked={actual === posicion}
          aria-label={rotulo[posicion]}
          title={rotulo[posicion]}
          data-posicion={posicion}
          tabIndex={actual === posicion ? 0 : -1}
          className="tema-trio-boton"
          onClick={e => elegir(posicion, e.currentTarget)}
        >
          {posicion === 'claro' && <Sun size={16} aria-hidden="true" />}
          {posicion === 'oscuro' && <Moon size={16} aria-hidden="true" />}
          {posicion === 'marca' && (urlMiniatura ? (
            <span
              className="tema-trio-logo"
              aria-hidden="true"
              style={{ '--logo': `url("${urlMiniatura}")` } as CSSProperties}
            />
          ) : (
            <Sparkles size={16} aria-hidden="true" />
          ))}
        </button>
      ))}
    </div>
  );
}
