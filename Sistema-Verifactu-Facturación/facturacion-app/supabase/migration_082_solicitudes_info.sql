-- ============================================================
-- 082 · SOLICITUDES DE INFORMACIÓN (formulario de /info)
--
-- Quien escanea la tarjeta o entra en klimafacturas.com/info deja su
-- correo y pide la información. Le llega al momento, y como mucho dos
-- correos más de seguimiento. Aquí queda:
--
--   · lo que pidió y el texto EXACTO del consentimiento que marcó, con
--     su fecha (creado_en): el RGPD obliga a poder demostrarlo;
--   · en qué paso va la secuencia (0 = la información, 1 y 2 = los dos
--     seguimientos) y cuándo salió el último correo;
--   · la baja, con su token, y si ya creó una cuenta: en cualquiera de
--     los dos casos no se le vuelve a escribir.
--
-- Sin políticas de RLS a propósito: sólo la toca el servidor con la
-- clave de servicio. Desde el navegador nadie puede leerla ni escribirla.
--
-- La cuenta se comprueba con correo_tiene_cuenta(), que mira auth.users
-- y sólo devuelve sí o no. Sólo la puede llamar la clave de servicio.
--
-- Se puede aplicar más de una vez. Mientras no se aplique, /info
-- responde con un error controlado y no manda ningún correo.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.solicitudes_info (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creado_en        timestamptz NOT NULL DEFAULT now(),
  nombre           text NOT NULL CHECK (char_length(nombre) BETWEEN 1 AND 80),
  negocio          text NOT NULL CHECK (char_length(negocio) BETWEEN 1 AND 120),
  correo           text NOT NULL CHECK (char_length(correo) BETWEEN 3 AND 254 AND correo = lower(correo)),
  telefono         text CHECK (telefono IS NULL OR char_length(telefono) <= 30),
  tipo             text NOT NULL CHECK (tipo IN ('sociedad', 'autonomo', 'nose')),
  factura_con      text NOT NULL CHECK (factura_con IN ('excel', 'programa', 'mano', 'otro')),
  origen           text CHECK (origen IS NULL OR char_length(origen) <= 60),
  consentimiento   text NOT NULL,
  ip_hash          text,
  paso             smallint NOT NULL DEFAULT 0 CHECK (paso BETWEEN 0 AND 2),
  ultimo_envio_en  timestamptz,
  token_baja       uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  baja_en          timestamptz,
  cuenta_en        timestamptz
);

COMMENT ON TABLE public.solicitudes_info IS
  'Solicitudes del formulario /info: consentimiento, secuencia de correos (paso 0–2) y baja. Sólo servidor.';

-- Para no repetir el envío a quien ya lo pidió hace poco.
CREATE INDEX IF NOT EXISTS solicitudes_info_correo_idx
  ON public.solicitudes_info (correo, creado_en DESC);

-- Lo que recorre la tarea diaria: quien sigue en la secuencia.
CREATE INDEX IF NOT EXISTS solicitudes_info_pendientes_idx
  ON public.solicitudes_info (ultimo_envio_en)
  WHERE baja_en IS NULL AND cuenta_en IS NULL AND paso < 2;

ALTER TABLE public.solicitudes_info ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.solicitudes_info FROM anon, authenticated;
-- Explícito: no depende de los permisos por defecto del esquema.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.solicitudes_info TO service_role;

CREATE OR REPLACE FUNCTION public.correo_tiene_cuenta(p_correo text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM auth.users WHERE lower(email) = lower(p_correo));
$$;

REVOKE ALL ON FUNCTION public.correo_tiene_cuenta(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.correo_tiene_cuenta(text) TO service_role;
