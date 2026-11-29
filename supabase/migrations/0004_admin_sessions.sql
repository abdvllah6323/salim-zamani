-- ============================================================================
-- 0004: admin dashboard support
-- Run in Supabase: SQL Editor → New query → paste → Run (after 0003).
--
--  * Admin power now also requires a login session younger than 12 hours.
--    This is checked by the database on every request, so after 12 hours
--    even a stolen session token can no longer read orders or change prices.
--  * admin_status(): lets the dashboard know whether you're fully signed in.
--  * admin_stats(): the dashboard's summary numbers (admins only).
--  * New orders are pushed live to the dashboard (realtime). Row Level
--    Security still applies, so only the admin receives them.
-- ============================================================================

begin;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select auth.jwt() ->> 'aal'), '') = 'aal2'
     and exists (select 1 from private.admins a where a.user_id = (select auth.uid()))
     and exists (
       select 1 from auth.sessions s
        where s.id = nullif((select auth.jwt() ->> 'session_id'), '')::uuid
          and s.user_id = (select auth.uid())
          and s.created_at > now() - interval '12 hours');
$$;
revoke all on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;

create or replace function public.admin_status()
returns table (is_admin boolean, is_listed boolean, aal text, session_expires_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_admin(),
         exists (select 1 from private.admins a where a.user_id = (select auth.uid())),
         coalesce((select auth.jwt() ->> 'aal'), ''),
         (select s.created_at + interval '12 hours' from auth.sessions s
           where s.id = nullif((select auth.jwt() ->> 'session_id'), '')::uuid
             and s.user_id = (select auth.uid()));
$$;
revoke all on function public.admin_status() from public, anon;
grant execute on function public.admin_status() to authenticated;

create or replace function public.admin_stats()
returns table (new_orders bigint, to_deliver bigint, delivered_month bigint, revenue_month bigint,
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
    (select coalesce(sum(total_ngn), 0)::bigint from public.orders where status = 'delivered' and delivered_at >= v_month),
    (select count(*) from public.products where is_published and archived_at is null),
    (select count(*) from public.products where not is_published and archived_at is null),
    (select count(*) from public.products where is_featured and is_published and archived_at is null);
end;
$$;
revoke all on function public.admin_stats() from public, anon;
grant execute on function public.admin_stats() to authenticated;

commit;

-- Live order updates for the dashboard (safe to re-run).
do $$
begin
  alter publication supabase_realtime add table public.orders;
exception when others then null;
end $$;
