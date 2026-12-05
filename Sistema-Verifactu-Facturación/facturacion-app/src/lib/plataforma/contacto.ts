import 'server-only';

import { supabaseServicio } from '@/lib/supabase/servicio';

/**
 * El WhatsApp de ventas del botón de la web pública (`34600000000`), o
 * `null` si no está puesto. Se guarda en `plataforma_config` (migración
 * 088) y se cambia en Administración → Configuración: el repositorio es
 * público y el número no va en el código.
 */
export async function whatsappDeVentas(): Promise<string | null> {
  try {
    const { data } = await supabaseServicio().from('plataforma_config')
      .select('contacto_whatsapp').eq('id', true).maybeSingle();
    const n = (data as { contacto_whatsapp?: unknown } | null)?.contacto_whatsapp;
    return typeof n === 'string' && /^[1-9]\d{7,14}$/.test(n) ? n : null;
  } catch {
    return null; // sin clave de servicio o sin la migración: no hay botón
  }
}
