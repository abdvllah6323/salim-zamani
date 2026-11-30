-- ============================================================================
-- 0003: simple order statuses + private order tracking
-- Run in Supabase: SQL Editor → New query → paste → Run (after 0002).
--
--   received ──► approved ──► delivered
--        └─────► cancelled
--
-- "Processing" is what customers see while an order is still `received`.
-- The database itself refuses any other change (no skipping, no going back),
-- and records when each step happened.
--
-- Customers follow their order with a private link holding a 64-character
-- random token. The tracking function shows status, items and total only:
-- never phone numbers or addresses.
-- ============================================================================

begin;

-- 1. New status names
alter table public.orders drop constraint if exists orders_status_check;
update public.orders set status = 'received' where status = 'new';
update public.orders set status = 'approved' where status in ('confirmed', 'in_progress');
alter table public.orders alter column status set default 'received';
alter table public.orders add constraint orders_status_check
  check (status in ('received', 'approved', 'cancelled', 'delivered'));

-- 2. When each step happened, and the private tracking token
alter table public.orders add column if not exists approved_at  timestamptz;
alter table public.orders add column if not exists cancelled_at timestamptz;
alter table public.orders add column if not exists delivered_at timestamptz;
alter table public.orders add column if not exists track_token text;
update public.orders
   set track_token = replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
 where track_token is null;
alter table public.orders alter column track_token
  set default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''));
alter table public.orders alter column track_token set not null;
do $$ begin
  alter table public.orders add constraint orders_track_token_key unique (track_token);
exception when duplicate_table or duplicate_object then null; end $$;

-- 3. Only these moves are allowed
create or replace function private.order_status_flow()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    if not ((old.status = 'received' and new.status in ('approved', 'cancelled'))
         or (old.status = 'approved' and new.status = 'delivered')) then
      raise exception 'order status cannot change from % to %', old.status, new.status using errcode = '22023';
    end if;
    if new.status = 'approved'  then new.approved_at  := now(); end if;
    if new.status = 'cancelled' then new.cancelled_at := now(); end if;
    if new.status = 'delivered' then new.delivered_at := now(); end if;
  end if;
  -- the timeline and token can never be edited by hand
  if old.approved_at is not null  then new.approved_at  := old.approved_at;  end if;
  if old.cancelled_at is not null then new.cancelled_at := old.cancelled_at; end if;
  if old.delivered_at is not null then new.delivered_at := old.delivered_at; end if;
  new.track_token := old.track_token;
  return new;
end;
$$;
revoke all on function private.order_status_flow() from public, anon, authenticated;
drop trigger if exists orders_status_flow on public.orders;
create trigger orders_status_flow before update on public.orders
  for each row execute function private.order_status_flow();

-- 4. place_order now also returns the tracking token
drop function if exists public.place_order(jsonb, jsonb);
drop function if exists public.place_order(jsonb, jsonb, text);
create or replace function public.place_order(p_customer jsonb, p_items jsonb, p_ip_hash text default null)
returns table (order_id uuid, order_ref text, total_ngn bigint, items jsonb, track_token text)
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
            from public.order_items oi where oi.order_id = v_order.id),
         v_order.track_token;
end;
$$;
revoke all on function public.place_order(jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.place_order(jsonb, jsonb, text) to service_role;

-- 5. Public tracking: token in, safe summary out
drop function if exists public.track_order(text);
create function public.track_order(p_token text)
returns table (order_ref text, status text, created_at timestamptz, approved_at timestamptz,
               cancelled_at timestamptz, delivered_at timestamptz, total_ngn bigint,
               first_name text, items jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select o.ref, o.status, o.created_at, o.approved_at, o.cancelled_at, o.delivered_at, o.total_ngn,
         split_part(btrim(o.customer_name), ' ', 1),
         (select jsonb_agg(jsonb_build_object('name', oi.product_name, 'quantity', oi.quantity,
                                              'line_total_ngn', oi.line_total_ngn) order by oi.id)
            from public.order_items oi where oi.order_id = o.id)
    from public.orders o
   where p_token ~ '^[0-9a-f]{64}$' and o.track_token = p_token;
$$;
revoke all on function public.track_order(text) from public;
grant execute on function public.track_order(text) to anon, authenticated;

commit;
