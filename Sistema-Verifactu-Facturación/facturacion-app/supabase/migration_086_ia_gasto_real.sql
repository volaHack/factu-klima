-- ============================================================
-- 086 · GASTO DE IA EN DINERO DE VERDAD (lo que cobra OpenRouter)
--
-- La 084 contaba «créditos»: tokens ponderados, iguales para cualquier
-- modelo. Eso deja de valer en cuanto se cambia de modelo: el mismo tope
-- de créditos cuesta 0,15 $ con uno y 5 $ con otro, y con el mismo modelo
-- OpenRouter puede mandar la petición a un proveedor tres veces más caro
-- (los niveles «flex», normal y «priority» de un mismo modelo).
--
-- Ahora se cuenta lo que se paga: cada respuesta de OpenRouter dice su
-- coste exacto (`usage.cost`, en dólares). Aquí se guarda en MILLONÉSIMAS
-- DE DÓLAR (micro-$, enteros: 1 $ = 1.000.000), por usuario y día, por
-- función y por modelo. Los topes de cada plan (en dólares) viven en el
-- código (src/lib/ia/presupuesto.ts), como en la 084.
--
-- Mismo método que la 084: RESERVAR ANTES (el peor caso que se puede
-- cobrar, con el precio máximo que se le permite a OpenRouter), LIQUIDAR
-- DESPUÉS con el coste real. Todo atómico, con la fila bloqueada.
--
-- Novedades frente a la 084:
--   · un tope GLOBAL POR MES además del diario (el cortafuegos del mes);
--   · el gasto por MODELO (qué modelo se ha usado de verdad: si salta el
--     de reserva, se apunta al de reserva);
--   · un resumen para la administración (gasto de todos, por día y por
--     modelo, y quién gasta más).
--
-- Tablas nuevas a propósito (no se reutilizan las de la 084): sus números
-- están en otra unidad y mezclarlos falsearía el mes en curso.
--
-- Sólo el servidor (service_role) puede leer, escribir y llamar. Idempotente.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.ia_gasto (
  user_id     UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  dia         DATE        NOT NULL,
  micro       BIGINT      NOT NULL DEFAULT 0 CHECK (micro >= 0),
  peticiones  INTEGER     NOT NULL DEFAULT 0 CHECK (peticiones >= 0),
  -- { "ayuda": { "p": 3, "m": 4100 } }: peticiones y micro-$ por función.
  por_funcion JSONB       NOT NULL DEFAULT '{}'::jsonb,
  -- { "google/gemini-3.5-flash-lite": { "p": 3, "m": 4100 } }: lo liquidado por modelo.
  por_modelo  JSONB       NOT NULL DEFAULT '{}'::jsonb,
  actualizado TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, dia)
);

CREATE TABLE IF NOT EXISTS public.ia_gasto_global (
  dia        DATE    PRIMARY KEY,
  micro      BIGINT  NOT NULL DEFAULT 0 CHECK (micro >= 0),
  peticiones INTEGER NOT NULL DEFAULT 0 CHECK (peticiones >= 0),
  por_modelo JSONB   NOT NULL DEFAULT '{}'::jsonb
);

ALTER TABLE public.ia_gasto        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ia_gasto_global ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ia_gasto        FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.ia_gasto_global FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ia_gasto        TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ia_gasto_global TO service_role;

-- ------------------------------------------------------------
-- RESERVAR: ¿cabe el peor caso? Si cabe, se aparta.
-- Orden de comprobación: cortafuegos del día, del mes, y luego lo del usuario.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_ia_gasto_reservar(
  p_user              UUID,
  p_funcion           TEXT,
  p_micro             BIGINT,
  p_tope_dia          BIGINT,
  p_tope_mes          BIGINT,
  p_tope_global_dia   BIGINT,
  p_tope_global_mes   BIGINT,
  p_tope_funcion_dia  INTEGER
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_hoy        DATE := (now() AT TIME ZONE 'Europe/Madrid')::date;
  v_mes_ini    DATE := date_trunc('month', (now() AT TIME ZONE 'Europe/Madrid'))::date;
  v_dia_usado  BIGINT;
  v_mes_usado  BIGINT;
  v_glob_dia   BIGINT;
  v_glob_mes   BIGINT;
  v_fun        JSONB;
  v_fun_pet    INTEGER;
  v_reinicio_d TIMESTAMPTZ := ((v_hoy + 1)::timestamp AT TIME ZONE 'Europe/Madrid');
  v_reinicio_m TIMESTAMPTZ := ((v_mes_ini + interval '1 month')::timestamp AT TIME ZONE 'Europe/Madrid');
  v_estado     JSONB;
BEGIN
  IF p_micro IS NULL OR p_micro < 0 THEN
    RAISE EXCEPTION 'importe no válido';
  END IF;

  INSERT INTO public.ia_gasto (user_id, dia) VALUES (p_user, v_hoy) ON CONFLICT (user_id, dia) DO NOTHING;
  SELECT micro, COALESCE(por_funcion -> p_funcion, '{}'::jsonb)
    INTO v_dia_usado, v_fun
    FROM public.ia_gasto WHERE user_id = p_user AND dia = v_hoy FOR UPDATE;
  v_fun_pet := COALESCE((v_fun ->> 'p')::int, 0);

  SELECT COALESCE(sum(micro), 0) INTO v_mes_usado
    FROM public.ia_gasto WHERE user_id = p_user AND dia >= v_mes_ini AND dia <= v_hoy;

  INSERT INTO public.ia_gasto_global (dia) VALUES (v_hoy) ON CONFLICT (dia) DO NOTHING;
  SELECT micro INTO v_glob_dia FROM public.ia_gasto_global WHERE dia = v_hoy FOR UPDATE;
  SELECT COALESCE(sum(micro), 0) INTO v_glob_mes
    FROM public.ia_gasto_global WHERE dia >= v_mes_ini AND dia <= v_hoy;

  v_estado := jsonb_build_object(
    'dia', v_hoy, 'usado_dia', v_dia_usado, 'usado_mes', v_mes_usado,
    'peticiones_funcion', v_fun_pet, 'reinicio_dia', v_reinicio_d, 'reinicio_mes', v_reinicio_m
  );

  IF v_glob_dia + p_micro > p_tope_global_dia OR v_glob_mes + p_micro > p_tope_global_mes THEN
    RETURN v_estado || jsonb_build_object('ok', false, 'motivo', 'global');
  END IF;
  IF v_dia_usado + p_micro > p_tope_dia THEN
    RETURN v_estado || jsonb_build_object('ok', false, 'motivo', 'dia');
  END IF;
  IF v_mes_usado + p_micro > p_tope_mes THEN
    RETURN v_estado || jsonb_build_object('ok', false, 'motivo', 'mes');
  END IF;
  IF p_tope_funcion_dia IS NOT NULL AND v_fun_pet + 1 > p_tope_funcion_dia THEN
    RETURN v_estado || jsonb_build_object('ok', false, 'motivo', 'funcion');
  END IF;

  UPDATE public.ia_gasto
     SET micro       = micro + p_micro,
         peticiones  = peticiones + 1,
         por_funcion = jsonb_set(por_funcion, ARRAY[p_funcion],
           jsonb_build_object('p', v_fun_pet + 1, 'm', COALESCE((v_fun ->> 'm')::bigint, 0) + p_micro)),
         actualizado = now()
   WHERE user_id = p_user AND dia = v_hoy;
  UPDATE public.ia_gasto_global
     SET micro = micro + p_micro, peticiones = peticiones + 1
   WHERE dia = v_hoy;

  IF random() < 0.01 THEN
    DELETE FROM public.ia_gasto        WHERE dia < v_hoy - 430;
    DELETE FROM public.ia_gasto_global WHERE dia < v_hoy - 430;
  END IF;

  RETURN v_estado || jsonb_build_object('ok', true, 'usado_dia', v_dia_usado + p_micro, 'usado_mes', v_mes_usado + p_micro);
END;
$$;

-- ------------------------------------------------------------
-- LIQUIDAR: lo reservado pasa a ser lo cobrado de verdad, y se apunta al
-- modelo que contestó. Al día de la reserva; nunca por debajo de cero.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_ia_gasto_liquidar(
  p_user      UUID,
  p_dia       DATE,
  p_funcion   TEXT,
  p_modelo    TEXT,
  p_reservado BIGINT,
  p_real      BIGINT
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_delta  BIGINT := p_real - p_reservado;
  v_fun    JSONB;
  v_mod    JSONB;
  v_gmod   JSONB;
  v_modelo TEXT := left(COALESCE(NULLIF(btrim(p_modelo), ''), 'desconocido'), 120);
BEGIN
  IF p_real IS NULL OR p_real < 0 OR p_reservado IS NULL OR p_reservado < 0 THEN
    RAISE EXCEPTION 'importe no válido';
  END IF;

  SELECT COALESCE(por_funcion -> p_funcion, '{}'::jsonb), COALESCE(por_modelo -> v_modelo, '{}'::jsonb)
    INTO v_fun, v_mod
    FROM public.ia_gasto WHERE user_id = p_user AND dia = p_dia FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;

  UPDATE public.ia_gasto
     SET micro       = GREATEST(micro + v_delta, 0),
         por_funcion = jsonb_set(por_funcion, ARRAY[p_funcion], jsonb_build_object(
           'p', COALESCE((v_fun ->> 'p')::int, 0),
           'm', GREATEST(COALESCE((v_fun ->> 'm')::bigint, 0) + v_delta, 0))),
         -- Sólo lo que de verdad se cobró cuenta como uso de un modelo.
         por_modelo  = CASE WHEN p_real > 0 THEN jsonb_set(por_modelo, ARRAY[v_modelo], jsonb_build_object(
           'p', COALESCE((v_mod ->> 'p')::int, 0) + 1,
           'm', COALESCE((v_mod ->> 'm')::bigint, 0) + p_real)) ELSE por_modelo END,
         actualizado = now()
   WHERE user_id = p_user AND dia = p_dia;

  SELECT COALESCE(por_modelo -> v_modelo, '{}'::jsonb) INTO v_gmod
    FROM public.ia_gasto_global WHERE dia = p_dia FOR UPDATE;
  UPDATE public.ia_gasto_global
     SET micro      = GREATEST(micro + v_delta, 0),
         por_modelo = CASE WHEN p_real > 0 THEN jsonb_set(por_modelo, ARRAY[v_modelo], jsonb_build_object(
           'p', COALESCE((v_gmod ->> 'p')::int, 0) + 1,
           'm', COALESCE((v_gmod ->> 'm')::bigint, 0) + p_real)) ELSE por_modelo END
   WHERE dia = p_dia;
END;
$$;

-- ------------------------------------------------------------
-- CONSULTAR (lo que ve el usuario en «Límites de uso»): hoy, el mes, cada
-- función hoy y el gasto de cada día del mes.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_ia_gasto_consumo(p_user UUID)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH t AS (
    SELECT (now() AT TIME ZONE 'Europe/Madrid')::date AS hoy,
           date_trunc('month', (now() AT TIME ZONE 'Europe/Madrid'))::date AS mes_ini
  )
  SELECT jsonb_build_object(
    'usado_dia', COALESCE((SELECT g.micro FROM public.ia_gasto g, t WHERE g.user_id = p_user AND g.dia = t.hoy), 0),
    'usado_mes', COALESCE((SELECT sum(g.micro) FROM public.ia_gasto g, t WHERE g.user_id = p_user AND g.dia >= t.mes_ini AND g.dia <= t.hoy), 0),
    'por_funcion_hoy', COALESCE((SELECT g.por_funcion FROM public.ia_gasto g, t WHERE g.user_id = p_user AND g.dia = t.hoy), '{}'::jsonb),
    'por_funcion_mes', COALESCE((
      SELECT jsonb_object_agg(f.clave, jsonb_build_object('p', f.p, 'm', f.m))
        FROM (SELECT e.key AS clave, sum((e.value ->> 'p')::int) AS p, sum((e.value ->> 'm')::bigint) AS m
                FROM public.ia_gasto g, t, jsonb_each(g.por_funcion) e
               WHERE g.user_id = p_user AND g.dia >= t.mes_ini AND g.dia <= t.hoy
               GROUP BY e.key) f), '{}'::jsonb),
    'serie_mes', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('dia', g.dia, 'micro', g.micro) ORDER BY g.dia)
        FROM public.ia_gasto g, t WHERE g.user_id = p_user AND g.dia >= t.mes_ini AND g.dia <= t.hoy), '[]'::jsonb),
    'reinicio_dia', (SELECT ((t.hoy + 1)::timestamp AT TIME ZONE 'Europe/Madrid') FROM t),
    'reinicio_mes', (SELECT ((t.mes_ini + interval '1 month')::timestamp AT TIME ZONE 'Europe/Madrid') FROM t)
  );
$$;

-- ------------------------------------------------------------
-- RESUMEN PARA LA ADMINISTRACIÓN: lo de todos, por día y por modelo, y
-- quién gasta más este mes (con su correo, sólo para el panel de admin).
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_ia_gasto_resumen()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH t AS (
    SELECT (now() AT TIME ZONE 'Europe/Madrid')::date AS hoy,
           date_trunc('month', (now() AT TIME ZONE 'Europe/Madrid'))::date AS mes_ini
  )
  SELECT jsonb_build_object(
    'hoy', COALESCE((SELECT jsonb_build_object('micro', gg.micro, 'peticiones', gg.peticiones)
                       FROM public.ia_gasto_global gg, t WHERE gg.dia = t.hoy), jsonb_build_object('micro', 0, 'peticiones', 0)),
    'mes', (SELECT jsonb_build_object('micro', COALESCE(sum(gg.micro), 0), 'peticiones', COALESCE(sum(gg.peticiones), 0))
              FROM public.ia_gasto_global gg, t WHERE gg.dia >= t.mes_ini AND gg.dia <= t.hoy),
    'serie_mes', COALESCE((SELECT jsonb_agg(jsonb_build_object('dia', gg.dia, 'micro', gg.micro, 'peticiones', gg.peticiones) ORDER BY gg.dia)
                             FROM public.ia_gasto_global gg, t WHERE gg.dia >= t.mes_ini AND gg.dia <= t.hoy), '[]'::jsonb),
    'por_modelo_mes', COALESCE((
      SELECT jsonb_object_agg(x.clave, jsonb_build_object('p', x.p, 'm', x.m))
        FROM (SELECT e.key AS clave, sum((e.value ->> 'p')::int) AS p, sum((e.value ->> 'm')::bigint) AS m
                FROM public.ia_gasto_global gg, t, jsonb_each(gg.por_modelo) e
               WHERE gg.dia >= t.mes_ini AND gg.dia <= t.hoy
               GROUP BY e.key) x), '{}'::jsonb),
    'usuarios_mes', (SELECT count(DISTINCT g.user_id) FROM public.ia_gasto g, t WHERE g.dia >= t.mes_ini AND g.dia <= t.hoy AND g.peticiones > 0),
    'usuarios_hoy', (SELECT count(*) FROM public.ia_gasto g, t WHERE g.dia = t.hoy AND g.peticiones > 0),
    'top_mes', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('user_id', x.user_id, 'email', x.email, 'micro', x.micro, 'peticiones', x.peticiones) ORDER BY x.micro DESC)
        FROM (SELECT g.user_id, u.email, sum(g.micro) AS micro, sum(g.peticiones) AS peticiones
                FROM public.ia_gasto g JOIN auth.users u ON u.id = g.user_id, t
               WHERE g.dia >= t.mes_ini AND g.dia <= t.hoy
               GROUP BY g.user_id, u.email
               ORDER BY sum(g.micro) DESC
               LIMIT 8) x), '[]'::jsonb)
  );
$$;

REVOKE EXECUTE ON FUNCTION public.fn_ia_gasto_reservar(UUID, TEXT, BIGINT, BIGINT, BIGINT, BIGINT, BIGINT, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fn_ia_gasto_liquidar(UUID, DATE, TEXT, TEXT, BIGINT, BIGINT)                 FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fn_ia_gasto_consumo(UUID)                                                     FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fn_ia_gasto_resumen()                                                         FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.fn_ia_gasto_reservar(UUID, TEXT, BIGINT, BIGINT, BIGINT, BIGINT, BIGINT, INTEGER) TO service_role;
GRANT  EXECUTE ON FUNCTION public.fn_ia_gasto_liquidar(UUID, DATE, TEXT, TEXT, BIGINT, BIGINT)                 TO service_role;
GRANT  EXECUTE ON FUNCTION public.fn_ia_gasto_consumo(UUID)                                                     TO service_role;
GRANT  EXECUTE ON FUNCTION public.fn_ia_gasto_resumen()                                                         TO service_role;
