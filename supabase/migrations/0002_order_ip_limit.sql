-- ============================================================================
-- 0002: per-connection order limit
-- Run in Supabase: SQL Editor → New query → paste → Run (after 0001).
-- The order function stores a salted SHA-256 hash of the visitor's IP address
-- (never the address itself) and allows at most 5 orders per hour from one
-- connection, on top of the per-phone and site-wide limits.
-- ============================================================================

begin;

alter table public.orders add column if not exists ip_hash text
  check (ip_hash is null or ip_hash ~ '^[0-9a-f]{64}$');
create index if not exists orders_ip_idx on public.orders (ip_hash, created_at);

drop function if exists public.place_order(jsonb, jsonb);
drop function if exists public.place_order(jsonb, jsonb, text);

create or replace function public.place_order(p_customer jsonb, p_items jsonb, p_ip_hash text default null)
returns table (order_id uuid, order_ref text, total_ngn bigint, items jsonb)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text := btrim(coalesce(p_customer ->> 'phone', ''));
  v_order public.orders;
  v_total bigint;
  v_count int;
begin
  if jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 20 then
    raise exception 'cart must contain 1 to 20 products' using errcode = '22023';
  end if;

  if p_ip_hash is not null and p_ip_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  -- Flood protection: per device network, per phone number, and site-wide.
  if p_ip_hash is not null then
    select count(*) into v_count from public.orders
     where ip_hash = p_ip_hash and created_at > now() - interval '1 hour';
    if v_count >= 5 then
      raise exception 'too many orders from this connection, please try again later' using errcode = 'P0429';
    end if;
  end if;
  select count(*) into v_count from public.orders
   where phone = v_phone and created_at > now() - interval '1 hour';
  if v_count >= 3 then
    raise exception 'too many orders from this phone number, please try again later' using errcode = 'P0429';
  end if;
  select count(*) into v_count from public.orders where created_at > now() - interval '10 minutes';
  if v_count >= 30 then
    raise exception 'the shop is busy, please try again shortly' using errcode = 'P0429';
  end if;

  -- Malformed ids or quantities make the casts below fail, which rejects the order.
  if exists (with cart as (select (e ->> 'product_id')::uuid as product_id, sum((e ->> 'quantity')::int) as quantity from jsonb_array_elements(p_items) e group by 1)
             select 1 from cart where product_id is null or quantity is null or quantity < 1 or quantity > 20) then
    raise exception 'invalid cart item' using errcode = '22023';
  end if;

  if exists (with cart as (select (e ->> 'product_id')::uuid as product_id, sum((e ->> 'quantity')::int) as quantity from jsonb_array_elements(p_items) e group by 1)
             select 1 from cart c
               left join public.products p on p.id = c.product_id and p.is_published and p.archived_at is null
              where p.id is null) then
    raise exception 'a product in your cart is no longer available' using errcode = 'P0409';
  end if;

  with cart as (select (e ->> 'product_id')::uuid as product_id, sum((e ->> 'quantity')::int) as quantity from jsonb_array_elements(p_items) e group by 1)
  select sum(p.price_ngn * c.quantity) into v_total
    from cart c join public.products p on p.id = c.product_id;

  insert into public.orders (customer_name, phone, email, address, city, note, total_ngn, ip_hash)
  values (
    btrim(p_customer ->> 'name'),
    v_phone,
    nullif(btrim(coalesce(p_customer ->> 'email', '')), ''),
    btrim(p_customer ->> 'address'),
    btrim(p_customer ->> 'city'),
    left(coalesce(p_customer ->> 'note', ''), 1000),
    v_total,
    p_ip_hash)
  returning * into v_order;

  insert into public.order_items (order_id, product_id, product_name, unit_price_ngn, quantity)
  with cart as (select (e ->> 'product_id')::uuid as product_id, sum((e ->> 'quantity')::int) as quantity from jsonb_array_elements(p_items) e group by 1)
  select v_order.id, p.id, p.name, p.price_ngn, c.quantity
    from cart c join public.products p on p.id = c.product_id;

  return query
  select v_order.id, v_order.ref, v_order.total_ngn,
         (select jsonb_agg(jsonb_build_object('name', oi.product_name, 'quantity', oi.quantity,
                                              'unit_price_ngn', oi.unit_price_ngn, 'line_total_ngn', oi.line_total_ngn))
            from public.order_items oi where oi.order_id = v_order.id);
end;
$$;
revoke all on function public.place_order(jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.place_order(jsonb, jsonb, text) to service_role;

commit;
