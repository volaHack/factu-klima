-- ============================================================
-- 085 · TEMA DE MARCA
-- ============================================================
--
-- Un tercer esquema de color, entre el claro y el oscuro, con el logotipo de
-- la empresa de fondo repetido y deslizándose despacio (src/lib/marca.ts,
-- src/components/layout/FondoMarca.tsx). Es un acabado a medida para
-- algunos clientes, no una opción de todo el mundo: la columna lo enciende
-- cuenta a cuenta y su valor por defecto es apagado, así que ninguna cuenta
-- existente cambia.
--
-- Lo enciende quien administra la plataforma, con una sentencia como:
--
--     update public.company_settings
--        set tema_marca = true
--      where user_id = '<id de la cuenta>';
--
-- La aplicación sólo LEE el campo: no hay pantalla ni escritura que lo
-- toque, y por eso guardar los ajustes de una empresa no lo pisa.
--
-- Aditiva y sin reescritura de la tabla (el valor por defecto es una
-- constante). Se puede aplicar en caliente, antes o después del código, y
-- más de una vez: sin la columna el código la trata como apagada.

alter table public.company_settings
  add column if not exists tema_marca boolean not null default false;

comment on column public.company_settings.tema_marca is
  'Tema de marca: tercer esquema de color con el logotipo de la empresa de fondo. Lo enciende el administrador de la plataforma; la app sólo lo lee.';
