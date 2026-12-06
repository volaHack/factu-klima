'use client';

import { useState, useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Sidebar from '@/components/layout/Sidebar';
import Header from '@/components/layout/Header';
import MobileNav from '@/components/layout/MobileNav';
import ToastContainer from '@/components/ui/ToastContainer';
import CommandPalette from '@/components/layout/CommandPalette';
import OnboardingModal from '@/components/OnboardingModal';
import NetworkStatusBar from '@/components/ui/NetworkStatusBar';
import EfectosPantalla from '@/components/ui/EfectosPantalla';
import { useToast } from '@/hooks/useToast';
import { getCompanySettings, seedInitialData, isOnboardingCompleted } from '@/lib/storage';
import { initAutoSync, fullDownloadToOffline } from '@/lib/syncEngine';
import { CompanySettings } from '@/lib/types';
import { ManagementBar } from '@/components/animate-ui/components/community/management-bar';
import { isPublicRoute } from '@/lib/publicRoutes';
import { aplicarAcento } from '@/lib/acento';
import { declararMarca, marcaDeAjustes } from '@/lib/marca';
import FondoMarca from '@/components/layout/FondoMarca';
import ControlPerfiles, { SinAcceso } from '@/components/perfiles/ControlPerfiles';
import { perfilActivo as quienTrabaja, usePerfiles } from '@/lib/perfilesCliente';
import { puedeEntrar } from '@/lib/perfiles';
import { accionDeEventoDeTeclado, atajoDe, EVENTO_BUSCAR, EVENTO_REFRESCAR } from '@/lib/atajos';
import { prepararPendientes } from '@/lib/recurrentes';
import Soporte from '@/components/soporte/Soporte';
import InvitacionAvisos from '@/components/push/InvitacionAvisos';
import { createClient } from '@/lib/supabase/client';
import { empresasQueLlevo, invitacionesPendientes } from '@/lib/gestoria';
import { borrarEquipoYSalir, comprobarSesion, faltaSegundoFactor } from '@/lib/seguridad/sesionCliente';

/**
 * Rutas que exigen sesión pero se dibujan a pantalla completa, sin sidebar,
 * cabecera ni navegación móvil.
 *
 * El TPV es un mostrador de venta, no una página del panel: su .tpv-shell
 * mide 100dvh y trae su propia barra superior con enlace de vuelta. Metido
 * dentro del armazón del dashboard quedaba debajo de una cabecera que ya
 * ocupa alto y con el sidebar comiéndole ancho, así que se desbordaba y se
 * veía encajonado.
 */
const FULLSCREEN_ROUTES = ['/tpv'];


/** Esta sesión es de una gestoría que no viene a facturar: no se le pide el alta. */
const SIN_ALTA_DE_GESTORIA = 'klima-gestoria-sin-alta';

export default function AuthWrapper({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [settingsForOnboarding, setSettingsForOnboarding] = useState<CompanySettings | null>(null);
  const { toasts, removeToast, addToast } = useToast();

  const isPublic = isPublicRoute(pathname);
  // Perfil de trabajo activo en este equipo: si su rol no llega a esta
  // pantalla, se enseña el aviso en su lugar (ver lib/perfiles.ts).
  const { cargado: perfilesCargados, enUso: perfilesEnUso, activo: perfilActivo, ultimoRol } = usePerfiles();
  // Mientras se pregunta quién trabaja (bloqueo por inactividad, cambio de
  // perfil) vale el rol de la última persona: la pantalla queda detrás del
  // selector tal como la dejó, con lo que tuviera a medias.
  const rolDeAqui = perfilesEnUso ? perfilActivo?.rol ?? ultimoRol : null;
  const vedada = !isPublic && rolDeAqui !== null && !puedeEntrar(rolDeAqui, pathname);
  // El vendedor que cae en el panel (adonde lleva el inicio de sesión) va
  // de camino a sus pedidos (ControlPerfiles): mientras, ni el panel ni el
  // aviso de «no es de tu perfil».
  const esVendedor = rolDeAqui === 'vendedor';
  const deCamino = esVendedor && pathname === '/dashboard';
  const contenido = deCamino ? null
    : vedada ? (perfilActivo ? <SinAcceso perfil={perfilActivo} /> : null)
      : children;
  // En el panel, la pantalla no se pinta hasta saber quién trabaja: ni
  // mientras se lee la lista de perfiles ni, al entrar, mientras se elige
  // uno (el selector lo tapa todo, pero detrás no se carga nada). Sin esto,
  // quien entra con un perfil recortado veía el panel un momento. La
  // lectura es inmediata con lo guardado en el equipo y tiene un tope de
  // espera (lib/perfilesCliente.ts), así que nunca se queda en blanco.
  const contenidoPanel = !perfilesCargados || (perfilesEnUso && rolDeAqui === null) ? null : contenido;
  const isFullScreen = FULLSCREEN_ROUTES.some(r => pathname.startsWith(r));

  useEffect(() => {
    // Se lee tras montar, no en el useState inicial: localStorage no
    // existe en el servidor, y leerlo en el inicializador produciría un
    // valor distinto entre servidor y cliente en el primer render —
    // exactamente el bug de hidratación que ya tuvimos con navigator.onLine.
    if (localStorage.getItem('sidebar-collapsed') === 'true') {
      setSidebarCollapsed(true);
    }
  }, []);

  // LA SESIÓN SIGUE VIVA Y CON SU SEGUNDO FACTOR
  // Se comprueba al entrar, al volver la conexión y al volver a la
  // pestaña. Una sesión cerrada desde otro equipo borra la copia local
  // (ver lib/seguridad/sesionCliente.ts); una a la que le falta el código
  // de la verificación en dos pasos va a pedirlo.
  useEffect(() => {
    if (isPublic) return;
    let vivo = true;
    const revisar = async () => {
      if (await faltaSegundoFactor()) {
        if (vivo) window.location.replace(`/auth/dos-pasos?next=${encodeURIComponent(window.location.pathname)}`);
        return;
      }
      if ((await comprobarSesion()) === 'revocada' && vivo) await borrarEquipoYSalir('cerrada');
    };
    void revisar();
    const alVolver = () => { if (document.visibilityState === 'visible') void revisar(); };
    window.addEventListener('online', revisar);
    document.addEventListener('visibilitychange', alVolver);
    // Si Supabase descubre por su cuenta que la sesión ya no vale (al
    // renovarla), avisa con SIGNED_OUT: mismo tratamiento.
    const { data: { subscription } } = createClient().auth.onAuthStateChange((evento: string) => {
      if (evento === 'SIGNED_OUT' && vivo) void borrarEquipoYSalir('cerrada');
    });
    return () => {
      vivo = false;
      window.removeEventListener('online', revisar);
      document.removeEventListener('visibilitychange', alVolver);
      subscription.unsubscribe();
    };
  }, [isPublic]);

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed(prev => {
      const next = !prev;
      localStorage.setItem('sidebar-collapsed', String(next));
      return next;
    });
  };

  useEffect(() => {
    if (!isPublic) {
      // Initialize offline sync engine
      initAutoSync();

      // Initial data load
      seedInitialData();
      getCompanySettings().then(stg => {
        aplicarAcento(stg?.accentTheme);
        // Si la cuenta tiene tema de marca (selector de tres posiciones y
        // fondo con su logotipo) y con qué logotipo.
        declararMarca(marcaDeAjustes(stg));
        setSettingsForOnboarding(stg);
      });

      // Full download to offline DB if online
      if (navigator.onLine) {
        fullDownloadToOffline();
        // Las facturas recurrentes que ya tocan, en borrador y con aviso.
        prepararPendientes().then(creadas => {
          // Las facturas no son cosa del vendedor: se preparan igual, sin avisarle.
          if (!creadas.length || quienTrabaja()?.rol === 'vendedor') return;
          addToast({
            type: 'info',
            title: creadas.length === 1 ? 'Factura recurrente preparada' : `${creadas.length} facturas recurrentes preparadas`,
            message: `${creadas.map(f => f.number).slice(0, 4).join(', ')}${creadas.length > 4 ? '…' : ''} en borrador, para revisar y emitir.`,
            duration: 12000,
          });
        }).catch(() => { /* se reintenta en la próxima entrada */ });
      }

      // El alta de la empresa, salvo a una gestoría que viene a ver las de
      // sus clientes: sin facturar nada, no tiene empresa que dar de alta
      // para empezar, y el asistente le tapaba la invitación que venía a
      // aceptar. Si viene al panel, se la lleva a sus empresas (una vez por
      // sesión: si luego vuelve al panel, es porque quiere).
      isOnboardingCompleted().then(async completed => {
        if (completed) return;
        if (sessionStorage.getItem(SIN_ALTA_DE_GESTORIA) === '1') return;
        const enGestoria = window.location.pathname.startsWith('/gestoria');
        const [invitaciones, empresas] = await Promise.all([
          invitacionesPendientes().catch(() => []),
          empresasQueLlevo().catch(() => []),
        ]);
        if (enGestoria || invitaciones.length > 0 || empresas.length > 0) {
          sessionStorage.setItem(SIN_ALTA_DE_GESTORIA, '1');
          if (window.location.pathname === '/dashboard') router.replace('/gestoria');
          return;
        }
        setShowOnboarding(true);
      }).catch(() => { /* sin perfil todavía: se mira en la próxima entrada */ });
    }

    // Los atajos globales, todos por el mismo sitio. Qué tecla hace qué —y
    // sobre todo cuándo NO debe hacer nada— está en `lib/atajos.ts`, que es
    // de donde la barra de gestión rápida saca también sus rótulos: así no
    // puede volver a anunciarse un atajo que no escucha nadie.
    const handleKeyDown = (e: KeyboardEvent) => {
      const accion = accionDeEventoDeTeclado(e);
      if (!accion) return;
      e.preventDefault();

      if (accion === 'buscar') {
        setCmdOpen(true);
        return;
      }
      if (accion === 'refrescar') {
        // Lo recoge la barra, que es quien enseña el icono girando.
        window.dispatchEvent(new CustomEvent(EVENTO_REFRESCAR));
        return;
      }
      // Una tecla no lleva a una pantalla que el perfil no puede abrir.
      const destino = atajoDe(accion).href;
      const quien = quienTrabaja();
      if (destino && (!quien || puedeEntrar(quien.rol, destino))) router.push(destino);
    };
    const abrirBuscador = () => setCmdOpen(true);

    // Sólo dentro del programa. En el login o en la web pública no hay
    // panel ni facturas donde ir: pulsar «n» ahí llevaba a una ruta
    // privada y rebotaba de vuelta al login.
    if (isPublic) return;

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener(EVENTO_BUSCAR, abrirBuscador);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener(EVENTO_BUSCAR, abrirBuscador);
    };
  }, [isPublic, router, addToast]);

  if (isPublic) {
    return <main>{children}</main>;
  }

  // Los efectos de arriba (sincronización, tema, datos iniciales) ya se han
  // ejecutado: el TPV los necesita igual que el resto de la aplicación. Lo
  // único que cambia es que no se envuelve en el armazón del panel.
  //
  // Tampoco se monta aquí ToastContainer: la página del TPV ya monta el suyo
  // sobre el mismo contexto, y con los dos salían los avisos duplicados.
  if (isFullScreen) {
    return (
      <>
        {contenido}
        <ControlPerfiles />
      </>
    );
  }

  return (
    <div className={`app-layout ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
      {/* Sólo existe en las cuentas con tema de marca, y sólo se ve con él activo. */}
      <FondoMarca />
      <Sidebar
        isOpen={sidebarOpen}
        onClose={() => {
          setSidebarOpen(false);
          menuButtonRef.current?.focus();
        }}
        collapsed={sidebarCollapsed}
        onToggleCollapse={toggleSidebarCollapsed}
      />
      <div className="app-main">
        <NetworkStatusBar />
        <Header onMenuClick={() => setSidebarOpen(true)} onSearchClick={() => setCmdOpen(true)} menuButtonRef={menuButtonRef} />
        <main className="app-content">
          {/* Una capa por pantalla: al cambiar de ruta se monta otra y entra
              con su animación (ver .pantalla en globals.css). */}
          {/* Al pasar de un perfil de vendedor a otro que no lo es (o al
              revés) la pantalla se monta de nuevo: nada de lo que cargó una
              persona queda en la de la otra. */}
          <div key={esVendedor ? `${pathname}|vendedor` : pathname} className="pantalla">
            {contenidoPanel}
          </div>
        </main>
      </div>
      <MobileNav />
      <EfectosPantalla />
      <ToastContainer toasts={toasts} onRemove={removeToast} />
      <CommandPalette isOpen={cmdOpen} onClose={() => setCmdOpen(false)} />
      <ControlPerfiles />
      {/* La barra de atajos lleva al panel y a las facturas: no es del vendedor. */}
      {!esVendedor && <ManagementBar />}
      <Soporte />
      <InvitacionAvisos />
      {showOnboarding && settingsForOnboarding && (
        <OnboardingModal
          settings={settingsForOnboarding}
          onComplete={() => setShowOnboarding(false)}
          onSoyGestoria={() => {
            sessionStorage.setItem(SIN_ALTA_DE_GESTORIA, '1');
            setShowOnboarding(false);
            router.push('/gestoria');
          }}
        />
      )}
    </div>
  );
}
