import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server';
import { isPublicRoute } from '@/lib/publicRoutes';
import { parametrosDeError } from '@/lib/erroresDeAcceso';
import { detectarAtaque } from '@/lib/seguridad/firmas';
import { ipDe, ipsBloqueadas, registrarEvento } from '@/lib/seguridad/eventos';

// CONTENT-SECURITY-POLICY CON NONCE (auditoría de seguridad, dic 2026)
//
// El nonce —nuevo en cada petición— firma los scripts legítimos (los de
// Next y los dos guiones de tema de app/layout.tsx). Cualquier <script>
// inyectado que no lo lleve queda bloqueado: es la defensa de verdad
// contra XSS. 'strict-dynamic' deja que un script ya firmado cargue los
// suyos sin tener que listar cada dominio. En desarrollo hace falta
// 'unsafe-eval' porque React lo usa para depurar; en producción no.
//
// style-src mantiene 'unsafe-inline': React escribe estilos en el
// atributo style y el nonce no cubre eso; aun así, bloquear scripts es
// lo que corta el XSS. form-action, object-src, base-uri y
// frame-ancestors cierran el resto.
function cspConNonce(nonce: string, esAprobar: boolean): string {
  const isDev = process.env.NODE_ENV === 'development';
  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    // El portal /aprobar se puede incrustar en su propio dominio (casa
    // con X-Frame-Options SAMEORIGIN); el resto, en ninguno.
    `frame-ancestors ${esAprobar ? "'self'" : "'none'"}`,
    "form-action 'self' https://checkout.stripe.com https://billing.stripe.com",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    // https: abierto sólo para imágenes: los logos de empresa y las fotos
    // en facturas/plantillas pueden venir de cualquier URL. Una imagen no
    // ejecuta código, así que el riesgo es mínimo y evita romper vistas.
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https://fonts.gstatic.com",
    "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://api.stripe.com",
    // blob: para las vistas previas de PDF en un <iframe> (plantillas,
    // facturas), que se cargan desde una URL de objeto en memoria.
    "frame-src 'self' blob: https://checkout.stripe.com https://js.stripe.com https://hooks.stripe.com",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    'upgrade-insecure-requests',
  ].join('; ');
}

export async function proxy(request: NextRequest, event: NextFetchEvent) {
  // DETECCIÓN DE ATAQUES (migración 061, /admin/seguridad)
  // Una IP bloqueada no pasa de aquí. Un escaneo (/.env, /wp-admin…) se
  // apunta y se contesta con un 404 sin gastar nada más. Un intento de
  // inyección en la dirección se apunta y sigue: la ruta valida lo suyo, y
  // un falso positivo no puede dejar fuera a un cliente.
  const ip = ipDe(request.headers);
  if ((await ipsBloqueadas()).has(ip)) {
    return new NextResponse('Acceso bloqueado.', { status: 403, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
  const ataque = detectarAtaque(request.nextUrl.pathname, request.nextUrl.search);
  if (ataque) {
    event.waitUntil(registrarEvento({
      tipo: ataque.tipo, gravedad: ataque.gravedad, ip, ruta: request.nextUrl.pathname,
      detalle: { motivo: ataque.motivo, consulta: request.nextUrl.search.slice(0, 300), metodo: request.method },
      navegador: request.headers.get('user-agent'),
    }));
    if (ataque.familia === 'escaneo') return new NextResponse('Not found', { status: 404 });
  }

  // Redirigir cualquier tráfico que llegue al dominio por defecto de Vercel a klimafacturas.com
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || '';
  if (process.env.NODE_ENV !== 'development' && host.includes('vercel.app')) {
    const canonicalUrl = new URL(request.url);
    canonicalUrl.host = 'klimafacturas.com';
    canonicalUrl.protocol = 'https:';
    canonicalUrl.port = '';
    return NextResponse.redirect(canonicalUrl, { status: 308 });
  }

  const pathname = request.nextUrl.pathname;

  // El CSP con nonce sólo tiene sentido en páginas (HTML): las rutas /api
  // devuelven JSON. El nonce viaja en las cabeceras de la PETICIÓN para
  // que el render del servidor (app/layout.tsx) lo lea y Next lo aplique
  // a sus propios scripts; y en la cabecera CSP de la petición, de donde
  // Next lo extrae. En la RESPUESTA va al final, para que el navegador lo
  // haga cumplir.
  const esPagina = !pathname.startsWith('/api');
  const nonce = esPagina
    ? btoa(Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => String.fromCharCode(b)).join(''))
    : '';
  const csp = esPagina ? cspConNonce(nonce, pathname.startsWith('/aprobar')) : '';

  const requestHeaders = new Headers(request.headers);
  if (esPagina) {
    requestHeaders.set('x-nonce', nonce);
    requestHeaders.set('content-security-policy', csp);
  }

  let response = NextResponse.next({ request: { headers: requestHeaders } });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request: { headers: requestHeaders } });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
          Object.entries(headers).forEach(([key, value]) =>
            response.headers.set(key, value)
          );
        },
      },
    }
  );

  const { data: claimsData } = await supabase.auth.getClaims();
  const isAuthenticated = !!claimsData?.claims?.sub;

  // Páginas públicas por diseño — la lista está en src/lib/publicRoutes.ts
  // porque AuthWrapper necesita exactamente la misma y se desincronizaron.
  //
  // /aprobar/* es el portal del cliente: le llega por un enlace con token
  // impredecible y, por definición, NO tiene sesión — es el destinatario
  // de la factura, no el usuario de la aplicación. Faltaba aquí, así que
  // todo cliente que pulsaba el enlace acababa en un login que no podía
  // pasar. AuthWrapper ya la trataba como pública en cliente; el
  // middleware redirigía antes de que eso llegara a ejecutarse. Lo mismo
  // pasaba con la landing, /precios e /instalar.
  const isPublicPage = isPublicRoute(pathname);

  // Las rutas bajo /api comprueban su propia autorización y responden con
  // 401/403 en JSON. Redirigirlas a /login les devolvía un 307 con HTML,
  // que ningún cliente de API sabe interpretar. Rompía dos cosas reales:
  // el webhook de Stripe (que Stripe invoca servidor a servidor, sin
  // cookies, y que se valida por firma criptográfica) y el checkout del
  // cliente anónimo (autorizado por su token de aprobación). Con el
  // webhook bloqueado, ningún pago llegaba a marcarse como cobrado.
  const isApiRoute = pathname.startsWith('/api');

  // UN ERROR DE ACCESO NECESITA UNA PANTALLA DONDE CONTARSE
  //
  // Cuando Google falla, Supabase no devuelve un aviso: devuelve una
  // dirección con el error dentro, y la manda al Site URL del proyecto,
  // que es la portada. Allí no hay nada que lea esos parámetros, así que
  // el usuario se queda mirando la web pública con un churro en la barra
  // del navegador —«error_code=flow_state_already_used»— y ninguna
  // explicación. Se lleva a /login, que sí sabe contarlo.
  const parametrosDelError = parametrosDeError(request.nextUrl.searchParams);
  if (!isAuthenticated && pathname === '/' && [...parametrosDelError].length > 0) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.search = parametrosDelError.toString();
    return NextResponse.redirect(loginUrl);
  }

  // Si Supabase devuelve el código de autorización en la portada (/),
  // redirigir a /auth/callback para completar el intercambio de sesión por PKCE
  if (pathname === '/' && request.nextUrl.searchParams.has('code')) {
    const callbackUrl = new URL('/auth/callback', request.url);
    callbackUrl.search = request.nextUrl.search;
    return NextResponse.redirect(callbackUrl);
  }

  // Server-side redirect for unauthenticated users accessing protected pages
  if (!isAuthenticated && !isPublicPage && !isApiRoute) {
    const loginUrl = new URL('/login', request.url);
    return NextResponse.redirect(loginUrl);
  }

  // VERIFICACIÓN EN DOS PASOS
  // Una cuenta con segundo factor que sólo ha pasado la contraseña (aal1)
  // va a pedir el código antes de ver ninguna pantalla. La base de datos
  // ya le niega los datos (migración 065); esto es para que vea dónde
  // poner el código en vez de un panel vacío. Sin red: la sesión guardada
  // trae sus factores.
  if (isAuthenticated && !isPublicPage && !isApiRoute && claimsData?.claims?.aal !== 'aal2') {
    const { data: nivel } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (nivel?.nextLevel === 'aal2' && nivel.currentLevel !== 'aal2') {
      const url = new URL('/auth/dos-pasos', request.url);
      url.searchParams.set('next', pathname + request.nextUrl.search);
      return NextResponse.redirect(url);
    }
  }

  // Server-side redirect for authenticated users accessing login
  if (isAuthenticated && pathname === '/login') {
    const dashboardUrl = new URL('/dashboard', request.url);
    return NextResponse.redirect(dashboardUrl);
  }

  // El navegador hace cumplir el CSP por esta cabecera de respuesta; el
  // nonce casa con el que Next ha estampado en los scripts al renderizar.
  if (esPagina) response.headers.set('content-security-policy', csp);

  return response;
}

export const config = {
  matcher: [
    // Quedan fuera los assets de build y los ficheros servidos tal cual desde
    // /public. Faltaban sw.js y el manifiesto, y eso rompía la PWA: sin sesión
    // el proxy respondía 307 a /login en vez del script, y el navegador se
    // niega a registrar un service worker cuya descarga redirige. Con sesión
    // sí se registraba, pero su precache pedía /manifest.json — que ya no
    // existe — y se quedaba vacío.
    // /descargas son los instaladores de escritorio que ofrece /instalar, una
    // página pública: pasando por aquí devolvían un 307 a /login y los
    // botones de descarga no bajaban nada.
    // .mjs es el worker de pdf.js (/pdfjs/), que se carga como módulo: un
    // 307 a /login le llega como HTML y el visor de PDF no arranca.
    // sitemap.xml es el mapa del sitio para Google (src/app/sitemap.ts): sin
    // sesión —y un buscador nunca la tiene— le llegaba un 307 a /login, así
    // que ninguna página pública entraba por el mapa.
    // .mp4 son los reels de /social/reels: Instagram los descarga sin sesión
    // para publicarlos y un 307 a /login hacía fallar la publicación.
    '/((?!_next/static|_next/image|favicon\\.ico|sw\\.js|manifest\\.webmanifest|sitemap\\.xml|descargas/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|js|mjs|css|json|txt|woff|woff2|ttf|eot|exe|dmg|zip|apk|mp4)$).*)',
  ],
};
