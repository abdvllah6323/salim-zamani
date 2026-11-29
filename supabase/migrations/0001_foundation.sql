-- ============================================================================
-- Salim Zamani Furnitures: database foundation
-- Run once in Supabase: Dashboard → SQL Editor → New query → paste → Run.
--
-- Security model (assume every visitor is an attacker):
--   * The browser only has the publishable key. Postgres roles `anon` and
--     `authenticated` get NO access unless granted explicitly below.
--   * Every table has Row Level Security switched on.
--   * Public visitors can read published products and categories. Nothing else.
--   * Orders can only be created by the place_order() function, which only the
--     server-side order function (service_role) may call. Browsers cannot write
--     orders directly, so prices and totals can never be forged.
--   * Admin = a user listed in private.admins AND signed in with two-factor
--     authentication (JWT aal = 'aal2'). A stolen password alone is not enough.
--   * Helper objects live in the `private` schema, which the API does not expose.
-- ============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 0. Deny by default
-- ---------------------------------------------------------------------------
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from public, anon, authenticated;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
-- authenticated needs to *call* is_admin() inside policies, nothing more.
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------------
-- 1. Admins and the is_admin() check
-- ---------------------------------------------------------------------------
create table if not exists private.admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table private.admins enable row level security;     -- no policies: only definer functions read it
revoke all on private.admins from public, anon, authenticated;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select auth.jwt() ->> 'aal'), '') = 'aal2'
     and exists (select 1 from private.admins a where a.user_id = (select auth.uid()));
$$;
revoke all on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Audit log (who changed what, when). Written only by triggers.
-- ---------------------------------------------------------------------------
create table if not exists private.audit_log (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  actor      uuid,
  table_name text not null,
  action     text not null,
  row_id     text,
  old_row    jsonb,
  new_row    jsonb
);
alter table private.audit_log enable row level security;  -- no policies: only the audit trigger writes it
revoke all on private.audit_log from public, anon, authenticated;

create or replace function private.audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.audit_log (actor, table_name, action, row_id, old_row, new_row)
  values (
    (select auth.uid()), tg_table_name, tg_op,
    coalesce((case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end) ->> 'id', ''),
    case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end
  );
  return coalesce(new, old);
end;
$$;
revoke all on function private.audit() from public, anon, authenticated;

create or replace function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' then
    new.created_at := old.created_at;  -- creation time can never be rewritten
  end if;
  return new;
end;
$$;
revoke all on function private.touch_updated_at() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Categories
-- ---------------------------------------------------------------------------
create table if not exists public.categories (
  id         smallint generated always as identity primary key,
  slug       text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 40),
  name       text not null check (char_length(btrim(name)) between 2 and 60),
  sort       integer not null default 0 check (sort between 0 and 1000),
  created_at timestamptz not null default now()
);
alter table public.categories enable row level security;

insert into public.categories (slug, name, sort) values
  ('sofas', 'Sofas', 10),
  ('chairs', 'Chairs', 20),
  ('beds', 'Beds & bed frames', 30),
  ('wardrobes', 'Wardrobes', 40),
  ('shelves', 'Shelves & bookshelves', 50),
  ('coffee-tables', 'Coffee tables', 60),
  ('consoles', 'Consoles', 70),
  ('kitchen-cabinets', 'Kitchen cabinets', 80),
  ('doors-drawers', 'Doors & drawers', 90)
on conflict (slug) do nothing;

drop policy if exists categories_public_read on public.categories;
create policy categories_public_read on public.categories
  for select to anon, authenticated using (true);

drop policy if exists categories_admin_insert on public.categories;
create policy categories_admin_insert on public.categories
  for insert to authenticated with check ((select private.is_admin()));
drop policy if exists categories_admin_update on public.categories;
create policy categories_admin_update on public.categories
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

grant select (id, slug, name, sort) on public.categories to anon, authenticated;
grant insert (slug, name, sort), update (slug, name, sort) on public.categories to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Products
-- ---------------------------------------------------------------------------
create table if not exists public.products (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(btrim(name)) between 2 and 120),
  description   text not null default '' check (char_length(description) <= 2000),
  price_ngn     bigint not null check (price_ngn between 1 and 1000000000),
  category_id   smallint references public.categories (id) on delete set null,
  images        text[] not null default '{}' check (cardinality(images) <= 8),
  is_published  boolean not null default true,
  is_featured   boolean not null default false,
  featured_rank integer not null default 0 check (featured_rank between 0 and 1000),
  archived_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists products_category_idx on public.products (category_id);
create index if not exists products_featured_idx on public.products (is_featured, featured_rank);
alter table public.products enable row level security;

-- Image paths must point inside this product's own folder in storage.
create or replace function private.check_product()
returns trigger
language plpgsql
set search_path = ''
as $$
declare p text;
begin
  new.name := btrim(new.name);
  foreach p in array coalesce(new.images, '{}') loop
    if p !~ ('^products/' || new.id::text || '/[A-Za-z0-9_-]{1,64}\.(webp|jpg|jpeg|png)$') then
      raise exception 'invalid image path' using errcode = '22023';
    end if;
  end loop;
  if tg_op = 'UPDATE' and new.id <> old.id then
    raise exception 'id is immutable' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function private.check_product() from public, anon, authenticated;

drop trigger if exists products_check on public.products;
create trigger products_check before insert or update on public.products
  for each row execute function private.check_product();
drop trigger if exists products_touch on public.products;
create trigger products_touch before insert or update on public.products
  for each row execute function private.touch_updated_at();
drop trigger if exists products_audit on public.products;
create trigger products_audit after insert or update or delete on public.products
  for each row execute function private.audit();

-- Visitors see only live products.
drop policy if exists products_public_read on public.products;
create policy products_public_read on public.products
  for select to anon, authenticated
  using (is_published and archived_at is null);

-- Admin sees and manages everything.
drop policy if exists products_admin_read on public.products;
create policy products_admin_read on public.products
  for select to authenticated using ((select private.is_admin()));
drop policy if exists products_admin_insert on public.products;
create policy products_admin_insert on public.products
  for insert to authenticated with check ((select private.is_admin()));
drop policy if exists products_admin_update on public.products;
create policy products_admin_update on public.products
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
drop policy if exists products_admin_delete on public.products;
create policy products_admin_delete on public.products
  for delete to authenticated using ((select private.is_admin()));

grant select (id, name, description, price_ngn, category_id, images, is_featured, featured_rank, created_at)
  on public.products to anon;
grant select on public.products to authenticated;
grant insert (id, name, description, price_ngn, category_id, images, is_published, is_featured, featured_rank, archived_at),
      update (name, description, price_ngn, category_id, images, is_published, is_featured, featured_rank, archived_at),
      delete
  on public.products to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Orders (customer details are private: no public access at all)
-- ---------------------------------------------------------------------------
create table if not exists public.orders (
  id            uuid primary key default gen_random_uuid(),
  ref           text not null unique default ('SZ-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  status        text not null default 'new'
                check (status in ('new', 'confirmed', 'in_progress', 'delivered', 'cancelled')),
  customer_name text not null check (char_length(btrim(customer_name)) between 2 and 80),
  phone         text not null check (phone ~ '^\+?[0-9][0-9 ()-]{6,19}$'),
  email         text check (email is null or (char_length(email) <= 254 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  address       text not null check (char_length(btrim(address)) between 5 and 300),
  city          text not null check (char_length(btrim(city)) between 2 and 80),
  note          text not null default '' check (char_length(note) <= 1000),
  total_ngn     bigint not null check (total_ngn > 0),
  admin_note    text not null default '' check (char_length(admin_note) <= 2000),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists orders_created_idx on public.orders (created_at desc);
create index if not exists orders_phone_idx on public.orders (phone, created_at);
alter table public.orders enable row level security;

create table if not exists public.order_items (
  id             bigint generated always as identity primary key,
  order_id       uuid not null references public.orders (id) on delete cascade,
  product_id     uuid references public.products (id) on delete set null,
  product_name   text not null,          -- snapshot at time of order
  unit_price_ngn bigint not null check (unit_price_ngn > 0),  -- snapshot at time of order
  quantity       integer not null check (quantity between 1 and 20),
  line_total_ngn bigint generated always as (unit_price_ngn * quantity) stored
);
create index if not exists order_items_order_idx on public.order_items (order_id);
alter table public.order_items enable row level security;

drop trigger if exists orders_touch on public.orders;
create trigger orders_touch before insert or update on public.orders
  for each row execute function private.touch_updated_at();
drop trigger if exists orders_audit on public.orders;
create trigger orders_audit after update or delete on public.orders
  for each row execute function private.audit();

drop policy if exists orders_admin_read on public.orders;
create policy orders_admin_read on public.orders
  for select to authenticated using ((select private.is_admin()));
drop policy if exists orders_admin_update on public.orders;
create policy orders_admin_update on public.orders
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
drop policy if exists order_items_admin_read on public.order_items;
create policy order_items_admin_read on public.order_items
  for select to authenticated using ((select private.is_admin()));

grant select on public.orders, public.order_items to authenticated;
grant update (status, admin_note) on public.orders to authenticated;   -- admin can only change status and notes

-- ---------------------------------------------------------------------------
-- 6. place_order(): the ONLY way an order gets created.
--    Prices come from the database, never from the browser.
--    Callable only by service_role (the server-side order function).
-- ---------------------------------------------------------------------------
create or replace function public.place_order(p_customer jsonb, p_items jsonb)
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

  -- Flood protection: per phone number, and site-wide.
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

  insert into public.orders (customer_name, phone, email, address, city, note, total_ngn)
  values (
    btrim(p_customer ->> 'name'),
    v_phone,
    nullif(btrim(coalesce(p_customer ->> 'email', '')), ''),
    btrim(p_customer ->> 'address'),
    btrim(p_customer ->> 'city'),
    left(coalesce(p_customer ->> 'note', ''), 1000),
    v_total)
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
revoke all on function public.place_order(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.place_order(jsonb, jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- 7. Product photo storage
--    Public can view a photo by its exact URL, but cannot list, upload,
--    overwrite or delete anything. Max 1 MB, images only.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 1048576, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists product_images_admin_read on storage.objects;
create policy product_images_admin_read on storage.objects
  for select to authenticated
  using (bucket_id = 'product-images' and (select private.is_admin()));
drop policy if exists product_images_admin_insert on storage.objects;
create policy product_images_admin_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'product-images' and (select private.is_admin())
              and name ~ '^products/[0-9a-f-]{36}/[A-Za-z0-9_-]{1,64}\.(webp|jpg|jpeg|png)$');
drop policy if exists product_images_admin_update on storage.objects;
create policy product_images_admin_update on storage.objects
  for update to authenticated
  using (bucket_id = 'product-images' and (select private.is_admin()))
  with check (bucket_id = 'product-images' and (select private.is_admin())
              and name ~ '^products/[0-9a-f-]{36}/[A-Za-z0-9_-]{1,64}\.(webp|jpg|jpeg|png)$');
drop policy if exists product_images_admin_delete on storage.objects;
create policy product_images_admin_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'product-images' and (select private.is_admin()));

commit;

-- ---------------------------------------------------------------------------
-- 8. Remove the GraphQL endpoint: the site does not use it, so it is one less
--    door. (Run separately; harmless if it is already gone.)
-- ---------------------------------------------------------------------------
drop extension if exists pg_graphql;
