'use client';

/**
 * LA BARRA DE ABAJO EN EL MÓVIL
 *
 * En el móvil, en cuanto el héroe se va por arriba, el botón de «Crear
 * cuenta» deja de verse durante diez pantallas: hasta el cierre no hay
 * otro. Quien se convence a mitad de la página (leyendo la cadena, la
 * contabilidad o las preguntas) tenía que volver arriba a buscarlo.
 *
 * Esta barra aparece al salir del héroe y se esconde al llegar al cierre,
 * que ya tiene sus propios botones (dos llamadas iguales a la vez sobran),
 * y mientras se ve el comprobador, que lleva los suyos.
 * Sólo existe por debajo de 720 px (la CSS la quita en escritorio, donde la
 * barra de arriba siempre lleva «Crear cuenta»).
 *
 * Cuando no se ve está `inert`: ni se alcanza con el tabulador ni la lee
 * el lector de pantalla.
 */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { conOrigen, origenDeBoton } from '@/lib/captacion/origen';

export default function BarraCta({ fuente }: { fuente: string | null }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const heroe = document.querySelector('[data-nav-oscura]');
    const fin = document.querySelector('[data-fin-barra]');
    const comprobador = document.querySelector('#comprobador');
    if (!heroe) return;
    let pasado = false;
    let alFinal = false;
    let enComprobador = false;
    const pintar = () => setVisible(pasado && !alFinal && !enComprobador);
    const ioHeroe = new IntersectionObserver(([e]) => {
      pasado = !e.isIntersecting && e.boundingClientRect.top < 0;
      pintar();
    });
    const ioFin = new IntersectionObserver(([e]) => {
      alFinal = e.isIntersecting || e.boundingClientRect.top < 0;
      pintar();
    });
    // «Se ve» cuando cruza la franja central de la pantalla, no por asomar un borde.
    const ioComprobador = new IntersectionObserver(([e]) => {
      enComprobador = e.isIntersecting;
      pintar();
    }, { rootMargin: '-33% 0px -33% 0px' });
    ioHeroe.observe(heroe);
    if (fin) ioFin.observe(fin);
    if (comprobador) ioComprobador.observe(comprobador);
    return () => {
      ioHeroe.disconnect();
      ioFin.disconnect();
      ioComprobador.disconnect();
    };
  }, []);

  return (
    <div className={`barra-cta ${visible ? 'is-visible' : ''}`} role="region" aria-label="Empezar" inert={!visible}>
      <Link href={conOrigen('/login?modo=registro', origenDeBoton('barra-movil', fuente))} className="barra-cta-pri">
        Crear cuenta gratis
      </Link>
      <a href="#comprobador" className="barra-cta-sec">¿Lo tuyo cumple?</a>
    </div>
  );
}
