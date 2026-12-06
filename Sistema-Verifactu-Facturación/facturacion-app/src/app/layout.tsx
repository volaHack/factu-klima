import './globals.css';
import './estilos/neon.css';
import './estilos/panel.css';
import './estilos/listas.css';
import './estilos/formularios.css';
import './estilos/asesor.css';
import './estilos/rapidez.css';
import './estilos/navegacion.css';
import './estilos/automatizar.css';
import './estilos/gestion.css';
import './estilos/almacen.css';
import './estilos/flujo-albaranes.css';
import './estilos/flujo-venta.css';
import './estilos/flujo-compras.css';
import './estilos/marca.css';
import './estilos/estudio.css';
import './estilos/orbe-k.css';
import './estilos/limites-ia.css';
import './estilos/captacion.css';
import './estilos/avisos.css';
import './estilos/tpv-caja.css';
import type { Metadata, Viewport } from 'next';
import RegistroErrores from '@/components/RegistroErrores';
import AuthWrapper from '@/components/AuthWrapper';
import ServiceWorkerRegistrar from '@/components/ServiceWorkerRegistrar';
import { ToastProvider } from '@/hooks/useToast';
import { headers } from 'next/headers';
import { GUION_ANTI_FOGONAZO } from '@/lib/tema';
import { GUION_ACENTO } from '@/lib/acento';

export const metadata: Metadata = {
  title: {
    default: 'KlimaFacturas · Facturación, cobros y TPV',
    template: '%s · KlimaFacturas',
  },
  description:
    'KlimaFacturas: facturación, cobros y TPV en un solo programa, con huella SHA-256 encadenada y QR en cada factura, preparado para Veri*Factu.',
  // El manifiesto lo genera src/app/manifest.ts y se sirve en
  // /manifest.webmanifest. Aquí apuntaba a /manifest.json, que se borró.
  manifest: '/manifest.webmanifest',
  icons: { icon: '/favicon.ico' },
  appleWebApp: {
    capable: true,
    title: 'KlimaFacturas',
    statusBarStyle: 'black-translucent',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#ffffff',
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // El nonce del CSP lo pone proxy.ts en cada petición. Firma los dos
  // guiones de tema de abajo (si no, un script-src estricto los
  // bloquearía). Leer headers() hace que el render sea dinámico.
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    // suppressHydrationWarning por el `data-theme` de abajo, y sólo por eso.
    //
    // El guion anti-fogonazo escribe ese atributo ANTES de que React hidrate,
    // que es justo lo que hace falta para que no haya un destello blanco. Pero
    // entonces React encuentra en el <html> un atributo que él no ha puesto y
    // avisa de que el servidor y el navegador no coinciden.
    //
    // Es el único caso en el que la diferencia es a propósito. Va en el <html>
    // y no se hereda a los hijos, así que no tapa desajustes de verdad más
    // abajo.
    <html lang="es" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        {/* Antes de que se pinte nada: si no, la página nace clara y se
            pone oscura cuando React arranca, y de noche eso es un
            fogonazo blanco en toda la pantalla.

            Es un <script> normal y no `next/script` con `beforeInteractive`,
            que PARECE lo mismo y no lo es: en el App Router Next no lo
            ejecuta mientras se lee el HTML, lo mete en una cola
            (`self.__next_s.push(…)`) y lo corre cuando arranca su propio
            código, que es después del primer pintado. Medido en el
            servidor de desarrollo: en DOMContentLoaded el <html> aún no
            tenía `data-theme`. Un <script> en línea dentro del <head> sí
            corre antes de pintar (con él, ya lo tiene en el primer
            fotograma). */}
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: GUION_ANTI_FOGONAZO }} />
      </head>
      {/* suppressHydrationWarning: el guion de abajo pone la clase del
          acento antes de que React hidrate, igual que data-theme en <html>. */}
      <body suppressHydrationWarning>
        {/* El acento de la empresa antes del primer pintado: sin esto cada
            carga salía en rosa y saltaba a su color medio segundo después. */}
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: GUION_ACENTO }} />
        <ToastProvider>
          <AuthWrapper>{children}</AuthWrapper>
        </ToastProvider>
        <ServiceWorkerRegistrar />
        <RegistroErrores />
      </body>
    </html>
  );
}
