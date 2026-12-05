'use client';

/**
 * «ESCRÍBENOS POR WHATSAPP» EN LA WEB PÚBLICA
 *
 * Un autónomo con una duda concreta («¿me sirve para mi bar?») no rellena
 * un formulario: escribe. Este botón abre WhatsApp con el mensaje ya
 * empezado y, si se sabe, de dónde vino la visita (para saber luego qué
 * canal trae conversaciones; ver lib/captacion/origen.ts).
 *
 * El número no está en el código (el repositorio es público): se pide a
 * /api/contacto, que lo lee de Administración → Configuración. Sin número
 * no se pinta nada.
 *
 * Sólo en las páginas de venta; no en /login, /portal, /aprobar… Va en
 * vino, como el resto de la portada: la palabra «WhatsApp» ya dice qué es,
 * y el logotipo de otra marca no se dibuja a mano.
 */

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { MessageCircle } from 'lucide-react';
import { useOrigenDeVisita } from './useOrigenDeVisita';

const PAGINAS = new Set(['/', '/precios', '/instalar', '/info', '/para-gestorias']);

export function enlaceWhatsApp(numero: string, origen: string | null): string {
  const texto = 'Hola, vengo de la web de KlimaFacturas y me gustaría que me contarais cómo funciona.' +
    (origen ? ` [${origen}]` : '');
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}

export default function BotonWhatsApp() {
  const pathname = usePathname();
  const origen = useOrigenDeVisita();
  const [numero, setNumero] = useState<string | null>(null);
  const toca = PAGINAS.has(pathname);

  useEffect(() => {
    if (!toca) return;
    let vivo = true;
    fetch('/api/contacto')
      .then(r => (r.ok ? r.json() : null))
      .then((d: { whatsapp?: string | null } | null) => {
        if (vivo && d?.whatsapp && /^[1-9]\d{7,14}$/.test(d.whatsapp)) setNumero(d.whatsapp);
      })
      .catch(() => {});
    return () => { vivo = false; };
  }, [toca]);

  if (!toca || !numero) return null;

  return (
    <a
      className="wa-boton"
      href={enlaceWhatsApp(numero, origen)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Escríbenos por WhatsApp (se abre en una pestaña nueva)"
    >
      <MessageCircle size={20} strokeWidth={2.2} aria-hidden="true" />
      <span className="wa-boton-texto">WhatsApp</span>
      <span className="wa-boton-punto" aria-hidden="true" />
    </a>
  );
}
