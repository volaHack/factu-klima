-- ============================================================
-- 081 · LO QUE LE FALTABA AL ACCESO DE LA GESTORÍA (045)
--
-- 1. LOS COBROS. La gestoría lee facturas, gastos y ajustes, pero no
--    los cobros: el paquete del trimestre le salía sin cobros y la
--    contabilidad no veía los cobros parciales. Se añade la misma
--    política de SOLO LECTURA sobre `cobros_pagos`.
--
-- 2. QUIÉN TE INVITA. Antes de aceptar, la gestoría no puede leer los
--    ajustes de la empresa (aún no la lleva), así que la invitación
--    salía como «Una empresa te ha invitado», sin nombre. Nadie acepta
--    a ciegas. `invitaciones_para_mi()` devuelve, sólo de las
--    invitaciones dirigidas a tu correo y pendientes, el nombre y el NIF
--    de la empresa que invita: lo justo para saber qué se acepta.
--
-- 3. DECIR QUE NO. La gestoría podía aceptar, pero no rechazar una
--    invitación ni dejar de llevar una empresa. `renunciar_acceso_gestoria`
--    lo hace, sólo sobre lo suyo y dejando la fecha escrita.
--
-- 4. CORREO CONFIRMADO. El acceso va por correo: aceptar exige que la
--    cuenta haya confirmado el suyo. Sin esto, si un día se desactivara
--    la confirmación del alta, cualquiera podría darse de alta con el
--    correo de una gestoría y aceptar en su lugar.
--
-- Nada de esto toca filas ni quita permisos. Se puede aplicar en
-- caliente y más de una vez. Mientras no se aplique, la aplicación
-- sigue funcionando como antes (sin nombre en la invitación, sin
-- rechazar y sin cobros en el paquete de la gestoría).
-- ============================================================

-- 1 · Los cobros y pagos, en solo lectura -------------------------------

DROP POLICY IF EXISTS gestoria_lee_cobros ON public.cobros_pagos;
CREATE POLICY gestoria_lee_cobros ON public.cobros_pagos
  FOR SELECT TO authenticated USING (public.es_gestoria_de(user_id));

-- 2 · Las invitaciones pendientes, con el nombre de quien invita --------

CREATE OR REPLACE FUNCTION public.invitaciones_para_mi()
RETURNS TABLE (
  id UUID,
  creado_en TIMESTAMPTZ,
  gestoria_email TEXT,
  empresa_nombre TEXT,
  empresa_nif TEXT
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT a.id,
         a.creado_en,
         a.gestoria_email,
         COALESCE(NULLIF(btrim(cs.trade_name), ''), NULLIF(btrim(cs.business_name), '')),
         NULLIF(btrim(cs.nif), '')
    FROM public.accesos_gestoria a
    LEFT JOIN LATERAL (
      -- Puede haber más de una fila de ajustes por cuenta: vale la última.
      SELECT s.trade_name, s.business_name, s.nif
        FROM public.company_settings s
       WHERE s.user_id = a.propietario_user_id
       ORDER BY s.updated_at DESC NULLS LAST
       LIMIT 1
    ) cs ON true
   WHERE a.estado = 'invitado'
     AND lower(a.gestoria_email) = public.mi_email()
     AND a.propietario_user_id <> auth.uid()
   ORDER BY a.creado_en DESC;
$$;
REVOKE EXECUTE ON FUNCTION public.invitaciones_para_mi() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.invitaciones_para_mi() TO authenticated;

-- 3 · Rechazar una invitación o dejar de llevar una empresa -------------

CREATE OR REPLACE FUNCTION public.renunciar_acceso_gestoria(p_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.accesos_gestoria
     SET estado = 'revocado',
         revocado_en = now()
   WHERE id = p_id
     AND estado IN ('invitado', 'activo')
     AND (
       (estado = 'invitado' AND lower(gestoria_email) = public.mi_email())
       OR (estado = 'activo' AND gestoria_user_id = auth.uid())
     );

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACCESO: ese acceso no existe, no es tuyo o ya estaba retirado.';
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.renunciar_acceso_gestoria(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.renunciar_acceso_gestoria(UUID) TO authenticated;

-- 4 · Aceptar, sólo con el correo confirmado -----------------------------

CREATE OR REPLACE FUNCTION public.aceptar_acceso_gestoria(p_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM auth.users
     WHERE id = auth.uid() AND email_confirmed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'ACCESO: confirma primero tu correo (te llegó un enlace al darte de alta) y vuelve a aceptar.';
  END IF;

  UPDATE public.accesos_gestoria
     SET gestoria_user_id = auth.uid(),
         estado = 'activo',
         aceptado_en = now()
   WHERE id = p_id
     AND lower(gestoria_email) = public.mi_email()
     AND estado = 'invitado'
     AND propietario_user_id <> auth.uid();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ACCESO: esa invitación no existe, no es para ti o ya estaba aceptada.';
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.aceptar_acceso_gestoria(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.aceptar_acceso_gestoria(UUID) TO authenticated;
