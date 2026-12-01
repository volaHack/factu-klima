import type { Metadata } from 'next';
import InfoContent from './InfoContent';

/**
 * /info — «Mándame la información»
 *
 * A donde lleva el QR de las tarjetas. Quien la abre deja su correo y le
 * llega al momento la información hecha para su caso (ver
 * src/lib/ventas/correos.ts). `?origen=` dice de dónde vino (la tarjeta,
 * una gestoría…) y se guarda con la solicitud.
 *
 * `searchParams` llega como Promise en esta versión de Next: se lee aquí,
 * en el servidor, y el formulario lo recibe ya limpio.
 */
export const metadata: Metadata = {
  title: 'Pide información',
  description:
    'Recibe en tu correo la fecha de Veri*Factu, los precios de KlimaFacturas y cómo empezar gratis. ' +
    'Te llega en un minuto y sin llamadas.',
  alternates: { canonical: '/info' },
  openGraph: {
    title: 'Pide información · KlimaFacturas',
    description: 'La fecha de Veri*Factu, los precios y cómo empezar, en tu correo en un minuto.',
    url: '/info',
    type: 'website',
  },
};

export default async function InfoPage({
  searchParams,
}: {
  searchParams: Promise<{ [clave: string]: string | string[] | undefined }>;
}) {
  const { origen } = await searchParams;
  const o = typeof origen === 'string' ? origen.trim().toLowerCase() : '';
  return <InfoContent origen={/^[a-z0-9-]{1,60}$/.test(o) ? o : null} />;
}
