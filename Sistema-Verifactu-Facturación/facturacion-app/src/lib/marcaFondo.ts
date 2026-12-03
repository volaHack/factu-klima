/**
 * EL FONDO DE MARCA: EL LOGOTIPO DE LA EMPRESA, REPETIDO Y EN MOVIMIENTO
 *
 * Algunas cuentas tienen un tercer tema, entre el claro y el oscuro, cuyo
 * fondo es su propio logotipo repetido y deslizándose despacio (ver
 * `FondoMarca.tsx` y `estilos/marca.css`). Este archivo es la parte que
 * prepara la imagen.
 *
 * El logotipo se usa tal como lo subió la empresa, pero casi nunca viene
 * listo para ser un fondo: suele ser tinta negra sobre un recuadro blanco, y
 * sobre un fondo oscuro eso es un rectángulo blanco con un dibujo dentro. Lo
 * que hace falta no es la imagen sino su SILUETA —dónde hay tinta y dónde
 * no—, para volver a pintarla del color que pida el tema.
 *
 * La silueta y las medidas del mosaico son funciones puras sobre números
 * (y se prueban sin navegador); lo único que necesita un navegador es dibujar
 * en un <canvas>, y está al final, separado.
 */

/** Lo que se dibuja de un logotipo: dónde hay tinta, de 0 (nada) a 255 (tinta). */
export type Silueta = {
  ancho: number;
  alto: number;
  /** Un valor por píxel, en el mismo orden que la imagen. */
  alfa: Uint8ClampedArray;
};

/** Menos de esta fracción de píxeles transparentes: la imagen viene «con fondo». */
const MINIMO_TRANSPARENTE = 0.04;

const mediana = (valores: number[]): number => {
  const v = [...valores].sort((a, b) => a - b);
  return v[Math.floor(v.length / 2)] ?? 0;
};

/** De 0 a 1 con la cola suave: el borde del dibujo no sale escalonado. */
const suavizar = (x: number, desde: number, hasta: number): number => {
  const t = Math.min(1, Math.max(0, (x - desde) / (hasta - desde)));
  return t * t * (3 - 2 * t);
};

/**
 * La silueta de un logotipo a partir de sus píxeles (RGBA, como los da un
 * <canvas>).
 *
 * Hay dos casos y se distinguen mirando la imagen, no el nombre del archivo:
 *
 *  · Con transparencia (un PNG recortado): la tinta es lo opaco, sea del
 *    color que sea. Así vale lo mismo un logo negro que uno blanco.
 *  · Sin ella (un JPG, o un PNG con fondo): el fondo es lo que rodea al
 *    dibujo —se toma del borde de la imagen— y la tinta es todo lo que se
 *    aparta de ese color. Así vale lo mismo negro sobre blanco que blanco
 *    sobre negro, o un dibujo en color sobre crema.
 */
export function siluetaDeLogo(rgba: Uint8ClampedArray, ancho: number, alto: number): Silueta {
  const n = ancho * alto;
  const alfa = new Uint8ClampedArray(n);
  if (n === 0 || rgba.length < n * 4) return { ancho, alto, alfa };

  let transparentes = 0;
  for (let i = 0; i < n; i++) if (rgba[i * 4 + 3] < 250) transparentes++;

  if (transparentes / n > MINIMO_TRANSPARENTE) {
    // Con transparencia: la propia opacidad es la silueta.
    for (let i = 0; i < n; i++) alfa[i] = rgba[i * 4 + 3];
    return { ancho, alto, alfa };
  }

  // Sin transparencia: el fondo es el color más común del marco de la imagen.
  const rs: number[] = [], gs: number[] = [], bs: number[] = [];
  const mirar = (x: number, y: number) => {
    const o = (y * ancho + x) * 4;
    rs.push(rgba[o]); gs.push(rgba[o + 1]); bs.push(rgba[o + 2]);
  };
  for (let x = 0; x < ancho; x++) { mirar(x, 0); mirar(x, alto - 1); }
  for (let y = 1; y < alto - 1; y++) { mirar(0, y); mirar(ancho - 1, y); }
  const fr = mediana(rs), fg = mediana(gs), fb = mediana(bs);

  const maxima = Math.sqrt(3) * 255;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const dr = rgba[o] - fr, dg = rgba[o + 1] - fg, db = rgba[o + 2] - fb;
    const distancia = Math.sqrt(dr * dr + dg * dg + db * db) / maxima;
    // Por debajo del 8 % es el ruido del JPG, no dibujo; por encima del 55 %
    // ya es tinta de verdad.
    alfa[i] = Math.round(suavizar(distancia, 0.08, 0.55) * 255);
  }
  return { ancho, alto, alfa };
}

/** El rectángulo más pequeño que contiene toda la tinta, o null si no hay nada. */
export function cajaDeTinta(
  s: Silueta,
  umbral = 12,
): { x: number; y: number; ancho: number; alto: number } | null {
  let x0 = s.ancho, y0 = s.alto, x1 = -1, y1 = -1;
  for (let y = 0; y < s.alto; y++) {
    for (let x = 0; x < s.ancho; x++) {
      if (s.alfa[y * s.ancho + x] > umbral) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  return { x: x0, y: y0, ancho: x1 - x0 + 1, alto: y1 - y0 + 1 };
}

/**
 * Las medidas del mosaico: el logotipo repetido en filas desplazadas medio
 * paso («media caída»), que es como se reparte un estampado para que no
 * salgan columnas y filas rígidas.
 *
 * El mosaico mide dos celdas de ancho por una de alto: la primera columna
 * lleva el logotipo centrado y la segunda lo lleva medio paso más abajo, y
 * partido entre el borde de arriba y el de abajo para que al repetirse
 * encaje. Todo son múltiplos de la celda, así que desplazar el mosaico
 * entero un periodo exacto lo deja idéntico: el bucle de la animación no
 * da saltos.
 */
export type MedidasMosaico = {
  /** Lo que ocupa el logotipo dibujado. */
  logoAncho: number;
  logoAlto: number;
  /** El paso de la rejilla: logotipo más aire. */
  celdaAncho: number;
  celdaAlto: number;
  /** El mosaico completo, que es lo que se repite. */
  ancho: number;
  alto: number;
};

export function medidasDelMosaico(aspecto: number, altoLogo: number): MedidasMosaico {
  // Un logo con proporciones disparatadas (una tira de 20:1) sale ridículo
  // como estampado; se acota a lo que aguanta una rejilla.
  const a = Math.min(2.4, Math.max(0.4, Number.isFinite(aspecto) && aspecto > 0 ? aspecto : 1));
  const logoAlto = Math.round(altoLogo);
  const logoAncho = Math.round(altoLogo * a);
  // Mucho aire: un estampado apretado se lee como ruido detrás de las
  // cifras; con espacio, cada logotipo se ve entero y el conjunto respira.
  // Pesa más en horizontal porque los logotipos suelen ser más anchos que
  // altos y, con el mismo aire, se tocan por los lados.
  const celdaAncho = logoAncho + Math.round(logoAncho * 1.7);
  const celdaAlto = logoAlto + Math.round(logoAlto * 1.0);
  return {
    logoAncho,
    logoAlto,
    celdaAncho,
    celdaAlto,
    ancho: celdaAncho * 2,
    alto: celdaAlto,
  };
}

/** Dónde va el centro de cada logotipo dentro del mosaico (los partidos van dos veces). */
export function centrosDelMosaico(m: MedidasMosaico): { x: number; y: number }[] {
  return [
    { x: m.celdaAncho / 2, y: m.celdaAlto / 2 },
    { x: m.celdaAncho * 1.5, y: 0 },
    { x: m.celdaAncho * 1.5, y: m.celdaAlto },
  ];
}

/* ------------------------------------------------------------------ */
/*  Lo que sí necesita un navegador                                    */
/* ------------------------------------------------------------------ */

/** Lo que se necesita para pintar el fondo. Las URLs son de `URL.createObjectURL`. */
export type Mosaico = {
  /** El logotipo al que corresponde: si cambia, esto ya no vale. */
  para: string;
  /** Un mosaico por tinta. */
  urls: string[];
  /** Medidas del mosaico en píxeles de la imagen. */
  ancho: number;
  alto: number;
  /** Una miniatura de la silueta (blanca, para usarla de máscara) y su proporción. */
  miniatura: string;
  aspecto: number;
};

/** Alto del logotipo dentro del mosaico, en píxeles de la imagen. */
const ALTO_DEL_LOGO = 260;
/** Alto de la miniatura del selector. */
const ALTO_MINIATURA = 96;

function cargarImagen(url: string): Promise<HTMLImageElement> {
  return new Promise((resolver, rechazar) => {
    const img = new Image();
    // Los logotipos de las empresas son data: (se guardan en la ficha) y no
    // hacen falta permisos; si alguien usa una URL externa que no los da,
    // `getImageData` falla y el fondo simplemente no se pinta.
    img.crossOrigin = 'anonymous';
    img.onload = () => resolver(img);
    img.onerror = () => rechazar(new Error('No se pudo leer el logotipo'));
    img.src = url;
  });
}

function aBlob(lienzo: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolver, rechazar) => {
    lienzo.toBlob(b => (b ? resolver(b) : rechazar(new Error('Sin imagen'))), 'image/png');
  });
}

/** Una silueta en un lienzo, del tamaño que se pida, pintada de ese color. */
function lienzoDeSilueta(
  s: Silueta,
  caja: { x: number; y: number; ancho: number; alto: number },
  color: string,
  alto: number,
): HTMLCanvasElement {
  // Primero la silueta recortada a su caja, a tamaño natural, en un lienzo.
  const origen = document.createElement('canvas');
  origen.width = caja.ancho;
  origen.height = caja.alto;
  const o = origen.getContext('2d')!;
  const datos = o.createImageData(caja.ancho, caja.alto);
  for (let y = 0; y < caja.alto; y++) {
    for (let x = 0; x < caja.ancho; x++) {
      datos.data[(y * caja.ancho + x) * 4 + 3] = s.alfa[(caja.y + y) * s.ancho + (caja.x + x)];
    }
  }
  o.putImageData(datos, 0, 0);
  // Se tiñe: `source-in` deja el color sólo donde ya había tinta.
  o.globalCompositeOperation = 'source-in';
  o.fillStyle = color;
  o.fillRect(0, 0, caja.ancho, caja.alto);

  // Y se escala al tamaño pedido, en dos pasos si la reducción es grande
  // (un solo paso de 1.000 a 100 píxeles sale con dientes de sierra).
  const proporcion = caja.ancho / caja.alto;
  let actual: HTMLCanvasElement = origen;
  let h = caja.alto;
  while (h > alto * 2) {
    h = Math.max(alto, Math.round(h / 2));
    const paso = document.createElement('canvas');
    paso.width = Math.max(1, Math.round(h * proporcion));
    paso.height = h;
    const p = paso.getContext('2d')!;
    p.imageSmoothingQuality = 'high';
    p.drawImage(actual, 0, 0, paso.width, paso.height);
    actual = paso;
  }
  const final = document.createElement('canvas');
  final.width = Math.max(1, Math.round(alto * proporcion));
  final.height = alto;
  const f = final.getContext('2d')!;
  f.imageSmoothingQuality = 'high';
  f.drawImage(actual, 0, 0, final.width, final.height);
  return final;
}

/**
 * Prepara el fondo a partir del logotipo de la empresa: la silueta, un
 * mosaico por cada tinta y una miniatura para el selector.
 *
 * Devuelve null si el logotipo no se puede leer o no tiene dibujo (una
 * imagen en blanco): el fondo se queda liso y el resto del tema funciona.
 */
export async function crearMosaico(logoUrl: string, tintas: string[]): Promise<Mosaico | null> {
  const img = await cargarImagen(logoUrl);
  const ancho = img.naturalWidth, alto = img.naturalHeight;
  if (!ancho || !alto) return null;

  // Se lee a un tamaño razonable: un logotipo de 4.000 píxeles no hace falta
  // entero para saber dónde está la tinta.
  const escala = Math.min(1, 1000 / Math.max(ancho, alto));
  const w = Math.max(1, Math.round(ancho * escala));
  const h = Math.max(1, Math.round(alto * escala));
  const lectura = document.createElement('canvas');
  lectura.width = w;
  lectura.height = h;
  const l = lectura.getContext('2d', { willReadFrequently: true })!;
  l.drawImage(img, 0, 0, w, h);
  const pixeles = l.getImageData(0, 0, w, h);

  const silueta = siluetaDeLogo(pixeles.data, w, h);
  const caja = cajaDeTinta(silueta);
  if (!caja) return null;

  const aspecto = caja.ancho / caja.alto;
  const medidas = medidasDelMosaico(aspecto, ALTO_DEL_LOGO);
  const centros = centrosDelMosaico(medidas);

  const urls: string[] = [];
  for (const tinta of tintas) {
    const logo = lienzoDeSilueta(silueta, caja, tinta, medidas.logoAlto);
    const mosaico = document.createElement('canvas');
    mosaico.width = medidas.ancho;
    mosaico.height = medidas.alto;
    const m = mosaico.getContext('2d')!;
    for (const c of centros) {
      m.drawImage(logo, Math.round(c.x - logo.width / 2), Math.round(c.y - logo.height / 2));
    }
    urls.push(URL.createObjectURL(await aBlob(mosaico)));
  }

  const miniatura = URL.createObjectURL(
    await aBlob(lienzoDeSilueta(silueta, caja, '#ffffff', ALTO_MINIATURA)),
  );

  return { para: logoUrl, urls, ancho: medidas.ancho, alto: medidas.alto, miniatura, aspecto };
}

/** Libera las imágenes de un mosaico que ya no se usa. */
export function soltarMosaico(m: Mosaico | null): void {
  if (!m) return;
  for (const u of m.urls) URL.revokeObjectURL(u);
  URL.revokeObjectURL(m.miniatura);
}

/**
 * Las tintas del fondo, de más a menos presente: champán (casi blanco, cálido)
 * y oro rosado. Se pintan a mucha transparencia, así que lo que importa es el
 * matiz, no la fuerza.
 */
export const TINTAS_DEL_FONDO = ['#f4e6d8', '#e9b9a6'];

let guardado: { logo: string; promesa: Promise<Mosaico | null> } | null = null;

/**
 * El mosaico de ese logotipo, preparado una sola vez.
 *
 * Lo piden el fondo y el selector de la cabecera a la vez; así se lee y se
 * procesa la imagen una vez y los dos comparten el resultado. Sólo se guarda
 * el del logotipo vigente: al cambiarlo, el anterior se libera en cuanto el
 * nuevo está listo (no antes, para que el fondo no se quede sin imagen un
 * instante).
 */
export function obtenerMosaico(logoUrl: string): Promise<Mosaico | null> {
  if (guardado?.logo === logoUrl) return guardado.promesa;
  const anterior = guardado;
  const promesa = crearMosaico(logoUrl, TINTAS_DEL_FONDO).catch(() => null);
  guardado = { logo: logoUrl, promesa };
  if (anterior) void promesa.finally(() => anterior.promesa.then(soltarMosaico));
  return promesa;
}
