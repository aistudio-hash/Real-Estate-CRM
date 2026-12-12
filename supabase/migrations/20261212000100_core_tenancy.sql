-- Core tenancy: businesses, user profiles, projects (minimal), and the helpers every policy uses.
-- Every business table carries business_id and row level security: the database is the security boundary.
-- Rollback: drop table public.projects, public.profiles, public.businesses cascade; drop schema private cascade;

create schema if not exists private;

create function private.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  city text not null,
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  business_id uuid references public.businesses on delete cascade,
  full_name text not null,
  role text not null check (role in ('super_admin', 'business_admin', 'sales_manager', 'sales_executive')),
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- The Super Admin belongs to the platform, everyone else to exactly one business.
  constraint profiles_business_matches_role check ((role = 'super_admin') = (business_id is null))
);
create index profiles_business_id_idx on public.profiles (business_id);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  name text not null,
  locality text not null default '',
  city text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index projects_business_id_idx on public.projects (business_id);

create trigger businesses_touch before update on public.businesses for each row execute function private.touch_updated_at();
create trigger profiles_touch before update on public.profiles for each row execute function private.touch_updated_at();
create trigger projects_touch before update on public.projects for each row execute function private.touch_updated_at();

-- Helpers: security definer so policies can read profiles without recursing into profiles' own policies.
create function private.my_role() returns text language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = auth.uid() $$;
create function private.my_business_id() returns uuid language sql stable security definer set search_path = '' as $$
  select business_id from public.profiles where id = auth.uid() $$;
create function private.is_active() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p left join public.businesses b on b.id = p.business_id
    where p.id = auth.uid() and p.status = 'active' and (p.business_id is null or b.status = 'active')) $$;

revoke all on schema private from public;
grant usage on schema private to authenticated;
revoke all on all functions in schema private from public;
grant execute on function private.my_role(), private.my_business_id(), private.is_active() to authenticated;

alter table public.businesses enable row level security;
alter table public.profiles enable row level security;
alter table public.projects enable row level security;
revoke all on public.businesses, public.profiles, public.projects from anon, authenticated;
grant select, insert, update on public.businesses to authenticated;
grant select on public.profiles to authenticated;  -- profile changes go through functions only
grant select, insert, update, delete on public.projects to authenticated;

-- Helpers are wrapped in (select ...) so they run once per query, not once per row.
create policy businesses_read on public.businesses for select to authenticated using (
  (select private.is_active()) and ((select private.my_role()) = 'super_admin' or id = (select private.my_business_id())));
create policy businesses_insert on public.businesses for insert to authenticated with check (
  (select private.is_active()) and (select private.my_role()) = 'super_admin');
create policy businesses_update on public.businesses for update to authenticated using (
  (select private.is_active()) and (select private.my_role()) = 'super_admin');

create policy profiles_read on public.profiles for select to authenticated using (
  (select private.is_active()) and ((select private.my_role()) = 'super_admin' or business_id = (select private.my_business_id())));

create policy projects_read on public.projects for select to authenticated using (
  (select private.is_active()) and ((select private.my_role()) = 'super_admin' or business_id = (select private.my_business_id())));
create policy projects_write on public.projects for all to authenticated
  using ((select private.is_active()) and (select private.my_role()) = 'business_admin' and business_id = (select private.my_business_id()))
  with check ((select private.is_active()) and (select private.my_role()) = 'business_admin' and business_id = (select private.my_business_id()));
