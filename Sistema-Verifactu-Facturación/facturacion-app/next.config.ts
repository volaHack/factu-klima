import type { NextConfig } from "next";

// ENDURECIMIENTO DE CABECERAS (auditoría de seguridad, 2 dic 2026)
//
// Permissions-Policy: apaga las funciones del navegador que esta app no
// usa (geolocalización, USB, serie, bluetooth, HID, MIDI) para que, aun
// con un XSS, no se puedan pedir. Cámara y micrófono se dejan en «self»
// porque la asistencia por voz (lib/asistencia/grabacion.ts) sí los usa;
// pago en «self» por si en el futuro se incrusta Stripe Elements.
const PERMISSIONS_POLICY =
  'camera=(self), microphone=(self), payment=(self), geolocation=(), ' +
  'usb=(), serial=(), bluetooth=(), hid=(), midi=(), interest-cohort=()';

// Content-Security-Policy: se aplica EN BLOQUEO desde src/proxy.ts, que
// necesita poner un nonce nuevo en cada petición (no se puede hacer con
// una cabecera estática aquí). Ver cspConNonce() en ese archivo.

const nextConfig: NextConfig = {
  // «standalone» genera un build auto-contenido (~50 MB) que puede
  // ejecutarse con `node server.js` en cualquier VPS sin necesidad de
  // Vercel. Incluye sólo las dependencias de producción que el servidor
  // usa realmente. Necesario para el despliegue en IONOS.
  output: 'standalone',
  reactCompiler: true,
  async headers() {
    return [
      {
        // Todas las rutas salvo el portal público, que se embebe a
        // propósito en flujos de pago y no debe llevar X-Frame-Options
        // DENY si en el futuro se quiere permitir incrustarlo.
        source: '/((?!aprobar).*)',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
          { key: 'Permissions-Policy', value: PERMISSIONS_POLICY },
        ],
      },
      {
        // El APK de Android: con su tipo, el navegador del móvil lo ofrece
        // para instalar en vez de guardarlo como un fichero cualquiera.
        source: '/descargas/:archivo*.apk',
        headers: [
          { key: 'Content-Type', value: 'application/vnd.android.package-archive' },
          { key: 'Content-Disposition', value: 'attachment' },
        ],
      },
      {
        // La otra mitad del acuerdo entre la web y la app de Android.
        source: '/.well-known/assetlinks.json',
        headers: [{ key: 'Content-Type', value: 'application/json' }],
      },
      {
        source: '/aprobar/:path*',
        headers: [
          // El portal público SÍ necesita protección anti-clickjacking:
          // nadie debería poder incrustarlo en un iframe ajeno para
          // engañar al cliente y hacerle pagar/aprobar sin darse cuenta.
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
          { key: 'Permissions-Policy', value: PERMISSIONS_POLICY },
        ],
      },
    ];
  },
};

export default nextConfig;
