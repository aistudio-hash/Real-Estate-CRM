-- Plan 4: projects with unit types, and team settings.
-- Reads: everyone in the business (as for projects today). Writes: the business admin (or a Super Admin acting on behalf).
--
-- Rollback: drop function public.create_project(text, text, text, text, text, text, text, jsonb), public.save_team_settings(text, int),
-- public.business_team(), public.project_counts(uuid[]); drop table public.unit_types; alter table public.projects / public.businesses drop the added columns.

alter table public.projects
  add column status text not null default 'selling' check (status in ('pre_launch', 'selling', 'sold_out', 'paused')),
  add column rera_id text not null default '',
  add column possession text not null default '',
  add column pincode text not null default '',
  add column amenities text[] not null default '{}',
  add column description text not null default '';

create table public.unit_types (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  project_id uuid not null references public.projects on delete cascade,
  configuration text not null check (configuration in ('1 BHK', '2 BHK', '3 BHK', '4 BHK', 'Villa', 'Plot')),
  carpet_sqft int not null check (carpet_sqft between 200 and 10000),
  price bigint not null check (price between 500000 and 50000000000),  -- INR
  total int not null check (total between 1 and 5000),
  available int not null check (available between 0 and total),
  created_at timestamptz not null default now()
);
create index unit_types_project_id_idx on public.unit_types (project_id);
create index unit_types_business_id_idx on public.unit_types (business_id);

alter table public.unit_types enable row level security;
revoke all on public.unit_types from anon, authenticated;
grant select, insert, update, delete on public.unit_types to authenticated;
create policy unit_types_read on public.unit_types for select to authenticated using (
  (select private.is_active()) and ((select private.my_role()) = 'super_admin' or business_id = (select private.my_business_id())));
create policy unit_types_write on public.unit_types for all to authenticated
  using ((select private.is_active()) and (select private.my_role()) = 'business_admin' and business_id = (select private.my_business_id()))
  with check ((select private.is_active()) and (select private.my_role()) = 'business_admin' and business_id = (select private.my_business_id())
              and exists (select 1 from public.projects p where p.id = project_id and p.business_id = unit_types.business_id));
create policy unit_types_mfa on public.unit_types as restrictive for all to authenticated
  using ((select private.mfa_satisfied())) with check ((select private.mfa_satisfied()));

alter table public.businesses
  add column assignment_rule text not null default 'manual' check (assignment_rule in ('round_robin', 'by_project', 'manual')),
  add column max_open_leads int not null default 50 check (max_open_leads between 10 and 500);

-- A project and its unit types in one go. Security invoker: the policies above decide who may.
create function public.create_project(p_name text, p_status text, p_rera_id text, p_possession text, p_locality text, p_city text,
                                      p_pincode text, p_unit_types jsonb)
returns public.projects language plpgsql volatile security invoker set search_path = '' as $$
declare pr public.projects; u jsonb;
begin
  if (select private.my_role()) is distinct from 'business_admin' then
    raise exception 'Only a business admin can add projects' using errcode = '42501';
  end if;
  if coalesce(jsonb_typeof(p_unit_types), '') <> 'array' or jsonb_array_length(p_unit_types) = 0 then
    raise exception 'Add at least one unit type' using errcode = '22023';
  end if;
  insert into public.projects (business_id, name, status, rera_id, possession, locality, city, pincode)
  values ((select private.my_business_id()), trim(p_name), p_status, trim(p_rera_id), trim(p_possession), trim(p_locality), trim(p_city), trim(p_pincode))
  returning * into pr;
  for u in select * from jsonb_array_elements(p_unit_types) loop
    insert into public.unit_types (business_id, project_id, configuration, carpet_sqft, price, total, available)
    values (pr.business_id, pr.id, u ->> 'configuration', (u ->> 'carpetSqft')::int, round((u ->> 'priceLakh')::numeric * 100000)::bigint,
            (u ->> 'total')::int, (u ->> 'total')::int);
  end loop;
  perform private.audit(pr.business_id, 'Added project', pr.name, 'info');
  return pr;
end $$;

create function public.save_team_settings(p_rule text, p_max_open_leads int) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := (select private.my_business_id());
begin
  if not (select private.is_active()) or (select private.my_role()) is distinct from 'business_admin' or b is null then
    raise exception 'Only a business admin can change team settings' using errcode = '42501';
  end if;
  update public.businesses set assignment_rule = p_rule, max_open_leads = p_max_open_leads where id = b;
  insert into public.audit_events (business_id, actor_id, action, target)
  values (b, auth.uid(), 'Changed lead sharing', p_rule || ' · up to ' || p_max_open_leads || ' open leads');
end $$;

-- The team with what lives in Supabase Auth (e-mail, two-step, last sign-in): admins and managers of the business only.
create function public.business_team()
returns table (id uuid, name text, email text, role text, status text, mfa_enabled boolean, last_sign_in_at timestamptz, open_leads int)
language plpgsql stable security definer set search_path = '' as $$
declare b uuid := (select private.my_business_id());
begin
  if not (select private.is_active()) or (select private.my_role()) not in ('business_admin', 'sales_manager') or b is null then
    raise exception 'Only admins and managers can see the team' using errcode = '42501';
  end if;
  return query
  select p.id, p.full_name, u.email::text, p.role, p.status,
         exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified'), u.last_sign_in_at,
         (select count(*)::int from public.leads l where l.owner_id = p.id and l.stage <> 'booking')
  from public.profiles p left join auth.users u on u.id = p.id
  where p.business_id = b order by p.full_name;
end $$;

-- Lead and booking counts per project, over every lead of the business (not only those the caller may open), for project cards.
create function public.project_counts(p_ids uuid[])
returns table (project_id uuid, leads int, bookings int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select private.is_active()) then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  return query
  select l.project_id, count(*)::int, (count(*) filter (where l.stage = 'booking'))::int
  from public.leads l join public.projects p on p.id = l.project_id
  where l.project_id = any (p_ids) and ((select private.my_role()) = 'super_admin' or p.business_id = (select private.my_business_id()))
  group by l.project_id;
end $$;
revoke execute on function public.project_counts(uuid[]) from public, anon;
grant execute on function public.project_counts(uuid[]) to authenticated;

-- Audit helper for security-invoker functions (callers cannot insert audit rows themselves).
create function private.audit(p_business uuid, p_action text, p_target text, p_severity text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  -- Any signed-in session can reach this helper, so it checks for itself: an active business admin, own business only.
  if not (select private.is_active()) or (select private.my_role()) is distinct from 'business_admin'
     or p_business is distinct from (select private.my_business_id()) then
    raise exception 'Not allowed to write audit entries' using errcode = '42501';
  end if;
  insert into public.audit_events (business_id, actor_id, action, target, severity) values (p_business, auth.uid(), p_action, p_target, p_severity);
end $$;
revoke all on function private.audit(uuid, text, text, text) from public;
grant execute on function private.audit(uuid, text, text, text) to authenticated;

revoke execute on function public.create_project(text, text, text, text, text, text, text, jsonb), public.save_team_settings(text, int),
  public.business_team() from public, anon;
grant execute on function public.create_project(text, text, text, text, text, text, text, jsonb), public.save_team_settings(text, int),
  public.business_team() to authenticated;
