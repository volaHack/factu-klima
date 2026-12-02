-- ============================================================
-- 083 · ENDURECER LA API: funciones de trigger fuera del REST
--
-- Auditoría de seguridad (2 dic 2026). El linter de Supabase avisó de
-- que cuatro funciones de disparador (trigger) estaban expuestas en el
-- REST (/rest/v1/rpc/…) y las podía invocar hasta un usuario anónimo,
-- por ser SECURITY DEFINER con EXECUTE abierto a PUBLIC.
--
-- No es un agujero explotable —llamadas sin el contexto del trigger
-- (TG_OP, NEW/OLD) fallan— pero es superficie de ataque que no pinta
-- nada ahí: estas funciones SÓLO deben ejecutarse como disparadores de
-- sus tablas, nunca a mano. Al quitarles el EXECUTE, los triggers siguen
-- funcionando igual (un disparador no comprueba el permiso EXECUTE de
-- quien provoca el INSERT/UPDATE), pero desaparecen del REST.
--
-- Lo que NO se toca:
--   · complete_desktop_login(text): tiene que seguir abierta a anon,
--     porque la app de escritorio la consulta ANTES de tener sesión. Es
--     segura: el «state» lleva 256 bits de azar y sólo devuelve el code
--     PKCE, inútil sin el code_verifier que vive en la app.
--   · Las RPC de stock y gestoría (fn_ajustar_stock, aceptar_acceso_
--     gestoria, mi_email, …): las llama la app con sesión y todas
--     comprueban auth.uid(); anon ya no las podía llamar.
--
-- Idempotente: REVOKE no falla si el permiso ya no estaba.
-- ============================================================

REVOKE EXECUTE ON FUNCTION public.tr_stock_albaran()         FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.tr_stock_documento()       FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.tr_stock_lineas_albaran()  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.tr_stock_lineas_documento() FROM PUBLIC, anon, authenticated;
