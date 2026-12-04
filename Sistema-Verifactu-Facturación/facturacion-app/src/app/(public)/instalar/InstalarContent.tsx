'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import QRCode from 'qrcode';
import {
  Smartphone, Tablet, Monitor, Printer, WifiOff, Download,
} from 'lucide-react';

import SiteNav from '@/components/public/SiteNav';
import SiteFooter from '@/components/public/SiteFooter';
import EstudioMotion from '@/components/public/estudio/EstudioMotion';
import Partido from '@/components/public/estudio/Partido';
import { APP_ANDROID } from '@/lib/descargas';

import AppAndroid from './AppAndroid';

/* ------------------------------------------------------------------ *
 * /instalar
 *
 * El billete troquelado ya era la mejor idea de la marca, así que no se
 * toca: se asciende a protagonista. Lo que se añade es lo que le
 * faltaba para ser útil de verdad en un mostrador —el cartel se puede
 * imprimir y pegar al lado de la caja (hoja de estilos de impresión, no
 * una imagen)— y el motivo, contado sin rodeos, de por qué esto no está
 * en Google Play ni en la App Store.
 *
 * El movimiento es el de la home (EstudioMotion): el billete sale de la
 * boca de una impresora de tiques, línea a línea, al cargar; el móvil de
 * la app pasa de «sin conexión» a «todo sincronizado» según se baja; los
 * titulares suben palabra a palabra. Sin JavaScript o con menos
 * movimiento, todo está en su sitio y quieto.
 * ------------------------------------------------------------------ */

function resolveAppUrl(): string {
  const fromEnv = process.env.NEXT_PUBLIC_APP_URL;
  if (fromEnv) return fromEnv.replace(/\/+$/, '');
  if (typeof window !== 'undefined') return window.location.origin;
  return '';
}

type Platform = 'android' | 'ios' | 'windows';

/** Retraso de la llegada al cargar ([data-llega], estudio.css). */
const llega = (ms: number) => ({ '--llega': `${ms}ms` }) as React.CSSProperties;

/** Detecta la plataforma real del visitante para abrir directamente en su pestaña. */
function detectPlatform(): Platform {
  if (typeof navigator === 'undefined') return 'android';
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return 'windows';
}

const PLATFORMS: { id: Platform; label: string; icon: typeof Smartphone }[] = [
  { id: 'android', label: 'Android', icon: Smartphone },
  { id: 'ios', label: 'iPhone / iPad', icon: Tablet },
  { id: 'windows', label: 'Windows', icon: Monitor },
];

export default function InstalarContent() {
  const [appUrl, setAppUrl] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [qrPrintUrl, setQrPrintUrl] = useState('');
  const [platform, setPlatform] = useState<Platform>('android');
  const isPlaceholder = !appUrl || /localhost|127\.0\.0\.1/.test(appUrl);

  useEffect(() => {
    // Se lee tras montar, no en el useState inicial: navigator no existe
    // en el servidor, y leerlo en el inicializador produciría un valor
    // distinto entre servidor y cliente en el primer render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPlatform(detectPlatform());
  }, []);

  useEffect(() => {
    let cancelled = false;
    const url = resolveAppUrl();
    if (!url) return;

    // Dos versiones del mismo código: la de pantalla en tinta de la
    // marca sobre papel transparente, y la de imprimir en negro puro
    // sobre blanco — una impresora térmica o una láser barata pierden
    // módulos si el negro no es negro.
    Promise.all([
      QRCode.toDataURL(url, {
        width: 320, margin: 0, errorCorrectionLevel: 'M',
        color: { dark: '#3a1420', light: '#00000000' },
      }),
      QRCode.toDataURL(url, {
        width: 640, margin: 1, errorCorrectionLevel: 'Q',
        color: { dark: '#000000', light: '#ffffff' },
      }),
    ])
      .then(([pantalla, impresion]) => {
        if (cancelled) return;
        setAppUrl(url);
        setQrDataUrl(pantalla);
        setQrPrintUrl(impresion);
      })
      .catch(() => {
        if (!cancelled) setAppUrl(url);
      });

    return () => { cancelled = true; };
  }, []);

  const urlLimpia = useMemo(() => (appUrl || 'klima.app').replace(/^https?:\/\//, ''), [appUrl]);

  return (
    <div className="site-page instalar-page">
      <SiteNav />
      <EstudioMotion />

      {/* ───────────────────────── Héroe ───────────────────────── */}
      <header className="instalar-hero">
        <div className="instalar-hero-copy">
          <Partido as="h1" entrada="carga" className="instalar-title" texto={'Tu acceso a KlimaFacturas, listo\npara *imprimir*'} />
          <p className="instalar-lead" data-llega="" style={llega(420)}>
            App para Android en un toque, y en iPhone y Windows desde el navegador.
            Guarda los datos en el dispositivo, se abre y te deja preparar el trabajo
            aunque te quedes sin conexión, y lo sincroniza todo en cuanto vuelve.
          </p>

          <div className="instalar-hero-actions" data-llega="" style={llega(580)}>
            <a href="#android" className="btn-primary btn-lg" data-iman="">
              <Download size={17} /> App para Android
            </a>
            <button type="button" className="btn-ghost btn-lg" onClick={() => window.print()} data-iman="">
              <Printer size={17} /> Imprimir el cartel del QR
            </button>
          </div>
        </div>

        {/* El billete de acceso — no es una tarjeta más: es el mismo objeto
            que imprime el TPV, con su troquel y su línea de picado,
            prestado para la instalación en vez de para una venta. */}
        <div className="instalar-ticket-wrap" data-paralaje="-36">
          {/* La boca de la impresora: el billete sale de aquí al cargar,
              a saltos de línea, como un tique de verdad (CSS). */}
          <div className="instalar-impresora" aria-hidden="true"><span /></div>
          <div className="instalar-ticket-salida">
          <div className="instalar-ticket" data-foco="">
            <div className="instalar-ticket-main">
              <div className="instalar-ticket-qr-frame">
                {qrDataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={qrDataUrl}
                    alt={`Código QR que abre ${appUrl}`}
                    className="instalar-ticket-qr"
                    width={200}
                    height={200}
                  />
                ) : (
                  <div className="instalar-ticket-qr instalar-ticket-qr--empty" aria-hidden="true" />
                )}
              </div>
              <div className="instalar-ticket-copy">
                <span className="instalar-ticket-kicker">Escanea con el móvil</span>
                <span className="instalar-ticket-url">{urlLimpia}</span>
                {isPlaceholder && (
                  <span className="instalar-ticket-hint">
                    Apunta a esta misma dirección. Cuando publiques el dominio definitivo,
                    vuelve y escanea de nuevo.
                  </span>
                )}
              </div>
            </div>

            <div className="instalar-ticket-perforation" aria-hidden="true">
              <span />
            </div>

            <div className="instalar-ticket-stub">
              <span className="instalar-ticket-stub-text">ACCESO · SIN TIENDA</span>
            </div>
          </div>
          </div>
        </div>
      </header>

      <AppAndroid />

      {/* ─────────────── Pasos por plataforma ─────────────── */}
      <section id="pasos" className="instalar-platforms" aria-labelledby="pasos-title">
        <Partido id="pasos-title" className="instalar-h2 instalar-pasos-title" texto="Tres toques y ya *está*" />
        <div
          className="instalar-switcher"
          role="tablist"
          aria-label="Elige tu dispositivo"
          data-sube=""
          style={{ '--sel': Math.max(0, PLATFORMS.findIndex((p) => p.id === platform)) } as React.CSSProperties}
        >
          {/* La pastilla del activo se desliza de una pestaña a otra. */}
          <span className="instalar-switcher-pastilla" aria-hidden="true" />
          {PLATFORMS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={platform === p.id}
              className={`instalar-switcher-tab ${platform === p.id ? 'is-active' : ''}`}
              onClick={() => setPlatform(p.id)}
            >
              <p.icon size={15} />
              <span>{p.label}</span>
            </button>
          ))}
        </div>

        <div className="instalar-panel" role="tabpanel" data-sube="">
          {platform === 'android' && (
            <ol key="android" className="instalar-panel-steps">
              <li>
                <a href={APP_ANDROID.ruta} download><b>Descarga la app</b></a> ({APP_ANDROID.tamanoMb.toLocaleString('es-ES')} MB).
              </li>
              <li>Ábrela y, si Android lo pregunta, <b>permite instalar apps de Chrome</b>.</li>
              <li>Entra con tu cuenta <b>una vez con conexión</b>: después funciona también sin ella.</li>
            </ol>
          )}
          {platform === 'ios' && (
            <ol key="ios" className="instalar-panel-steps">
              <li>Abre esta página en <b>Safari</b> — no funciona desde Chrome en iOS.</li>
              <li>Toca <b>Compartir</b> ⎋ en la barra inferior.</li>
              <li>Elige <b>«Añadir a pantalla de inicio»</b>.</li>
            </ol>
          )}
          {/* AQUÍ HABÍA DOS INSTALADORES .EXE DE 92 MB, Y DABAN 404.
              Los ficheros nunca estuvieron en el repositorio, así que el
              despliegue no los servía: el botón más visible de esta
              pestaña bajaba una página de error. Y además se contradecía
              con el argumento de la página —«no hace falta instalar
              nada, es web»— justo debajo del titular que lo dice.
              En Windows se instala como en el móvil: desde el navegador. */}
          {platform === 'windows' && (
            <ol key="windows" className="instalar-panel-steps">
              <li>Abre esta página en <b>Edge</b> o <b>Chrome</b>.</li>
              <li>Pulsa el icono de <b>instalar</b> que aparece a la derecha de la barra de direcciones.</li>
              <li>
                Confirma <b>«Instalar»</b>: KlimaFacturas se queda con su icono en el escritorio y se abre
                en su propia ventana, sin pestañas ni barra de direcciones.
              </li>
            </ol>
          )}
        </div>
      </section>

      {/* ─────────────── Por qué no hay tienda ─────────────── */}
      <section className="instalar-porque">
        <Partido className="instalar-h2" texto="¿Por qué se descarga *aquí* y no en Google Play?" />
        <div className="instalar-porque-grid" data-reglas="">
          <div>
            <h3>Porque no hace falta esperar a nadie</h3>
            <p>
              La app de Android se descarga directamente de esta página, firmada por
              KlimaFacturas. En iPhone y en el ordenador se instala desde el navegador con su
              icono, su pantalla completa y su base de datos local.
            </p>
          </div>
          <div>
            <h3>Porque las actualizaciones son inmediatas</h3>
            <p>
              Cuando cambia la normativa no hay que esperar a que nadie revise una versión.
              Publicamos y, la próxima vez que abras la caja, ya estás al día.
            </p>
          </div>
          <div>
            <h3>Porque el enlace es uno solo</h3>
            <p>
              El mismo QR sirve para el móvil del repartidor, la tablet del mostrador y el
              portátil de la oficina. No hay tres descargas distintas que mantener.
            </p>
          </div>
        </div>
      </section>

      {/* ─────────────── Offline ─────────────── */}
      <section className="instalar-offline">
        <div className="instalar-offline-media" data-cortina="suave">
          {/* La foto es cuadrada (1024×1024). Estaba declarada 1200×800:
              el navegador reservaba un hueco 3:2, llegaba la imagen y
              empujaba todo lo de abajo. Y las dos «variantes» eran el
              MISMO archivo, un JPEG de 735 KB con la extensión cambiada a
              .webp, servido tal cual al móvil en la página que existe
              justo para instalarla en el móvil. Ahora son WebP de verdad:
              48 KB en teléfono, 90 KB en pantalla grande. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/img/movil-1024.webp"
            srcSet="/img/movil-640.webp 640w, /img/movil-1024.webp 1024w"
            sizes="(max-width: 900px) 100vw, 46vw"
            alt="Unas manos sostienen un móvil sobre un mostrador rojo gastado, junto a un rollo de papel térmico y un ticket recién arrancado."
            width={1024}
            height={1024}
            loading="lazy"
            decoding="async"
          />
        </div>
        <div className="instalar-offline-copy">
          <span className="instalar-offline-icon" data-sube=""><WifiOff size={18} /></span>
          <Partido className="instalar-h2" texto="Instalada, se abre sin *línea*" />
          <p data-sube="">
            Una vez instalada, la aplicación no depende de la cobertura para abrir: consultas
            tus datos, preparas facturas (como borrador), presupuestos, pedidos y albaranes y, en
            el TPV, aparcas ventas. Lo que preparas se guarda en el dispositivo y, cuando vuelve
            la conexión, sube solo, en orden y sin duplicarse. Emitir una factura o cobrar un ticket
            sí necesita conexión: el sellado Veri*Factu lo genera el servidor en ese momento.
          </p>
          <Link href="/precios" className="home-inline-link" data-sube="">
            Ver planes y precios
          </Link>
        </div>
      </section>

      <SiteFooter />

      {/* ─────────────── Hoja imprimible ───────────────
          Invisible en pantalla; al imprimir es lo único que sale, en A4
          y con el QR en negro puro para que un lector barato lo lea. */}
      <div className="instalar-print-sheet" aria-hidden="true">
        {qrPrintUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={qrPrintUrl} alt="" className="instalar-print-qr" width={320} height={320} />
        )}
        <p className="instalar-print-title">KlimaFacturas</p>
        <p className="instalar-print-claim">Escanea para abrir la caja</p>
        <p className="instalar-print-url">{urlLimpia}</p>
        <p className="instalar-print-steps">
          Android: descarga la app en esta página · iPhone: Safari → Compartir → «Añadir a pantalla de inicio»
        </p>
      </div>
    </div>
  );
}
