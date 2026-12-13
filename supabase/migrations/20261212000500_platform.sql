-- Plan 3: the Super Admin governs businesses and people, and changes data inside a business only while "acting on behalf"
-- (reason required, one hour at most, audited under their own name).
--
-- Acting works through the two helpers every policy already uses: while acting, private.my_business_id() is that business
-- and private.my_role() is 'business_admin'. No policy is loosened; outside acting nothing changes.
--
-- Rollback: restore public.claim_lead and public.add_lead_task from 20261212000300; drop function public.start_acting(uuid, text), public.stop_acting(), public.create_business(text, text, text, text,
-- text, text, text[]), public.set_business_status(uuid, text, text), public.platform_businesses(), public.platform_users(uuid);
-- drop table public.acting_sessions; restore private.my_role() and private.my_business_id() from 20261212000100; restore
-- public.api_session() from 20261212000400; alter table public.businesses drop the added columns.

alter table public.businesses
  add column legal_name text,
  add column plan text not null default 'Standard' check (plan in ('Standard', 'Growth', 'Enterprise')),
  add column owner_name text,
  add column owner_email text,
  add column languages text[] not null default array['English', 'Hindi'],
  add column suspended_reason text;

create table public.acting_sessions (
  user_id uuid primary key references public.profiles on delete cascade,
  business_id uuid not null references public.businesses on delete cascade,
  reason text not null,
  started_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '1 hour'
);
create index acting_sessions_business_id_idx on public.acting_sessions (business_id);
alter table public.acting_sessions enable row level security;
revoke all on public.acting_sessions from anon, authenticated;  -- only the functions below touch it

-- The person's own role, ignoring acting: platform powers are checked against this.
create function private.real_role() returns text language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = auth.uid() $$;

create function private.acting_business() returns uuid language sql stable security definer set search_path = '' as $$
  select a.business_id from public.acting_sessions a
  join public.profiles p on p.id = a.user_id and p.role = 'super_admin'
  join public.businesses b on b.id = a.business_id and b.status = 'active'
  where a.user_id = auth.uid() and a.expires_at > now() $$;

create or replace function private.my_role() returns text language sql stable security definer set search_path = '' as $$
  select case when p.role = 'super_admin' and (select private.acting_business()) is not null then 'business_admin' else p.role end
  from public.profiles p where p.id = auth.uid() $$;
create or replace function private.my_business_id() returns uuid language sql stable security definer set search_path = '' as $$
  select coalesce((select private.acting_business()), business_id) from public.profiles where id = auth.uid() $$;

revoke all on function private.real_role(), private.acting_business() from public;
grant execute on function private.real_role(), private.acting_business() to authenticated;

-- A Super Admin who is not acting, with a verified session.
create function private.require_platform() returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select private.is_active()) or (select private.real_role()) is distinct from 'super_admin'
     or (select private.acting_business()) is not null then
    raise exception 'Only the Super Admin can do this, and not while acting for a business' using errcode = '42501';
  end if;
end $$;
revoke all on function private.require_platform() from public;
grant execute on function private.require_platform() to authenticated;

-- ── Businesses ──
create function public.create_business(p_name text, p_city text, p_legal_name text, p_plan text, p_owner_name text,
                                       p_owner_email text, p_languages text[])
returns public.businesses language plpgsql volatile security definer set search_path = '' as $$
declare b public.businesses;
begin
  perform private.require_platform();
  if length(trim(coalesce(p_name, ''))) < 2 or length(trim(coalesce(p_city, ''))) < 2 then
    raise exception 'Give the business a name and a city' using errcode = '22023';
  end if;
  insert into public.businesses (name, city, legal_name, plan, owner_name, owner_email, languages)
  values (trim(p_name), trim(p_city), nullif(trim(p_legal_name), ''), coalesce(p_plan, 'Standard'), nullif(trim(p_owner_name), ''),
          nullif(lower(trim(p_owner_email)), ''), coalesce(p_languages, array['English', 'Hindi']))
  returning * into b;
  insert into public.audit_events (business_id, actor_id, action, target) values (b.id, auth.uid(), 'Added business', b.name);
  return b;
end $$;

create function public.set_business_status(p_business uuid, p_status text, p_reason text)
returns public.businesses language plpgsql volatile security definer set search_path = '' as $$
declare b public.businesses;
begin
  perform private.require_platform();
  if p_status not in ('active', 'suspended') then raise exception 'Unknown status' using errcode = '22023'; end if;
  if p_status = 'suspended' and length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Say why the business is suspended' using errcode = '22023';
  end if;
  update public.businesses set status = p_status, suspended_reason = case when p_status = 'suspended' then trim(p_reason) end
  where id = p_business returning * into b;
  if b.id is null then raise exception 'Business not found' using hint = 'NOT_FOUND'; end if;
  insert into public.audit_events (business_id, actor_id, action, target, severity)
  values (b.id, auth.uid(), case when p_status = 'suspended' then 'Suspended business' else 'Reactivated business' end,
          b.name || coalesce(' · ' || b.suspended_reason, ''), case when p_status = 'suspended' then 'critical' else 'info' end);
  return b;
end $$;

-- ── Platform lists ──
create function public.platform_businesses()
returns table (id uuid, name text, city text, status text, legal_name text, plan text, owner_name text, owner_email text,
               languages text[], suspended_reason text, created_at timestamptz, people int, projects int, leads_this_month int)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_platform();
  return query
  select b.id, b.name, b.city, b.status, b.legal_name, b.plan, b.owner_name, b.owner_email, b.languages, b.suspended_reason, b.created_at,
         (select count(*)::int from public.profiles p where p.business_id = b.id),
         (select count(*)::int from public.projects p where p.business_id = b.id),
         (select count(*)::int from public.leads l where l.business_id = b.id and l.created_at >= date_trunc('month', now()))
  from public.businesses b order by b.name;
end $$;

create function public.platform_users(p_business uuid)
returns table (id uuid, name text, email text, role text, business_id uuid, status text, mfa_enabled boolean, last_sign_in_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_platform();
  return query
  select p.id, p.full_name, u.email::text, p.role, p.business_id, p.status,
         exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified'), u.last_sign_in_at
  from public.profiles p left join auth.users u on u.id = p.id
  where p_business is null or p.business_id = p_business
  order by p.full_name;
end $$;

-- ── Acting on behalf ──
create function public.start_acting(p_business uuid, p_reason text)
returns public.acting_sessions language plpgsql volatile security definer set search_path = '' as $$
declare a public.acting_sessions; b_name text;
begin
  perform private.require_platform();
  if length(trim(coalesce(p_reason, ''))) < 5 then raise exception 'Say why you are acting for this business' using errcode = '22023'; end if;
  select name into b_name from public.businesses where id = p_business and status = 'active';
  if b_name is null then raise exception 'Business not found or suspended' using hint = 'NOT_FOUND'; end if;
  insert into public.acting_sessions (user_id, business_id, reason) values (auth.uid(), p_business, trim(p_reason))
  on conflict (user_id) do update set business_id = excluded.business_id, reason = excluded.reason, started_at = now(),
                                      expires_at = now() + interval '1 hour'
  returning * into a;
  insert into public.audit_events (business_id, actor_id, action, target, severity)
  values (p_business, auth.uid(), 'Started acting on behalf', b_name || ' · ' || a.reason, 'warning');
  return a;
end $$;

-- Not gated by is_active() on purpose: it only removes the caller's own row, and sign-out calls it in any state.
create function public.stop_acting() returns void language plpgsql volatile security definer set search_path = '' as $$
declare a public.acting_sessions;
begin
  delete from public.acting_sessions where user_id = auth.uid() returning * into a;
  if a.user_id is not null then
    insert into public.audit_events (business_id, actor_id, action, target, severity)
    values (a.business_id, auth.uid(), 'Stopped acting on behalf', (select name from public.businesses where id = a.business_id), 'warning');
  end if;
end $$;

revoke execute on function public.create_business(text, text, text, text, text, text, text[]), public.set_business_status(uuid, text, text),
  public.platform_businesses(), public.platform_users(uuid), public.start_acting(uuid, text), public.stop_acting() from public, anon;
grant execute on function public.create_business(text, text, text, text, text, text, text[]), public.set_business_status(uuid, text, text),
  public.platform_businesses(), public.platform_users(uuid), public.start_acting(uuid, text), public.stop_acting() to authenticated;

-- Acting gives a Super Admin a business admin's powers, never a place in the team: they cannot own leads or tasks.
create or replace function public.claim_lead(p_lead uuid) returns uuid language plpgsql security definer set search_path = '' as $$
declare claimed uuid;
begin
  if not (select private.is_active()) or (select private.my_role()) not in ('business_admin', 'sales_manager', 'sales_executive')
     or (select private.real_role()) = 'super_admin' then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.leads set owner_id = auth.uid()
  where id = p_lead and owner_id is null and business_id = (select private.my_business_id())
  returning id into claimed;
  if claimed is null then
    if exists (select 1 from public.leads where id = p_lead and business_id = (select private.my_business_id())) then
      raise exception 'This lead was just taken by someone else' using hint = 'ALREADY_TAKEN';
    end if;
    raise exception 'Lead not found' using hint = 'NOT_FOUND';
  end if;
  return claimed;
end $$;

create or replace function public.add_lead_task(p_lead uuid, p_title text, p_due date) returns public.lead_tasks language plpgsql security definer set search_path = '' as $$
declare l public.leads := private.visible_lead(p_lead); t public.lead_tasks;
begin
  insert into public.lead_tasks (business_id, lead_id, title, due, owner_id)
  values (l.business_id, l.id, p_title, p_due, case when (select private.real_role()) = 'super_admin' then null else auth.uid() end)
  returning * into t;
  return t;
end $$;

-- The direct insert path stays closed to everyone but the functions above.
drop policy businesses_insert on public.businesses;
drop policy businesses_update on public.businesses;
revoke insert, update on public.businesses from authenticated;

-- ── api_session: the role and business the API should use (acting included), and the acting details ──
drop function public.api_session();
create function public.api_session()
returns table (user_id uuid, business_id uuid, role text, full_name text, email text, user_status text, business_status text,
               aal text, mfa_required boolean, has_factor boolean, mfa_satisfied boolean,
               real_role text, acting_business_id uuid, acting_until timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.id, coalesce(a.business_id, p.business_id), case when a.business_id is not null then 'business_admin' else p.role end,
         p.full_name, u.email::text, p.status, coalesce(ab.status, b.status),
         coalesce(auth.jwt() ->> 'aal', 'aal1'),
         p.role in ('super_admin', 'business_admin'),
         exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified'),
         private.mfa_satisfied(),
         p.role, a.business_id, a.expires_at
  from public.profiles p
  left join public.businesses b on b.id = p.business_id
  -- Same rule as private.acting_business(): an expired session, or a business suspended meanwhile, means not acting.
  left join (public.acting_sessions a join public.businesses ab on ab.id = a.business_id and ab.status = 'active')
    on a.user_id = p.id and p.role = 'super_admin' and a.expires_at > now()
  left join auth.users u on u.id = p.id
  where p.id = auth.uid()
$$;
revoke execute on function public.api_session() from public, anon;
grant execute on function public.api_session() to authenticated;
