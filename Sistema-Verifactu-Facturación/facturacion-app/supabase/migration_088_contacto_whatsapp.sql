-- ============================================================
-- 088 · EL WHATSAPP DE VENTAS DE LA WEB
--
-- El botón «Escríbenos por WhatsApp» de las páginas públicas necesita un
-- número, y el repositorio es público: el número no va en el código. Se
-- guarda aquí, en la fila única de `plataforma_config`, y se cambia en
-- Administración → Configuración (tarjeta del productor). Sin número, el
-- botón no sale.
--
-- Sólo cifras, con el prefijo del país (34621000000), que es lo que pide
-- wa.me. La validación de la aplicación (validarProductor.ts) acepta
-- también el móvil español de nueve cifras y le pone el 34.
--
-- La tabla ya es sólo de service_role (RLS sin políticas, migración 042):
-- la web pública lo lee por /api/contacto, que sólo devuelve este número.
-- Idempotente.
-- ============================================================

alter table public.plataforma_config
  add column if not exists contacto_whatsapp text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'plataforma_config_contacto_whatsapp_cifras'
  ) then
    alter table public.plataforma_config
      add constraint plataforma_config_contacto_whatsapp_cifras
      check (contacto_whatsapp is null or contacto_whatsapp ~ '^[1-9][0-9]{7,14}$');
  end if;
end $$;
