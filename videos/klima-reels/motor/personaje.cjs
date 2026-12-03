#!/usr/bin/env node
// Recorta las poses de una hoja de personaje (varias poses sobre fondo liso) y las deja como WebP con transparencia.
//
//   node motor/personaje.cjs <hoja.png> <carpeta-salida> hola,celebra,agobio,senala,piensa,sorpresa [contorno=#2b0d18] [grosor=12]
//
// 1. Amplía la hoja x2 (el dibujo plano lo admite bien) y quita SOLO el fondo conectado con el borde (así los blancos de
//    los ojos, los dientes y la chapa de la K se quedan).
// 2. Encuentra cada pose como una mancha y las nombra por orden de lectura (arriba izquierda → abajo derecha).
// 3. Añade un contorno grueso oscuro alrededor de la silueta: es lo que da el aspecto de «pegatina» de los muñecos de
//    las cuentas de referencia, y los separa del fondo con rayos y billetes.
// Usa el Chromium de Playwright (no hace falta Pillow ni numpy).
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

(async () => {
  const [entrada, salida, nombresCsv, color = '#2b0d18', grosor = '12', bolsillosArg = ''] = process.argv.slice(2);
  if (!entrada || !salida || !nombresCsv) {
    console.error('Uso: node motor/personaje.cjs <hoja.png> <salida> nombre1,nombre2,… [color] [grosor]');
    process.exit(2);
  }
  fs.mkdirSync(salida, { recursive: true });
  const nombres = nombresCsv.split(',');
  const navegador = await chromium.launch();
  const pagina = await navegador.newPage();
  pagina.on('console', (m) => console.log(m.text()));
  const dataUrl = 'data:image/png;base64,' + fs.readFileSync(entrada).toString('base64');
  const poses = await pagina.evaluate(
    async ({ dataUrl, nombres, color, grosor, bolsillosArg, depurar }) => {
      const img = new Image();
      img.src = dataUrl;
      await img.decode();
      const E = 2;
      const W = img.width * E;
      const H = img.height * E;
      const lienzo = document.createElement('canvas');
      lienzo.width = W;
      lienzo.height = H;
      const cx = lienzo.getContext('2d', { willReadFrequently: true });
      cx.imageSmoothingQuality = 'high';
      cx.drawImage(img, 0, 0, W, H);
      const dato = cx.getImageData(0, 0, W, H);
      const p = dato.data;

      // color de fondo = mediana de los píxeles del borde
      const muestra = [];
      for (let x = 0; x < W; x += 7) { muestra.push([p[x * 4], p[x * 4 + 1], p[x * 4 + 2]]); const o = ((H - 1) * W + x) * 4; muestra.push([p[o], p[o + 1], p[o + 2]]); }
      for (let y = 0; y < H; y += 7) { const o = y * W * 4; muestra.push([p[o], p[o + 1], p[o + 2]]); const o2 = (y * W + W - 1) * 4; muestra.push([p[o2], p[o2 + 1], p[o2 + 2]]); }
      const med = (i) => muestra.map((m) => m[i]).sort((a, b) => a - b)[Math.floor(muestra.length / 2)];
      const bg = [med(0), med(1), med(2)];
      const TOL = 30;
      const cerca = (o) => Math.abs(p[o] - bg[0]) + Math.abs(p[o + 1] - bg[1]) + Math.abs(p[o + 2] - bg[2]) <= TOL * 3 / 2 + 18;

      // 1) relleno desde el borde: lo que se alcanza es fondo
      const fondo = new Uint8Array(W * H);
      const pila = new Int32Array(W * H);
      let n = 0;
      const empuja = (x, y) => { const i = y * W + x; if (!fondo[i] && cerca(i * 4)) { fondo[i] = 1; pila[n++] = i; } };
      for (let x = 0; x < W; x++) { empuja(x, 0); empuja(x, H - 1); }
      for (let y = 0; y < H; y++) { empuja(0, y); empuja(W - 1, y); }
      while (n) {
        const i = pila[--n];
        const x = i % W;
        const y = (i - x) / W;
        if (x > 0) empuja(x - 1, y);
        if (x < W - 1) empuja(x + 1, y);
        if (y > 0) empuja(x, y - 1);
        if (y < H - 1) empuja(x, y + 1);
      }

      // 1b) bolsillos: trozos de fondo que quedan ENCERRADOS (entre un brazo y la cara, bajo la barbilla…). El relleno desde el
      //     borde no llega y se quedarían como manchas blancas. Los ojos, los dientes y la chapa de la K también son claros, así
      //     que no se borra nada solo: se indican con coordenadas de la hoja original (x,y;x,y). Con DEPURAR=1 se listan los
      //     candidatos para saber dónde poner la semilla.
      const lista = [];
      if (depurar) {
        const visto = new Uint8Array(W * H);
        for (let s0 = 0; s0 < W * H; s0++) {
          if (fondo[s0] || visto[s0] || !cerca(s0 * 4)) continue;
          let area = 0, sx = 0, sy = 0, a0 = 0;
          visto[s0] = 1; n = 0; pila[n++] = s0;
          while (n) {
            const i = pila[--n]; const x = i % W; const y = (i - x) / W;
            area++; sx += x; sy += y;
            for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) {
              if (j >= 0 && !fondo[j] && !visto[j] && cerca(j * 4)) { visto[j] = 1; pila[n++] = j; }
            }
          }
          if (area >= 250) lista.push({ area, x: Math.round(sx / area / E), y: Math.round(sy / area / E) });
        }
        console.log('bolsillos candidatos (x,y en la hoja original):', JSON.stringify(lista));
      }
      for (const par of bolsillosArg.split(';').filter(Boolean)) {
        const [bx, by] = par.split(',').map(Number);
        const s0 = Math.round(by * E) * W + Math.round(bx * E);
        if (fondo[s0]) continue;
        const flojo = (o) => Math.abs(p[o] - bg[0]) + Math.abs(p[o + 1] - bg[1]) + Math.abs(p[o + 2] - bg[2]) <= 110;
        const ya = new Uint8Array(W * H);
        ya[s0] = 1; n = 0; pila[n++] = s0;
        while (n) {
          const i = pila[--n]; const x = i % W; const y = (i - x) / W;
          fondo[i] = 1;
          for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) {
            if (j >= 0 && !fondo[j] && !ya[j] && flojo(j * 4)) { ya[j] = 1; pila[n++] = j; }
          }
        }
      }

      // 2) fleco claro pegado al fondo (antialiasing): se quita 2 px hacia dentro si el píxel es casi blanco
      for (let pasada = 0; pasada < 2; pasada++) {
        const marca = [];
        for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
          const i = y * W + x;
          if (fondo[i]) continue;
          if (fondo[i - 1] || fondo[i + 1] || fondo[i - W] || fondo[i + W]) {
            const o = i * 4;
            const luz = (p[o] + p[o + 1] + p[o + 2]) / 3;
            if (luz > 205) marca.push(i);
          }
        }
        marca.forEach((i) => { fondo[i] = 1; });
      }
      for (let i = 0; i < W * H; i++) if (fondo[i]) p[i * 4 + 3] = 0;
      cx.putImageData(dato, 0, 0);

      // 3) manchas conectadas (8 vecinos)
      const etiqueta = new Int32Array(W * H);
      const manchas = [];
      for (let s = 0; s < W * H; s++) {
        if (fondo[s] || etiqueta[s]) continue;
        const id = manchas.length + 1;
        let x0 = W, y0 = H, x1 = 0, y1 = 0, area = 0;
        etiqueta[s] = id;
        n = 0;
        pila[n++] = s;
        while (n) {
          const i = pila[--n];
          const x = i % W;
          const y = (i - x) / W;
          area++;
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx, yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
            const j = yy * W + xx;
            if (!fondo[j] && !etiqueta[j]) { etiqueta[j] = id; pila[n++] = j; }
          }
        }
        manchas.push({ id, x0, y0, x1, y1, area });
      }
      const mayor = Math.max(...manchas.map((m) => m.area));
      const grandes = manchas.filter((m) => m.area > mayor * 0.25);
      // las pequeñas (la gota de sudor, un dedo suelto) se pegan a la grande más cercana
      const pequenas = manchas.filter((m) => m.area <= mayor * 0.25 && m.area > 80);
      for (const q of pequenas) {
        let mejor = null, dmin = 1e9;
        for (const g of grandes) {
          const dx = Math.max(g.x0 - q.x1, q.x0 - g.x1, 0), dy = Math.max(g.y0 - q.y1, q.y0 - g.y1, 0);
          const d = Math.hypot(dx, dy);
          if (d < dmin) { dmin = d; mejor = g; }
        }
        if (mejor && dmin < 90 * E) {
          mejor.x0 = Math.min(mejor.x0, q.x0); mejor.y0 = Math.min(mejor.y0, q.y0);
          mejor.x1 = Math.max(mejor.x1, q.x1); mejor.y1 = Math.max(mejor.y1, q.y1);
          mejor.extra = (mejor.extra || []).concat(q.id);
        }
      }
      // orden de lectura: por filas y dentro de la fila de izquierda a derecha
      const filas = grandes.some((g) => g.y0 > H * 0.45) ? 2 : 1;
      grandes.sort((a, b) => {
        const ra = filas === 2 && (a.y0 + a.y1) / 2 > H / 2 ? 1 : 0;
        const rb = filas === 2 && (b.y0 + b.y1) / 2 > H / 2 ? 1 : 0;
        return ra - rb || (a.x0 + a.x1) / 2 - (b.x0 + b.x1) / 2;
      });
      const resultado = [];
      const r = Number(grosor);
      const pad = r + 14;
      grandes.slice(0, nombres.length).forEach((m, k) => {
        const ancho = m.x1 - m.x0 + 1, alto = m.y1 - m.y0 + 1;
        // recorte solo con los píxeles de ESTA pose (la hoja puede tener manos de otra pose cerca)
        const rec = document.createElement('canvas');
        rec.width = ancho + pad * 2;
        rec.height = alto + pad * 2;
        const rx = rec.getContext('2d');
        const trozo = cx.getImageData(m.x0, m.y0, ancho, alto);
        const ids = new Set([m.id, ...(m.extra || [])]);
        for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) {
          if (!ids.has(etiqueta[(m.y0 + y) * W + (m.x0 + x)])) trozo.data[(y * ancho + x) * 4 + 3] = 0;
        }
        const tmp = document.createElement('canvas');
        tmp.width = ancho; tmp.height = alto;
        tmp.getContext('2d').putImageData(trozo, 0, 0);
        // la cabeza: la mancha de pelo (muy oscuro) en la mitad de arriba. Sirve para colocar todas las poses con la cabeza
        // en el mismo sitio y del mismo tamaño aunque los brazos cambien.
        let hx0 = ancho, hx1 = 0, hy0 = alto, hy1 = 0, hn = 0;
        for (let y = 0; y < Math.round(alto * 0.55); y++) for (let x = 0; x < ancho; x++) {
          const o = (y * ancho + x) * 4;
          if (trozo.data[o + 3] > 200 && Math.max(trozo.data[o], trozo.data[o + 1], trozo.data[o + 2]) < 85) {
            hn++; if (x < hx0) hx0 = x; if (x > hx1) hx1 = x; if (y < hy0) hy0 = y; if (y > hy1) hy1 = y;
          }
        }
        const cabeza = { cx: (hx0 + hx1) / 2 + pad, top: hy0 + pad, w: hx1 - hx0, n: hn };
        // silueta tintada con el color del contorno
        const sil = document.createElement('canvas');
        sil.width = ancho; sil.height = alto;
        const sx = sil.getContext('2d');
        sx.drawImage(tmp, 0, 0);
        sx.globalCompositeOperation = 'source-in';
        sx.fillStyle = color;
        sx.fillRect(0, 0, ancho, alto);
        const pasos = 36;
        for (let a = 0; a < pasos; a++) {
          const ang = (a / pasos) * Math.PI * 2;
          for (const rr of [r, r * 0.66, r * 0.33]) rx.drawImage(sil, pad + Math.cos(ang) * rr, pad + Math.sin(ang) * rr);
        }
        rx.drawImage(sil, pad, pad);
        rx.drawImage(tmp, pad, pad);
        resultado.push({ nombre: nombres[k], ancho: rec.width, alto: rec.height, cabeza, origen: { x: m.x0 / E, y: m.y0 / E, w: ancho / E, h: alto / E }, png: rec.toDataURL('image/png') });
      });
      return resultado;
    },
    { dataUrl, nombres, color, grosor, bolsillosArg, depurar: Boolean(process.env.DEPURAR) },
  );
  for (const q of poses) {
    fs.writeFileSync(path.join(salida, q.nombre + '.png'), Buffer.from(q.png.split(',')[1], 'base64'));
    console.log(`${q.nombre}: ${q.ancho}x${q.alto}`);
  }
  fs.writeFileSync(path.join(salida, 'poses.json'), JSON.stringify(poses.map(({ png, ...r }) => r), null, 1));
  await navegador.close();
})();
