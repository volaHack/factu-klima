// Escenas de los reels de KlimaFacturas. Cada función recibe la escena del guion (`e`) y un contexto (`c`) y devuelve el
// HTML de la escena. El contexto da: c.id (prefijo único), c.t0/c.d (cuándo empieza y cuánto dura), c.tema (colores),
// c.primera (es la primera escena: debe verse ya en el fotograma 0), c.A(selector, desde, hasta, cuándo) para animar con
// GSAP, c.sfx(nombre, cuándo, volumen) para el sonido, c.tamano(texto, ancho, opciones) para ajustar un titular al ancho
// de la columna y c.envolver(texto, fuente, ancho) para partir un párrafo con medidas reales.
//
// REGLA DE ORO: todo lo que se lee va dentro de la columna segura (x 120–780, y 288–1248). Lo que Instagram tapa (arriba,
// abajo y a la derecha) solo lleva decoración, que no es texto y puede sangrar hasta el borde. Cada escena calcula la altura
// de sus bloques ANTES de dibujarlos y los centra en la zona; si no caben, el montaje falla.
import { createHash } from 'node:crypto';
import { COL } from './tokens.mjs';

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** El logotipo de la app (mismas coordenadas que public/klima-mark.svg). */
export const KSVG = (fondo, letra, chispa) =>
  `<svg viewBox="0 0 64 64" width="100%" height="100%"><rect width="64" height="64" rx="18" fill="${fondo}"/><path d="M19 16H26V29.6L38.2 16H47.4L34.6 30.2L47.6 48H38.4L29.52 35.83L26 39.74V48H19Z" fill="${letra}"/><path d="M51.80 6.10L53.18 10.82L57.90 12.20L53.18 13.58L51.80 18.30L50.42 13.58L45.70 12.20L50.42 10.82Z" fill="${chispa}"/></svg>`;

const claro = (c) => c.tema.tx === '#ffffff';

const lockup = (c) =>
  `<div class="marca" data-rol="marca"><div class="k">${KSVG(claro(c) ? '#ffffff' : '#16090f', claro(c) ? '#16090f' : '#fbf6f2', '#e2336b')}</div><span>klima.io</span></div>`;

// Región donde van los bloques: justo debajo del logotipo y hasta el borde inferior de la zona segura.
const REG = { y0: 392, y1: 1240 };
const centrar = (c, H, ajuste = 0) => {
  const libre = REG.y1 - REG.y0 - (c.conFuente ? 52 : 0); // la línea de fuente se queda con el pie de la zona
  if (H > libre) throw new Error(`La escena ${c.id} (${c.tipo}) no cabe en la zona segura: pide ${Math.round(H)} px de alto y solo hay ${libre}.`);
  return Math.round(REG.y0 + (libre - H) / 2 + ajuste);
};

/** Decoración: solo formas, sin texto, en las zonas que la interfaz de Instagram tapa (abajo a la derecha y arriba). */
const deco = (c) =>
  `<div class="dc dc1" id="${c.id}-d1" data-layout-allow-overflow></div><div class="dc dc2" id="${c.id}-d2" data-layout-allow-overflow></div>`;
const decoAnim = (c) => {
  c.A(`#${c.id}-d1`, { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: 0.6, ease: 'power3.out' }, 0);
  c.A(`#${c.id}-d2`, { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.45, ease: 'back.out(2)' }, 0.1);
};

/** Las «chispas» de la marca: tres rayitas amarillas, como las del titular de los carruseles. */
const chispas = (c, k, x, y, s = 1) =>
  `<svg class="chispas" id="${c.id}-${k}" data-layout-allow-overflow style="left:${x}px;top:${y}px;width:${110 * s}px;height:${110 * s}px" viewBox="0 0 110 110"><g stroke="#ffd23f" stroke-width="9" stroke-linecap="round"><line x1="55" y1="6" x2="55" y2="32"/><line x1="14" y1="30" x2="32" y2="48"/><line x1="96" y1="30" x2="78" y2="48"/></g></svg>`;

/** Etiqueta pequeña tipo pastilla (serie del reel). */
const etiqueta = (c, texto, y) => {
  c.A(`#${c.id}-etq`, { y: -24, opacity: c.primera ? 1 : 0, rotation: -6 }, { y: 0, opacity: 1, rotation: -2, duration: 0.3, ease: 'back.out(2)' }, c.primera ? 0 : 0.05);
  return `<div class="etq" id="${c.id}-etq" data-rol="etiqueta" style="top:${y}px">${esc(texto)}</div>`;
};
const ALTO_ETQ = 58;

/** Línea de fuente (para el dato legal). Va al pie de la zona segura, en mono. */
const fuente = (c, e) => {
  if (!e.fuente) return '';
  c.A(`#${c.id}-fte`, { opacity: 0, y: 14 }, { opacity: 0.9, y: 0, duration: 0.3, ease: 'power2.out' }, Math.min(1.0, c.d - 0.5));
  return `<div class="fte" id="${c.id}-fte" data-rol="fuente">${esc(e.fuente)}</div>`;
};

// ── líneas de titular ──────────────────────────────────────────────────────────────────────────────────────────
async function medirLineas(c, lineas, { max = 160, min = 60, ancho = COL.w, igualar = false } = {}) {
  const L = lineas.map((l) => (typeof l === 'string' ? { t: l } : { ...l }));
  for (const l of L) l.px = l.px ?? (await c.tamano(l.t, ancho, { max: l.max ?? max, min }));
  if (igualar) { const m = Math.min(...L.map((l) => l.px)); L.forEach((l) => { l.px = m; }); }
  for (const l of L) l.alto = Math.round(l.px * 0.94);
  return L;
}

/** Dibuja las líneas (cada palabra entra con su golpe). En la primera escena el texto ya está en el fotograma 0 y solo late. */
function htmlLineas(c, L, top, { pref = 't', paso = 0.11, inicio = 0.12, visible = false, clase = '' } = {}) {
  let html = `<div class="tit ${clase}" id="${c.id}-${pref}" data-rol="titular" ${clase.includes('solapa') ? 'data-layout-allow-occlusion data-layout-allow-overlap' : ''} style="top:${top}px">`;
  let k = 0;
  let tFin = inicio;
  L.forEach((l, i) => {
    const palabras = l.t.split(' ');
    const solapa = clase.includes('solapa') ? ' data-layout-allow-occlusion data-layout-allow-overlap' : '';
    const ws = palabras.map((p, j) => `<span class="w" id="${c.id}-${pref}w${i}-${j}"${solapa}>${esc(p)}</span>`).join(' ');
    const cuerpo = l.marca ? `<span class="mkw"><i class="mk" id="${c.id}-${pref}m${i}"></i>${ws}</span>` : ws;
    html += `<span class="ln" style="font-size:${l.px}px;height:${l.alto}px;line-height:${l.alto}px;${l.color ? `color:${l.color}` : ''}">${cuerpo}</span>`;
    const t0 = inicio + k * paso;
    palabras.forEach((_, j) => {
      const sel = `#${c.id}-${pref}w${i}-${j}`;
      const t = t0 + j * paso;
      if (visible) {
        c.A(sel, { scale: 1 }, { scale: 1.07, duration: 0.12, ease: 'power2.out' }, t);
        c.A(sel, { scale: 1.07 }, { scale: 1, duration: 0.22, ease: 'power2.inOut', immediateRender: false }, t + 0.12);
      } else {
        c.A(sel, { y: 80, opacity: 0, rotation: j % 2 ? 3 : -3 }, { y: 0, opacity: 1, rotation: 0, duration: 0.34, ease: 'back.out(1.7)' }, t);
      }
    });
    c.sfx('pop', t0, 0.5);
    k += palabras.length;
    tFin = t0 + (palabras.length - 1) * paso + 0.34;
    if (l.marca) {
      c.A(`#${c.id}-${pref}m${i}`, { scaleX: 0 }, { scaleX: 1, duration: 0.3, ease: 'power3.out' }, tFin - 0.05);
      c.sfx('clic', tFin - 0.05, 0.45);
      tFin += 0.2;
    }
  });
  html += '</div>';
  return { html, tFin };
}

const sumaAltos = (L) => L.reduce((a, l) => a + l.alto, 0);

// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
// TITULAR: la frase gorda. Sirve de gancho, de afirmación y de cierre de idea.
//   lineas: ["VERIFACTU", "SE APLAZA", { t: "OTRA VEZ", marca: true }]  (cada línea se ajusta sola al ancho)
//   etiqueta, sub, pegatina { t, rot, px }, fuente, foto { archivo, x, y, w }, chispas { x, y, s }
// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function titular(e, c) {
  const L = await medirLineas(c, e.lineas, { max: e.max ?? 170, min: e.min ?? 60, igualar: Boolean(e.igualar) });
  const visible = c.primera;
  const hTit = sumaAltos(L);
  const subPx = e.subPx ?? 50;
  const subL = e.sub ? await c.envolver(e.sub, { fam: 'Plex', peso: 600, px: subPx, ls: -0.005 }, COL.w) : [];
  const subAlto = Math.round(subPx * 1.2);
  const hSub = subL.length * subAlto;
  const pegPx = e.pegatina?.px ?? 62;
  const pegL = e.pegatina ? await c.envolver(e.pegatina.t, { fam: 'Bric', peso: 800, px: pegPx, ls: -0.02 }, e.pegatina.ancho ?? COL.w - 60) : [];
  const pegAlto = Math.round(pegPx * 1.08);
  const hPeg = e.pegatina ? pegL.length * pegAlto + 34 : 0;
  const hEtq = e.etiqueta ? ALTO_ETQ + 34 : 0;
  const H = hEtq + hTit + (hSub ? 44 + hSub : 0) + (hPeg ? 40 + hPeg : 0);
  let y = e.top ?? centrar(c, H, e.ajuste ?? 0);
  let html = '';
  if (e.foto) html += fotoHTML(c, e.foto, visible);
  if (e.etiqueta) { html += etiqueta(c, e.etiqueta, y); y += hEtq; }
  const t = htmlLineas(c, L, y, { visible, paso: e.paso ?? 0.11, clase: e.foto ? 'solapa' : '' });
  html += t.html;
  y += hTit;
  let tFin = t.tFin;
  if (hSub) {
    y += 44;
    html += `<div class="sub" id="${c.id}-sub" data-rol="subtitulo" style="top:${y}px;font-size:${subPx}px;line-height:${subAlto}px">${subL.map(esc).join('<br>')}</div>`;
    c.A(`#${c.id}-sub`, { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: 0.35, ease: 'power3.out' }, tFin + 0.1);
    y += hSub;
    tFin += 0.45;
  }
  if (e.pegatina) {
    y += 40;
    const p = e.pegatina;
    html += `<div class="peg" id="${c.id}-peg" data-rol="pegatina" style="top:${p.top ?? y}px;left:${p.left ?? COL.x}px;font-size:${pegPx}px;line-height:${pegAlto}px;transform:rotate(${p.rot ?? -3}deg)">${pegL.map(esc).join('<br>')}</div>`;
    const tp = visible ? Math.min(0.9, tFin) : tFin + 0.15;
    c.A(`#${c.id}-peg`, { scale: 0.4, opacity: 0, rotation: (p.rot ?? -3) - 12 }, { scale: 1, opacity: 1, rotation: p.rot ?? -3, duration: 0.4, ease: 'back.out(2)' }, tp);
    c.sfx('golpe', tp, 0.55);
  }
  if (e.chispas) {
    html += chispas(c, 'ch', e.chispas.x, e.chispas.y, e.chispas.s ?? 1);
    c.A(`#${c.id}-ch`, { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.35, ease: 'back.out(3)' }, 0.5);
  }
  html += fuente(c, e);
  return { html };
}

function fotoHTML(c, f, visible) {
  const id = `${c.id}-ft`;
  c.A(`#${id}`, { y: visible ? 28 : 320, opacity: visible ? 1 : 0 }, { y: 0, opacity: 1, duration: 0.6, ease: 'power3.out' }, visible ? 0 : 0.25);
  return `<img class="foto" id="${id}" data-rol="foto" src="assets/${f.archivo}.webp" style="left:${f.x}px;top:${f.y}px;width:${f.w}px" alt="">`;
}

// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
// ANTES / AHORA: lo viejo tachado y lo nuevo cayendo encima con un golpe.
//   antes: [{ f: "1 ene 2027", s: "Sociedades" }, …], ahora: { l1: "6 OCT", l2: "2028", pie }
// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function antesahora(e, c) {
  const filas = e.antes;
  const hA = 62 + filas.length * 82 + 26;
  const maxPx = e.pxGrande ?? 195;
  const [p1, p2] = [await c.tamano(e.ahora.l1, COL.w - 80, { max: maxPx, min: 80 }), await c.tamano(e.ahora.l2, COL.w - 80, { max: maxPx, min: 80 })];
  const a1 = Math.round(p1 * 0.94);
  const a2 = Math.round(p2 * 0.94);
  const hB = 70 + a1 + a2 + (e.ahora.pie ? 76 : 30);
  const gap = 30;
  const y0 = centrar(c, hA + gap + hB);
  const yB = y0 + hA + gap;
  let html = `<div class="ant" id="${c.id}-a" data-rol="tarjeta" style="top:${y0}px;height:${hA}px"><div class="ant-l">${esc(e.rotuloAntes ?? 'ANTES')}</div>`;
  filas.forEach((f, i) => {
    html += `<div class="ant-r" style="top:${62 + i * 82}px"><span class="ant-f">${esc(f.f)}<i class="tach" id="${c.id}-tc${i}"></i></span><span class="ant-t">${esc(f.s)}</span></div>`;
  });
  html += '</div>';
  html += `<div class="aho" id="${c.id}-b" data-rol="tarjeta" style="top:${yB}px;height:${hB}px">
    <div class="aho-l">${esc(e.rotuloAhora ?? 'AHORA')}</div>
    <div class="aho-g" style="font-size:${p1}px;line-height:${a1}px;height:${a1}px;top:64px">${esc(e.ahora.l1)}</div>
    <div class="aho-g" style="font-size:${p2}px;line-height:${a2}px;height:${a2}px;top:${64 + a1}px"><span class="mkw"><i class="mk" id="${c.id}-mk"></i><span>${esc(e.ahora.l2)}</span></span></div>
    ${e.ahora.pie ? `<div class="aho-p" style="top:${64 + a1 + a2 + 18}px">${esc(e.ahora.pie)}</div>` : ''}
  </div>`;
  c.A(`#${c.id}-a`, { x: -760, opacity: 1 }, { x: 0, duration: 0.45, ease: 'power3.out' }, 0.15);
  filas.forEach((_, i) => {
    c.A(`#${c.id}-tc${i}`, { scaleX: 0 }, { scaleX: 1, duration: 0.28, ease: 'power3.out' }, 0.95 + i * 0.4);
    c.sfx('clic', 0.95 + i * 0.4, 0.5);
  });
  const tB = 1.35 + filas.length * 0.4;
  c.A(`#${c.id}-a`, { opacity: 1 }, { opacity: 0.55, duration: 0.3, immediateRender: false }, tB);
  c.A(`#${c.id}-b`, { y: 900, rotation: 5 }, { y: 0, rotation: -1.2, duration: 0.55, ease: 'back.out(1.25)' }, tB);
  c.sfx('golpe', tB + 0.32, 0.8);
  c.A(`#${c.id}-mk`, { scaleX: 0 }, { scaleX: 1, duration: 0.3, ease: 'power3.out' }, tB + 0.7);
  c.sfx('brillo', tB + 0.7, 0.5);
  return { html: html + fuente(c, e) };
}

// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
// FECHA: una hoja de calendario que cae con un golpe. El día se sella en grande.   mes, anio, dia, semana, pie
// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function fecha(e, c) {
  const ancho = 640;
  const alto = 104 + 350 + 84;
  const hPie = e.pie ? 70 : 0;
  const y0 = centrar(c, alto + hPie);
  const x = COL.x + (COL.w - ancho) / 2;
  let html = `<div class="cal" id="${c.id}-cal" data-rol="tarjeta" data-hold style="left:${x}px;top:${y0}px;width:${ancho}px">
    <div class="cal-ar"><i></i><i></i></div>
    <div class="cal-top"><span>${esc(e.mes)} ${esc(e.anio)}</span></div>
    <div class="cal-dia" id="${c.id}-dia">${esc(e.dia)}</div>
    <div class="cal-sem">${esc(e.semana ?? '')}</div>
  </div>`;
  c.A(`#${c.id}-cal`, { y: -700, rotation: 10, opacity: 1 }, { y: 0, rotation: -2, duration: 0.55, ease: 'back.out(1.25)' }, 0.25);
  c.sfx('golpe', 0.7, 0.8);
  c.A(`#${c.id}-dia`, { scale: 1.9, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.3, ease: 'power4.out' }, 0.85);
  c.sfx('cifra', 0.85, 0.6);
  if (e.pie) {
    html += `<div class="sub" id="${c.id}-sub" data-rol="subtitulo" style="top:${y0 + alto + 26}px;font-weight:700">${esc(e.pie)}</div>`;
    c.A(`#${c.id}-sub`, { y: 24, opacity: 0 }, { y: 0, opacity: 1, duration: 0.35, ease: 'power3.out' }, 1.25);
  }
  return { html: html + fuente(c, e) };
}

// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
// PUNTOS: tarjetas numeradas que van saliendo una a una (listas, pasos, preguntas, «sociedades ✓ autónomos ✓»).
//   titulo: ["LINEA 1", "LINEA 2"] o "texto", items: ["texto", { t, sub }], marca: "num" | "check"
// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function puntos(e, c) {
  const titulo = e.titulo ? (Array.isArray(e.titulo) ? e.titulo : [e.titulo]) : [];
  const L = titulo.length ? await medirLineas(c, titulo, { max: e.tituloMax ?? 120, min: 56 }) : [];
  const hTit = sumaAltos(L);
  const items = e.items.map((i) => (typeof i === 'string' ? { t: i } : i));
  const textoPx = e.textoPx ?? 50;
  const ancho = COL.w - 60 - 84 - 26;
  for (const it of items) {
    it.lineas = await c.envolver(it.t, { fam: 'Plex', peso: 700, px: textoPx, ls: -0.015 }, ancho);
    it.subL = it.sub ? await c.envolver(it.sub, { fam: 'Plex', peso: 500, px: 34, ls: 0 }, ancho) : [];
    it.alto = Math.max(132, it.lineas.length * Math.round(textoPx * 1.08) + it.subL.length * 40 + (it.subL.length ? 8 : 0) + 52);
  }
  const gap = e.gap ?? 22;
  const hItems = items.reduce((a, i) => a + i.alto, 0) + gap * (items.length - 1);
  const hEtq = e.etiqueta ? ALTO_ETQ + 34 : 0;
  const H = hEtq + hTit + (hTit ? 40 : 0) + hItems;
  let y = e.top ?? centrar(c, H, e.ajuste ?? 0);
  let html = '';
  if (e.etiqueta) { html += etiqueta(c, e.etiqueta, y); y += hEtq; }
  if (L.length) {
    const t = htmlLineas(c, L, y, { visible: c.primera });
    html += t.html;
    y += hTit + 40;
  }
  const paso = e.paso ?? Math.max(0.55, (c.d - 1.5) / (items.length + 1));
  items.forEach((it, i) => {
    const marca = e.marca === 'check' ? '✓' : String(i + 1);
    html += `<div class="item" id="${c.id}-i${i}" data-rol="tarjeta" style="top:${y}px;height:${it.alto}px">
      <div class="num ${e.marca === 'check' ? 'chk' : ''}">${marca}</div>
      <div class="itx"><b style="font-size:${textoPx}px;line-height:${Math.round(textoPx * 1.08)}px">${it.lineas.map(esc).join('<br>')}</b>${it.subL.length ? `<small>${it.subL.map(esc).join('<br>')}</small>` : ''}</div></div>`;
    // con `en` (índice de palabra), la tarjeta entra justo cuando la voz la dice
    const tt = it.en != null && c.tokens[it.en] ? Math.max(0.3, c.tokens[it.en].ini - 0.05) : 0.7 + (L.length ? 0.35 : 0) + i * paso;
    c.A(`#${c.id}-i${i}`, { x: -140, opacity: 0, rotation: -3 }, { x: 0, opacity: 1, rotation: i % 2 ? 1 : -1, duration: 0.4, ease: 'back.out(1.5)' }, tt);
    c.sfx(e.marca === 'check' ? 'clic' : 'pop', tt + 0.05, 0.55);
    // foco: la tarjeta que se está contando late a mitad de su explicación y las anteriores se apagan un poco,
    // así la vista sigue a la voz y la escena nunca se queda quieta más de 2 s
    if (e.foco !== false) {
      c.A(`#${c.id}-i${i}`, { scale: 1 }, { scale: 1.045, duration: 0.18, ease: 'power2.out', yoyo: true, repeat: 1, immediateRender: false }, tt + 1.7);
      c.A(`#${c.id}-i${i}`, { scale: 1 }, { scale: 1.045, duration: 0.18, ease: 'power2.out', yoyo: true, repeat: 1, immediateRender: false }, tt + 3.3);
      for (let k = 0; k < i; k++) c.A(`#${c.id}-i${k}`, { opacity: 1 }, { opacity: 0.55, duration: 0.25, immediateRender: false }, tt);
    }
    y += it.alto + gap;
  });
  return { html: html + fuente(c, e) };
}

// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
// COMPARA: un mito tachado y la realidad debajo.   a: { rotulo, t }, b: { rotulo, t, sub }
// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function compara(e, c) {
  const px = e.textoPx ?? 56;
  const ancho = COL.w - 64;
  const aL = await c.envolver(e.a.t, { fam: 'Plex', peso: 700, px, ls: -0.015 }, ancho);
  const bL = await c.envolver(e.b.t, { fam: 'Plex', peso: 700, px, ls: -0.015 }, ancho);
  const bS = e.b.sub ? await c.envolver(e.b.sub, { fam: 'Plex', peso: 500, px: 38, ls: 0 }, ancho) : [];
  const lh = Math.round(px * 1.12);
  const hA = 96 + aL.length * lh + 40;
  const hB = 96 + bL.length * lh + (bS.length ? bS.length * 46 + 18 : 0) + 40;
  const gap = 34;
  const y0 = centrar(c, hA + gap + hB);
  const yB = y0 + hA + gap;
  let html = `<div class="cmp cmp-a" id="${c.id}-a" data-rol="tarjeta" style="top:${y0}px;height:${hA}px"><span class="rot rot-a">${esc(e.a.rotulo)}</span>
    <div class="cmp-t" style="font-size:${px}px;line-height:${lh}px;top:84px"><span class="tx-a">${aL.map(esc).join('<br>')}<i class="tach" id="${c.id}-tc"></i></span></div></div>`;
  html += `<div class="cmp cmp-b" id="${c.id}-b" data-rol="tarjeta" data-hold style="top:${yB}px;height:${hB}px"><span class="rot rot-b">${esc(e.b.rotulo)}</span>
    <div class="cmp-t" style="font-size:${px}px;line-height:${lh}px;top:84px">${bL.map(esc).join('<br>')}</div>
    ${bS.length ? `<div class="cmp-s" style="top:${84 + bL.length * lh + 14}px">${bS.map(esc).join('<br>')}</div>` : ''}</div>`;
  c.A(`#${c.id}-a`, { x: -760 }, { x: 0, duration: 0.45, ease: 'power3.out' }, 0.15);
  c.A(`#${c.id}-tc`, { scaleX: 0 }, { scaleX: 1, duration: 0.35, ease: 'power3.out' }, 1.2);
  c.sfx('clic', 1.2, 0.55);
  c.A(`#${c.id}-b`, { y: 900, rotation: 4 }, { y: 0, rotation: -1, duration: 0.55, ease: 'back.out(1.2)' }, 1.9);
  c.sfx('golpe', 2.2, 0.75);
  return { html: html + fuente(c, e) };
}

// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
// FACTURA: una factura de ejemplo con un error señalado y su corrección.
//   mal: { l: "IVA 21 %", i: "54,60", total: "314,60" }, bien: { l: "IGIC 7 %", i: "18,20", total: "278,20" }
//   avisoMal, avisoBien: textos de las pegatinas
// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function factura(e, c) {
  const W = COL.w;
  const hCard = 790;
  const yCard = centrar(c, hCard + 58, -10);
  const lineas = e.lineas ?? [['Mano de obra · 4 h', '160,00'], ['Material', '85,00'], ['Desplazamiento', '15,00']];
  const base = e.base ?? '260,00';
  const qr = pseudoQR(e.numero ?? '2026/0042');
  let html = `<div class="fac" id="${c.id}-f" data-rol="tarjeta" style="top:${yCard}px;height:${hCard}px;width:${W}px">
    <div class="f-cab" data-layout-ignore><b>FACTURA</b><span>Nº ${esc(e.numero ?? '2026/0042')}<br>${esc(e.fecha ?? '03/12/2026')}</span></div>
    <div class="f-par" data-layout-ignore><div><em>Emisor</em>${esc(e.emisor ?? 'Reformas Tinajo, S.L.')}<br>NIF B12345678</div><div><em>Cliente</em>${esc(e.cliente ?? 'Bar La Plaza')}<br>NIF B87654321</div></div>
    <div class="f-tab"><div class="f-th" data-layout-ignore><span>Concepto</span><span>Importe</span></div>
      ${lineas.map(([a, b], i) => `<div class="f-tr" style="top:${44 + i * 52}px"><span>${esc(a)}</span><span>${esc(b)} €</span></div>`).join('')}
    </div>
    <div class="f-base"><span>Base imponible</span><span>${esc(base)} €</span></div>
    <div class="f-imp" id="${c.id}-imal"><span>${esc(e.mal.l)}</span><span>${esc(e.mal.i)} €</span></div>
    <div class="f-imp" id="${c.id}-ibien"><span>${esc(e.bien.l)}</span><span>${esc(e.bien.i)} €</span></div>
    <div class="f-tot"><span>TOTAL</span><span class="tt" id="${c.id}-tmal">${esc(e.mal.total)} €</span><span class="tt" id="${c.id}-tbien">${esc(e.bien.total)} €</span></div>
    <div class="f-pie"><div class="qr">${qr}</div><p>Veri*Factu</p></div>
    <div class="aro" id="${c.id}-aro"></div>
    <div class="vis" id="${c.id}-vis" data-layout-ignore>✓</div>
  </div>`;
  const yP = yCard + hCard - 40;
  const aMal = e.avisoMal ?? '¿IVA en Canarias?';
  const aBien = e.avisoBien ?? 'En Canarias es IGIC';
  html += `<div class="peg peg-mal" id="${c.id}-pm" data-rol="pegatina" style="top:${yP}px;left:${COL.x + 20}px;font-size:60px;line-height:64px;transform:rotate(-3deg)">${esc(aMal)}</div>`;
  html += `<div class="peg peg-bien" id="${c.id}-pb" data-rol="pegatina" style="top:${yP}px;left:${COL.x + 20}px;font-size:60px;line-height:64px;transform:rotate(2deg)">${esc(aBien)}</div>`;
  const t1 = e.tError ?? 0.9;
  const t2 = e.tCambio ?? Math.max(c.d * 0.5, 3.0);
  c.A(`#${c.id}-f`, { y: 700, rotation: 3, opacity: 1 }, { y: 0, rotation: -1, duration: 0.55, ease: 'back.out(1.1)' }, 0.15);
  c.sfx('pop', 0.35, 0.6);
  c.A(`#${c.id}-imal`, { opacity: 1 }, { opacity: 1, duration: 0.01 }, 0);
  c.A(`#${c.id}-ibien`, { opacity: 0 }, { opacity: 0, duration: 0.01 }, 0);
  c.A(`#${c.id}-tbien`, { opacity: 0 }, { opacity: 0, duration: 0.01 }, 0);
  c.A(`#${c.id}-aro`, { scale: 1.6, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.35, ease: 'back.out(2)' }, t1);
  c.sfx('golpe', t1, 0.6);
  c.A(`#${c.id}-pm`, { scale: 0.4, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.4, ease: 'back.out(2)' }, t1 + 0.15);
  // el cambio: el error se apaga y la corrección ocupa su sitio
  c.A(`#${c.id}-pm`, { opacity: 1 }, { opacity: 0, scale: 0.6, duration: 0.2, immediateRender: false }, t2 - 0.05);
  c.A(`#${c.id}-imal`, { opacity: 1 }, { opacity: 0, duration: 0.15, immediateRender: false }, t2);
  c.A(`#${c.id}-tmal`, { opacity: 1 }, { opacity: 0, duration: 0.15, immediateRender: false }, t2);
  c.A(`#${c.id}-aro`, { opacity: 1 }, { opacity: 0, duration: 0.15, immediateRender: false }, t2);
  c.A(`#${c.id}-ibien`, { opacity: 0, x: 40 }, { opacity: 1, x: 0, duration: 0.3, ease: 'power3.out', immediateRender: false }, t2 + 0.05);
  c.A(`#${c.id}-tbien`, { opacity: 0 }, { opacity: 1, duration: 0.3, immediateRender: false }, t2 + 0.05);
  c.A(`#${c.id}-vis`, { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.4, ease: 'back.out(3)' }, t2 + 0.25);
  c.sfx('campana', t2 + 0.25, 0.5);
  c.A(`#${c.id}-pb`, { scale: 0.4, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.4, ease: 'back.out(2)' }, t2 + 0.3);
  c.sfx('golpe', t2 + 0.3, 0.6);
  return { html: html + fuente(c, e) };
}

/** Un QR de adorno (no se puede leer): tres marcas de esquina y un dibujo de módulos que sale del número de factura. */
function pseudoQR(semilla) {
  const n = 21;
  const h = createHash('sha256').update(String(semilla)).digest();
  const celdas = [];
  const esq = (x, y) => (x < 7 && y < 7) || (x > n - 8 && y < 7) || (x < 7 && y > n - 8);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let on;
      if (esq(x, y)) {
        const lx = x < 7 ? x : x - (n - 7);
        const ly = y < 7 ? y : y - (n - 7);
        on = lx === 0 || lx === 6 || ly === 0 || ly === 6 || (lx >= 2 && lx <= 4 && ly >= 2 && ly <= 4);
        if ((x < 7 && y < 7) === false && x > n - 8 && y < 7) { /* esquina superior derecha */ }
      } else {
        on = (h[(x * 7 + y * 13) % h.length] >> ((x + y) % 8)) & 1;
      }
      if (on) celdas.push(`<rect x="${x}" y="${y}" width="1" height="1"/>`);
    }
  }
  return `<svg viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" fill="#16090f">${celdas.join('')}</svg>`;
}

// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
// CADENA: tres registros encadenados por su huella (SHA-256 de verdad). Se toca uno y la cadena se rompe.
// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function cadena(e, c) {
  const sha = (s) => createHash('sha256').update(s).digest('hex');
  const corto = (h) => `${h.slice(0, 4)}…${h.slice(-4)}`;
  const regs = e.registros ?? [{ n: '0041', i: '120,00' }, { n: '0042', i: '85,00' }, { n: '0043', i: '240,00' }];
  const tocado = e.tocado ?? { n: 1, i: '8,50' };
  const buenas = [];
  let prev = 'GENESIS';
  for (const r of regs) { const h = sha(`${r.n}|${r.i}|${prev}`); buenas.push({ ...r, h, prev }); prev = h; }
  const malas = [];
  prev = 'GENESIS';
  regs.forEach((r, k) => {
    const imp = k === tocado.n ? tocado.i : r.i;
    const h = sha(`${r.n}|${imp}|${prev}`);
    malas.push({ ...r, i: imp, h, prev });
    prev = h;
  });
  const alto = 156;
  const conex = 118;
  const H = regs.length * alto + (regs.length - 1) * conex;
  const y0 = centrar(c, H, -10);
  let html = '';
  const bloque = (r, mal, id, top, visibleSiempre) => {
    const cls = mal ? 'blq mal' : 'blq';
    return `<div class="${cls}" id="${id}" data-rol="tarjeta" style="top:${top}px;height:${alto}px">
      <div class="b-l">REGISTRO ${r.n}</div><div class="b-i">${esc(r.i)} €</div>
      <div class="b-h"><span>huella</span> ${corto(r.h)}</div>
      <div class="b-p"><span>anterior</span> ${r.prev === 'GENESIS' ? '—' : corto(r.prev)}</div></div>`;
  };
  regs.forEach((r, k) => {
    const top = y0 + k * (alto + conex);
    html += bloque(buenas[k], false, `${c.id}-b${k}`, top);
    if (k >= tocado.n) html += bloque(malas[k], true, `${c.id}-m${k}`, top);
    if (k < regs.length - 1) {
      html += `<div class="enl" id="${c.id}-e${k}" style="top:${top + alto}px;height:${conex}px"><svg viewBox="0 0 40 52" width="40" height="52"><rect x="12" y="2" width="16" height="26" rx="8" fill="none" stroke="currentColor" stroke-width="6"/><rect x="12" y="24" width="16" height="26" rx="8" fill="none" stroke="currentColor" stroke-width="6"/></svg></div>`;
    }
  });
  html += `<div class="sello" id="${c.id}-sl" data-rol="pegatina" style="top:${y0 + tocado.n * (alto + conex) + alto + Math.round(conex / 2) - 44}px">CADENA ROTA</div>`;
  const t2 = e.tCambio ?? Math.max(2.6, c.d * 0.55);
  regs.forEach((_, k) => {
    c.A(`#${c.id}-b${k}`, { x: -90, opacity: 0, rotation: -2 }, { x: 0, opacity: 1, rotation: k % 2 ? 0.8 : -0.8, duration: 0.4, ease: 'back.out(1.4)' }, 0.25 + k * 0.4);
    c.sfx('tarjeta', 0.3 + k * 0.4, 0.55);
    if (k < regs.length - 1) c.A(`#${c.id}-e${k}`, { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.3, ease: 'back.out(3)' }, 0.5 + k * 0.4);
    if (k >= tocado.n) {
      c.A(`#${c.id}-m${k}`, { opacity: 0 }, { opacity: 0, duration: 0.01 }, 0);
      c.A(`#${c.id}-m${k}`, { opacity: 0, x: 0 }, { opacity: 1, duration: 0.2, immediateRender: false }, t2 + (k - tocado.n) * 0.25);
      c.A(`#${c.id}-b${k}`, { opacity: 1 }, { opacity: 0, duration: 0.2, immediateRender: false }, t2 + (k - tocado.n) * 0.25);
    }
  });
  c.sfx('golpe', t2, 0.7);
  c.A(`#${c.id}-sl`, { scale: 2.2, opacity: 0, rotation: -18 }, { scale: 1, opacity: 1, rotation: -4, duration: 0.35, ease: 'power4.out' }, t2 + 0.6);
  c.sfx('golpe', t2 + 0.62, 0.9);
  return { html: html + fuente(c, e) };
}

// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
// ENCUESTA: una pregunta con A / B / C para que la gente conteste en comentarios.
// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function encuesta(e, c) {
  const L = await medirLineas(c, e.pregunta, { max: e.max ?? 130, min: 60 });
  const hTit = sumaAltos(L);
  const opts = e.opciones;
  const ancho = COL.w - 60 - 84 - 26;
  for (const o of opts) o.lineas = await c.envolver(o.t, { fam: 'Plex', peso: 700, px: 48, ls: -0.015 }, ancho);
  const ho = (o) => Math.max(124, o.lineas.length * 52 + 52);
  const gap = 20;
  const hOpts = opts.reduce((a, o) => a + ho(o), 0) + gap * (opts.length - 1);
  const hPeg = e.pegatina ? 110 : 0;
  const H = ALTO_ETQ + 34 + hTit + 36 + hOpts + (hPeg ? 36 + hPeg : 0);
  let y = centrar(c, H);
  let html = etiqueta(c, e.etiqueta ?? 'Pregunta', y);
  y += ALTO_ETQ + 34;
  const t = htmlLineas(c, L, y, { visible: c.primera });
  html += t.html;
  y += hTit + 36;
  opts.forEach((o, i) => {
    const h = ho(o);
    html += `<div class="item op" id="${c.id}-o${i}" data-rol="tarjeta" style="top:${y}px;height:${h}px"><div class="num">${'ABC'[i]}</div>
      <div class="itx"><b style="font-size:48px;line-height:52px">${o.lineas.map(esc).join('<br>')}</b></div></div>`;
    const tt = t.tFin + 0.15 + i * 0.4;
    c.A(`#${c.id}-o${i}`, { x: -140, opacity: 0, rotation: -3 }, { x: 0, opacity: 1, rotation: i % 2 ? 1 : -1, duration: 0.4, ease: 'back.out(1.5)' }, tt);
    c.sfx('pop', tt + 0.05, 0.55);
    y += h + gap;
  });
  if (e.pegatina) {
    html += `<div class="peg" id="${c.id}-peg" data-rol="pegatina" style="top:${y + 16}px;font-size:56px;line-height:60px;transform:rotate(-2deg)">${esc(e.pegatina)}</div>`;
    const tp = t.tFin + 0.15 + opts.length * 0.4 + 0.2;
    c.A(`#${c.id}-peg`, { scale: 0.4, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.4, ease: 'back.out(2)' }, tp);
    c.sfx('golpe', tp, 0.55);
  }
  return { html };
}

// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
// CAPTURA: una pantalla REAL del programa dentro de un móvil, con una pegatina que dice qué se está viendo.
//   imagen (en assets/), alto (de la ventana), sticker, rotulo (líneas sobre el móvil), pie
// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function captura(e, c) {
  const L = e.rotulo ? await medirLineas(c, e.rotulo, { max: 110, min: 60 }) : [];
  const hTit = sumaAltos(L);
  const ancho = 560;
  const ventana = e.ventana ?? 600;
  const hMovil = ventana + 36;
  const H = (hTit ? hTit + 34 : 0) + hMovil;
  let y = centrar(c, H, e.ajuste ?? 0);
  let html = '';
  if (L.length) {
    const t = htmlLineas(c, L, y, { visible: c.primera });
    html += t.html;
    y += hTit + 34;
  }
  const x = COL.x + 10;
  html += `<div class="movil" id="${c.id}-mv" data-rol="tarjeta" style="left:${x}px;top:${y}px;width:${ancho + 36}px;height:${hMovil}px">
    <div class="pant" style="height:${ventana}px"><img src="assets/${esc(e.imagen)}" style="width:${ancho}px;object-position:${e.pos ?? 'top'}" alt=""></div></div>`;
  c.A(`#${c.id}-mv`, { y: 800, rotation: 4 }, { y: 0, rotation: -1.5, duration: 0.6, ease: 'back.out(1.1)' }, L.length ? 0.7 : 0.2);
  c.sfx('tarjeta', L.length ? 0.85 : 0.35, 0.6);
  if (e.sticker) {
    const sy = y + (e.stickerY ?? ventana - 150);
    html += `<div class="peg" id="${c.id}-sk" data-rol="pegatina" style="top:${sy}px;left:${COL.x + 90}px;font-size:56px;line-height:60px;transform:rotate(-4deg)">${esc(e.sticker)}</div>`;
    const ts = (L.length ? 0.7 : 0.2) + 0.9;
    c.A(`#${c.id}-sk`, { scale: 0.4, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.4, ease: 'back.out(2)' }, ts);
    c.sfx('golpe', ts, 0.55);
  }
  return { html: html + fuente(c, e) };
}

// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
// CHAT: una conversación que se va escribiendo (la gestoría pidiendo las facturas…).
//   mensajes: [{ de: "ella" | "yo", t }, { de: "yo", archivo: "facturas_FINAL_v3.xlsx" }], nombre, estado
// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function chat(e, c) {
  const px = 40;
  const ancho = 440;
  const ms = [];
  for (const m of e.mensajes) {
    const lineas = m.archivo ? [] : await c.envolver(m.t, { fam: 'Plex', peso: 500, px, ls: 0 }, ancho);
    const alto = m.archivo ? 118 : lineas.length * Math.round(px * 1.26) + 50;
    ms.push({ ...m, lineas, alto });
  }
  const gap = 16;
  const hCab = 112;
  const hMsgs = ms.reduce((a, m) => a + m.alto, 0) + gap * (ms.length - 1) + 40;
  const H = hCab + hMsgs;
  const y0 = centrar(c, H, e.ajuste ?? 0);
  let html = `<div class="chat" id="${c.id}-ch" data-rol="tarjeta" style="top:${y0}px;height:${H}px">
    <div class="ch-cab"><div class="ch-av">${esc((e.nombre ?? 'Gestoría')[0])}</div><div><b>${esc(e.nombre ?? 'Gestoría')}</b><small>${esc(e.estado ?? 'en línea')}</small></div></div>`;
  let y = hCab + 20;
  ms.forEach((m, i) => {
    const mia = m.de === 'yo';
    const cuerpo = m.archivo
      ? `<div class="arch"><i>XLS</i><span><b>${esc(m.archivo)}</b><small>Hoja de cálculo · 48 KB</small></span></div>`
      : m.lineas.map(esc).join('<br>');
    html += `<div class="msg ${mia ? 'yo' : 'ella'}" id="${c.id}-m${i}" style="top:${y}px;height:${m.alto}px;${mia ? 'right' : 'left'}:24px;line-height:${Math.round(px * 1.26)}px">${cuerpo}</div>`;
    const tt = 0.5 + i * (e.paso ?? 0.95);
    c.A(`#${c.id}-m${i}`, { y: 40, opacity: 0, scale: 0.9 }, { y: 0, opacity: 1, scale: 1, duration: 0.3, ease: 'back.out(1.6)' }, tt);
    c.sfx('pop', tt, 0.5);
    y += m.alto + gap;
  });
  html += '</div>';
  c.A(`#${c.id}-ch`, { y: 60, opacity: 0 }, { y: 0, opacity: 1, duration: 0.4, ease: 'power3.out' }, 0.1);
  return { html: html + fuente(c, e) };
}

// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
// CTA: cierre. Una sola acción, la marca grande y cómo llegar a la web.   grande, sub, enlace
// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function cta(e, c) {
  const px = await c.tamano(e.grande, COL.w, { max: 175, min: 80 });
  const alto = Math.round(px * 0.94);
  const subPx = 52;
  const subL = e.sub ? await c.envolver(e.sub, { fam: 'Plex', peso: 600, px: subPx, ls: -0.005 }, COL.w) : [];
  const subAlto = Math.round(subPx * 1.18);
  const hSub = subL.length * subAlto;
  const hMarca = 104;
  const hEnl = e.enlace ? 82 : 0;
  const iconos = e.iconos ?? [];
  const hIco = iconos.length ? 112 + 40 : 0;
  const H = hIco + alto + (hSub ? 30 + hSub : 0) + 56 + hMarca + (hEnl ? 36 + hEnl : 0);
  let y = centrar(c, H);
  let html = '';
  if (iconos.length) {
    iconos.forEach((n, i) => {
      html += `<div class="ico" id="${c.id}-ic${i}" data-rol="icono" style="top:${y}px;left:${COL.x + i * 132}px">${ICONOS[n]}</div>`;
      c.A(`#${c.id}-ic${i}`, { scale: 0, rotation: -30 }, { scale: 1, rotation: i ? 6 : -6, duration: 0.4, ease: 'back.out(2.4)' }, 0.05 + i * 0.15);
      c.sfx('pop', 0.05 + i * 0.15, 0.5);
    });
    y += hIco;
  }
  html += `<div class="tit cta-g" id="${c.id}-g" data-rol="titular" style="top:${y}px;font-size:${px}px;line-height:${alto}px;color:var(--acento)">${esc(e.grande)}</div>`;
  c.A(`#${c.id}-g`, { scale: 0.6, y: 60, opacity: 0, rotation: -3 }, { scale: 1, y: 0, opacity: 1, rotation: 0, duration: 0.45, ease: 'back.out(1.8)' }, 0.1);
  c.sfx('golpe', 0.1, 0.7);
  y += alto;
  if (hSub) {
    y += 30;
    html += `<div class="sub" id="${c.id}-sub" data-rol="subtitulo" style="top:${y}px;font-size:${subPx}px;line-height:${subAlto}px">${subL.map(esc).join('<br>')}</div>`;
    c.A(`#${c.id}-sub`, { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: 0.35, ease: 'power3.out' }, 0.55);
    y += hSub;
  }
  y += 56;
  html += `<div class="gran-marca" id="${c.id}-gm" data-rol="marca" style="top:${y}px"><div class="k">${KSVG('#ffffff', '#16090f', '#e2336b')}</div><span>klima.io</span></div>`;
  c.A(`#${c.id}-gm`, { x: -80, opacity: 0 }, { x: 0, opacity: 1, duration: 0.4, ease: 'back.out(1.6)' }, 0.95);
  c.sfx('brillo', 0.95, 0.5);
  y += hMarca + 36;
  if (e.enlace) {
    html += `<div class="enlace" id="${c.id}-en" data-rol="enlace" style="top:${y}px">${esc(e.enlace)}</div>`;
    c.A(`#${c.id}-en`, { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: 0.35, ease: 'back.out(1.5)' }, 1.25);
  }
  return { html, sinMarca: true };
}


// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
// CLIP: un vídeo hecho FUERA del motor y metido tal cual, a pantalla completa (1080×1920): una gráfica de Manim, un
// plano 3D de Blender, una simulación de física de Rapier o un efecto de pixelfx. El clip se dibuja ya pensando en la
// zona segura. Si dura menos que la escena, se queda en su último fotograma (una imagen que el motor saca con ffmpeg).
//   archivo (ruta desde la raíz del motor; se copia solo), rotulo (líneas opcionales encima), pie
// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function clip(e, c) {
  const { spawnSync } = await import('node:child_process');
  const { basename, resolve: res } = await import('node:path');
  const { cpSync } = await import('node:fs');
  const nombre = basename(e.archivo);
  const ultimo = nombre.replace(/\.[a-z0-9]+$/i, '-fin.png');
  cpSync(res(c.raiz, e.archivo), res(c.dir, 'assets', nombre));
  spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-sseof', '-0.1', '-i', res(c.raiz, e.archivo), '-frames:v', '1', res(c.dir, 'assets', ultimo)]);
  const pr = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', res(c.raiz, e.archivo)], { encoding: 'utf8' });
  const durClip = Math.max(0.1, Number(pr.stdout) || c.d);
  const vd = Math.min(durClip, c.d);
  let html = `<img class="clip-fondo" src="assets/${esc(ultimo)}" data-layout-ignore alt="">`;
  html += `<video class="clip-v" id="${c.id}-v" src="assets/${esc(nombre)}" muted playsinline data-start="0" data-duration="${vd.toFixed(3)}" data-layout-ignore data-hold></video>`;
  if (e.rotulo) {
    const L = await medirLineas(c, e.rotulo, { max: 110, min: 60 });
    html += htmlLineas(c, L, Math.max(400, e.top ?? 400), { visible: c.primera }).html;
  }
  if (e.sonido) c.sfx(e.sonido, e.sonidoEn ?? 0.2, 0.6);
  return { html: html + fuente(c, e), sinMarca: e.sinMarca ?? false };
}

const ICONOS = {
  guardar: '<svg viewBox="0 0 24 24" width="62" height="62"><path d="M6.5 3.2h11a1 1 0 0 1 1 1v16.6l-6.5-4.4-6.5 4.4V4.2a1 1 0 0 1 1-1z" fill="none" stroke="#2b0d18" stroke-width="2.3" stroke-linejoin="round"/></svg>',
  enviar: '<svg viewBox="0 0 24 24" width="62" height="62"><path d="M21.2 2.8 2.8 10l6.9 3 3 6.9z" fill="none" stroke="#2b0d18" stroke-width="2.3" stroke-linejoin="round"/><path d="M21.2 2.8 9.7 13" fill="none" stroke="#2b0d18" stroke-width="2.3" stroke-linecap="round"/></svg>',
  comentar: '<svg viewBox="0 0 24 24" width="62" height="62"><path d="M4 5.5h16v10.5H10.5L6 20v-4H4z" fill="none" stroke="#2b0d18" stroke-width="2.3" stroke-linejoin="round"/></svg>',
};
export const ESCENAS = { titular, antesahora, fecha, puntos, compara, factura, cadena, encuesta, captura, chat, cta, clip };

/** Prepara una escena: añade marca, decoración y animación de la decoración. */
export function envolverEscena(e, c, resultado) {
  if (resultado.sinDeco) return resultado.html;
  decoAnim(c);
  const m = resultado.sinMarca || e.sinMarca ? '' : lockup(c);
  if (m) c.A(`#${c.id} .marca`, { x: -40, opacity: c.primera ? 1 : 0 }, { x: 0, opacity: 1, duration: 0.35, ease: 'power3.out' }, 0);
  return deco(c) + m + resultado.html;
}

// CSS de todas las escenas. Las variables (--tx, --acento…) las pone cada escena según su fondo.
export const CSS_ESCENAS = `
.esc{position:absolute;inset:0;overflow:hidden;color:var(--tx);font-family:Plex,system-ui,sans-serif}
.clip-fondo,.clip-v{position:absolute;left:0;top:0;width:1080px;height:1920px;object-fit:cover}
.marca{position:absolute;left:${COL.x}px;top:300px;height:52px;display:flex;align-items:center;gap:14px;font:700 36px/1 Plex;color:var(--tx);letter-spacing:-.01em}
.marca .k{width:52px;height:52px}
.etq{position:absolute;left:${COL.x}px;display:inline-block;font:600 34px/1 PlexMono;letter-spacing:.08em;text-transform:uppercase;padding:13px 26px 12px;border-radius:999px;background:var(--acento);color:#2b0d18;transform:rotate(-2deg);z-index:5}
.tit{position:absolute;left:${COL.x}px;width:${COL.w}px;font-family:Bric,sans-serif;font-weight:800;z-index:2}
.ln{display:block;white-space:nowrap;letter-spacing:-.035em}
.cta-g{letter-spacing:-.035em;white-space:nowrap}
.w{display:inline-block;transform-origin:50% 85%}
.mkw{position:relative;display:inline-block;color:#2b0d18}
.mkw .w,.mkw>*:not(.mk){position:relative;z-index:1}
.mk{position:absolute;left:-.1em;right:-.1em;top:.1em;bottom:0;background:#ffd23f;border-radius:.12em;transform-origin:left center;z-index:0}
.sub{position:absolute;left:${COL.x}px;width:${COL.w}px;font:600 46px/1.2 Plex;letter-spacing:-.005em;white-space:nowrap;z-index:2}
.peg{position:absolute;left:${COL.x}px;display:inline-block;white-space:nowrap;background:#fff;color:#16090f;font:800 64px/1.05 Bric;letter-spacing:-.02em;padding:12px 30px 18px;border-radius:18px;box-shadow:0 10px 30px rgba(0,0,0,.2);z-index:6}
.peg-mal{background:#d6402c;color:#fff}
.peg-bien{background:#ffd23f;color:#2b0d18}
.fte{position:absolute;left:${COL.x}px;top:1196px;width:${COL.w}px;font:600 30px/1.25 PlexMono;letter-spacing:-.01em;color:var(--tx);opacity:.9;white-space:nowrap}
.foto{position:absolute;z-index:3}
.chispas{position:absolute;z-index:7}
.dc{position:absolute;border-radius:50%}
.dc1{right:-230px;bottom:-210px;width:780px;height:780px;border:36px solid var(--acento)}
.dc2{right:96px;top:120px;width:120px;height:120px;background:var(--fuerte)}
/* calendario */
.cal{position:absolute;background:var(--tarjeta);color:var(--tarjetaTx);border-radius:44px;box-shadow:0 30px 60px var(--sombra);transform:rotate(-2deg)}
.cal-top{height:104px;background:#e2336b;color:#fff;border-radius:44px 44px 0 0;display:flex;align-items:center;justify-content:center;font:600 46px/1 PlexMono;letter-spacing:.12em}
.cal-ar{position:absolute;left:0;right:0;top:-24px;display:flex;justify-content:space-between;padding:0 64px}
.cal-ar i{display:block;width:30px;height:60px;border-radius:15px;background:#16090f;border:5px solid #fff}
.cal-dia{height:350px;display:flex;align-items:center;justify-content:center;font:800 330px/1 Bric;letter-spacing:-.05em;color:#16090f}
.cal-sem{height:84px;text-align:center;font:700 44px/84px Plex;text-transform:uppercase;letter-spacing:.14em;color:#6b5d63}
/* antes / ahora */
.ant{position:absolute;left:${COL.x}px;width:${COL.w}px;border-radius:34px;background:rgba(255,255,255,.11);color:rgba(255,255,255,.78)}
.ant-l{position:absolute;left:34px;top:20px;font:600 30px/1 PlexMono;letter-spacing:.14em}
.ant-r{position:absolute;left:34px;right:34px;height:82px;display:flex;align-items:center;justify-content:space-between}
.ant-f{position:relative;font:800 62px/1 Bric;letter-spacing:-.03em;white-space:nowrap}
.tach{position:absolute;left:-8px;right:-8px;top:52%;height:9px;border-radius:5px;background:#d6402c;transform-origin:left center}
.ant-t{font:600 34px/1 Plex}
.aho{position:absolute;left:${COL.x}px;width:${COL.w}px;border-radius:40px;background:#fff;color:#16090f;box-shadow:0 30px 60px var(--sombra)}
.aho-l{position:absolute;left:40px;top:26px;font:600 32px/1 PlexMono;letter-spacing:.14em;color:#e2336b}
.aho-g{position:absolute;left:40px;right:40px;font-family:Bric;font-weight:800;letter-spacing:-.035em;white-space:nowrap}
.aho-p{position:absolute;left:40px;font:700 42px/1.1 Plex;color:#6b5d63;white-space:nowrap}
/* puntos / encuesta */
.item{position:absolute;left:${COL.x}px;width:${COL.w}px;display:flex;align-items:center;gap:26px;padding:0 30px;background:var(--tarjeta);color:var(--tarjetaTx);border-radius:30px;box-shadow:0 14px 34px var(--sombra);z-index:2}
.num{flex:none;width:84px;height:84px;border-radius:50%;background:#e2336b;color:#fff;display:grid;place-items:center;font:800 54px/1 Bric}
.num.chk{background:#1f7a46;font-size:50px}
.itx{display:flex;flex-direction:column;gap:6px;min-width:0}
.itx b{font:700 44px/1.08 Plex;letter-spacing:-.015em;white-space:nowrap}
.itx small{font:500 34px/1.18 Plex;color:#6b5d63;white-space:nowrap}
/* compara */
.cmp{position:absolute;left:${COL.x}px;width:${COL.w}px;border-radius:34px;box-shadow:0 18px 44px var(--sombra);z-index:2}
.cmp-a{background:#fff;color:#16090f}
.cmp-b{background:#ffd23f;color:#2b0d18}
.rot{position:absolute;left:32px;top:26px;font:600 32px/1 PlexMono;letter-spacing:.14em;padding:9px 18px 8px;border-radius:999px}
.rot-a{background:#d6402c;color:#fff}
.rot-b{background:#2b0d18;color:#ffd23f}
.cmp-t{position:absolute;left:32px;right:32px;font-family:Plex;font-weight:700;letter-spacing:-.015em;white-space:nowrap}
.cmp-s{position:absolute;left:32px;right:32px;font:500 38px/46px Plex;white-space:nowrap}
.tx-a{position:relative;display:inline-block}
/* factura */
.fac{position:absolute;left:${COL.x}px;background:#fffefa;color:#2a2326;border-radius:14px;box-shadow:0 30px 60px var(--sombra);transform:rotate(-1deg);z-index:2}
.f-cab{position:absolute;left:40px;right:40px;top:34px;height:92px;display:flex;justify-content:space-between;align-items:flex-start}
.f-cab b{font:800 56px/1 Bric;letter-spacing:-.03em}
.f-cab span{font:600 26px/1.3 PlexMono;text-align:right;color:#5a5054}
.f-par{position:absolute;left:40px;right:40px;top:138px;height:104px;display:flex;gap:30px;font:500 25px/1.3 Plex;color:#4a4045}
.f-par div{flex:1}
.f-par em{display:block;font:600 22px/1 PlexMono;letter-spacing:.12em;text-transform:uppercase;color:#9c9296;margin-bottom:6px;font-style:normal}
.f-tab{position:absolute;left:40px;right:40px;top:254px;height:204px;border-top:3px solid #16090f}
.f-th{display:flex;justify-content:space-between;height:44px;align-items:center;font:600 22px/1 PlexMono;letter-spacing:.1em;text-transform:uppercase;color:#9c9296}
.f-tr{position:absolute;left:0;right:0;height:52px;display:flex;justify-content:space-between;align-items:center;font:500 30px/1 Plex;border-bottom:1px solid #e6dde1}
.f-tr span:last-child,.f-base span:last-child,.f-imp span:last-child{font-family:PlexMono;font-weight:600}
.f-base{position:absolute;left:40px;right:40px;top:470px;height:50px;display:flex;justify-content:space-between;align-items:center;font:500 30px/1 Plex}
.f-imp{position:absolute;left:40px;right:40px;top:520px;height:62px;display:flex;justify-content:space-between;align-items:center;font:700 34px/1 Plex;padding:0 14px;margin:0 -14px}
.f-tot{position:absolute;left:40px;right:40px;top:592px;height:74px;display:flex;justify-content:space-between;align-items:center;border-top:3px solid #16090f;font:800 44px/1 Bric}
.f-tot .tt{position:absolute;right:0;font:700 46px/1 PlexMono;background:#ffd23f;padding:4px 10px}
.f-pie{position:absolute;left:40px;right:40px;top:682px;height:90px;display:flex;align-items:center;gap:22px}
.f-pie .qr{width:84px;height:84px;flex:none}
.f-pie p{font:700 28px/1.2 Plex}
.f-pie small{font:400 22px/1.2 Plex;color:#6b5d63}
.aro{position:absolute;left:18px;right:18px;top:512px;height:78px;border:7px solid #d6402c;border-radius:42px;transform-origin:center}
.vis{position:absolute;right:-46px;top:512px;width:78px;height:78px;border-radius:50%;background:#1f7a46;color:#fff;font:800 50px/78px Bric;text-align:center}
/* cadena */
.blq{position:absolute;left:${COL.x}px;width:${COL.w}px;background:#fff;color:#16090f;border-radius:26px;box-shadow:0 14px 34px var(--sombra);z-index:2}
.blq.mal{background:#fff1ee;box-shadow:0 0 0 7px #d6402c, 0 14px 34px var(--sombra)}
.b-l{position:absolute;left:30px;top:22px;font:600 28px/1 PlexMono;letter-spacing:.1em;color:#e2336b}
.blq.mal .b-l{color:#d6402c}
.b-i{position:absolute;right:30px;top:14px;font:800 58px/1 Bric;letter-spacing:-.03em}
.blq.mal .b-i{color:#d6402c}
.b-h,.b-p{position:absolute;left:30px;font:600 30px/1 PlexMono;color:#2a2326}
.b-h{top:84px}
.b-p{top:122px;color:#6b5d63}
.b-h span,.b-p span{display:inline-block;width:170px;font:600 28px/1 Plex;color:#7d7176;letter-spacing:.04em;text-transform:uppercase}
.enl{position:absolute;left:${COL.x + 300}px;width:40px;color:#ffd23f;z-index:3}
.sello{position:absolute;left:${COL.x + 70}px;font:800 54px/1 Bric;letter-spacing:-.02em;color:#d6402c;background:#fff;border:7px solid #d6402c;border-radius:14px;padding:8px 24px 10px;transform:rotate(-4deg);z-index:8;white-space:nowrap}
/* captura */
.movil{position:absolute;background:#0e0a0c;border-radius:64px;padding:18px;box-shadow:0 40px 80px var(--sombra);z-index:2}
.pant{width:100%;border-radius:46px;overflow:hidden;background:#f4f0f2}
.pant img{display:block;width:100%;height:100%;object-fit:cover}
/* chat */
.chat{position:absolute;left:${COL.x}px;width:${COL.w}px;background:#f1ece6;border-radius:40px;box-shadow:0 30px 60px var(--sombra);overflow:hidden;z-index:2;color:#16090f}
.ch-cab{position:absolute;left:0;right:0;top:0;height:112px;background:#fff;display:flex;align-items:center;gap:20px;padding:0 30px}
.ch-av{width:68px;height:68px;border-radius:50%;background:#2b0d18;color:#fff;display:grid;place-items:center;font:700 32px/1 Plex}
.ch-cab b{display:block;font:700 36px/1.1 Plex}
.ch-cab small{font:400 26px/1.2 Plex;color:#7a6f74}
.msg{position:absolute;max-width:${440 + 56}px;padding:18px 26px 14px;border-radius:30px;font:500 40px/1.26 Plex;box-shadow:0 4px 12px rgba(0,0,0,.08);white-space:nowrap;display:flex;align-items:center}
.msg.ella{background:#fff;border-bottom-left-radius:10px}
.msg.yo{background:#e2336b;color:#fff;border-bottom-right-radius:10px}
.arch{display:flex;align-items:center;gap:18px}
.arch i{flex:none;width:62px;height:76px;border-radius:10px;background:#1f7a46;color:#fff;font:700 22px/76px Plex;text-align:center;font-style:normal}
.arch b{display:block;font:700 30px/1.1 Plex}
.arch small{font:400 24px/1.2 Plex;opacity:.85}
/* cierre */
.ico{position:absolute;width:112px;height:112px;border-radius:50%;background:#fff;display:grid;place-items:center;box-shadow:0 10px 26px rgba(0,0,0,.28);z-index:3}
.gran-marca{position:absolute;left:${COL.x}px;display:flex;align-items:center;gap:22px;font:700 70px/1 Plex;letter-spacing:-.02em;color:var(--tx)}
.gran-marca .k{width:96px;height:96px}
.enlace{position:absolute;left:${COL.x}px;display:inline-block;background:var(--acento);color:#2b0d18;font:700 38px/1 Plex;padding:20px 32px 22px;border-radius:999px;transform:rotate(-1.5deg);white-space:nowrap}
`;
