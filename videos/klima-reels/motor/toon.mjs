// «Klima Toon»: el estilo de los reels con personaje (rayos de sol, número gigante con contorno, subtítulos palabra a palabra
// con caja de selección, lluvia de billetes y un muñeco con contorno de pegatina). La escena `toon` es una sola pieza muy
// configurable; el guion decide qué lleva cada una.
//
// Todo lo que se lee va dentro de la zona segura (x 120–888, y 288–1248): el subtítulo arriba, el número en el centro y la
// cabeza del personaje debajo, apoyado en un mostrador que tapa el corte plano del busto. Lo que Instagram cubre (abajo, los
// lados) solo lleva decoración: rayos, el frente del mostrador y billetes.
import { esc, KSVG } from './escenas.mjs';
import { agrupar } from './habla.mjs';

// ── medidas del lienzo ─────────────────────────────────────────────────────────────────────────────────────────
const CX = 540; // centro de la pantalla
const ANCHO = 640; // ancho máximo de un bloque de texto (con el «latido» de escala sigue dentro de la zona segura y queda centrado)
const X0 = CX - ANCHO / 2;
const CAP = { top: 322, px: 62, lh: 74, ancho: 628 }; // subtítulo (la píldora oscura que lo rodea ocupa ~60 px más)
const HERO = { top: 520 }; // número / titular (deja sitio a un subtítulo de dos líneas encima)
const MOSTRADOR = 1236; // borde de arriba del mostrador (tapa el corte plano del busto); tope de la zona segura = 1248
const CABEZA_W = 316; // ancho de la cabeza en pantalla (todas las poses se escalan para que midan lo mismo)

export const FONDOS_TOON = {
  solrosa: { bg: '#ff5a93', ra: '#ff4f8b', rb: '#ffc83d', glow: 'rgba(255,255,255,.62)', mostr: '#6b1b3d', mostr2: '#4a1130', labio: '#ff9fc0', tx: '#ffffff' },
  solvino: { bg: '#3d0f27', ra: '#4f1632', rb: '#7c2150', glow: 'rgba(255,111,165,.5)', mostr: '#ff5a93', mostr2: '#e0457d', labio: '#ffc83d', tx: '#ffffff' },
};

const DARK = '#2b0d18';

// ── pequeños generadores ───────────────────────────────────────────────────────────────────────────────────────
function prng(semilla) {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const euro = (cx, cy, r, color, grosor) => {
  const x1 = (cx + 0.5 * r).toFixed(1);
  const ya = (cy - 0.42 * r).toFixed(1);
  const yb = (cy + 0.42 * r).toFixed(1);
  const rr = (0.66 * r).toFixed(1);
  return `<path d="M${x1} ${ya}A${rr} ${rr} 0 1 0 ${x1} ${yb}M${(cx - 0.68 * r).toFixed(1)} ${(cy - 0.15 * r).toFixed(1)}H${(cx + 0.4 * r).toFixed(1)}M${(cx - 0.68 * r).toFixed(1)} ${(cy + 0.15 * r).toFixed(1)}H${(cx + 0.32 * r).toFixed(1)}" fill="none" stroke="${color}" stroke-width="${grosor}" stroke-linecap="round" stroke-linejoin="round"/>`;
};

// cifras dibujadas con trazos (así el billete no lleva texto que el comprobador pueda confundir con un rótulo)
const CIFRA = {
  '1': (x, y, s) => `<path d="M${x + 3 * s} ${y + 8 * s}L${x + 11 * s} ${y}V${y + 30 * s}" />`,
  '0': (x, y, s) => `<ellipse cx="${x + 10 * s}" cy="${y + 15 * s}" rx="${8 * s}" ry="${14 * s}" />`,
  '5': (x, y, s) => `<path d="M${x + 18 * s} ${y + 1 * s}H${x + 4 * s}L${x + 3 * s} ${y + 14 * s}Q${x + 9 * s} ${y + 10 * s} ${x + 14 * s} ${y + 13 * s}Q${x + 20 * s} ${y + 17 * s} ${x + 18 * s} ${y + 25 * s}Q${x + 14 * s} ${y + 31 * s} ${x + 3 * s} ${y + 28 * s}" />`,
};
const cifras = (valor, x, y, s) => `<g fill="none" stroke="${DARK}" stroke-width="${(5 / s).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round" transform="translate(0 0)">${[...valor].map((d, i) => CIFRA[d](x + i * 26 * s, y, s)).join('')}</g>`;

const BILLETES = {
  verde: { cuerpo: '#58c985', borde: '#b5f0cd', medio: '#8de6b0', valor: '100' },
  rosa: { cuerpo: '#ff86ae', borde: '#ffd4e3', medio: '#ffb1cb', valor: '10' },
  naranja: { cuerpo: '#ffae52', borde: '#ffdcaa', medio: '#ffc787', valor: '50' },
};
const billeteSVG = (tipo) => {
  const b = BILLETES[tipo];
  return `<svg viewBox="0 0 220 120" width="100%" height="100%"><rect x="5" y="5" width="210" height="110" rx="14" fill="${b.cuerpo}" stroke="${DARK}" stroke-width="7"/><rect x="18" y="18" width="184" height="84" rx="8" fill="none" stroke="${b.borde}" stroke-width="3.5" stroke-dasharray="11 7"/><circle cx="110" cy="60" r="31" fill="${b.medio}" stroke="${DARK}" stroke-width="6"/>${euro(110, 60, 31, DARK, 6.5)}${cifras(b.valor, 26, 26, 0.8)}${cifras(b.valor, 150 - (b.valor.length - 2) * 14, 66, 0.8)}</svg>`;
};
const monedaSVG = () =>
  `<svg viewBox="0 0 120 120" width="100%" height="100%"><circle cx="60" cy="60" r="54" fill="#ffd23f" stroke="${DARK}" stroke-width="7"/><circle cx="60" cy="60" r="40" fill="#ffe27a" stroke="#d99a12" stroke-width="5"/>${euro(60, 60, 30, '#b8760c', 8)}</svg>`;

// ── el fondo: rayos que giran despacio, brillo central y viñeta ────────────────────────────────────────────────
function fondoHTML(c, e, P) {
  const id = c.id;
  c.A(`#${id}-rayos`, { rotation: -7 }, { rotation: 7, duration: c.d, ease: 'none' }, 0);
  return `<div class="tn-fondo" style="background:${P.bg}" data-layout-allow-overflow>
<div class="tn-rayos" id="${id}-rayos" style="background:repeating-conic-gradient(from 0deg,${P.ra} 0deg 9deg,${P.rb} 9deg 18deg)" data-layout-allow-overflow></div>
<div class="tn-brillo" style="background:radial-gradient(circle at 50% 40%,${P.glow} 0,rgba(255,255,255,0) 54%)" data-layout-allow-overflow></div>
<div class="tn-vineta" data-layout-allow-overflow></div>
</div>`;
}

// ── lluvia de billetes y monedas ───────────────────────────────────────────────────────────────────────────────
function lluvia(c, e) {
  const d = e.dinero;
  if (!d || !d.n) return { atras: '', frente: '' };
  const r = prng(d.semilla ?? 1);
  const tEn = d.en != null ? (c.tokens[d.en]?.ini ?? 0) : 0;
  let atras = '';
  let frente = '';
  for (let k = 0; k < d.n; k++) {
    const moneda = r() < 0.4;
    const tipo = moneda ? 'moneda' : ['verde', 'verde', 'rosa', 'naranja'][Math.floor(r() * 4)];
    const s = 0.55 + r() * 0.7; // escala = cercanía
    const ancho = Math.round((moneda ? 118 : 218) * s);
    const alto = Math.round((moneda ? 118 : 118) * s);
    let x0 = Math.round(-40 + r() * 1000);
    const v = Math.round((380 + r() * 430) * (0.7 + s * 0.5)); // px/s
    const rot0 = Math.round(r() * 360);
    const giro = (r() < 0.5 ? -1 : 1) * Math.round(120 + r() * 360); // grados por segundo
    const lleno = d.en == null && r() < 0.6; // ya cayendo en el primer fotograma
    const y0 = lleno ? Math.round(-60 + r() * 1900) : -300;
    const ini = lleno ? 0 : (d.en != null ? tEn : 0) + r() * Math.max(0.4, Math.min(c.d - 1, 3.2) * 0.8);
    const y1 = 2250;
    const dur = Math.max(0.6, (y1 - y0) / v);
    const id = `${c.id}-m${k}`;
    c.A(`#${id}`, { y: y0, rotation: rot0 }, { y: y1, rotation: rot0 + (giro * dur) / 1, duration: dur, ease: 'none' }, ini);
    c.A(`#${id} .sw`, { x: -26 * s }, { x: 26 * s, duration: 0.9 + r() * 0.8, ease: 'sine.inOut', repeat: Math.max(1, Math.floor(dur / 1.1)), yoyo: true }, ini);
    c.A(`#${id} .fl`, { scaleX: 1 }, { scaleX: moneda ? 0.2 : 0.55, duration: 0.45 + r() * 0.4, ease: 'sine.inOut', repeat: Math.max(1, Math.floor(dur / 0.6)), yoyo: true }, ini);
    const cerca = s > 1.0;
    // los de delante van solo por los laterales (la cara del personaje ocupa de 330 a 750 px)
    if (cerca) x0 = r() < 0.5 ? Math.round(-60 + r() * 110) : Math.round(790 + r() * 170);
    const html = `<div class="tn-sp${cerca ? ' fr' : ''}" id="${id}" data-layout-ignore style="left:${x0}px;width:${ancho}px;height:${alto}px;${cerca ? 'filter:blur(2.2px)' : ''}" data-layout-allow-overflow><div class="sw"><div class="fl">${moneda ? monedaSVG() : billeteSVG(tipo)}</div></div></div>`;
    if (cerca) frente += html;
    else atras += html;
  }
  if (d.en != null) c.sfx('monedas', Math.max(0, tEn - 0.05), 0.9);
  return { atras, frente };
}

// ── el personaje ───────────────────────────────────────────────────────────────────────────────────────────────
function personajeHTML(c, e, cabezaTop, cabezaW) {
  const pj = e.personaje ?? { pose: 'hola' };
  const cambios = (pj.cambios ?? []).map((k) => ({ pose: k.pose, t: c.tokens[k.en]?.ini ?? 0 })).sort((a, b) => a.t - b.t);
  const secuencia = [{ pose: pj.pose, t: 0 }, ...cambios];
  const usadas = [...new Set(secuencia.map((q) => q.pose))];
  const cx = pj.x ?? CX;
  let html = '';
  for (const nombre of usadas) {
    const m = c.poses.find((q) => q.nombre === nombre);
    if (!m) throw new Error(`No existe la pose «${nombre}» del personaje (hay: ${c.poses.map((q) => q.nombre).join(', ')})`);
    const s = cabezaW / m.cabeza.w;
    const w = Math.round(m.ancho * s);
    const h = Math.round(m.alto * s);
    const left = Math.round(cx - m.cabeza.cx * s);
    const top = Math.round(cabezaTop + (pj.bajar ?? 0) - m.cabeza.top * s);
    if (top + h < MOSTRADOR + 12) throw new Error(`El busto «${nombre}» se queda corto: su borde inferior (${top + h}) queda por encima del mostrador (${MOSTRADOR}).`);
    html += `<img class="tn-pose" id="${c.id}-pose-${nombre}" src="assets/${c.personaje}-${nombre}.png" style="left:${left}px;top:${top}px;width:${w}px;height:${h}px" data-layout-allow-overflow alt="">`;
  }
  // cuál se ve en cada momento: la primera ya está en el fotograma 0; el resto aparece cuando le toca
  secuencia.forEach((q, i) => {
    const ant = i > 0 ? secuencia[i - 1] : null;
    if (i === 0) return;
    if (ant && ant.pose !== q.pose) c.A(`#${c.id}-pose-${ant.pose}`, { opacity: 1 }, { opacity: 0, duration: 0.001, immediateRender: false }, q.t);
    if (!ant || ant.pose !== q.pose) c.A(`#${c.id}-pose-${q.pose}`, { opacity: 0 }, { opacity: 1, duration: 0.001, immediateRender: false }, q.t);
    c.A(`#${c.id}-pers`, { scale: 0.955 }, { scale: 1, duration: 0.26, ease: 'back.out(3.2)', immediateRender: false }, q.t);
  });
  // las poses que NO son la inicial empiezan ocultas
  for (const nombre of usadas) {
    if (nombre !== pj.pose) {
      const primera = secuencia.find((q) => q.pose === nombre).t;
      c.A(`#${c.id}-pose-${nombre}`, { opacity: 0 }, { opacity: 0, duration: 0.001 }, Math.max(0, primera - 0.002));
    }
  }
  c.A(`#${c.id}-bob`, { y: 0, scaleY: 1 }, { y: -10, scaleY: 1.012, duration: 0.62, ease: 'sine.inOut', repeat: Math.max(1, Math.floor(c.d / 0.62) - 1), yoyo: true }, 0);
  if (!c.primera) c.A(`#${c.id}-pers`, { y: 360, opacity: 1 }, { y: 0, opacity: 1, duration: 0.5, ease: 'back.out(1.5)' }, 0.02);
  return `<div class="tn-pers" id="${c.id}-pers" data-layout-allow-overflow><div class="tn-bob" id="${c.id}-bob">${html}</div></div>`;
}

// ── mostrador, placa con el nombre y cosas encima ─────────────────────────────────────────────────────────────
function mostradorHTML(c, e, P) {
  let html = `<div class="tn-mostr" style="top:${MOSTRADOR}px;--m:${P.mostr};--m2:${P.mostr2};--l:${P.labio}" data-layout-allow-overflow><div class="lab"></div><div class="frente"></div></div>`;
  const pl = e.placa;
  if (pl) {
    html += `<div class="tn-placa" id="${c.id}-placa" data-rol="placa" style="left:120px;top:${MOSTRADOR - 104}px">${pl.marca ? `<div class="kk">${KSVG('#ffffff', '#16090f', '#e2336b')}</div>` : `<div class="kk">${KSVG('#16090f', '#fbf6f2', '#e2336b')}</div>`}<div class="tx"><b>${esc(pl.nombre)}</b><small>${esc(pl.rol)}</small></div></div>`;
    if (!c.primera) c.A(`#${c.id}-placa`, { x: -300, opacity: 0 }, { x: 0, opacity: 1, duration: 0.45, ease: 'back.out(1.6)' }, 0.25);
  }
  if (e.sello) {
    const s = e.sello;
    const t = c.tokens[s.en]?.ini ?? 0.6;
    html += `<div class="tn-sello" id="${c.id}-sello" data-rol="sello" data-layout-allow-occlusion data-layout-allow-overlap style="left:${s.x}px;top:${s.y}px;--r:${s.rot ?? -8}deg">${esc(s.texto)}</div>`;
    c.A(`#${c.id}-sello`, { scale: 2.6, opacity: 0, rotation: (s.rot ?? -8) - 14 }, { scale: 1, opacity: 1, rotation: s.rot ?? -8, duration: 0.2, ease: 'power4.in' }, t);
    c.A(`#${c.id}-cam`, { x: 0, y: 0 }, { x: 5, y: 7, duration: 0.05, repeat: 3, yoyo: true, ease: 'sine.inOut', immediateRender: false }, t + 0.2);
    c.sfx('golpe', t + 0.2, 0.9);
  }
  (e.iconos ?? []).forEach((n, i) => {
    const t = c.tokens[i === 0 ? 0 : 4]?.ini ?? 0.5 + i * 0.5;
    const x = i === 0 ? X0 - 40 : X0 + ANCHO - 110;
    html += `<div class="tn-ico" id="${c.id}-ico${i}" data-rol="icono" style="left:${x}px;top:${MOSTRADOR - 232}px">${ICONOS[n]}</div>`;
    c.A(`#${c.id}-ico${i}`, { scale: 0, rotation: -40 }, { scale: 1, rotation: i ? 8 : -8, duration: 0.45, ease: 'back.out(2.6)' }, t);
    c.A(`#${c.id}-ico${i}`, { y: 0 }, { y: -14, duration: 0.5, ease: 'sine.inOut', repeat: 5, yoyo: true, immediateRender: false }, t + 0.5);
    c.sfx('pop', t, 0.6);
  });
  return html;
}

const ICONOS = {
  guardar: '<svg viewBox="0 0 24 24" width="74" height="74"><path d="M6.5 3.2h11a1 1 0 0 1 1 1v16.6l-6.5-4.4-6.5 4.4V4.2a1 1 0 0 1 1-1z" fill="#ffd23f" stroke="#2b0d18" stroke-width="2.1" stroke-linejoin="round"/></svg>',
  enviar: '<svg viewBox="0 0 24 24" width="74" height="74"><path d="M21.2 2.8 2.8 10l6.9 3 3 6.9z" fill="#ffffff" stroke="#2b0d18" stroke-width="2.1" stroke-linejoin="round"/><path d="M21.2 2.8 9.7 13" fill="none" stroke="#2b0d18" stroke-width="2.1" stroke-linecap="round"/></svg>',
};

// ── el titular / número gigante ────────────────────────────────────────────────────────────────────────────────
const LILITA = { fam: 'Lilita', peso: 400, ls: 0.012 };

async function alturaHero(c, e) {
  // calcula tamaños y alturas de todos los textos del héroe antes de dibujar nada
  const out = { lineas: [], numeros: [], alto: 0 };
  if (e.titulo) {
    for (const l of e.titulo.lineas) {
      const px = await c.tamano(l.t, ANCHO, { ...LILITA, max: l.max ?? 150, min: 64, margen: 0.94 });
      out.lineas.push({ ...l, px, alto: Math.round(px * 1.0) });
    }
    out.alto = Math.max(out.alto, out.lineas.reduce((a, l) => a + l.alto, 0));
  }
  for (const n of e.numeros ?? []) {
    const lin = n.texto.split('\n');
    let px = n.max ?? 215;
    for (const t of lin) px = Math.min(px, await c.tamano(t, ANCHO, { ...LILITA, max: n.max ?? 215, min: 90, margen: 0.94 }));
    const hPre = n.pre ? 74 : 0;
    const hPost = n.post ? 78 : 0;
    const alto = hPre + lin.length * Math.round(px * 0.9) + hPost;
    out.numeros.push({ ...n, px, hPre, hPost, alto, lin });
    out.alto = Math.max(out.alto, alto);
  }
  return out;
}

function heroHTML(c, e, H) {
  let html = '';
  const tok = (i, def = 0) => (i == null ? def : (c.tokens[i]?.ini ?? def));
  const entra = (id, t, primera) => {
    c.ventanas.push([t, t + 0.65]);
    if (primera) {
      c.A(`#${id}`, { scale: 1 }, { scale: 1.03, duration: 0.5, ease: 'sine.inOut', yoyo: true, repeat: 1 }, 0.3);
      return;
    }
    c.A(`#${id}`, { scale: 0.25, rotation: -9, opacity: 0 }, { scale: 1, rotation: 0, opacity: 1, duration: 0.5, ease: 'back.out(2.3)' }, t);
    c.A(`#${c.id}-cam`, { scale: 1.035 }, { scale: 1, duration: 0.32, ease: 'power2.out', immediateRender: false }, t);
    c.sfx('pop', t, 0.8);
  };
  // titular en líneas (cada línea entra cuando se dice su palabra)
  let y = Math.round((H.alto - H.lineas.reduce((a, l) => a + l.alto, 0)) / 2);
  H.lineas.forEach((l, i) => {
    const id = `${c.id}-ln${i}`;
    const t = tok(l.en, 0);
    const primera = c.primera && (l.en ?? 0) === 0;
    html += `<div class="tn-ln" id="${id}" data-rol="titular" data-layout-allow-overflow style="top:${y}px;font-size:${l.px}px;line-height:${l.alto}px;height:${l.alto}px;--sw:${Math.round(l.px * 0.075)}px;filter:drop-shadow(0 ${Math.round(l.px * 0.05)}px 0 ${DARK})"><span class="tr" aria-hidden="true" data-layout-ignore>${esc(l.t)}</span><span class="fi"${e.sello ? ' data-layout-allow-occlusion data-layout-allow-overlap' : ''} style="color:${l.color ?? '#ffd23f'}">${esc(l.t)}</span></div>`;
    entra(id, t, primera);
    c.instantes.push(primera ? 1.5 : t + 0.75);
    y += l.alto;
  });
  // números (se pueden sustituir unos a otros)
  H.numeros.forEach((n, i) => {
    const id = `${c.id}-n${i}`;
    const t = tok(n.en, 0);
    const tFin = n.hasta != null ? tok(n.hasta, c.d) : null;
    const top = Math.round((H.alto - n.alto) / 2);
    const grande = `<div class="tn-big${n.tachado ? ' tachado' : ''}" data-layout-allow-overflow style="top:${n.hPre}px;font-size:${n.px}px;line-height:${Math.round(n.px * 0.9)}px;height:${n.lin.length * Math.round(n.px * 0.9)}px;--sw:${Math.round(n.px * 0.07)}px"><span class="tr" aria-hidden="true" data-layout-ignore>${n.lin.map(esc).join('<br>')}</span><span class="fi"${n.tachado ? ' data-layout-allow-occlusion data-layout-allow-overlap' : ''}>${n.lin.map(esc).join('<br>')}</span></div>`;
    const pre = n.pre ? `<div class="tn-pre" style="top:0">${esc(n.pre)}</div>` : '';
    const post = n.post ? `<div class="tn-post" style="top:${n.hPre + n.lin.length * Math.round(n.px * 0.9) + 8}px">${esc(n.post)}</div>` : '';
    const strike = n.tachado ? `<div class="tn-strike" id="${id}-x" data-layout-ignore style="top:${n.hPre + Math.round(n.px * 0.9 * 0.5)}px"></div>` : '';
    html += `<div class="tn-n" id="${id}" data-rol="${n.tachado ? 'dato-tachado' : 'numero'}" style="top:${top}px;height:${n.alto}px">${pre}${grande}${post}${strike}</div>`;
    entra(id, t, c.primera && n.en == null);
    c.instantes.push(c.primera && n.en == null ? 1.5 : t + 0.75);
    if (n.tachado) c.A(`#${id}-x`, { scaleX: 0 }, { scaleX: 1, duration: 0.22, ease: 'power3.out' }, t + 0.38);
    if (tFin != null) {
      c.A(`#${id}`, { opacity: 1, y: 0 }, { opacity: 0, y: -40, duration: 0.18, ease: 'power2.in', immediateRender: false }, tFin - 0.02);
    }
    // latido suave mientras está en pantalla
    const resto = (tFin ?? c.d) - t - 0.7;
    if (resto > 0.8) c.A(`#${id} .tn-big`, { scale: 1 }, { scale: 1.03, duration: 0.7, ease: 'sine.inOut', repeat: Math.max(1, Math.floor(resto / 0.7)), yoyo: true, immediateRender: false }, t + 0.6);
  });
  return `<div class="tn-hero" style="top:${HERO.top}px;height:${H.alto}px">${html}</div>`;
}

// ── subtítulos palabra a palabra ───────────────────────────────────────────────────────────────────────────────
async function subtitulosHTML(c) {
  const toks = c.tokens;
  if (!toks.length) return '';
  const frases = agrupar(toks, { fin: c.d });
  const fam = { fam: 'Bric', peso: 800, px: CAP.px, ls: -0.01 };
  const medidas = await c.medir([...toks.map((t) => ({ ...fam, texto: t.mostrar })), { ...fam, texto: 'a a' }, { ...fam, texto: 'aa' }]);
  const espacio = medidas[toks.length] - medidas[toks.length + 1];
  let html = '';
  frases.forEach((ix, f) => {
    // reparto en líneas con las medidas reales
    const lineas = [];
    let linea = [];
    let w = 0;
    for (const i of ix) {
      const wi = medidas[i];
      if (linea.length && w + espacio + wi > CAP.ancho) { lineas.push(linea); linea = []; w = 0; }
      w += (linea.length ? espacio : 0) + wi;
      linea.push(i);
    }
    if (linea.length) lineas.push(linea);
    if (lineas.length > 2) throw new Error(`Subtítulo demasiado largo en la escena ${c.id}, frase ${f + 1}`);
    const pid = `${c.id}-cp${f}`;
    const primeraT = toks[ix[0]].ini;
    const ultimaT = toks[ix[ix.length - 1]].fin;
    const sig = frases[f + 1] ? toks[frases[f + 1][0]].ini : null;
    const esUltima = f === frases.length - 1;
    html += `<div class="tn-cp" id="${pid}" data-rol="subtitulo" style="top:${CAP.top - 16}px"><div class="cb">${lineas
      .map((L) => `<div class="cl">${L.map((i) => {
        const t = toks[i];
        return `<span class="cw${t.emph ? ' em' : ''}" id="${c.id}-w${i}">${esc(t.mostrar)}${t.emph ? `<i class="sel" id="${c.id}-s${i}"><b class="h1"></b><b class="h2"></b><b class="h3"></b><b class="h4"></b></i>` : ''}</span>`;
      }).join(' ')}</div>`)
      .join('')}</div></div>`;
    c.instantes.push(toks[ix[ix.length - 1]].ini + 0.32);
    const ent = Math.max(0, primeraT - 0.05);
    // La caja aparece ya opaca (si se funde, durante ese instante el texto no se lee sobre los rayos) y solo se asienta.
    c.A(`#${pid}`, { opacity: 0 }, { opacity: 1, duration: 0.01 }, ent);
    c.A(`#${pid}`, { y: 16, scale: 0.94 }, { y: 0, scale: 1, duration: 0.14, ease: 'power2.out' }, ent);
    if (!esUltima) c.A(`#${pid}`, { opacity: 1 }, { opacity: 0, duration: 0.01, immediateRender: false }, Math.max(toks[ix[ix.length - 1]].ini + 0.14, Math.min(ultimaT + 0.2, (sig ?? ultimaT + 0.4) - 0.1)));
    ix.forEach((i, k) => {
      const t = toks[i];
      const w = `#${c.id}-w${i}`;
      // por decir: tenue; al decirse: se enciende con un pequeño golpe; ya dicha: algo apagada (la caja de selección se queda)
      c.A(w, { opacity: 0.68, scale: 1, y: 0 }, { opacity: 1, scale: 1.13, y: -3, duration: 0.08, ease: 'power2.out' }, t.ini);
      c.A(w, { scale: 1.13, y: -3 }, { scale: 1, y: 0, duration: 0.12, ease: 'power2.inOut', immediateRender: false }, t.ini + 0.08);
      if (!t.emph) {
        const apaga = k < ix.length - 1 ? Math.max(toks[ix[k + 1]].ini, t.ini + 0.21) : Math.max(Math.min(c.d - 0.3, t.fin + 0.2), t.ini + 0.21);
        c.A(w, { opacity: 1 }, { opacity: 0.86, duration: 0.12, immediateRender: false }, apaga);
      }
      if (t.emph) {
        c.A(`#${c.id}-s${i}`, { opacity: 0, scale: 1.35 }, { opacity: 1, scale: 1, duration: 0.2, ease: 'back.out(2.2)' }, t.ini + 0.02);
        c.sfx('clic', t.ini + 0.02, 0.5);
      }
    });
  });
  return html;
}

// ── la escena ──────────────────────────────────────────────────────────────────────────────────────────────────
export async function toon(e, c) {
  const P = FONDOS_TOON[e.fondo ?? 'solrosa'];
  if (!P) throw new Error(`Fondo toon desconocido «${e.fondo}»`);
  c.ventanas = [];
  const H = await alturaHero(c, e);
  const cabezaTop = HERO.top + H.alto + 34;
  const ll = lluvia(c, e);
  let html = '';
  html += fondoHTML(c, e, P);
  html += `<div class="tn-cam" id="${c.id}-cam">`;
  html += ll.atras;
  // la cabeza (del pelo a la barbilla ≈ 1,1 × su ancho) tiene que caber entre el titular y el mostrador: si el titular es alto, el personaje se hace algo más pequeño
  const cabezaW = Math.max(230, Math.min(CABEZA_W, Math.floor((MOSTRADOR - 14 - cabezaTop - (e.personaje?.bajar ?? 0)) / 1.1)));
  html += personajeHTML(c, e, cabezaTop, cabezaW);
  html += mostradorHTML(c, e, P);
  html += ll.frente;
  html += heroHTML(c, e, H);
  html += await subtitulosHTML(c);
  html += `</div>`;
  // no se comprueba ni se fotografía en mitad de una entrada (el «rebote» se sale un momento de la zona segura a propósito)
  const libres = c.instantes.filter((x) => !c.ventanas.some(([a, b]) => x > a && x < b));
  c.instantes.splice(0, c.instantes.length, ...libres);
  if (!c.primera) {
    html += `<div class="tn-flash" id="${c.id}-flash" data-layout-allow-overflow></div>`;
    c.A(`#${c.id}-flash`, { opacity: 0.8 }, { opacity: 0, duration: 0.22, ease: 'power2.out' }, 0);
  }
  return { html, sinMarca: true, sinDeco: true };
}

export const CSS_TOON = `
.tn-fondo,.tn-cam{position:absolute;inset:0}
.tn-rayos{position:absolute;left:50%;top:42%;width:3200px;height:3200px;margin:-1600px 0 0 -1600px}
.tn-brillo,.tn-vineta{position:absolute;inset:0}
.tn-vineta{background:radial-gradient(ellipse at 50% 46%,rgba(43,13,24,0) 52%,rgba(43,13,24,.5) 100%)}
.tn-sp{position:absolute;top:0}
.tn-sp.fr{z-index:2}
.tn-sp .sw,.tn-sp .fl{width:100%;height:100%}
.tn-pers{position:absolute;inset:0;transform-origin:50% ${MOSTRADOR}px}
.tn-bob{position:absolute;inset:0;transform-origin:50% ${MOSTRADOR}px}
.tn-pose{position:absolute}
.tn-mostr{position:absolute;left:-40px;right:-40px;bottom:-60px}
.tn-mostr .lab{position:absolute;left:0;right:0;top:0;height:38px;background:var(--l);border-top:9px solid ${DARK};border-bottom:9px solid ${DARK};box-sizing:border-box}
.tn-mostr .frente{position:absolute;left:0;right:0;top:38px;bottom:0;background:repeating-linear-gradient(90deg,var(--m) 0 118px,var(--m2) 118px 124px)}
.tn-placa{position:absolute;display:flex;align-items:center;gap:16px;height:96px;padding:0 30px 0 14px;background:#fff;border:7px solid ${DARK};border-radius:22px;box-shadow:0 8px 0 ${DARK};z-index:3}
.tn-placa .kk{width:56px;height:56px;flex:none}
.tn-placa .tx{display:flex;flex-direction:column;justify-content:center;gap:2px}
.tn-placa b{font:400 42px/1 Lilita;color:${DARK};letter-spacing:.01em}
.tn-placa small{font:700 28px/1.05 Plex;color:#6b5d63;white-space:nowrap}
.tn-sello{position:absolute;z-index:4;font:400 58px/1 Lilita;color:#e0262d;background:rgba(255,255,255,.94);border:9px solid #e0262d;border-radius:14px;padding:6px 22px 10px;transform:rotate(var(--r));white-space:nowrap;letter-spacing:.02em}
.tn-ico{position:absolute;z-index:4;width:118px;height:118px;border-radius:50%;background:#ff4f8b;border:8px solid ${DARK};display:grid;place-items:center;box-shadow:0 8px 0 ${DARK}}
.tn-hero{position:absolute;left:${X0}px;width:${ANCHO}px;z-index:5}
.tn-ln,.tn-big{position:absolute;left:0;right:0;text-align:center;white-space:nowrap;font-family:Lilita,sans-serif;letter-spacing:.012em}
.tn-ln .tr,.tn-big .tr{position:absolute;left:0;right:0;top:0;display:block;text-align:center;color:${DARK};-webkit-text-stroke:calc(var(--sw) * 2) ${DARK};z-index:0}
.tn-ln .fi,.tn-big .fi{position:relative;display:block;text-align:center;z-index:1;-webkit-text-stroke:1.5px ${DARK}}
.tn-n{position:absolute;left:0;right:0}
.tn-big .fi{background:linear-gradient(180deg,#fff6b8 0%,#ffd23f 40%,#ff9a1f 100%);-webkit-background-clip:text;background-clip:text;color:#ffd23f;-webkit-text-fill-color:transparent}
.tn-big{filter:drop-shadow(0 .05em 0 ${DARK}) drop-shadow(0 .14em .08em rgba(0,0,0,.32))}
.tn-big.tachado .fi{background:linear-gradient(180deg,#ffffff 0%,#e9d9de 100%);-webkit-background-clip:text;background-clip:text;color:#ffffff;-webkit-text-fill-color:transparent}
.tn-strike{position:absolute;left:6%;right:6%;height:15px;margin-top:-7px;border-radius:8px;background:#e0262d;border:4px solid ${DARK};transform:rotate(-6deg);transform-origin:left center}
.tn-pre,.tn-post{position:absolute;left:0;right:0;text-align:center;font:400 62px/1 Lilita;color:#fff;letter-spacing:.03em;-webkit-text-stroke:11px ${DARK};paint-order:stroke fill;white-space:nowrap}
.tn-cp{position:absolute;left:0;width:1080px;display:flex;justify-content:center;z-index:6;transform-origin:50% 50%}
.tn-cp .cb{display:inline-block;padding:16px 32px 20px;background:rgba(43,13,24,.9);border-radius:40px;text-align:center;box-shadow:0 7px 0 rgba(0,0,0,.28)}
.tn-cp .cl{display:block;white-space:nowrap;height:${CAP.lh}px;font:800 ${CAP.px}px/${CAP.lh}px Bric;letter-spacing:-.01em;color:#fff;text-shadow:0 3px 0 rgba(43,13,24,.85)}
.tn-cp .cw{position:relative;display:inline-block;transform-origin:50% 70%}
.tn-cp .em{color:#fff}
.tn-cp .sel{position:absolute;left:-14px;right:-14px;top:4px;bottom:-2px;border:4px solid #ff4f8b;border-radius:6px;background:rgba(255,79,139,.18);transform-origin:50% 50%}
.tn-cp .sel b{position:absolute;width:19px;height:19px;border-radius:50%;background:#fff;border:4px solid #ff4f8b;box-sizing:border-box}
.tn-cp .sel .h1{left:-11px;top:-11px}.tn-cp .sel .h2{right:-11px;top:-11px}.tn-cp .sel .h3{left:-11px;bottom:-11px}.tn-cp .sel .h4{right:-11px;bottom:-11px}
.tn-flash{position:absolute;inset:0;background:#fff;z-index:20}
`;
