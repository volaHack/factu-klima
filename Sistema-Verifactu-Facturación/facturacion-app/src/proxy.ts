import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server';
import { isPublicRoute } from '@/lib/publicRoutes';
import { parametrosDeError } from '@/lib/erroresDeAcceso';
import { detectarAtaque } from '@/lib/seguridad/firmas';
import { ipDe, ipsBloqueadas, registrarEvento } from '@/lib/seguridad/eventos';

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

  let response = NextResponse.next({ request });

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
          response = NextResponse.next({ request });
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

  const pathname = request.nextUrl.pathname;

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
    '/((?!_next/static|_next/image|favicon\\.ico|sw\\.js|manifest\\.webmanifest|sitemap\\.xml|descargas/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|js|mjs|css|json|txt|woff|woff2|ttf|eot|exe|dmg|zip|apk)$).*)',
  ],
};
