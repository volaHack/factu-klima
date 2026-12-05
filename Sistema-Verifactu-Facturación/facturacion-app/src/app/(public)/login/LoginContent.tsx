'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { clearOfflineCache } from '@/lib/offlineDb';
import { Mail, Lock, Eye, EyeOff, ShieldCheck, Loader2, RefreshCw, Percent, Truck } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { isSafeRedirectPath } from '@/lib/security';
import { errorDeAcceso } from '@/lib/erroresDeAcceso';
import { origenDeVisita } from '@/lib/captacion/origen';

export default function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Se llega con ?sesion=cerrada cuando otro equipo cerró esta sesión: se
  // vacía otra vez la copia local, ya sin ninguna página escribiendo en ella.
  const sesionCerrada = searchParams.get('sesion') === 'cerrada';
  useEffect(() => {
    if (sesionCerrada) void clearOfflineCache().catch(() => {});
  }, [sesionCerrada]);

  // En el instalador TPV (electron expone window.klimaDesktop.mode) el
  // cajero entra siempre al terminal, nunca al dashboard: el propio
  // cliente de escritorio además bloquea cualquier otra ruta.
  const isTpvKiosk = typeof window !== 'undefined' &&
    (window as { klimaDesktop?: { mode?: string } }).klimaDesktop?.mode === 'tpv';
  const rawNext = searchParams.get('next');
  const next = isTpvKiosk ? '/tpv' : isSafeRedirectPath(rawNext) ? rawNext : '/dashboard';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  // `?modo=registro` abre directamente en «Crear cuenta»: quien llega desde
  // un botón de compra casi nunca tiene cuenta todavía.
  const [isLogin, setIsLogin] = useState(searchParams.get('modo') !== 'registro');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  /**
   * El error que viene en la propia dirección.
   *
   * Cuando Google falla, Supabase devuelve el motivo en los parámetros y
   * nadie los leía: la pantalla salía en blanco, como si no hubiera
   * pasado nada, y la única pista era un texto en inglés dentro de la
   * URL. Se resuelve en el primer render y no en un efecto, así que el
   * aviso está ahí desde que se pinta la pantalla.
   */
  const errorDeLaUrl = errorDeAcceso(searchParams as unknown as URLSearchParams);
  const [error, setError] = useState(errorDeLaUrl?.mensaje ?? '');
  const [successMsg, setSuccessMsg] = useState('');
  const [desktopState, setDesktopState] = useState<string | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  // preload.js expone window.klimaDesktop solo dentro de la app de
  // escritorio (ver electron/preload.js). Con este flag el login con
  // Google deja de depender de enlaces del sistema operativo (klima://)
  // y pasa a detectar la sesión por polling (ver pollDesktopSession).
  const isDesktop = typeof window !== 'undefined' && Boolean((window as { klimaDesktop?: unknown }).klimaDesktop);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
    };
  }, []);

  // El "state" es la clave de un solo uso que une el login que el usuario
  // hace en el navegador del sistema con la ventana de Electron: va en el
  // redirectTo del OAuth y la app lo usa después para recoger la sesión.
  function makeDesktopState(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '');
    }
    // Sin randomUUID (navegadores viejos): igual de aleatorio, nunca Math.random.
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  }

  async function pollDesktopSession(state: string, attempt = 0) {
    if (!mountedRef.current) return;
    // ~5 minutos (200 intentos × 1,5 s) antes de rendirse.
    if (attempt >= 200) {
      setError('No se detectó el inicio de sesión. Completa el acceso en el navegador y pulsa "Ya inicié sesión", o vuelve a intentarlo.');
      setGoogleLoading(false);
      setDesktopState(null);
      return;
    }

    let row: { code?: string } | undefined;
    try {
      const { data, error } = await createClient().rpc('complete_desktop_login', { p_state: state });
      if (!error && Array.isArray(data) && data[0]) row = data[0];
    } catch {
      // Fallo de red puntual: se reintenta en la siguiente iteración.
    }

    if (row?.code) {
      // El verifier PKCE del signInWithOAuth vive en las cookies de esta
      // ventana de Electron, así que el exchange del code tiene que hacerse
      // aquí (el servidor no puede: nunca tiene ese verifier).
      const { error: sessionError } = await createClient().auth.exchangeCodeForSession(row.code);
      if (sessionError) {
        if (mountedRef.current) {
          setError('La sesión se detectó pero no se pudo confirmar. Vuelve a intentarlo.');
          setGoogleLoading(false);
          setDesktopState(null);
        }
        return;
      }
      if (mountedRef.current) {
        router.replace(next);
        router.refresh();
      }
      return;
    }

    if (mountedRef.current) {
      pollTimerRef.current = window.setTimeout(() => pollDesktopSession(state, attempt + 1), 1500);
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setLoading(true);

    const supabase = createClient();

    if (isLogin) {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (signInError) {
        setError(signInError.message === 'Invalid login credentials'
          ? 'Email o contraseña incorrectos'
          : signInError.message);
        setLoading(false);
        return;
      }

      router.push(next);
      router.refresh();
    } else {
      if (password.length < 6) {
        setError('La contraseña debe tener al menos 6 caracteres');
        setLoading(false);
        return;
      }

      // De dónde vino quien se registra (el `?origen=` del botón que pulsó,
      // o la página de procedencia): se queda en los metadatos de la cuenta
      // para saber qué canal trae altas de verdad. Ver lib/captacion/origen.ts.
      const origen = origenDeVisita(window.location.href, document.referrer);
      const { error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        ...(origen ? { options: { data: { origen } } } : {}),
      });

      if (signUpError) {
        setError(signUpError.message);
        setLoading(false);
        return;
      }

      setSuccessMsg('Cuenta creada. Revisa tu correo para confirmar el registro.');
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError('');
    setGoogleLoading(true);
    const supabase = createClient();

    const callbackUrl = new URL(`${window.location.origin}/auth/callback`);
    callbackUrl.searchParams.set('next', next);
    if (isDesktop) callbackUrl.searchParams.set('platform', 'desktop');
    // State de un solo uso que une el login del navegador con esta
    // ventana: la app lo usa para recoger la sesión por polling.
    const state = isDesktop ? makeDesktopState() : null;
    if (isDesktop && state) callbackUrl.searchParams.set('state', state);

    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: callbackUrl.toString(),
      },
    });

    if (oauthError) {
      setError('Error al conectar con Google. Inténtalo de nuevo.');
      setGoogleLoading(false);
      return;
    }

    // En la web normal el navegador navega a Google y esta línea nunca
    // llega a ejecutarse. En Electron la navegación se abre en el
    // navegador del sistema (electron/main.js) y aquí empieza el polling.
    if (isDesktop && state) {
      setDesktopState(state);
      pollDesktopSession(state);
    }
  };

  return (
    <div className="login-page">
      {/* El fondo: una aurora del color de la marca que se mueve muy
          despacio, y la rejilla encima. Son degradados, no desenfoques,
          así que no cuesta nada mantenerla en marcha (estilos/formularios.css). */}
      <div className="login-aurora" aria-hidden="true" />
      <div className="login-bg-grid" />

      <div className="login-escena">
        {/* Lo primero que ve quien llega: qué es esto y por qué fiarse.
            En el teléfono se queda sólo la tarjeta, que es a lo que se viene. */}
        <section className="login-heroe" aria-label="KlimaFacturas">
          <p className="login-heroe-marca">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/klima-mark.svg" alt="" width={28} height={28} />
            KlimaFacturas
          </p>
          <p className="login-heroe-titulo">
            Factura en un minuto. <em>Sellada</em> para Hacienda.
          </p>
          <p className="login-heroe-texto">
            Facturas, albaranes, clientes y cobros en un solo sitio, pensado para
            el distribuidor que factura desde el almacén o desde la furgoneta.
          </p>
          <ul className="login-heroe-puntos">
            <li><ShieldCheck size={16} aria-hidden /> Cada factura con su huella, como pide Veri*Factu</li>
            <li><Percent size={16} aria-hidden /> IGIC canario o IVA, de un toque por línea</li>
            <li><Truck size={16} aria-hidden /> Cajas, unidades y precios de cada cliente</li>
          </ul>
        </section>

      {/* La luz recorre el marco de la tarjeta. Va en un envoltorio sin
          fondo para que el halo quede por fuera de la tarjeta. */}
      <div className="login-marco neon">
      <div className="login-card">
        <div className="login-header">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/klima-mark.svg" alt="KlimaFacturas" className="login-logo" width={56} height={56} />
          <h1 className="login-title">
            {isLogin ? (
              <>Entra en tu cuenta</>
            ) : 'Empieza a facturar'}
          </h1>
          <p className="login-subtitle">
            {isLogin
              ? 'Tus facturas, clientes y cobros pendientes, donde los dejaste.'
              : 'En dos minutos tendrás lista tu primera factura sellada.'}
          </p>
        </div>

        <button
          type="button"
          className="btn-google"
          onClick={handleGoogleLogin}
          disabled={googleLoading}
        >
          {googleLoading ? (
            <Loader2 size={18} className="spin" />
          ) : (
            <svg width="18" height="18" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
              <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
            </svg>
          )}
          <span>
            {googleLoading
              ? desktopState ? 'Esperando acceso en el navegador…' : 'Abriendo Google…'
              : 'Continuar con Google'}
          </span>
        </button>

        {desktopState && (
          <div className="login-alert login-alert--info" role="status">
            <p>Se ha abierto tu navegador para iniciar sesión con Google.</p>
            <p>Cuando termines, esta ventana entrará automáticamente.</p>
            <button
              type="button"
              className="login-alert-btn"
              onClick={() => pollDesktopSession(desktopState)}
            >
              <RefreshCw size={14} /> Ya inicié sesión
            </button>
          </div>
        )}

        <div className="login-divider">
          <span>o continúa con email</span>
        </div>

        <form onSubmit={handleSubmit} className="login-form">
          <div className="form-group">
            <label className="form-label" htmlFor="login-email">Correo electrónico</label>
            <div className="field-affix has-prefix">
              <span className="field-affix-prefix"><Mail size={16} /></span>
              <input
                id="login-email"
                className="form-input"
                type="email"
                autoComplete="email"
                placeholder="tu@empresa.es"
                value={email}
                onChange={e => setEmail(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="form-group">
            <div className="login-etiqueta-fila">
              <label className="form-label" htmlFor="login-password">Contraseña</label>
              {isLogin && (
                <Link href="/auth/recuperar" className="login-olvido">¿Has olvidado tu contraseña?</Link>
              )}
            </div>
            <div className="field-affix has-prefix">
              <span className="field-affix-prefix"><Lock size={16} /></span>
              <input
                id="login-password"
                className="form-input"
                type={showPassword ? 'text' : 'password'}
                autoComplete={isLogin ? 'current-password' : 'new-password'}
                placeholder={isLogin ? '••••••••' : 'Al menos 6 caracteres'}
                value={password}
                onChange={e => setPassword(e.target.value)}
                required
                minLength={6}
              />
              <button
                type="button"
                className="field-affix-btn"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {error && (
            <div className="login-alert login-alert--error" role="alert">
              {error}
              {/* La pista técnica sólo en desarrollo: al cliente no le
                  sirve de nada y a quien lo está montando le ahorra una
                  hora de buscar en el sitio equivocado. */}
              {process.env.NODE_ENV === 'development' && errorDeLaUrl?.pistaParaLocal && (
                <p className="login-alert-pista">{errorDeLaUrl.pistaParaLocal}</p>
              )}
            </div>
          )}

          {searchParams.get('sesion') === 'cerrada' && !error && (
            <div className="login-alert login-alert--info" role="status">
              Se cerró la sesión de este equipo (desde otro dispositivo o porque ya no era válida) y se borró la copia
              local de tus datos. Todo sigue a salvo en la nube: vuelve a entrar.
            </div>
          )}

          {successMsg && (
            <div className="login-alert login-alert--success" role="status">
              {successMsg}
            </div>
          )}

          <button
            type="submit"
            className="btn btn-primary btn-lg"
            disabled={loading}
            style={{ width: '100%', justifyContent: 'center', marginTop: 'var(--space-2)' }}
          >
            {loading && <Loader2 size={18} className="spin" />}
            {loading
              ? (isLogin ? 'Entrando…' : 'Creando tu cuenta…')
              : isLogin ? 'Entrar' : 'Crear cuenta'}
          </button>
        </form>

        <div className="login-toggle">
          {isLogin ? '¿No tienes cuenta?' : '¿Ya tienes cuenta?'}{' '}
          <button
            onClick={() => { setIsLogin(!isLogin); setError(''); setSuccessMsg(''); }}
            className="login-toggle-btn"
          >
            {isLogin ? 'Crear una aquí' : 'Inicia sesión'}
          </button>
        </div>

        <div className="login-footer">
          <span className="verifactu-badge sello-brilla">
            <ShieldCheck size={12} /> Registros sellados · SHA-256
          </span>
        </div>
      </div>
      </div>
      </div>
    </div>
  );
}
