-- ============================================================================
-- 0005: no prices anywhere (owner's request)
-- Run in Supabase: SQL Editor → New query → paste → Run (after 0004).
--
-- The shop works without prices: customers pick pieces, the owner calls them
-- and agrees everything directly. Price and total columns are removed from the
-- database entirely, and every function is rebuilt without them.
-- ============================================================================

begin;

-- 1. Functions that used prices go first
drop function if exists public.place_order(jsonb, jsonb);
drop function if exists public.place_order(jsonb, jsonb, text);
drop function if exists public.track_order(text);
drop function if exists public.admin_stats();

-- 2. Remove the price data itself
alter table public.order_items drop column if exists line_total_ngn;
alter table public.order_items drop column if exists unit_price_ngn;
alter table public.orders      drop column if exists total_ngn;
alter table public.products    drop column if exists price_ngn;

-- 3. Column permissions, restated without prices
revoke select on public.products from anon;
grant select (id, name, description, category_id, images, is_featured, featured_rank, created_at)
  on public.products to anon;
revoke insert, update on public.products from authenticated;
grant insert (id, name, description, category_id, images, is_published, is_featured, featured_rank, archived_at),
      update (name, description, category_id, images, is_published, is_featured, featured_rank, archived_at)
  on public.products to authenticated;

-- 4. place_order: the only way an order is created (server-side only)
create function public.place_order(p_customer jsonb, p_items jsonb, p_ip_hash text default null)
returns table (order_id uuid, order_ref text, items jsonb, track_token text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text := btrim(coalesce(p_customer ->> 'phone', ''));
  v_order public.orders;
  v_count int;
begin
  if jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 20 then
    raise exception 'cart must contain 1 to 20 products' using errcode = '22023';
  end if;
  if p_ip_hash is not null and p_ip_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  -- Flood protection: per connection, per phone number, and site-wide.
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

  -- Malformed ids or quantities make the casts fail, which rejects the order.
  if exists (with cart as (select (e ->> 'product_id')::uuid as product_id, sum((e ->> 'quantity')::int) as quantity
                             from jsonb_array_elements(p_items) e group by 1)
             select 1 from cart where product_id is null or quantity is null or quantity < 1 or quantity > 20) then
    raise exception 'invalid cart item' using errcode = '22023';
  end if;
  if exists (with cart as (select (e ->> 'product_id')::uuid as product_id from jsonb_array_elements(p_items) e group by 1)
             select 1 from cart c
               left join public.products p on p.id = c.product_id and p.is_published and p.archived_at is null
              where p.id is null) then
    raise exception 'a product in your cart is no longer available' using errcode = 'P0409';
  end if;

  insert into public.orders (customer_name, phone, email, address, city, note, ip_hash)
  values (btrim(p_customer ->> 'name'), v_phone, nullif(btrim(coalesce(p_customer ->> 'email', '')), ''),
          btrim(p_customer ->> 'address'), btrim(p_customer ->> 'city'), left(coalesce(p_customer ->> 'note', ''), 1000), p_ip_hash)
  returning * into v_order;

  insert into public.order_items (order_id, product_id, product_name, quantity)
  with cart as (select (e ->> 'product_id')::uuid as product_id, sum((e ->> 'quantity')::int) as quantity
                  from jsonb_array_elements(p_items) e group by 1)
  select v_order.id, p.id, p.name, c.quantity
    from cart c join public.products p on p.id = c.product_id;

  return query
  select v_order.id, v_order.ref,
         (select jsonb_agg(jsonb_build_object('name', oi.product_name, 'quantity', oi.quantity) order by oi.id)
            from public.order_items oi where oi.order_id = v_order.id),
         v_order.track_token;
end;
$$;
revoke all on function public.place_order(jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.place_order(jsonb, jsonb, text) to service_role;

-- 5. Public tracking: token in, safe summary out (no contact details)
create function public.track_order(p_token text)
returns table (order_ref text, status text, created_at timestamptz, approved_at timestamptz,
               cancelled_at timestamptz, delivered_at timestamptz, first_name text, items jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select o.ref, o.status, o.created_at, o.approved_at, o.cancelled_at, o.delivered_at,
         split_part(btrim(o.customer_name), ' ', 1),
         (select jsonb_agg(jsonb_build_object('name', oi.product_name, 'quantity', oi.quantity) order by oi.id)
            from public.order_items oi where oi.order_id = o.id)
    from public.orders o
   where p_token ~ '^[0-9a-f]{64}$' and o.track_token = p_token;
$$;
revoke all on function public.track_order(text) from public;
grant execute on function public.track_order(text) to anon, authenticated;

-- 6. Dashboard figures (admins only)
create function public.admin_stats()
returns table (new_orders bigint, to_deliver bigint, delivered_month bigint,
               live_products bigint, hidden_products bigint, featured_products bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_month timestamptz := date_trunc('month', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos';
begin
  if not private.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query select
    (select count(*) from public.orders where status = 'received'),
    (select count(*) from public.orders where status = 'approved'),
    (select count(*) from public.orders where status = 'delivered' and delivered_at >= v_month),
    (select count(*) from public.products where is_published and archived_at is null),
    (select count(*) from public.products where not is_published and archived_at is null),
    (select count(*) from public.products where is_featured and is_published and archived_at is null);
end;
$$;
revoke all on function public.admin_stats() from public, anon;
grant execute on function public.admin_stats() to authenticated;

commit;
