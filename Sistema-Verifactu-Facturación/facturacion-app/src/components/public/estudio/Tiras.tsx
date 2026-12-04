'use client';

import { useEffect, useRef } from 'react';
import { CINTA, corta, euros, total } from '@/lib/cintaHero';

/* ------------------------------------------------------------------ *
 * Las dos tiras que cruzan la página al salir del héroe.
 *
 * Detrás, en vino, lo que pide la norma. Delante, en papel térmico, el
 * mismo rollo del héroe ya impreso: los cinco registros de `cintaHero`
 * con su huella real, del más antiguo al más nuevo, cada uno apuntando
 * al siguiente.
 *
 * Corren solas, en sentidos opuestos, y el scroll las empuja: bajar
 * rápido las acelera y subir les da la vuelta. Es un `requestAnimationFrame`
 * que sólo escribe un `transform` por tira, se para fuera de pantalla y
 * no existe con `prefers-reduced-motion` (las tiras se quedan quietas,
 * que como franja tipográfica se leen igual).
 *
 * Es decoración: todo lo que dicen ya está en la página, así que va
 * oculta a lectores de pantalla.
 * ------------------------------------------------------------------ */

const NORMA = ['Ley 11/2021', 'RD 1007/2023', 'Orden HAC/1177/2024', 'Huella SHA-256', 'Código QR', 'Veri*Factu'];

/** Copias del contenido en cada pista: con tres, ni una pantalla de 2560 px ve el final. */
const COPIAS = 3;

/** Del más antiguo al más nuevo, que es el orden en que se encadenan. */
const REGISTROS = [...CINTA].reverse();

function Norma() {
  return (
    <>
      {NORMA.map((t) => (
        <span key={t} className="tira-item">
          {t}
          <span className="tira-sello" />
        </span>
      ))}
    </>
  );
}

function Papel() {
  return (
    <>
      {REGISTROS.map((r) => (
        <span key={r.num} className="tira-item tira-item--papel">
          <b>{r.num}</b>
          <span>{euros(total(r.base))} €</span>
          <span className="tira-huella">{corta(r.huella)}</span>
          <span className="tira-flecha">→</span>
        </span>
      ))}
    </>
  );
}

export default function Tiras() {
  const caja = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = caja.current;
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const pistas = Array.from(el.querySelectorAll<HTMLElement>('[data-tira]')).map((p) => ({
      p,
      sentido: Number(p.dataset.tira) || 1,
      x: 0,
      mitad: 0,
    }));
    const medir = () => pistas.forEach((t) => { t.mitad = t.p.scrollWidth / COPIAS; });
    medir();
    const ro = new ResizeObserver(medir);
    pistas.forEach((t) => ro.observe(t.p));

    let visible = false;
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
    io.observe(el);

    // Velocidad de crucero en px/s y lo que añade el scroll. `empuje` se
    // amortigua cada fotograma para que la tira frene sola al parar.
    const CRUCERO = 38;
    let direccion = 1;
    let empuje = 0;
    let ultimoY = window.scrollY;
    let ultimoT = performance.now();
    let raf = 0;

    const paso = (t: number) => {
      const dt = Math.min(0.05, (t - ultimoT) / 1000);
      ultimoT = t;
      const y = window.scrollY;
      const dy = y - ultimoY;
      ultimoY = y;
      if (dy !== 0) direccion = dy > 0 ? 1 : -1;
      // px de scroll por segundo → px de tira por segundo, con techo.
      const v = dt > 0 ? Math.min(2400, Math.abs(dy) / dt) : 0;
      empuje += (v * 0.32 - empuje) * Math.min(1, dt * 6);
      if (visible) {
        for (const tira of pistas) {
          if (!tira.mitad) continue;
          tira.x -= tira.sentido * direccion * (CRUCERO + empuje) * dt;
          // Envolver: el contenido va repetido, así que al recorrer una
          // copia entera se vuelve al principio sin salto visible.
          if (tira.x <= -tira.mitad) tira.x += tira.mitad;
          if (tira.x > 0) tira.x -= tira.mitad;
          tira.p.style.transform = `translate3d(${tira.x.toFixed(2)}px,0,0)`;
        }
      }
      raf = requestAnimationFrame(paso);
    };
    raf = requestAnimationFrame(paso);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      pistas.forEach((t) => { t.p.style.transform = ''; });
    };
  }, []);

  return (
    <div className="tiras" ref={caja} aria-hidden="true">
      <div className="tira tira--vino">
        <div className="tira-pista" data-tira="1">
          <Norma />
          <Norma />
          <Norma />
        </div>
      </div>
      <div className="tira tira--papel">
        <div className="tira-pista" data-tira="-1">
          <Papel />
          <Papel />
          <Papel />
        </div>
      </div>
    </div>
  );
}
