// El texto que se dice y el texto que se ve son el MISMO guion. Cada escena trae un campo `habla` con marcas sencillas:
//
//   ¿*VeriFactu* otra vez? Sí.                       → *…* marca la palabra que se resalta en el subtítulo (caja de selección)
//   Ya no es en {2027|dos mil veintisiete}.          → {lo que se ve|lo que se dice}: el subtítulo pone «2027» y la voz dice las tres palabras
//   *{50.000 €|cincuenta mil euros}*                 → las dos cosas a la vez
//
// De ahí salen tres cosas: el texto que se le da a la voz, los subtítulos palabra a palabra y los instantes en que ocurre
// cada golpe de imagen (con los tiempos reales de la voz, no a ojo).

const FIN = '.,;:!?)…»”';
const INI = '¿¡(«“';

export function parsear(habla) {
  const s = (habla ?? '').trim();
  const crudos = [];
  let i = 0;
  while (i < s.length) {
    while (i < s.length && /\s/.test(s[i])) i++;
    if (i >= s.length) break;
    let j = i;
    let prof = 0;
    while (j < s.length && (prof > 0 || !/\s/.test(s[j]))) {
      if (s[j] === '{') prof++;
      else if (s[j] === '}') prof--;
      j++;
    }
    crudos.push(s.slice(i, j));
    i = j;
  }
  // Una marca *…* puede abarcar varias palabras («*un año entero*»): se reparte palabra a palabra para que la voz
  // no lea nunca un asterisco y el subtítulo resalte todas.
  let abierta = false;
  const marcados = crudos.map((c) => {
    let x = c;
    const empieza = /^[¿¡(«“]*\*/.test(x) && !abierta;
    if (empieza) { x = x.replace(/^([¿¡(«“]*)\*/, '$1'); abierta = true; }
    const cierra = abierta && /\*[.,;:!?)…»”]*$/.test(x);
    if (cierra) x = x.replace(/\*([.,;:!?)…»”]*)$/, '$1');
    const dentro = abierta;
    if (cierra) abierta = false;
    if (!dentro) return x;
    const m = x.match(/^([¿¡(«“]*)(.*?)([.,;:!?)…»”]*)$/);
    return `${m[1]}*${m[2]}*${m[3]}`;
  });
  if (abierta) throw new Error(`Falta cerrar un asterisco en: ${s}`);
  return marcados.map(token);
}

// Cómo se DICEN las siglas (la voz lee «IVA» letra a letra o a trozos). Solo cambia lo que se dice; el subtítulo
// sigue poniendo la sigla. Comprobado oyendo la voz y transcribiéndola con Whisper.
const PRONUNCIA = { IVA: 'iva', IGIC: 'igic', IRPF: 'i erre pe efe', NIF: 'nif' };
const pronunciar = (w) => w.replace(/[A-ZÁÉÍÓÚÑ]{2,}/g, (sig) => PRONUNCIA[sig] ?? sig);

function token(raw) {
  let cuerpo = raw;
  let pre = '';
  let post = '';
  while (cuerpo.length && INI.includes(cuerpo[0])) { pre += cuerpo[0]; cuerpo = cuerpo.slice(1); }
  while (cuerpo.length && FIN.includes(cuerpo[cuerpo.length - 1])) { post = cuerpo[cuerpo.length - 1] + post; cuerpo = cuerpo.slice(0, -1); }
  let emph = false;
  if (cuerpo.length > 2 && cuerpo.startsWith('*') && cuerpo.endsWith('*')) { emph = true; cuerpo = cuerpo.slice(1, -1); }
  // los signos pueden quedar dentro de los asteriscos: *…?*
  while (cuerpo.length && FIN.includes(cuerpo[cuerpo.length - 1])) { post = cuerpo[cuerpo.length - 1] + post; cuerpo = cuerpo.slice(0, -1); }
  let mostrar = cuerpo;
  let decir = cuerpo;
  const b = cuerpo.match(/^\{([^|}]+)\|([^}]+)\}$/);
  if (b) { mostrar = b[1]; decir = b[2]; }
  return {
    mostrar: pre + mostrar + post,
    decir: pronunciar(pre + decir + post).split(/\s+/).filter(Boolean),
    emph,
  };
}

/** Para comprobar un guion: el texto de la voz nunca lleva asteriscos ni llaves. */
export function vozLimpia(tokens) {
  const t = textoVoz(tokens);
  if (/[*{}|]/.test(t)) throw new Error(`La voz leería un símbolo: «${t}»`);
  return t;
}

/** El texto para la voz (frases con su puntuación, para que haga las pausas donde toca). */
export const textoVoz = (tokens) => tokens.map((t) => t.decir.join(' ')).join(' ');

/** Pone a cada token los segundos de su primera y su última palabra dichas. `palabras` = [{ ini, fin }] en el orden del texto de la voz. */
export function repartir(tokens, palabras) {
  let p = 0;
  return tokens.map((t) => {
    const n = t.decir.length;
    const a = palabras[p];
    const b = palabras[p + n - 1];
    if (!a || !b) throw new Error('La voz tiene menos palabras que el guion: vuelve a generarla.');
    p += n;
    return { ...t, ini: a.ini, fin: b.fin };
  });
}

/**
 * Agrupa los subtítulos en frases (una sola a la vez en pantalla). Un subtítulo tiene que verse el tiempo suficiente para
 * leerse (el comprobador pide ~0,75 × (0,5 s + 0,3 s por palabra de cada línea)), así que se parte por longitud y luego se
 * van uniendo las frases que se quedarían cortas con los tiempos REALES de la voz. `fin` es el final de la escena (la última
 * frase se ve hasta ahí).
 */
export function agrupar(tokens, { maxCar = 36, maxPal = 6, fin = null } = {}) {
  const largo = (ix) => ix.reduce((a, i) => a + tokens[i].mostrar.length + 1, -1);
  const frases = [];
  let actual = [];
  tokens.forEach((t, i) => {
    if (actual.length && (largo([...actual, i]) > maxCar || actual.length + 1 > maxPal)) { frases.push(actual); actual = []; }
    actual.push(i);
    if (/[.!?…]$/.test(t.mostrar) && largo(actual) >= 8) { frases.push(actual); actual = []; }
  });
  if (actual.length) frases.push(actual);
  const suelo = (n) => (n <= 1 ? 0.4 : 0.75 * (0.5 + 0.3 * n)) + 0.08;
  const palabrasLinea = (ix) => (largo(ix) > 19 ? Math.ceil(ix.length / 2) : ix.length);
  const visible = (k) => {
    const f = frases[k];
    const hasta = k < frases.length - 1 ? tokens[frases[k + 1][0]].ini - 0.13 : (fin ?? tokens[f[f.length - 1]].fin + 0.8) - 0.05;
    return hasta - (tokens[f[0]].ini - 0.05);
  };
  for (let vuelta = 0; vuelta < 8; vuelta++) {
    let cambio = false;
    for (let k = 0; k < frases.length; k++) {
      if (visible(k) >= suelo(palabrasLinea(frases[k]))) continue;
      const caben = (a, b) => largo([...a, ...b]) <= maxCar + 2 && a.length + b.length <= maxPal + 2;
      if (k < frases.length - 1 && caben(frases[k], frases[k + 1])) { frases.splice(k, 2, [...frases[k], ...frases[k + 1]]); cambio = true; break; }
      if (k > 0 && caben(frases[k - 1], frases[k])) { frases.splice(k - 1, 2, [...frases[k - 1], ...frases[k]]); cambio = true; break; }
    }
    if (!cambio) break;
  }
  // una palabra suelta al final se pega a la frase anterior si cabe
  for (let k = frases.length - 1; k > 0; k--) {
    if (frases[k].length === 1 && largo([...frases[k - 1], ...frases[k]]) <= maxCar + 4) frases.splice(k - 1, 2, [...frases[k - 1], ...frases[k]]);
  }
  return frases;
}
