/**
 * Parchea @pdfme/schemas para que cada columna de la tabla pueda llevar su
 * propio relleno (`columnStyles.padding`).
 *
 * Por qué hace falta: pdfme sólo conoce un relleno lateral para TODA la tabla.
 * Un impreso real sangra el texto sólo por el lado al que se alinea la
 * columna (el código y la descripción a la izquierda, los importes a la
 * derecha, las cifras centradas no sangran). Con un único relleno hay que
 * quedarse con el más pequeño que deja caber el texto más ancho —un código de
 * 20 caracteres en su casilla—, y el resto de columnas sale 0,3 mm más hacia
 * la raya de lo que está en el original.
 *
 * pdfme ya mezcla `columnStyles[i]` en el estilo de cada celda (incluida la
 * clave `cellPadding`); sólo falta que `getTableOptions` deje pasar la que
 * trae la plantilla. Se añade eso y nada más.
 *
 * Sin el parche una plantilla con `columnStyles.padding` sigue funcionando: la
 * clave se ignora y se usa el relleno general de la tabla.
 *
 * Idempotente. Si no encuentra los puntos de anclaje (otra versión del
 * paquete) avisa y sigue: el postinstall nunca debe romper la instalación.
 */

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const carpeta = join(raiz, 'node_modules', '@pdfme', 'schemas', 'dist');

const MARCA = 'const paddingMap = schema.columnStyles.padding || {};';

/** [ancla, sustitución]. Todas deben aparecer exactamente una vez. */
const CAMBIOS = [
  [
    '\tconst imageHeightMap = schema.columnStyles.imageHeight || {};\n',
    `\tconst imageHeightMap = schema.columnStyles.imageHeight || {};\n\t${MARCA}\n`,
  ],
  [
    '\t\t...Object.keys(imageHeightMap).map(Number)\n\t]);',
    '\t\t...Object.keys(imageHeightMap).map(Number),\n\t\t...Object.keys(paddingMap).map(Number)\n\t]);',
  ],
  [
    '\t\t\t\t...imageStyle\n\t\t\t}\n',
    '\t\t\t\t...imageStyle,\n\t\t\t\t...paddingMap[key] ? { cellPadding: paddingMap[key] } : {}\n\t\t\t}\n',
  ],
];

try {
  const fichero = readdirSync(carpeta)
    .filter(nombre => nombre.endsWith('.js'))
    .map(nombre => join(carpeta, nombre))
    .find(ruta => readFileSync(ruta, 'utf8').includes('function getTableOptions('));

  if (!fichero) {
    console.warn('[pdfme-tabla] No se encuentra getTableOptions; se omite.');
    process.exit(0);
  }

  const codigo = readFileSync(fichero, 'utf8');
  if (codigo.includes(MARCA)) {
    console.log('[pdfme-tabla] Ya está parcheado; se omite.');
    process.exit(0);
  }

  let salida = codigo;
  for (const [ancla, cambio] of CAMBIOS) {
    const veces = salida.split(ancla).length - 1;
    if (veces !== 1) {
      console.warn('[pdfme-tabla] Un punto de anclaje no coincide (otra versión de pdfme); se omite.');
      process.exit(0);
    }
    salida = salida.replace(ancla, () => cambio);
  }

  writeFileSync(fichero, salida);
  console.log('[pdfme-tabla] Relleno por columna añadido a la tabla.');
} catch (err) {
  console.warn('[pdfme-tabla] No se pudo parchear; se omite.', err.message);
  process.exit(0);
}
