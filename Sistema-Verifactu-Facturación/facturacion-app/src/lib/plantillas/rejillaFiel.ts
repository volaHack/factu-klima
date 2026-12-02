/**
 * REJILLAS FIELES AL PAPEL
 *
 * La detección corta las columnas de un cuadro de desglose por la mitad del
 * hueco entre sus títulos, que es una suposición: el impreso tiene las rayas
 * pintadas en otro sitio. Con las columnas mal cortadas, una cifra alineada a
 * la derecha acaba cruzando la raya («3,0» con el cero al otro lado), y el
 * relleno de siempre —un tercio de la letra por cada lado— no se parece al
 * sangrado del impreso.
 *
 * Aquí se mide sobre el papel lo que la detección sólo supone:
 *
 *   - Las columnas se ajustan a las rayas verticales impresas.
 *   - El relleno de cada columna es el que traen las cifras de la muestra.
 *   - La cima del primer renglón es la del texto, no la de una casilla
 *     centrada: de lo contrario las cifras caen medio milímetro más abajo.
 *   - El formato de cada columna sale de cómo escribe el impreso sus cifras
 *     («109,03» sin euro, «3,0» sin el signo de porcentaje).
 *
 * Si el impreso no trae rayas (un cuadro dibujado a mano sobre papel en
 * blanco, o un desglose sin marco), la rejilla queda como estaba.
 */

import type { PixelesRgba } from './borradoFino';
import { alineacionDeColumna, mediana, presentacionDeColumna, rayasVerticales, rellenoDeColumna } from './tablaFiel';
import type { ColumnaRejilla, ItemTexto, RejillaDetectada } from './tipos';

/** Lo más que se mueve una frontera de columna para caer en su raya (mm). */
const TOLERANCIA_RAYA_MM = 4;
/** Una columna más estrecha que esto es un error de medida, no un diseño. */
const ANCHO_MINIMO_COLUMNA_MM = 3;

const redondea2 = (n: number) => Math.round(n * 100) / 100;

export function afinarRejilla(
  rejilla: RejillaDetectada,
  pixeles: PixelesRgba,
  pxPorMm: number,
  items: ItemTexto[] = [],
): RejillaDetectada {
  // Sin cifras de muestra no hay nada que medir (cuadro dibujado a mano); con
  // las rayas dibujadas por nosotros, ya están donde decimos.
  if (rejilla.celdasMuestra.length < 2 || rejilla.contorno.columnas || rejilla.columnas.length < 2) return rejilla;

  // --- Las columnas, a las rayas impresas.
  // La banda son los renglones de la muestra: por ahí pasan seguro las rayas
  // de columna. (El recuadro entero llega hasta donde acaba el hueco que se
  // deja al desglose, que puede ser más abajo de donde acaban las rayas.)
  const arriba = Math.min(...rejilla.celdasMuestra.map(c => c.y)) + 0.2;
  const abajo = Math.max(...rejilla.celdasMuestra.map(c => c.y + c.alto)) - 0.2;
  let columnas = rejilla.columnas;
  if (abajo - arriba >= 3) {
    const rayas = rayasVerticales(pixeles, pxPorMm, rejilla.x - 3, rejilla.x + rejilla.ancho + 3, arriba, abajo)
      .map(b => (b.desde + b.hasta) / 2);
    const fronteras = [rejilla.columnas[0].x, ...rejilla.columnas.map(c => c.x + c.ancho)];
    const ajustadas = fronteras.map(f => {
      const cerca = rayas
        .filter(r => Math.abs(r - f) <= TOLERANCIA_RAYA_MM)
        .sort((a, b) => Math.abs(a - f) - Math.abs(b - f))[0];
      return cerca ?? f;
    });
    const ordenadas = ajustadas.every((f, i) => i === 0 || f - ajustadas[i - 1] >= ANCHO_MINIMO_COLUMNA_MM);
    if (ordenadas) {
      columnas = rejilla.columnas.map((c, i) => ({
        ...c,
        x: redondea2(ajustadas[i]),
        ancho: redondea2(ajustadas[i + 1] - ajustadas[i]),
      }));
    }
  }

  // --- Alineación y relleno de cada columna, con las cifras de la muestra.
  const medidas: ColumnaRejilla[] = columnas.map(columna => {
    const caja = { desde: columna.x, hasta: columna.x + columna.ancho };
    const suyas = rejilla.celdasMuestra.filter(c => {
      const centro = c.x + c.ancho / 2;
      return centro >= caja.desde && centro < caja.hasta;
    });
    if (suyas.length === 0) return columna;
    const alineacion = alineacionDeColumna(suyas, caja);
    const relleno = rellenoDeColumna(suyas, caja, alineacion, 0);
    // Lo que decía cada casilla de muestra: los textos que caen dentro de ella.
    const textos = suyas.map(celda => items
      .filter(i => {
        const cx = i.x + i.ancho / 2;
        const cy = i.y + i.alto / 2;
        return cx >= celda.x && cx <= celda.x + celda.ancho && cy >= celda.y && cy <= celda.y + celda.alto;
      })
      .sort((a, b) => a.x - b.x)
      .map(i => i.texto)
      .join(' '));
    const presentacion = columna.presentacion ?? presentacionDeColumna(columna.clave, textos, false) ?? undefined;
    return {
      ...columna,
      alineacion,
      ...(relleno ? { relleno: { izquierda: relleno.izquierda, derecha: relleno.derecha } } : {}),
      ...(presentacion ? { presentacion } : {}),
    };
  });

  // --- La cima del primer renglón.
  // `yPrimerRenglon` es donde empieza el TEXTO de muestra, pero el renglón se
  // pinta en una casilla centrada en vertical: la casilla tiene que empezar
  // por encima de esa cima, lo que sobra del renglón sobre el texto repartido.
  const altoTexto = mediana(rejilla.celdasMuestra.map(c => c.alto));
  const encima = Number.isFinite(altoTexto) ? Math.max(0, (rejilla.altoRenglon - altoTexto) / 2) : 0;

  return {
    ...rejilla,
    columnas: medidas,
    yPrimerRenglon: redondea2(rejilla.yPrimerRenglon - encima),
  };
}
