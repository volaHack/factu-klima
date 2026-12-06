-- ============================================================
-- 090 · ENTRADAS Y RETIRADAS DE DINERO EN LA CAJA DEL TPV
--
-- Lo que hace cualquier caja registradora: meter cambio en el cajón, pagar
-- al proveedor con dinero de la caja, llevar billetes a la caja fuerte…
-- con su motivo. Cuentan en lo que tiene que haber al cerrar (informe Z) y
-- en el informe X del turno.
--
-- Una fila por movimiento (no una lista dentro del turno): dos terminales
-- con la misma caja abierta, o una sin conexión que sube después, nunca se
-- pisan los movimientos. Sólo se crean y se leen: un movimiento hecho no se
-- cambia ni se borra (si hubo un error, se hace el contrario), como en el
-- libro de caja.
-- Idempotente.
-- ============================================================

create table if not exists public.pos_movimientos (
  id          uuid        primary key default gen_random_uuid(),
  user_id     uuid        not null default auth.uid() references auth.users(id) on delete cascade,
  session_id  uuid        not null references public.pos_sessions(id) on delete cascade,
  tipo        text        not null check (tipo in ('entrada', 'salida')),
  importe     numeric(12, 2) not null check (importe > 0 and importe <= 100000),
  motivo      text        not null check (char_length(motivo) between 1 and 80),
  quien       text        check (quien is null or char_length(quien) <= 80),
  creado_en   timestamptz not null default now()
);
create index if not exists pos_movimientos_turno on public.pos_movimientos (session_id, creado_en);
create index if not exists pos_movimientos_usuario on public.pos_movimientos (user_id, creado_en desc);

alter table public.pos_movimientos enable row level security;

drop policy if exists "pos_movimientos: ver los suyos" on public.pos_movimientos;
create policy "pos_movimientos: ver los suyos" on public.pos_movimientos
  for select to authenticated using (user_id = (select auth.uid()));

-- Sólo en un turno propio y abierto (o que se cerró hace muy poco: el
-- movimiento hecho sin conexión puede subir justo después del cierre).
drop policy if exists "pos_movimientos: crear en su caja" on public.pos_movimientos;
create policy "pos_movimientos: crear en su caja" on public.pos_movimientos
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.pos_sessions s
      where s.id = session_id and s.user_id = (select auth.uid())
        and (s.status = 'open' or s.closed_at > now() - interval '7 days')
    )
  );

revoke all on public.pos_movimientos from anon, public;
grant select, insert on public.pos_movimientos to authenticated;
