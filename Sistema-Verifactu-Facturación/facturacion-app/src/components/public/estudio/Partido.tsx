import { Fragment, createElement, type ReactNode } from 'react';

/**
 * Titular partido en palabras con máscara, para que cada palabra suba
 * desde debajo de su propia línea (el revelado «de estudio»).
 *
 * El texto va como cadena: `\n` es un salto de línea y `*así*` marca la
 * palabra en serif itálica (`.accent-serif`). Se pinta ya partido en el
 * servidor —el HTML es el definitivo y sin JavaScript se lee igual—; la
 * animación la pone `EstudioMotion` sobre `[data-partido] .pt-w`.
 *
 * `entrada` dice quién mueve las palabras:
 *  - `scroll`: suben al entrar en pantalla (EstudioMotion, con GSAP).
 *  - `carga`: suben al cargar la página, sólo con CSS (el héroe: no
 *    espera a que llegue el JavaScript).
 *  - `tinta`: se van entintando según se lee, atadas al scroll.
 *
 * Para lectores de pantalla el titular se anuncia entero (`aria-label`) y
 * las piezas quedan ocultas, que si no se leerían palabra a palabra.
 */
export default function Partido({
  as = 'h2',
  texto,
  className,
  id,
  entrada = 'scroll',
}: {
  as?: 'h1' | 'h2' | 'h3' | 'p';
  texto: string;
  className?: string;
  id?: string;
  entrada?: 'scroll' | 'carga' | 'tinta';
}) {
  const limpio = texto.replace(/\*/g, '').replace(/\n/g, ' ');
  const lineas = texto.split('\n');
  let n = 0;
  // La serif puede abarcar varias palabras (`*mismo día*`), así que el
  // estado se arrastra de una palabra a la siguiente.
  let serif = false;
  const hijos: ReactNode[] = lineas.map((linea, li) => {
    const palabras: ReactNode[] = [];
    // Se parte por espacios y no por asteriscos: la puntuación pegada a una
    // palabra en serif (`*tocar*.`) tiene que viajar en la misma máscara,
    // o el punto se queda suelto con un espacio delante.
    linea.split(/\s+/).filter(Boolean).forEach((token) => {
      const trozos: Array<{ t: string; serif: boolean }> = [];
      token.split('*').forEach((t, j) => {
        if (j > 0) serif = !serif;
        if (t) trozos.push({ t, serif });
      });
      if (!trozos.length) return;
      const i = n++;
      palabras.push(
        <span key={i} className="pt-m" aria-hidden="true">
          <span className="pt-w" style={{ '--i': i } as React.CSSProperties}>
            {trozos.map((tr, k) => (tr.serif ? <span key={k} className="accent-serif">{tr.t}</span> : tr.t))}
          </span>
        </span>,
        ' ',
      );
    });
    return (
      <Fragment key={li}>
        {palabras}
        {li < lineas.length - 1 && <br aria-hidden="true" />}
      </Fragment>
    );
  });
  return createElement(as, { className, id, 'data-partido': entrada, 'aria-label': limpio }, hijos);
}
