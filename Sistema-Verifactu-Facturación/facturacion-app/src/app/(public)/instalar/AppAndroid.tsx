'use client';

/**
 * LA APP DE ANDROID
 *
 * Lo primero que viene a buscar quien llega a /instalar desde el móvil:
 * el botón de descarga, qué hacer cuando Android pregunta por «orígenes
 * desconocidos» (que es donde la gente se queda) y la promesa que la
 * distingue, contada con un móvil que la enseña: sin cobertura se abre,
 * se consulta y se prepara, y todo se sincroniza solo en cuanto vuelve.
 * Lo que NO se puede sin conexión es emitir una factura ni cobrar un ticket
 * (la huella la genera el servidor al emitir; ver storage.ts): no se promete.
 *
 * El móvil cuenta la promesa solo. Sin JavaScript, en bucle (CSS). Con el
 * movimiento de estudio (EstudioMotion, [data-sincro]) la fase la marca el
 * scroll: al llegar está sin conexión y el botón de emitir apagado; a
 * mitad del texto sube los borradores uno a uno; al terminarlo, todo al
 * día. En escritorio el móvil se queda quieto mientras el texto pasa, y
 * gira un poco en 3D ([data-giro]).
 */

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check, CloudUpload, Database, Download, QrCode, RefreshCw, ShieldCheck, WifiOff,
} from 'lucide-react';

import { APP_ANDROID } from '@/lib/descargas';
import Partido from '@/components/public/estudio/Partido';

const VENTAJAS = [
  { icono: Database, titulo: 'Tus datos en el teléfono', texto: 'Clientes, artículos y facturas se guardan en el propio móvil. Sin cobertura puedes consultarlos, preparar facturas como borrador y aparcar ventas en el TPV.' },
  { icono: CloudUpload, titulo: 'Se sincroniza sola', texto: 'En cuanto vuelve la red, lo preparado sin conexión sube a tu cuenta, en orden y sin duplicados. Hasta entonces solo está en este teléfono.' },
  { icono: QrCode, titulo: 'Emitir y cobrar, con conexión', texto: 'La huella y el registro Veri*Factu los genera el servidor al emitir. Sin red, la factura espera como borrador y la venta, aparcada; se emiten al volver.' },
  { icono: RefreshCw, titulo: 'Siempre al día', texto: 'La app se actualiza sola cada vez que la abres con conexión. No hay que reinstalar nada.' },
];

export default function AppAndroid() {
  const [qr, setQr] = useState('');

  useEffect(() => {
    // El QR lleva al APK: desde el ordenador, se escanea con el móvil y
    // la descarga empieza en el teléfono, que es donde hace falta.
    QRCode.toDataURL(`${window.location.origin}${APP_ANDROID.ruta}`, {
      width: 240, margin: 0, errorCorrectionLevel: 'M',
      color: { dark: '#3a1420', light: '#00000000' },
    }).then(setQr).catch(() => {});
  }, []);

  return (
    <section id="android" className="apk" aria-labelledby="apk-titulo">
      <div className="apk-inner">
        {/* ── El móvil ── */}
        <div className="apk-escena" aria-hidden="true" data-sincro="">
          <div className="apk-halo" />
          <div className="apk-eje" data-giro="">
          <div className="apk-movil">
            <div className="apk-camara" />
            <div className="apk-pantalla">
              <div className="apk-barra">
                <span>9:41</span>
                <span className="apk-barra-red"><WifiOff size={11} /></span>
              </div>
              <div className="apk-app-cabeza">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/icon-192.png" alt="" width={28} height={28} />
                <div>
                  <strong>Facturas</strong>
                  <span>Hoy · 3 borradores</span>
                </div>
              </div>
              <div className="apk-estado">
                <span className="apk-estado-off"><WifiOff size={12} /> Sin conexión · 3 borradores guardados</span>
                <span className="apk-estado-sube"><RefreshCw size={12} /> Subiendo 3 borradores…</span>
                <span className="apk-estado-ok"><Check size={12} /> Todo sincronizado</span>
              </div>
              {[['Borrador · 10:05', 'Taller Haría', '230,00'], ['Borrador · 09:40', 'Bar Pepe', '86,15'], ['Borrador · 09:12', 'Frutería Lola', '12,40']].map(([n, c, t], i) => (
                <div key={n} className="apk-venta" style={{ animationDelay: `${i * 120}ms` }}>
                  <div><strong>{c}</strong><span>{n}</span></div>
                  <b>{t} €</b>
                  <i className="apk-venta-marca" />
                </div>
              ))}
              <div className="apk-cobrar">Emitir</div>
            </div>
          </div>
          </div>
          <div className="apk-chip apk-chip--a"><Database size={13} /> Guardado en el móvil</div>
          <div className="apk-chip apk-chip--b"><CloudUpload size={13} /> Supabase al día</div>
        </div>

        {/* ── El texto y la descarga ── */}
        <div className="apk-copy">
          <Partido id="apk-titulo" className="apk-titulo" texto="Trabaja con o sin *cobertura*" />
          <p className="apk-lead" data-sube="">
            La app de KlimaFacturas para móviles y tablets Android. Guarda tus datos en el teléfono,
            sigue abriendo y dejándote preparar el trabajo si se va la línea, y lo sube a tu cuenta
            en cuanto vuelve. Emitir y cobrar tickets necesita conexión.
          </p>

          <div className="apk-descarga" data-sube="">
            <a className="btn-primary btn-lg apk-boton" href={APP_ANDROID.ruta} download data-iman="">
              <Download size={18} /> Descargar para Android
              <small>{APP_ANDROID.tamanoMb.toLocaleString('es-ES')} MB</small>
            </a>
            {qr && (
              <div className="apk-qr">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qr} alt="Código QR para descargar la app en el móvil" width={96} height={96} />
                <span>¿Estás en el ordenador? Escanéalo con el móvil.</span>
              </div>
            )}
          </div>

          <ol className="apk-pasos" data-sube="hijos">
            <li><b>Descárgala</b> desde el móvil, con el botón de arriba.</li>
            <li>
              <b>Ábrela.</b> Android preguntará si permites instalar apps de Chrome:
              toca <em>Ajustes</em> → activa <em>Permitir</em> → vuelve e instala.
            </li>
            <li><b>Entra con tu cuenta</b> una vez con conexión. A partir de ahí se abre también sin ella, para consultar y preparar.</li>
          </ol>

          <ul className="apk-ventajas" data-sube="hijos">
            {VENTAJAS.map(v => (
              <li key={v.titulo}>
                <span className="apk-ventaja-icono"><v.icono size={16} /></span>
                <div><strong>{v.titulo}</strong><p>{v.texto}</p></div>
              </li>
            ))}
          </ul>

          <p className="apk-letra">
            <ShieldCheck size={13} /> Android {APP_ANDROID.androidMinimo} o superior, con Chrome (viene de serie).
            Archivo oficial de KlimaFacturas · SHA-256 <code title={APP_ANDROID.sha256}>{APP_ANDROID.sha256.slice(0, 16)}…</code>
          </p>
        </div>
      </div>
    </section>
  );
}
