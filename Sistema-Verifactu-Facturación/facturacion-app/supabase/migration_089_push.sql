-- ============================================================
-- 089 · NOTIFICACIONES PUSH EN EL MÓVIL (Y EN EL ORDENADOR)
--
-- Hasta ahora la app sólo avisaba por correo. Con esto, cada aparato en el
-- que la empresa activa los avisos (el móvil con la app instalada, el
-- portátil) recibe una notificación del sistema aunque la app esté cerrada:
-- «Te han pagado FAC-0042», «Hacienda ha rechazado un registro», «Tu cliente
-- ha aprobado el pedido»…
--
--   · push_suscripciones: una fila por aparato (la «dirección» que da el
--     navegador). La empresa sólo ve, crea y borra las suyas; el servidor
--     las limpia solo cuando el navegador dice que ya no existen.
--   · plataforma_config.vapid_*: las claves con las que el servidor firma
--     los avisos. Las genera la propia app la primera vez (no hace falta
--     tocar el .env del servidor). La privada sólo la lee el service_role.
--   · notificaciones_correo.push: el interruptor general de los avisos push
--     de la cuenta (encendido: activarlos en un aparato ya es decir que sí),
--     y la huella del último resumen de avisos mandado por push.
--   · Los correos de avisos y del resumen del mes pasan a estar ENCENDIDOS
--     por defecto (antes había que encontrarlos en Ajustes y casi nadie lo
--     hacía: 0 de 12 cuentas). Son avisos del servicio sobre la propia
--     cuenta, no publicidad, y cada correo trae su enlace de baja. Se crea
--     la fila de las cuentas que no la tenían; las que ya la tenían (alguien
--     la tocó) se quedan como estaban. El cron crea la de las cuentas nuevas.
-- Idempotente.
-- ============================================================

create table if not exists public.push_suscripciones (
  id          uuid        primary key default gen_random_uuid(),
  user_id     uuid        not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint    text        not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh      text        not null check (char_length(p256dh) between 40 and 200),
  auth        text        not null check (char_length(auth) between 10 and 100),
  dispositivo text        check (dispositivo is null or char_length(dispositivo) <= 120),
  creada_en   timestamptz not null default now(),
  ultima_vez  timestamptz,
  fallos      integer     not null default 0
);
create index if not exists push_suscripciones_usuario on public.push_suscripciones (user_id);

alter table public.push_suscripciones enable row level security;

drop policy if exists "push: ver los suyos" on public.push_suscripciones;
create policy "push: ver los suyos" on public.push_suscripciones
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "push: borrar los suyos" on public.push_suscripciones;
create policy "push: borrar los suyos" on public.push_suscripciones
  for delete to authenticated using (user_id = (select auth.uid()));

-- El alta la hace el servidor (/api/push/suscripcion), que conoce al usuario
-- por su sesión: así un mismo aparato que cambia de cuenta pasa a la nueva.
revoke all on public.push_suscripciones from anon, authenticated;
grant select (id, endpoint, dispositivo, creada_en, ultima_vez) on public.push_suscripciones to authenticated;
grant delete on public.push_suscripciones to authenticated;

alter table public.plataforma_config
  add column if not exists vapid_publica text,
  add column if not exists vapid_privada text;

alter table public.notificaciones_correo
  add column if not exists push boolean not null default true,
  add column if not exists ultimo_push_huella text,
  add column if not exists ultimo_push_en timestamptz;

grant select (push) on public.notificaciones_correo to authenticated;
grant insert (push) on public.notificaciones_correo to authenticated;
grant update (push) on public.notificaciones_correo to authenticated;

alter table public.notificaciones_correo alter column avisos set default true;
alter table public.notificaciones_correo alter column resumen_mensual set default true;
insert into public.notificaciones_correo (user_id)
  select u.id from auth.users u
  where not exists (select 1 from public.notificaciones_correo n where n.user_id = u.id)
on conflict (user_id) do nothing;
