// Tokens de diseño de los reels de KlimaFacturas: los mismos colores y tipografías que los carruseles de Instagram
// (scratchpad/social/carrusel2.cjs → public/social/*), para que el perfil se vea como una sola cosa.

export const FPS = 30;
export const W = 1080;
export const H = 1920;

export const C = {
  rosa: '#e2336b',
  amarillo: '#ffd23f',
  vino: '#2b0d18',
  tinta: '#16090f',
  blanco: '#ffffff',
  crudo: '#f1ece6',
  rojo: '#d6402c',
  verde: '#1f7a46',
};

// ZONA SEGURA. Es la que comprueba `hyperframes check` por defecto para las tres plataformas verticales a la vez
// (Instagram Reels, TikTok y YouTube Shorts): de 288 a 1248 px de alto y de 120 a 888 de ancho, y por debajo de 840 px
// el borde derecho se queda en 780 (ahí TikTok pone su columna de botones). Dentro de ella cabe también el recorte 4:5
// del feed (285–1635) y la rejilla 3:4 del perfil (240–1680). Un mismo vídeo vale para las tres.
export const ZONA = { x0: 120, y0: 288, x1: 888, y1: 1248, x1Baja: 780, yBaja: 840 };

// Columna de texto: empieza en el borde izquierdo de la zona y llega hasta el borde derecho MÁS ESTRECHO (780), así
// que un texto en la columna es seguro a cualquier altura.
export const COL = { x: 120, w: 660 };

// Cada fondo con su pareja de colores (texto, acento, tarjeta).
export const TEMAS = {
  rosa: { bg: C.rosa, tx: '#ffffff', acento: C.amarillo, fuerte: C.vino, tarjeta: '#ffffff', tarjetaTx: C.tinta, sombra: 'rgba(43,13,24,.28)' },
  vino: { bg: C.vino, tx: '#ffffff', acento: C.amarillo, fuerte: C.rosa, tarjeta: '#ffffff', tarjetaTx: C.tinta, sombra: 'rgba(0,0,0,.4)' },
  amarillo: { bg: C.amarillo, tx: C.vino, acento: C.rosa, fuerte: C.vino, tarjeta: '#ffffff', tarjetaTx: C.tinta, sombra: 'rgba(43,13,24,.25)' },
  solrosa: { bg: '#ff5a93', tx: '#ffffff', acento: C.amarillo, fuerte: C.vino, tarjeta: '#ffffff', tarjetaTx: C.tinta, sombra: 'rgba(43,13,24,.28)' },
  solvino: { bg: '#3d0f27', tx: '#ffffff', acento: C.amarillo, fuerte: C.rosa, tarjeta: '#ffffff', tarjetaTx: C.tinta, sombra: 'rgba(0,0,0,.4)' },
  crudo: { bg: C.crudo, tx: C.tinta, acento: C.amarillo, fuerte: C.rosa, tarjeta: '#ffffff', tarjetaTx: C.tinta, sombra: 'rgba(43,13,24,.2)' },
};

// Fuentes (ficheros en ../fonts). La clave es el nombre en CSS.
export const FUENTES = [
  { fam: 'Bric', file: 'bricolage-grotesque-latin-700-normal.woff2', w: 700 },
  { fam: 'Bric', file: 'bricolage-grotesque-latin-800-normal.woff2', w: 800 },
  { fam: 'Plex', file: 'ibm-plex-sans-latin-400-normal.woff2', w: 400 },
  { fam: 'Plex', file: 'ibm-plex-sans-latin-500-normal.woff2', w: 500 },
  { fam: 'Plex', file: 'ibm-plex-sans-latin-600-normal.woff2', w: 600 },
  { fam: 'Plex', file: 'ibm-plex-sans-latin-700-normal.woff2', w: 700 },
  { fam: 'PlexMono', file: 'ibm-plex-mono-latin-400-normal.woff2', w: 400 },
  { fam: 'PlexMono', file: 'ibm-plex-mono-latin-600-normal.woff2', w: 600 },
  { fam: 'Mano', file: 'caveat-latin-700-normal.woff2', w: 700 },
  { fam: 'Lilita', file: 'lilita-one-latin-400-normal.woff2', w: 400 },
];
