import { Suspense } from 'react';
import type { Metadata } from 'next';
import { PLANS } from '@/lib/plans';
import { urlDelSitio } from '@/lib/sitio';
import PricingContent from './PricingContent';

/**
 * La única página comercial del sitio no tenía metadatos propios: salía
 * con el título por defecto del layout raíz («KlimaFacturas ·
 * Verifactu») y con la descripción genérica del producto. Quien buscaba
 * «precio facturación verifactu» encontraba un resultado que no hablaba
 * de precios.
 *
 * Aquí sí se puede exportar `metadata` porque page.tsx es un componente
 * de servidor. En `(public)/layout.tsx` no: lleva 'use client' para
 * forzar el tema claro, y el objeto `metadata` sólo lo admiten los
 * componentes de servidor.
 *
 * El `title` sale como «Precios · KlimaFacturas» por la plantilla
 * `%s · KlimaFacturas` del layout raíz.
 */
export const metadata: Metadata = {
  title: 'Precios',
  description:
    'Facturación, cobros y TPV en un solo programa, desde ' +
    `${PLANS[0].priceMonthly} €/mes. El programa completo en todos los planes —sellado Veri*Factu con QR, ` +
    'envío a la AEAT, TPV y cobro online—, que además se abre y se prepara sin conexión. ' +
    'Sin permanencia y con dos meses gratis al año.',
  alternates: { canonical: '/precios' },
  openGraph: {
    title: 'Precios · KlimaFacturas',
    description:
      'Factura, cobra y vende desde un solo programa. Preparado para Veri*Factu (RD 1007/2023), ' +
      'sin permanencia: se paga por volumen y por soporte, no por funciones recortadas.',
    url: '/precios',
    type: 'website',
  },
};

/**
 * Datos estructurados de los planes. Salen de `PLANS`, la misma fuente
 * que las tarjetas y la tabla, para que Google no pueda leer un precio
 * distinto del que se ve en pantalla — que es exactamente el tipo de
 * descuadre que Search Console marca como precio engañoso.
 */
function datosEstructurados() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: 'KlimaFacturas · Facturación, cobros y TPV',
    description:
      'Programa de facturación, cobros y TPV con registro inalterable: huella SHA-256 encadenada ' +
      'y QR de cotejo en cada factura, preparado para Veri*Factu (RD 1007/2023).',
    brand: { '@type': 'Brand', name: 'KlimaFacturas' },
    offers: PLANS.map(plan => ({
      '@type': 'Offer',
      name: plan.name,
      price: plan.priceMonthly,
      priceCurrency: 'EUR',
      // Los precios de la página son sin IVA, y así se dice al pie.
      valueAddedTaxIncluded: false,
      availability: 'https://schema.org/InStock',
      url: `${urlDelSitio()}/precios`,
      priceSpecification: {
        '@type': 'UnitPriceSpecification',
        price: plan.priceMonthly,
        priceCurrency: 'EUR',
        billingIncrement: 1,
        unitCode: 'MON', // mes
      },
    })),
  };
}

/**
 * Esto estaba en PricingContent.tsx, que lleva 'use client' y por tanto
 * NO es donde Next lee la configuración de segmento: sólo la lee en el
 * archivo de ruta (page/layout/route). Allí no hacía nada, y quitarlo de
 * allí sin ponerlo aquí dejaba la ruta en prerender estático — que con
 * `useSearchParams` deja el contenido del <Suspense> sin resolver en el
 * HTML servido: la página llegaba en blanco hasta que hidrataba el
 * cliente. En la única página que tiene que posicionar en Google, eso es
 * servir una página vacía al rastreador.
 *
 * Sigue siendo válido en Next 16 porque este proyecto no tiene
 * `cacheComponents` activado (ver next.config.ts); es con Cache
 * Components cuando `dynamic` desaparece.
 */
export const dynamic = 'force-dynamic';

export default function PreciosPage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(datosEstructurados()) }}
      />
      <Suspense>
        {/* El plan TPV sólo enseña su botón de compra si Stripe tiene sus
            dos precios configurados (mensual y anual). Se mira aquí, en
            el servidor, porque las variables de entorno no llegan al
            navegador. */}
        <PricingContent
          tpvDisponible={Boolean(
            process.env.STRIPE_PRICE_TPV_MENSUAL && process.env.STRIPE_PRICE_TPV_ANUAL
          )}
        />
      </Suspense>
    </>
  );
}
