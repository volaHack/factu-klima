'use client';

import { useEffect, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { obtenerMosaico, type Mosaico } from '@/lib/marcaFondo';
import { SIN_MARCA, leerMarca, suscribirseALaMarca } from '@/lib/marca';

/** Las dos capas, de la más lejana a la más cercana, y cuánto se amplía el mosaico en cada una. */
const CAPAS = [
  { nombre: 'lejos', escala: 0.34 },
  { nombre: 'medio', escala: 0.56 },
] as const;

/**
 * EL FONDO DE MARCA: EL LOGOTIPO DE LA EMPRESA, REPETIDO Y A LA DERIVA
 *
 * Sólo se pinta en las cuentas con tema de marca y sólo mientras ese tema
 * está activo (la hoja de estilos lo oculta en el resto: ver
 * `estilos/marca.css`). Detrás de todo el contenido, fijo a la pantalla,
 * lleva dos capas del mismo logotipo repetido a distinto tamaño y a
 * distinta velocidad —la de atrás, pequeña y lenta; la de delante, más
 * grande—, que es lo que da profundidad sin añadir ni un solo
 * elemento que distraiga. Se desliza en diagonal, hacia arriba y a la
 * derecha, tan despacio que se nota el movimiento sin que nada reclame la
 * mirada.
 *
 * El movimiento es sólo una transformación, que el navegador resuelve en la
 * tarjeta gráfica sin repintar nada. Quien tiene activada la opción de
 * reducir movimiento lo ve quieto.
 */
export default function FondoMarca() {
  const marca = useSyncExternalStore(suscribirseALaMarca, leerMarca, () => SIN_MARCA);
  const [mosaico, setMosaico] = useState<Mosaico | null>(null);

  useEffect(() => {
    if (!marca.disponible || !marca.logoUrl) return;
    let vivo = true;
    obtenerMosaico(marca.logoUrl).then(m => { if (vivo && m) setMosaico(m); });
    return () => { vivo = false; };
  }, [marca.disponible, marca.logoUrl]);

  // Un mosaico de otro logotipo (se acaba de cambiar) no se enseña: el fondo
  // espera al nuevo y, mientras, se queda liso.
  const listo = marca.disponible && mosaico !== null && mosaico.para === marca.logoUrl;
  if (!marca.disponible) return null;

  const estilo = listo
    ? ({
        '--marca-mosaico-a': `url("${mosaico.urls[0]}")`,
        '--marca-mosaico-b': `url("${mosaico.urls[1] ?? mosaico.urls[0]}")`,
      } as CSSProperties)
    : undefined;

  return (
    <div className="fondo-marca" aria-hidden="true" data-listo={listo ? '1' : '0'} style={estilo}>
      <div className="fondo-marca-logos">
        {CAPAS.map(capa => (
          <div
            key={capa.nombre}
            className={`fondo-marca-capa fondo-marca-capa--${capa.nombre}`}
            // El tamaño de la baldosa de cada capa, en píxeles enteros: la
            // animación la desplaza justo una baldosa, y con decimales el
            // navegador la redondea de otra forma al pintarla y se vería un
            // saltito cada vez que el bucle vuelve a empezar.
            style={listo ? ({
              '--tw': `${Math.round(mosaico.ancho * capa.escala)}px`,
              '--th': `${Math.round(mosaico.alto * capa.escala)}px`,
            } as CSSProperties) : undefined}
          />
        ))}
      </div>
      <div className="fondo-marca-velo" />
    </div>
  );
}
