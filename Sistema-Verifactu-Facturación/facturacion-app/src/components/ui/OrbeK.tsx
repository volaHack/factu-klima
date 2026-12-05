'use client';

import { useEffect, useRef } from 'react';

/* ------------------------------------------------------------------ *
 * LA K QUE PIENSA
 *
 * La cara del asistente mientras piensa: la K de KlimaFacturas hecha de
 * puntos, en 3D, con luces que la recorren. Es la versión de la casa del
 * «orbe de puntos» (MorphOrb): en vez de una esfera, el logotipo.
 *
 * La forma NO se dibuja aquí. Sale del archivo oficial de la marca
 * (`/klima-mark.svg`): se leen sus trazos, se convierten en `Path2D` y se
 * muestrean en una rejilla. Si un día cambia el logotipo, cambia la K.
 * El trazo claro es la K; el rosa, la chispa (que se queda siempre rosa).
 *
 * Fases (prop `fase`):
 *  - espera    invisible (mientras vuela la bola desde el botón de enviar)
 *  - monta     los puntos llegan de arriba abajo y la K se asienta
 *  - piensa    gira despacio y las luces la recorren (`programa` elige cuál)
 *  - resuelve  se tiñe de rosa de arriba abajo, se condensa en un remolino
 *              y desaparece; al terminar llama a `alTerminar`
 *  - quieta    entera y tranquila (la bienvenida)
 *
 * Rendimiento y navegadores: un solo <canvas> 2D (Chrome, Firefox,
 * Safari, Edge), DPR hasta 2, colores precalculados, sin asignaciones
 * por fotograma. El bucle se para cuando no hay nada que pintar, cuando
 * la pestaña está oculta (rAF) y cuando el lienzo sale de pantalla.
 * Con `prefers-reduced-motion` no gira ni corre: sólo funde.
 * ------------------------------------------------------------------ */

export type FaseOrbe = 'espera' | 'monta' | 'piensa' | 'resuelve' | 'quieta';

interface Muestras {
  n: number;
  x: Float32Array; y: Float32Array; z: Float32Array;
  /** 0 arriba, 1 abajo: el orden en que llegan y se van. */
  u: Float32Array;
  /** Posición a lo largo de la diagonal, para la luz que barre. */
  s: Float32Array;
  semilla: Float32Array;
  chispa: Uint8Array;
}

const TAU = Math.PI * 2;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const outExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
const inOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/* ── Las muestras de la K, una vez por página ── */
let enCurso: Promise<Muestras | null> | null = null;

export function muestrasDeLaK(): Promise<Muestras | null> {
  if (enCurso) return enCurso;
  enCurso = (async () => {
    const res = await fetch('/klima-mark.svg', { cache: 'force-cache' });
    if (!res.ok) return null;
    const doc = new DOMParser().parseFromString(await res.text(), 'image/svg+xml');
    const caja = doc.documentElement.getAttribute('viewBox')?.split(/[\s,]+/).map(Number) ?? [0, 0, 64, 64];
    const [vx, vy, vw, vh] = caja.length === 4 && caja.every(Number.isFinite) ? caja : [0, 0, 64, 64];
    const ctx = document.createElement('canvas').getContext('2d');
    if (!ctx) return null;

    // Los trazos de color: el claro es la K, el rosa la chispa. El fondo
    // (el <rect> oscuro) no es un <path> y no entra.
    const trazos = Array.from(doc.querySelectorAll('path'))
      .map((p) => ({ d: p.getAttribute('d') ?? '', fill: (p.getAttribute('fill') ?? '').toLowerCase() }))
      .filter((t) => t.d);
    if (!trazos.length) return null;
    // Claro (la K) u oscuro/de color (la chispa): por luminancia del relleno.
    const esChispa = (fill: string) => {
      const h = fill.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/)?.[1];
      if (!h) return false;
      const n = h.length === 3 ? h.split('').map((c) => parseInt(c + c, 16)) : [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
      return (0.2126 * n[0] + 0.7152 * n[1] + 0.0722 * n[2]) / 255 < 0.75;
    };

    const xs: number[] = [], ys: number[] = [], ch: number[] = [];
    for (const t of trazos) {
      const camino = new Path2D(t.d);
      const chispa = esChispa(t.fill);
      // Rejilla al tresbolillo: los puntos se reparten mejor que en cuadrícula.
      const paso = chispa ? vw / 52 : vw / 33;
      let fila = 0;
      for (let y = vy + paso / 2; y < vy + vh; y += paso * 0.866, fila++) {
        for (let x = vx + (fila % 2 ? paso / 2 : 0); x < vx + vw; x += paso) {
          if (ctx.isPointInPath(camino, x, y)) { xs.push(x); ys.push(y); ch.push(chispa ? 1 : 0); }
        }
      }
    }
    if (xs.length < 12) return null;

    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < xs.length; i++) {
      x0 = Math.min(x0, xs[i]); x1 = Math.max(x1, xs[i]);
      y0 = Math.min(y0, ys[i]); y1 = Math.max(y1, ys[i]);
    }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const esc = 2 / Math.max(x1 - x0, y1 - y0);

    // Dos capas para la K (delante y detrás, así gira con grosor); la
    // chispa, sólo delante.
    const capas: Array<{ i: number; z: number }> = [];
    for (let i = 0; i < xs.length; i++) {
      capas.push({ i, z: 0.13 });
      if (!ch[i]) capas.push({ i, z: -0.13 });
    }
    const n = capas.length;
    const m: Muestras = {
      n,
      x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n),
      u: new Float32Array(n), s: new Float32Array(n), semilla: new Float32Array(n),
      chispa: new Uint8Array(n),
    };
    let semilla = 7;
    const azar = () => { semilla = (semilla * 16807) % 2147483647; return semilla / 2147483647; };
    capas.forEach(({ i, z }, k) => {
      const x = (xs[i] - cx) * esc, y = (ys[i] - cy) * esc;
      m.x[k] = x; m.y[k] = y; m.z[k] = z;
      m.u[k] = clamp01((y + 1) / 2);
      m.s[k] = clamp01((x * 0.55 + y * 0.85 + 1.4) / 2.8);
      m.semilla[k] = azar() * TAU;
      m.chispa[k] = ch[i];
    });
    return m;
  })().catch(() => null);
  // Si falla (sin red), que el siguiente intento vuelva a pedirlo.
  void enCurso.then((m) => { if (!m) enCurso = null; });
  return enCurso;
}

/* ── Color: tinta de la página → rosa de la marca, con alfa ── */
const G = 20, A = 40;
function paleta(tinta: [number, number, number], rosa: [number, number, number]): string[] {
  const out: string[] = [];
  for (let gi = 0; gi <= G; gi++) {
    const g = gi / G;
    const r = Math.round(tinta[0] + (rosa[0] - tinta[0]) * g);
    const v = Math.round(tinta[1] + (rosa[1] - tinta[1]) * g);
    const b = Math.round(tinta[2] + (rosa[2] - tinta[2]) * g);
    for (let ai = 0; ai <= A; ai++) out.push(`rgba(${r},${v},${b},${(ai / A).toFixed(3)})`);
  }
  return out;
}
function rgbDe(el: Element, css: string): [number, number, number] {
  const s = document.createElement('span');
  s.style.color = css;
  s.style.display = 'none';
  el.appendChild(s);
  const c = getComputedStyle(s).color;
  s.remove();
  const m = c.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0];
  return [m[0] ?? 0, m[1] ?? 0, m[2] ?? 0];
}

interface Tween { clave: keyof Parametros; de: number; a: number; t0: number; dura: number; ease: (t: number) => number }
interface Parametros { k: number; alfa: number; giro: number; tinte: number; pop: number; remolino: number; luz: number; suelo: number }

export default function OrbeK({
  fase,
  programa = 0,
  tam = 96,
  className,
  alTerminar,
}: {
  fase: FaseOrbe;
  /** Qué luz la recorre mientras piensa (0-3); cambia con cada paso. */
  programa?: number;
  /** Lado del lienzo, en px CSS. */
  tam?: number;
  className?: string;
  alTerminar?: () => void;
}) {
  const lienzo = useRef<HTMLCanvasElement>(null);
  const faseRef = useRef(fase);
  const programaRef = useRef(programa);
  useEffect(() => { faseRef.current = fase; programaRef.current = programa; });
  const motor = useRef<{ fase: (f: FaseOrbe) => void; programa: (p: number) => void } | null>(null);
  const terminar = useRef(alTerminar);
  useEffect(() => { terminar.current = alTerminar; }, [alTerminar]);

  /* El motor vive lo que vive el lienzo. */
  useEffect(() => {
    const cv = lienzo.current;
    const ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;
    const reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(tam * dpr);
    cv.height = Math.round(tam * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // La tinta, del `color` del propio lienzo (sigue al tema); el rosa, de
    // la variable de la marca, resuelta en el contenedor (no dentro del
    // <canvas>, cuyo contenido de reserva no todos los motores estilan).
    const tinta = (getComputedStyle(cv).color.match(/[\d.]+/g) ?? ['26', '18', '22']).map(Number) as [number, number, number];
    const colores = paleta(tinta, rgbDe(cv.parentElement ?? document.body, 'var(--accent-500, #b02a5c)'));
    const P: Parametros = { k: 0, alfa: 0, giro: 0, tinte: 0, pop: 1, remolino: 0, luz: 1, suelo: 0 };
    const tweens: Tween[] = [];
    let alAcabar: { t: number; fn: () => void } | null = null;
    let m: Muestras | null = null;
    let lit = new Float32Array(0);
    let SX = new Float32Array(0), SY = new Float32Array(0), SR = new Float32Array(0), SD = new Float32Array(0);
    let SC = new Int16Array(0);
    const pw = [0, 1, 0, 0];
    let prog = 1;
    let tiempo = reducido ? 1.3 : 0;
    let reloj = 0;
    let raf = 0;
    let ultimo = 0;
    let visible = true;
    let muerto = false;

    const C = tam / 2;
    const R = tam * 0.36;
    const radio0 = Math.max(0.8, tam / 84);
    const PITCH = 0.16, CP = Math.cos(PITCH), SP = Math.sin(PITCH);

    // Un tween nuevo de una clave sustituye a los de esa clave que
    // siguieran vivos cuando empiece (encadenar sigue valiendo: el que
    // acaba justo cuando empieza el siguiente no se toca).
    const animar = (clave: keyof Parametros, a: number, dura: number, ease = outExpo, retraso = 0, de?: number) => {
      const t0 = reloj + (reducido ? Math.min(retraso, 120) : retraso);
      for (let i = tweens.length - 1; i >= 0; i--) {
        const t = tweens[i];
        if (t.clave === clave && t.t0 + t.dura > t0) tweens.splice(i, 1);
      }
      tweens.push({ clave, de: de ?? P[clave], a, t0, dura: reducido ? Math.min(dura, 220) : dura, ease });
    };

    const pintar = (dt: number) => {
      ctx.clearRect(0, 0, tam, tam);
      if (!m) return;
      tiempo += dt;
      const yaw = (reducido ? 0 : Math.sin(tiempo * 0.75) * 0.52 * P.giro) + P.remolino;
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const paso = dt / 0.35;
      for (let q = 0; q < 4; q++) {
        const d = (q === prog ? 1 : 0) - pw[q];
        pw[q] += Math.abs(d) <= paso ? d : d > 0 ? paso : -paso;
      }
      const decae = Math.exp(-dt / 0.45);
      const barrido = (tiempo * 0.42) % 1.4 - 0.2;
      const b1x = Math.sin(tiempo * 0.9) * 0.7, b1y = Math.cos(tiempo * 0.63) * 0.75;
      const b2x = Math.cos(tiempo * 0.71 + 2) * 0.7, b2y = Math.sin(tiempo * 0.5 + 1) * 0.75;
      const linea = Math.sin(tiempo * 1.7) * 1.05;
      const remolino = P.remolino * 1.6;

      for (let i = 0; i < m.n; i++) {
        const x = m.x[i], y = m.y[i], z = m.z[i], u = m.u[i];

        // Las luces: cada programa enciende los puntos a su manera.
        let pulso = 0;
        if (pw[0] > 0.001) { const e = Math.abs(m.s[i] - barrido); const v = Math.max(0, 1 - e / 0.12); pulso = Math.max(pulso, v * v * pw[0]); }
        if (pw[1] > 0.001) {
          const d1 = (x - b1x) ** 2 + (y - b1y) ** 2, d2 = (x - b2x) ** 2 + (y - b2y) ** 2;
          const v = Math.max(0, 1 - Math.min(d1, d2) / 0.16);
          pulso = Math.max(pulso, v * v * pw[1]);
        }
        if (pw[2] > 0.001) { const e = y - linea; const v = Math.max(0, 1 - (e * e) / 0.012); pulso = Math.max(pulso, v * pw[2]); }
        if (pw[3] > 0.001) { const v = Math.max(0, Math.sin(m.semilla[i] * 3 + tiempo * 5.5) - 0.86) / 0.14; pulso = Math.max(pulso, v * pw[3]); }
        const l = Math.max(lit[i] * decae, pulso * P.luz);
        lit[i] = l;

        // Llegan de arriba abajo; se van en el mismo orden.
        const ki = clamp01(P.k * 1.6 - 0.6 * u);
        if (ki <= 0.001) { SC[i] = -1; continue; }
        const eo = outExpo(ki), kk = eo * P.pop;

        const x1 = x * cy - z * sy, z1 = x * sy + z * cy;
        const y2 = y * CP - z1 * SP, z2 = y * SP + z1 * CP;
        const f = 3 / (3 - z2);
        const prof = clamp01((z2 + 0.7) / 1.4);
        let ox = x1 * R * kk * f, oy = y2 * R * kk * f;
        if (remolino > 0.001) {
          const w = (1 - ki) * remolino, c = Math.cos(w), s = Math.sin(w);
          const tx = ox * c - oy * s; oy = ox * s + oy * c; ox = tx;
        }

        const g = m.chispa[i] ? 1 : Math.max(clamp01((P.tinte * 1.4 - u) / 0.4), l * 0.85);
        let a = 0.5 + 0.5 * prof + 0.35 * l + 0.05 * Math.sin(m.semilla[i] + tiempo * 1.6);
        a = Math.max(a, P.suelo);
        if (a > 1) a = 1;
        a *= eo * P.alfa;

        SX[i] = C + ox; SY[i] = C + oy; SD[i] = prof;
        SR[i] = radio0 * (0.62 + 0.55 * prof + 0.6 * l) * f * (0.4 + 0.6 * eo);
        const ai = Math.round(a * A), gi = Math.round(g * G);
        SC[i] = ai <= 0 ? -1 : gi * (A + 1) + ai;
      }

      // Primero lo de detrás, luego lo de delante.
      for (let pasada = 0; pasada < 2; pasada++) {
        for (let i = 0; i < m.n; i++) {
          const c = SC[i];
          if (c < 0 || (SD[i] >= 0.5) !== (pasada === 1)) continue;
          ctx.fillStyle = colores[c];
          ctx.beginPath();
          ctx.arc(SX[i], SY[i], SR[i], 0, TAU);
          ctx.fill();
        }
      }
    };

    const fotograma = (ahora: number) => {
      raf = 0;
      if (muerto) return;
      const dtMs = Math.max(0, Math.min(50, ahora - ultimo));
      ultimo = ahora;
      reloj += dtMs;
      // En orden de llegada: si dos tocan la misma clave, manda el último.
      let vivos = 0;
      for (let i = 0; i < tweens.length; i++) {
        const t = tweens[i];
        if (reloj >= t.t0) {
          const p = clamp01((reloj - t.t0) / Math.max(1, t.dura));
          P[t.clave] = t.de + (t.a - t.de) * t.ease(p);
          if (p >= 1) continue;
        }
        tweens[vivos++] = t;
      }
      tweens.length = vivos;
      pintar(reducido ? 0 : dtMs / 1000);
      if (alAcabar && reloj >= alAcabar.t) { const fn = alAcabar.fn; alAcabar = null; fn(); }
      if ((P.alfa > 0.002 || tweens.length) && visible) raf = requestAnimationFrame(fotograma);
    };
    const despierta = () => {
      if (raf || muerto || !visible) return;
      ultimo = performance.now();
      raf = requestAnimationFrame(fotograma);
    };

    let actual: FaseOrbe | null = null;
    const ponerFase = (f: FaseOrbe) => {
      if (f === actual) return;
      actual = f;
      if (f === 'espera') { tweens.length = 0; Object.assign(P, { k: 0, alfa: 0, giro: 0, tinte: 0, pop: 1, remolino: 0, luz: 1, suelo: 0 }); lit.fill(0); ctx.clearRect(0, 0, tam, tam); return; }
      if (f === 'monta') {
        Object.assign(P, { k: 0, alfa: 0, tinte: 0, remolino: 0, suelo: 0, luz: 1 });
        animar('alfa', 1, 420);
        animar('k', 1, 900, outExpo);
        animar('giro', 1, 900, outExpo);
        animar('pop', 1.07, 380, outExpo);
        animar('pop', 1, 520, inOut, 380, 1.07);
      } else if (f === 'piensa') {
        if (P.alfa < 1) animar('alfa', 1, 300);
        if (P.k < 1) animar('k', 1, 700);
        animar('giro', 1, 600); animar('luz', 1, 300);
      } else if (f === 'quieta') {
        if (P.k < 1) { P.k = 0; animar('k', 1, 1100, outExpo); }
        animar('alfa', 1, 500); animar('giro', 0.55, 800); animar('luz', 0.55, 600);
      } else if (f === 'resuelve') {
        // Se tiñe de rosa de arriba abajo, se planta…
        animar('tinte', 1, 460, inOut);
        animar('luz', 0, 420);
        animar('suelo', 0.9, 320, outExpo, 180);
        animar('pop', 1.06, 160, outExpo, 380);
        // …y se recoge en un remolino hasta desaparecer.
        animar('k', 0, 520, inOut, 560, 1);
        animar('remolino', 1.6, 520, inOut, 560, 0);
        animar('alfa', 0, 260, outExpo, 860, 1);
        // Avisa cuando el remolino ya se ha recogido, sin esperar al último
        // destello: la respuesta empieza a desplegarse mientras se apaga.
        const fin = reducido ? 480 : 960;
        alAcabar = { t: reloj + fin, fn: () => terminar.current?.() };
        // Si el lienzo está fuera de pantalla no hay fotogramas: que el
        // final llegue igual.
        if (!visible) window.setTimeout(() => { if (alAcabar) { const fn = alAcabar.fn; alAcabar = null; fn(); } }, fin);
      }
      despierta();
    };

    motor.current = {
      fase: ponerFase,
      programa: (p) => { prog = ((p % 4) + 4) % 4; },
    };
    ponerFase(faseRef.current);
    prog = ((programaRef.current % 4) + 4) % 4;

    let cancelado = false;
    void muestrasDeLaK().then((ms) => {
      if (cancelado || !ms) return;
      m = ms;
      lit = new Float32Array(ms.n);
      SX = new Float32Array(ms.n); SY = new Float32Array(ms.n); SR = new Float32Array(ms.n); SD = new Float32Array(ms.n);
      SC = new Int16Array(ms.n);
      despierta();
    });

    // Fuera de pantalla no se pinta.
    const io = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) despierta(); })
      : null;
    io?.observe(cv);

    return () => {
      cancelado = true;
      muerto = true;
      io?.disconnect();
      if (raf) cancelAnimationFrame(raf);
      motor.current = null;
    };
  }, [tam]);

  // (Las muestras pueden llegar después de la fase en la primera carga:
  // el motor ya tiene la fase puesta y la pinta en cuanto las tiene.)
  useEffect(() => { motor.current?.fase(fase); }, [fase]);
  useEffect(() => { motor.current?.programa(programa); }, [programa]);

  return (
    <canvas
      ref={lienzo}
      className={`orbek ${className ?? ''}`}
      style={{ width: tam, height: tam }}
      aria-hidden="true"
    />
  );
}

/* ------------------------------------------------------------------ *
 * EL VUELO
 *
 * Al enviar, una bola sale del botón y vuela, con estela, hasta donde va
 * a pensar la K (el primer tiempo del MorphOrb: la píldora que se hace
 * bola y despega). Se monta en una capa fija sobre todo, se mide una vez
 * al empezar y no vuelve a leer la maqueta en cada fotograma.
 * Con menos movimiento no hay vuelo.
 * ------------------------------------------------------------------ */
export function vueloK(desde: Element, hasta: Element, dura = 760): Promise<void> {
  if (typeof window === 'undefined' || matchMedia('(prefers-reduced-motion: reduce)').matches) return Promise.resolve();
  const a = desde.getBoundingClientRect();
  const b = hasta.getBoundingClientRect();
  if (!a.width || !b.width) return Promise.resolve();
  const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  const bx = b.left + b.width / 2, by = b.top + b.height / 2;
  // El punto de control tira hacia arriba y un poco hacia el lado: arco,
  // no línea recta.
  const cx = ax + (bx - ax) * 0.15 + (bx < ax ? -40 : 40);
  const cy = ay + (by - ay) * 0.78;
  const d0 = Math.max(28, Math.min(a.width, a.height)), d1 = Math.min(b.width, b.height) * 0.62;

  const capa = document.createElement('div');
  capa.className = 'orbek-vuelo';
  capa.setAttribute('aria-hidden', 'true');
  const estela = Array.from({ length: 6 }, () => {
    const s = document.createElement('span');
    s.className = 'orbek-estela';
    capa.appendChild(s);
    return s;
  });
  const bola = document.createElement('span');
  bola.className = 'orbek-bola';
  capa.appendChild(bola);
  document.body.appendChild(capa);

  const curva = (t: number, p0: number, c: number, p2: number) => (1 - t) * (1 - t) * p0 + 2 * (1 - t) * t * c + t * t * p2;
  const vuela = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const hist: Array<{ t: number; x: number; y: number; d: number }> = [];
  const t0 = performance.now();

  return new Promise((resolver) => {
    const paso = (ahora: number) => {
      const p = clamp01((ahora - t0) / dura);
      const e = vuela(p);
      const x = curva(e, ax, cx, bx), y = curva(e, ay, cy, by);
      const d = d0 + (d1 - d0) * outExpo(p);
      bola.style.transform = `translate3d(${(x - 50).toFixed(1)}px,${(y - 50).toFixed(1)}px,0) scale(${(d / 100).toFixed(3)})`;
      hist.push({ t: ahora, x, y, d });
      while (hist.length > 2 && hist[0].t < ahora - 400) hist.shift();
      estela.forEach((s, i) => {
        const objetivo = ahora - (i + 1) * 38;
        let h = hist[0];
        for (let k = hist.length - 1; k >= 0; k--) if (hist[k].t <= objetivo) { h = hist[k]; break; }
        const vis = p < 0.08 ? p / 0.08 : p > 0.85 ? (1 - p) / 0.15 : 1;
        s.style.transform = `translate3d(${(h.x - 50).toFixed(1)}px,${(h.y - 50).toFixed(1)}px,0) scale(${((h.d * (1 - 0.1 * (i + 1))) / 100).toFixed(3)})`;
        s.style.opacity = (0.32 * Math.pow(1 - i / 6, 1.5) * vis).toFixed(3);
      });
      if (p < 1) { requestAnimationFrame(paso); return; }
      // Llega: la bola se abre y se apaga mientras la K se monta debajo.
      bola.classList.add('orbek-bola--llega');
      estela.forEach((s) => { s.style.opacity = '0'; });
      resolver();
      window.setTimeout(() => capa.remove(), 420);
    };
    requestAnimationFrame(paso);
  });
}
