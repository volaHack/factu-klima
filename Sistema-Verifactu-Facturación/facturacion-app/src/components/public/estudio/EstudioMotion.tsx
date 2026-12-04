'use client';

import { useLayoutEffect } from 'react';
import gsap from 'gsap';
import { DrawSVGPlugin } from 'gsap/DrawSVGPlugin';
import { ScrambleTextPlugin } from 'gsap/ScrambleTextPlugin';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';

/* ------------------------------------------------------------------ *
 * El movimiento de las páginas públicas (home, precios, instalar).
 *
 * Un solo componente, sin marcado propio: lee atributos `data-*` que la
 * página pone en su HTML y anima lo que encuentra. Así la página se
 * pinta entera en el servidor, se lee igual sin JavaScript y todo el
 * movimiento vive en un sitio que se puede apagar de golpe.
 *
 *   [data-partido="scroll"]  titular cuyas palabras suben de su máscara
 *   [data-partido="tinta"]   frase que se entinta palabra a palabra al leerla
 *   [data-sube]              bloque que sube y aparece ("hijos": sus hijos, en cascada)
 *   [data-camara]            la foto de los oficios: la cámara va a cada objeto
 *   [data-libro]             el libro diario: se asienta, cuenta y cuadra
 *   [data-pista]             las capacidades, en un riel horizontal clavado
 *   [data-cortina]           foto que se abre de un recorte redondeado a sangre
 *   [data-acerca]            bloque que se acerca a la cámara al entrar
 *   [data-iman]              botón que se deja atraer por el puntero
 *   [data-foco]              tarjeta con luz bajo el puntero y un leve giro 3D ("luz": sin giro)
 *   [data-dibuja]            los trazos de sus iconos se dibujan, en orden
 *   [data-reglas]            cada hijo traza su regla de arriba y su texto sube
 *   [data-tacha]             antes/después: lo viejo se tacha mientras lo nuevo se enciende
 *   [data-expande]           fondo que pasa de tarjeta a sangre (anima --abre de 0 a 1)
 *   [data-descifra]          texto corto que se descifra al aparecer
 *   [data-sincro]            el móvil de /instalar: sin conexión → subiendo → al día
 *   [data-giro]              objeto que gira en 3D según pasa por la pantalla
 *   [data-paralaje]          se desplaza a otra velocidad que el scroll (px)
 *
 * Scroll suave con Lenis, atado al reloj de GSAP para que ScrollTrigger y
 * el scroll lean el mismo fotograma.
 *
 * Arranque sin parpadeo: el guion del <head> (tema.ts) marca
 * `<html data-estudio="on">` antes de pintar, y la CSS deja ya en su
 * sitio de salida lo que va a entrar. Aquí, en el mismo tick, GSAP fija
 * esos estados en línea y la marca pasa a `listo`. Si este componente no
 * llega a montarse, el guion la apaga a los cuatro segundos y la página
 * queda quieta y entera.
 *
 * Con `prefers-reduced-motion` no se hace nada: ni Lenis, ni GSAP.
 *
 * Va en un efecto de maquetación (antes de pintar): al llegar a una de
 * estas páginas navegando desde otra, no hay guion del <head> que las
 * esconda, y GSAP tiene que poner sus estados de salida antes del primer
 * fotograma o se vería todo entero, desaparecer y volver a entrar.
 * ------------------------------------------------------------------ */

const ESCRITORIO = '(min-width: 901px)';
const PISTA = '(min-width: 1024px)';
const PUNTERO = '(hover: hover) and (pointer: fine)';

const cifra = (n: number) => n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function EstudioMotion() {
  useLayoutEffect(() => {
    const raiz = document.documentElement;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      delete raiz.dataset.estudio;
      return;
    }

    gsap.registerPlugin(ScrollTrigger, DrawSVGPlugin, ScrambleTextPlugin);
    ScrollTrigger.config({ ignoreMobileResize: true });

    // `allowNestedScroll`: dentro de lo que tiene su propio scroll (una
    // ventana modal, un desplegable largo) la rueda lo mueve a él, no a la
    // página de detrás.
    const lenis = new Lenis({ lerp: 0.095, smoothWheel: true, anchors: true, allowNestedScroll: true });
    lenis.on('scroll', ScrollTrigger.update);
    const latido = (t: number) => lenis.raf(t * 1000);
    gsap.ticker.add(latido);
    gsap.ticker.lagSmoothing(0);

    const limpiezas: Array<() => void> = [];
    const mm = gsap.matchMedia();

    // La CSS suelta sus estados de salida y GSAP pone los suyos, todo en
    // este mismo tick: el navegador no llega a pintar nada entre medias.
    // Tiene que ir ANTES de crear las animaciones: un `from()` toma como
    // destino el estado actual, y con la marca en «on» ese estado es el
    // escondido. También la maqueta del riel y la cámara depende de esta
    // marca, y tienen que medir con ella puesta.
    raiz.dataset.estudio = 'listo';

    const ctx = gsap.context(() => {
      /* ── Titulares: cada palabra sube desde debajo de su línea ── */
      gsap.utils.toArray<HTMLElement>('[data-partido="scroll"]').forEach((h) => {
        gsap.from(h.querySelectorAll('.pt-w'), {
          yPercent: 118,
          rotate: 5,
          duration: 1.15,
          ease: 'expo.out',
          stagger: 0.06,
          scrollTrigger: { trigger: h, start: 'top 88%', once: true },
        });
      });

      /* ── La frase que se entinta según se lee ── */
      gsap.utils.toArray<HTMLElement>('[data-partido="tinta"]').forEach((p) => {
        gsap.fromTo(
          p.querySelectorAll('.pt-w'),
          { opacity: 0.14 },
          {
            opacity: 1,
            ease: 'none',
            stagger: 0.12,
            scrollTrigger: { trigger: p, start: 'top 82%', end: 'bottom 42%', scrub: true },
          },
        );
      });

      /* ── Bloques que suben ── */
      gsap.utils.toArray<HTMLElement>('[data-sube]').forEach((el) => {
        const objetivos = el.dataset.sube === 'hijos' ? Array.from(el.children) : el;
        gsap.from(objetivos, {
          y: 44,
          opacity: 0,
          duration: 1.1,
          ease: 'power3.out',
          stagger: 0.09,
          scrollTrigger: { trigger: el, start: 'top 88%', once: true },
        });
      });

      /* ── Cortina: de un recorte redondeado a la foto a sangre ── */
      // `data-cortina="suave"`: para una foto que se queda como tarjeta, con
      // sus esquinas, en vez de abrirse a sangre.
      gsap.utils.toArray<HTMLElement>('[data-cortina]').forEach((c) => {
        const img = c.querySelector('img');
        const suave = c.dataset.cortina === 'suave';
        const tl = gsap.timeline({
          scrollTrigger: { trigger: c, start: 'top 88%', end: suave ? 'top 30%' : 'top 18%', scrub: true },
        });
        tl.fromTo(
          c,
          { clipPath: suave ? 'inset(12% 14% 12% 14% round 44px)' : 'inset(14% 9% 14% 9% round 32px)' },
          { clipPath: suave ? 'inset(0% 0% 0% 0% round 24px)' : 'inset(0% 0% 0% 0% round 0px)', ease: 'none' },
        );
        if (img) tl.fromTo(img, { scale: 1.22 }, { scale: 1, ease: 'none' }, 0);
      });

      /* ── El libro diario: se asienta, las cifras corren y cuadra ── */
      gsap.utils.toArray<HTMLElement>('[data-libro]').forEach((libro) => {
        const tl = gsap.timeline({ scrollTrigger: { trigger: libro, start: 'top 74%', once: true } });
        tl.from(libro.querySelectorAll('.home-conta-asiento-cab, tr'), {
          opacity: 0,
          x: -18,
          duration: 0.7,
          ease: 'power3.out',
          stagger: 0.07,
        });
        libro.querySelectorAll<HTMLElement>('[data-cifra]').forEach((el) => {
          const fin = Number(el.dataset.cifra);
          if (!Number.isFinite(fin)) return;
          const n = { v: 0 };
          el.textContent = cifra(0);
          tl.to(
            n,
            { v: fin, duration: 1.2, ease: 'power2.out', onUpdate: () => { el.textContent = cifra(n.v); } },
            0.25,
          );
        });
        const sello = libro.querySelector('.home-conta-cuadra');
        if (sello) {
          tl.from(sello, { scale: 1.8, rotate: -9, opacity: 0, duration: 0.75, ease: 'back.out(2.2)' }, '-=0.15');
        }
      });

      /* ── Trazos que se dibujan (las marcas de la comparativa, los ✓) ── */
      gsap.utils.toArray<HTMLElement>('[data-dibuja]').forEach((caja) => {
        const trazos = caja.querySelectorAll('svg path, svg polyline, svg line');
        if (!trazos.length) return;
        gsap.fromTo(
          trazos,
          { drawSVG: '0%' },
          {
            drawSVG: '100%',
            duration: 0.55,
            ease: 'power2.inOut',
            stagger: { each: Number(caja.dataset.dibuja) || 0.03 },
            scrollTrigger: { trigger: caja, start: 'top 78%', once: true },
          },
        );
      });

      /* ── Fichas con regla: la línea se traza y el texto sube ── */
      gsap.utils.toArray<HTMLElement>('[data-reglas]').forEach((caja) => {
        const hijos = Array.from(caja.children) as HTMLElement[];
        const tl = gsap.timeline({ scrollTrigger: { trigger: caja, start: 'top 82%', once: true } });
        tl.fromTo(hijos, { '--regla': 0 }, { '--regla': 1, duration: 1, ease: 'expo.inOut', stagger: 0.07 }, 0);
        tl.from(
          hijos.flatMap((h) => Array.from(h.children)),
          { y: 18, opacity: 0, duration: 0.8, ease: 'power3.out', stagger: 0.035 },
          0.2,
        );
      });

      /* ── Antes y después: cada pega vieja se tacha y su arreglo se enciende ── */
      gsap.utils.toArray<HTMLElement>('[data-tacha]').forEach((caja) => {
        const viejos = Array.from(caja.querySelectorAll<HTMLElement>('[data-tacha-de] > li'));
        const nuevos = Array.from(caja.querySelectorAll<HTMLElement>('[data-tacha-a] > li'));
        const tl = gsap.timeline({
          defaults: { ease: 'none' },
          scrollTrigger: { trigger: caja, start: 'top 72%', end: 'bottom 55%', scrub: 0.6 },
        });
        viejos.forEach((li, i) => {
          const t = i * 0.6;
          tl.fromTo(li, { '--tacha': 0, opacity: 1 }, { '--tacha': 1, opacity: 0.5, duration: 0.6 }, t);
          const par = nuevos[i];
          if (!par) return;
          tl.fromTo(par, { opacity: 0.18, x: -10 }, { opacity: 1, x: 0, duration: 0.6 }, t + 0.25);
          const marca = par.querySelectorAll('svg path, svg polyline');
          if (marca.length) tl.fromTo(marca, { drawSVG: '0%' }, { drawSVG: '100%', duration: 0.4 }, t + 0.4);
        });
      });

      /* ── Fondo que pasa de tarjeta a sangre ── */
      gsap.utils.toArray<HTMLElement>('[data-expande]').forEach((el) => {
        gsap.fromTo(
          el,
          { '--abre': 0 },
          {
            '--abre': 1,
            ease: 'none',
            scrollTrigger: { trigger: el, start: 'top 92%', end: 'top 28%', scrub: true },
          },
        );
      });

      /* ── Código que se descifra al aparecer ── */
      gsap.utils.toArray<HTMLElement>('[data-descifra]').forEach((el) => {
        const texto = el.textContent ?? '';
        if (!texto) return;
        gsap.to(el, {
          duration: 1.3,
          delay: 0.5,
          ease: 'none',
          scrambleText: { text: texto, chars: 'ABCDEFGHKLMNPRSTXZ0123456789', revealDelay: 0.35, speed: 0.55 },
          scrollTrigger: { trigger: el, start: 'top 92%', once: true },
        });
      });

      /* ── Objetos que giran en 3D según cruzan la pantalla ── */
      gsap.utils.toArray<HTMLElement>('[data-giro]').forEach((el) => {
        gsap.fromTo(
          el,
          { rotationY: -18, rotationX: 7, transformPerspective: 1300 },
          {
            rotationY: 12,
            rotationX: -5,
            ease: 'none',
            scrollTrigger: { trigger: el, start: 'clamp(top bottom)', end: 'clamp(bottom top)', scrub: 0.8 },
          },
        );
      });

      /* ── Paralaje: otra velocidad que la del scroll ── */
      gsap.utils.toArray<HTMLElement>('[data-paralaje]').forEach((el) => {
        const px = Number(el.dataset.paralaje) || 0;
        if (!px) return;
        gsap.fromTo(
          el,
          { y: 0 },
          {
            y: px,
            ease: 'none',
            scrollTrigger: { trigger: el, start: 'clamp(top bottom)', end: 'clamp(bottom top)', scrub: true },
          },
        );
      });

      /* ── El móvil de /instalar se queda sin línea, sube y se pone al día ──
         La fase la marca el scroll, no un reloj: sin conexión al llegar,
         subiendo a mitad del texto, todo sincronizado al acabarlo. */
      gsap.utils.toArray<HTMLElement>('[data-sincro]').forEach((escena) => {
        const tramo = escena.closest('section') ?? escena;
        const fase = (p: number) => {
          const f = p < 0.36 ? 'off' : p < 0.64 ? 'sube' : 'ok';
          if (escena.dataset.fase !== f) escena.dataset.fase = f;
        };
        ScrollTrigger.create({
          trigger: tramo,
          start: 'top 55%',
          end: 'bottom 75%',
          onUpdate: (st) => fase(st.progress),
          onRefresh: (st) => fase(st.progress),
        });
      });

      /* ── El cierre se acerca a la cámara ── */
      gsap.utils.toArray<HTMLElement>('[data-acerca]').forEach((el) => {
        gsap.fromTo(
          el,
          { scale: 0.88, y: 48 },
          {
            scale: 1,
            y: 0,
            ease: 'none',
            scrollTrigger: { trigger: el, start: 'top bottom', end: 'top 38%', scrub: true },
          },
        );
      });
    });

    /* ── Escritorio: la cámara de los oficios ──
       Un solo plano de la foto del mostrador. Según se leen los tres
       pasos, la cámara va al objeto de cada uno (el rollo, los albaranes,
       el datáfono): se centra en él y lo encuadra, como haría un operador. */
    mm.add(ESCRITORIO, () => {
      const escena = document.querySelector<HTMLElement>('[data-camara]');
      const pasos = document.querySelector<HTMLElement>('[data-camara-pasos]');
      const img = escena?.querySelector('img');
      if (!escena || !pasos || !img) return;

      const planos = Array.from(pasos.querySelectorAll<HTMLElement>('[data-plano]'));
      const tl = gsap.timeline({
        defaults: { ease: 'power2.inOut' },
        scrollTrigger: { trigger: pasos, start: 'top 55%', end: 'bottom 55%', scrub: 0.9 },
      });
      planos.forEach((li, i) => {
        const s = Number(li.dataset.s) || 1.6;
        const px = Number(li.dataset.x) || 0.5;
        const py = Number(li.dataset.y) || 0.5;
        // Lo que puede moverse la foto sin enseñar su borde.
        const tope = ((s - 1) / 2) * 100;
        const lleva = (p: number) => gsap.utils.clamp(-tope, tope, -s * (p - 0.5) * 100);
        tl.to(img, { scale: s, xPercent: lleva(px), yPercent: lleva(py), duration: 0.55 });
        tl.to({}, { duration: 0.45 });

        ScrollTrigger.create({
          trigger: li,
          start: 'top 55%',
          end: 'bottom 55%',
          onToggle: (self) => {
            li.classList.toggle('es-activo', self.isActive);
            if (self.isActive) escena.dataset.paso = String(i + 1);
            else if (i === 0 && self.direction < 0) delete escena.dataset.paso;
          },
        });
      });

      return () => {
        delete escena.dataset.paso;
        planos.forEach((li) => li.classList.remove('es-activo'));
      };
    });

    /* ── Escritorio ancho: las capacidades en un riel horizontal ── */
    mm.add(PISTA, () => {
      const sec = document.querySelector<HTMLElement>('[data-pista]');
      const riel = sec?.querySelector<HTMLElement>('[data-pista-riel]');
      const ventana = sec?.querySelector<HTMLElement>('[data-pista-ventana]');
      const barra = sec?.querySelector<HTMLElement>('[data-pista-barra]');
      if (!sec || !riel || !ventana) return;

      const recorrido = () => Math.max(0, riel.scrollWidth - ventana.clientWidth);
      const mover = gsap.to(riel, {
        x: () => -recorrido(),
        ease: 'none',
        scrollTrigger: {
          trigger: sec,
          start: 'top top',
          end: () => `+=${recorrido()}`,
          pin: true,
          scrub: 0.7,
          // El riel mete un espaciador de pin: todo lo que va debajo tiene
          // que medirse después de él.
          refreshPriority: 1,
          anticipatePin: 1,
          invalidateOnRefresh: true,
        },
      });
      if (barra) {
        gsap.fromTo(
          barra,
          { scaleX: 0 },
          {
            scaleX: 1,
            ease: 'none',
            scrollTrigger: {
              trigger: sec,
              start: 'top top',
              end: () => `+=${recorrido()}`,
              scrub: true,
              invalidateOnRefresh: true,
              refreshPriority: 1,
            },
          },
        );
      }
      // Cada capacidad se «firma» al pasar por el centro del riel.
      riel.querySelectorAll<HTMLElement>('.home-capacidades-item').forEach((item) => {
        const regla = item.querySelector('.home-capacidades-regla');
        if (regla) {
          gsap.fromTo(
            regla,
            { scaleX: 0 },
            {
              scaleX: 1,
              ease: 'none',
              scrollTrigger: { trigger: item, containerAnimation: mover, start: 'left 88%', end: 'left 48%', scrub: true },
            },
          );
        }
      });
    });

    /* ── Botones con imán (sólo con ratón) ── */
    mm.add(PUNTERO, () => {
      const quitar: Array<() => void> = [];
      document.querySelectorAll<HTMLElement>('[data-iman]').forEach((b) => {
        const ax = gsap.quickTo(b, 'x', { duration: 0.5, ease: 'power3.out' });
        const ay = gsap.quickTo(b, 'y', { duration: 0.5, ease: 'power3.out' });
        const mueve = (e: PointerEvent) => {
          const r = b.getBoundingClientRect();
          ax((e.clientX - (r.left + r.width / 2)) * 0.28);
          ay((e.clientY - (r.top + r.height / 2)) * 0.36);
        };
        const suelta = () => gsap.to(b, { x: 0, y: 0, duration: 0.9, ease: 'elastic.out(1, 0.42)' });
        b.addEventListener('pointermove', mueve);
        b.addEventListener('pointerleave', suelta);
        quitar.push(() => {
          b.removeEventListener('pointermove', mueve);
          b.removeEventListener('pointerleave', suelta);
          gsap.set(b, { clearProps: 'transform' });
        });
      });

      // La luz sigue al puntero por dentro de la tarjeta (la pinta la CSS
      // con --fx/--fy) y la tarjeta se inclina hacia él, poco: es papel
      // sobre una mesa, no una carta de juego.
      document.querySelectorAll<HTMLElement>('[data-foco]').forEach((el) => {
        const gira = el.dataset.foco !== 'luz';
        const MAX = 4.5;
        // El giro se prepara al primer roce, no al montar: GSAP lee el
        // transform que haya en ese momento, y si la tarjeta todavía está
        // en su animación de llegada (CSS) se quedaría con ese estado a
        // medias pegado en línea.
        let rx: ((v: number) => void) | null = null;
        let ry: ((v: number) => void) | null = null;
        const llegando = () => el.getAnimations().some((a) => a.playState === 'running');
        const mueve = (e: PointerEvent) => {
          const r = el.getBoundingClientRect();
          const px = (e.clientX - r.left) / r.width;
          const py = (e.clientY - r.top) / r.height;
          el.style.setProperty('--fx', `${(px * 100).toFixed(1)}%`);
          el.style.setProperty('--fy', `${(py * 100).toFixed(1)}%`);
          if (!gira || llegando()) return;
          if (!rx || !ry) {
            gsap.set(el, { transformPerspective: 1100 });
            rx = gsap.quickTo(el, 'rotationX', { duration: 0.7, ease: 'power3.out' });
            ry = gsap.quickTo(el, 'rotationY', { duration: 0.7, ease: 'power3.out' });
          }
          rx((0.5 - py) * 2 * MAX);
          ry((px - 0.5) * 2 * MAX);
        };
        const entra = () => { el.dataset.focoVivo = ''; };
        const sale = () => {
          delete el.dataset.focoVivo;
          if (rx) gsap.to(el, { rotationX: 0, rotationY: 0, duration: 1.1, ease: 'elastic.out(1, 0.5)', overwrite: 'auto' });
        };
        el.addEventListener('pointermove', mueve);
        el.addEventListener('pointerenter', entra);
        el.addEventListener('pointerleave', sale);
        quitar.push(() => {
          el.removeEventListener('pointermove', mueve);
          el.removeEventListener('pointerenter', entra);
          el.removeEventListener('pointerleave', sale);
          delete el.dataset.focoVivo;
          if (rx) gsap.set(el, { clearProps: 'transform' });
        });
      });
      return () => quitar.forEach((q) => q());
    });

    ScrollTrigger.sort();
    ScrollTrigger.refresh();

    // Cuando la página cambia de alto (se abre una pregunta, carga una
    // fuente, la cadena se rompe y se recoloca) hay que volver a medir.
    let espera = 0;
    let alto = document.body.scrollHeight;
    const ro = new ResizeObserver(() => {
      window.clearTimeout(espera);
      espera = window.setTimeout(() => {
        const ahora = document.body.scrollHeight;
        if (ahora !== alto) {
          alto = ahora;
          ScrollTrigger.refresh();
        }
      }, 160);
    });
    ro.observe(document.body);
    limpiezas.push(() => { ro.disconnect(); window.clearTimeout(espera); });

    // Entrar con un ancla (/#contabilidad, /#cadena): el navegador salta
    // antes de que exista el espaciador del riel y de que ScrollTrigger
    // mida, así que el destino se ha movido cuando el salto termina. Se
    // recoloca aquí, y otra vez al acabar de cargar si nadie ha tocado
    // el scroll entre medias.
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (id) {
      let colocadoEn = -1;
      const alAncla = () => {
        const destino = document.getElementById(id);
        if (!destino) return;
        if (colocadoEn >= 0 && Math.abs(window.scrollY - colocadoEn) > 2) return;
        lenis.scrollTo(destino, { immediate: true, force: true });
        colocadoEn = window.scrollY;
      };
      const raf = requestAnimationFrame(alAncla);
      const alCargar = () => alAncla();
      if (document.readyState !== 'complete') window.addEventListener('load', alCargar, { once: true });
      limpiezas.push(() => { cancelAnimationFrame(raf); window.removeEventListener('load', alCargar); });
    }

    return () => {
      limpiezas.forEach((l) => l());
      mm.revert();
      ctx.revert();
      gsap.ticker.remove(latido);
      gsap.ticker.lagSmoothing(500, 33);
      lenis.destroy();
      delete raiz.dataset.estudio;
    };
  }, []);

  return null;
}
