-- ============================================================
-- 084 · PRESUPUESTO DE IA: cuántos tokens puede gastar cada usuario
--
-- La IA del programa (ayuda, lectura de tickets, notas de voz, y ahora el
-- reconocimiento de plantillas) la pagamos nosotros. Hasta ahora sólo había
-- un límite de PETICIONES por hora, que no protege de lo que cuesta: una
-- pregunta con 60.000 caracteres de contexto vale cien veces más que una de
-- tres líneas, y un bucle en el navegador lanza mil.
--
-- Esto es lo que hacen los servicios que revenden IA (OpenAI, Anthropic,
-- los proveedores de pasarela):
--
--   1. UN PRESUPUESTO POR USUARIO, en tokens ponderados («créditos»: un
--      token de salida cuenta como cuatro de entrada, porque cuesta eso),
--      con una ventana por día y otra por mes.
--   2. RESERVAR ANTES, LIQUIDAR DESPUÉS. Antes de llamar al modelo se
--      reserva el peor caso (lo que entra más lo máximo que puede
--      contestar); si no cabe, no se llama. Al terminar se ajusta al
--      consumo real que informa el proveedor. Reservar antes es lo que
--      impide que diez peticiones SIMULTÁNEAS se cuelen por la misma
--      rendija.
--   3. UN TOPE GLOBAL por día, el cortafuegos de última instancia: si algo
--      se desmanda (un bug, un ataque con mil cuentas), el gasto del día
--      tiene techo.
--   4. UN TOPE POR FUNCIÓN: tantas lecturas de plantilla al día, aunque
--      sobren créditos.
--
-- Los topes NO viven aquí: los pone el servidor al llamar, según el plan
-- (ver src/lib/ia/presupuesto.ts). Así hay una sola fuente de verdad —el
-- código— y cambiar un tope no exige tocar la base de datos. Las funciones
-- sólo cuentan y deciden con lo que se les dice.
--
-- Las tablas y funciones son sólo del servidor (service_role). Ningún
-- usuario puede leer ni escribir su propio contador: si pudiera, se lo
-- pondría a cero.
--
-- Los días se cuentan en hora de Madrid, no en UTC: el cupo «de hoy» se
-- renueva a medianoche de quien lo usa, no a la una o las dos de la madrugada.
--
-- Idempotente.
-- ============================================================

-- ------------------------------------------------------------
-- 1. LO GASTADO, POR USUARIO Y DÍA
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ia_consumo (
  user_id     UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  dia         DATE        NOT NULL,
  creditos    BIGINT      NOT NULL DEFAULT 0 CHECK (creditos >= 0),
  peticiones  INTEGER     NOT NULL DEFAULT 0 CHECK (peticiones >= 0),
  -- { "plantilla": { "p": 3, "c": 41000 }, "ayuda": { … } }: peticiones y créditos por función.
  por_funcion JSONB       NOT NULL DEFAULT '{}'::jsonb,
  actualizado TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, dia)
);

-- ------------------------------------------------------------
-- 2. LO GASTADO ENTRE TODOS, POR DÍA (el cortafuegos)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ia_consumo_global (
  dia        DATE    PRIMARY KEY,
  creditos   BIGINT  NOT NULL DEFAULT 0 CHECK (creditos >= 0),
  peticiones INTEGER NOT NULL DEFAULT 0 CHECK (peticiones >= 0)
);

-- Sólo el servidor. RLS activada sin ninguna política = nadie más entra, y
-- además se quitan los permisos que Supabase da por defecto.
ALTER TABLE public.ia_consumo        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ia_consumo_global ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ia_consumo        FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.ia_consumo_global FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ia_consumo        TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ia_consumo_global TO service_role;

-- ------------------------------------------------------------
-- 3. RESERVAR
--
-- Devuelve un JSON:
--   { ok: true,  dia, usado_dia, usado_mes, ... }          → se puede llamar
--   { ok: false, motivo: 'global'|'dia'|'mes'|'funcion', ... } → no se llama
--
-- Todo en una sola transacción y con la fila del usuario bloqueada
-- (FOR UPDATE): dos peticiones del mismo usuario se ponen en fila. El
-- orden de bloqueo es siempre usuario → global, así que no hay interbloqueos.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_ia_reservar(
  p_user                 UUID,
  p_funcion              TEXT,
  p_creditos             BIGINT,
  p_tope_dia             BIGINT,
  p_tope_mes             BIGINT,
  p_tope_global          BIGINT,
  p_tope_funcion_dia     INTEGER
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
  v_glob_usado BIGINT;
  v_fun        JSONB;
  v_fun_pet    INTEGER;
  v_reinicio_d TIMESTAMPTZ := ((v_hoy + 1)::timestamp AT TIME ZONE 'Europe/Madrid');
  v_reinicio_m TIMESTAMPTZ := ((v_mes_ini + interval '1 month')::timestamp AT TIME ZONE 'Europe/Madrid');
  v_estado     JSONB;
BEGIN
  IF p_creditos IS NULL OR p_creditos < 0 THEN
    RAISE EXCEPTION 'créditos no válidos';
  END IF;

  -- La fila del día del usuario, creada si hace falta y bloqueada.
  INSERT INTO public.ia_consumo (user_id, dia) VALUES (p_user, v_hoy)
    ON CONFLICT (user_id, dia) DO NOTHING;
  SELECT creditos, COALESCE(por_funcion -> p_funcion, '{}'::jsonb)
    INTO v_dia_usado, v_fun
    FROM public.ia_consumo WHERE user_id = p_user AND dia = v_hoy FOR UPDATE;
  v_fun_pet := COALESCE((v_fun ->> 'p')::int, 0);

  SELECT COALESCE(sum(creditos), 0) INTO v_mes_usado
    FROM public.ia_consumo
   WHERE user_id = p_user AND dia >= v_mes_ini AND dia <= v_hoy;

  -- La del día global, creada si hace falta y bloqueada (después de la del usuario).
  INSERT INTO public.ia_consumo_global (dia) VALUES (v_hoy) ON CONFLICT (dia) DO NOTHING;
  SELECT creditos INTO v_glob_usado FROM public.ia_consumo_global WHERE dia = v_hoy FOR UPDATE;

  v_estado := jsonb_build_object(
    'dia', v_hoy,
    'usado_dia', v_dia_usado,
    'usado_mes', v_mes_usado,
    'usado_global', v_glob_usado,
    'peticiones_funcion', v_fun_pet,
    'reinicio_dia', v_reinicio_d,
    'reinicio_mes', v_reinicio_m
  );

  -- Se comprueba en orden de «lo que más manda»: el cortafuegos, y luego lo del usuario.
  IF v_glob_usado + p_creditos > p_tope_global THEN
    RETURN v_estado || jsonb_build_object('ok', false, 'motivo', 'global');
  END IF;
  IF v_dia_usado + p_creditos > p_tope_dia THEN
    RETURN v_estado || jsonb_build_object('ok', false, 'motivo', 'dia');
  END IF;
  IF v_mes_usado + p_creditos > p_tope_mes THEN
    RETURN v_estado || jsonb_build_object('ok', false, 'motivo', 'mes');
  END IF;
  IF p_tope_funcion_dia IS NOT NULL AND v_fun_pet + 1 > p_tope_funcion_dia THEN
    RETURN v_estado || jsonb_build_object('ok', false, 'motivo', 'funcion');
  END IF;

  -- Cabe: se reserva.
  UPDATE public.ia_consumo
     SET creditos    = creditos + p_creditos,
         peticiones  = peticiones + 1,
         por_funcion = jsonb_set(
           por_funcion, ARRAY[p_funcion],
           jsonb_build_object('p', v_fun_pet + 1, 'c', COALESCE((v_fun ->> 'c')::bigint, 0) + p_creditos)
         ),
         actualizado = now()
   WHERE user_id = p_user AND dia = v_hoy;
  UPDATE public.ia_consumo_global
     SET creditos = creditos + p_creditos, peticiones = peticiones + 1
   WHERE dia = v_hoy;

  -- Limpieza oportunista: lo de hace más de catorce meses ya no sirve.
  IF random() < 0.01 THEN
    DELETE FROM public.ia_consumo        WHERE dia < v_hoy - 430;
    DELETE FROM public.ia_consumo_global WHERE dia < v_hoy - 430;
  END IF;

  RETURN v_estado
    || jsonb_build_object('ok', true, 'usado_dia', v_dia_usado + p_creditos, 'usado_mes', v_mes_usado + p_creditos);
END;
$$;

-- ------------------------------------------------------------
-- 4. LIQUIDAR
--
-- Ajusta lo reservado a lo que de verdad se gastó. Se carga en el DÍA de la
-- reserva (la llamada puede cruzar la medianoche). Nunca deja un contador
-- por debajo de cero.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_ia_liquidar(
  p_user       UUID,
  p_dia        DATE,
  p_funcion    TEXT,
  p_reservado  BIGINT,
  p_real       BIGINT
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_delta BIGINT := p_real - p_reservado;
  v_fun   JSONB;
BEGIN
  IF p_real IS NULL OR p_real < 0 OR p_reservado IS NULL OR p_reservado < 0 THEN
    RAISE EXCEPTION 'créditos no válidos';
  END IF;
  IF v_delta = 0 THEN RETURN; END IF;

  SELECT COALESCE(por_funcion -> p_funcion, '{}'::jsonb) INTO v_fun
    FROM public.ia_consumo WHERE user_id = p_user AND dia = p_dia FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;

  UPDATE public.ia_consumo
     SET creditos    = GREATEST(creditos + v_delta, 0),
         por_funcion = jsonb_set(
           por_funcion, ARRAY[p_funcion],
           jsonb_build_object(
             'p', COALESCE((v_fun ->> 'p')::int, 0),
             'c', GREATEST(COALESCE((v_fun ->> 'c')::bigint, 0) + v_delta, 0)
           )
         ),
         actualizado = now()
   WHERE user_id = p_user AND dia = p_dia;
  UPDATE public.ia_consumo_global
     SET creditos = GREATEST(creditos + v_delta, 0)
   WHERE dia = p_dia;
END;
$$;

-- ------------------------------------------------------------
-- 5. CONSULTAR (para el medidor que ve el usuario)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_ia_consumo(p_user UUID)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'usado_dia', COALESCE((SELECT creditos FROM public.ia_consumo
                            WHERE user_id = p_user AND dia = (now() AT TIME ZONE 'Europe/Madrid')::date), 0),
    'usado_mes', COALESCE((SELECT sum(creditos) FROM public.ia_consumo
                            WHERE user_id = p_user
                              AND dia >= date_trunc('month', (now() AT TIME ZONE 'Europe/Madrid'))::date
                              AND dia <= (now() AT TIME ZONE 'Europe/Madrid')::date), 0),
    'reinicio_dia', ((((now() AT TIME ZONE 'Europe/Madrid')::date + 1)::timestamp) AT TIME ZONE 'Europe/Madrid'),
    'reinicio_mes', ((date_trunc('month', (now() AT TIME ZONE 'Europe/Madrid')) + interval '1 month') AT TIME ZONE 'Europe/Madrid')
  );
$$;

-- Sólo el servidor puede llamarlas (a mano, vía /rest/v1/rpc, un usuario
-- podría reservar a nombre de otro o limpiarse su propio contador).
-- Hay que quitar PUBLIC y los dos roles de la API: revocar sólo uno deja el
-- hueco abierto (ver migración 004).
REVOKE EXECUTE ON FUNCTION public.fn_ia_reservar(UUID, TEXT, BIGINT, BIGINT, BIGINT, BIGINT, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fn_ia_liquidar(UUID, DATE, TEXT, BIGINT, BIGINT)                     FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fn_ia_consumo(UUID)                                                  FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.fn_ia_reservar(UUID, TEXT, BIGINT, BIGINT, BIGINT, BIGINT, INTEGER) TO service_role;
GRANT  EXECUTE ON FUNCTION public.fn_ia_liquidar(UUID, DATE, TEXT, BIGINT, BIGINT)                     TO service_role;
GRANT  EXECUTE ON FUNCTION public.fn_ia_consumo(UUID)                                                  TO service_role;
