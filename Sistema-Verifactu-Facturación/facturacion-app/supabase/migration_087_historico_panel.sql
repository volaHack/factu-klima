-- ============================================================
-- 087 · EL HISTORIAL DEL PROGRAMA ANTERIOR, EN EL PANEL
--
-- Una empresa que llega de otro programa (ISECAN) trae años de facturas
-- en `historico_documentos` (migración 068), pero el panel sólo miraba lo
-- hecho en Klima: el primer mes lo veía todo a cero, sin evolución de
-- ventas, sin objetivo con sentido y sin poder notar qué clientes dejan
-- de pedir. Estas dos lecturas lo arreglan sin bajar diecisiete mil
-- documentos al teléfono: la base de datos suma y llegan sólo totales.
--
--   · historico_mensual(p_meses): lo facturado (facturas de venta) en
--     cada uno de los últimos meses.
--   · historico_pedidos_dia(p_desde): por cliente y día, lo pedido
--     (facturas, albaranes y pedidos de venta; varios el mismo día cuentan
--     como un pedido, por el mayor, igual que en `clientesFrios`).
--
-- security invoker: leen con las políticas de historico_documentos, y
-- además sólo lo de quien pregunta (una gestoría no lo ve mezclado).
-- Idempotente.
-- ============================================================

create or replace function public.historico_mensual(p_meses integer default 24)
returns table (mes date, facturas bigint, ventas numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select date_trunc('month', h.fecha)::date, count(*), coalesce(sum(h.total), 0)
  from public.historico_documentos h
  where h.user_id = (select auth.uid())
    and h.tipo = 'factura_venta'
    and h.fecha is not null
    and h.fecha >= (date_trunc('month', current_date)
                    - make_interval(months => greatest(1, least(coalesce(p_meses, 24), 60))))::date
  group by 1
  order by 1
$$;

create or replace function public.historico_pedidos_dia(p_desde date)
returns table (client_id uuid, dia date, total numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select h.client_id, h.fecha, max(h.total)
  from public.historico_documentos h
  where h.user_id = (select auth.uid())
    and h.tipo in ('factura_venta', 'albaran_venta', 'pedido_venta')
    and h.client_id is not null
    and h.fecha is not null
    and h.fecha >= coalesce(p_desde, current_date - 366)
  group by h.client_id, h.fecha
  order by h.client_id, h.fecha
$$;

revoke all on function public.historico_mensual(integer) from public, anon;
revoke all on function public.historico_pedidos_dia(date) from public, anon;
grant execute on function public.historico_mensual(integer) to authenticated;
grant execute on function public.historico_pedidos_dia(date) to authenticated;
