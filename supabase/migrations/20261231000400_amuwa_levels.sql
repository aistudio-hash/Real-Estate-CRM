-- Amuwa's own people (role super_admin) get a level, and need a second code to sign in (owner's request, 31 Dec 2026):
--   full      everything, as every Super Admin until now; somebody without a level written down is "full"
--   billing   the list of clients and, once they are in the database, their bills. Never a client's leads, people or projects
--   projects  their own clients only: the workspace, website requests, acting on behalf. No bills, no stopping access
-- The second code: a password alone shows an Amuwa person nothing. Everybody at a client keeps signing in with a password (17 Dec 2026).
-- BEFORE running this on a system in use: the Amuwa people sign in once more with their password and are asked to set up an authenticator.
-- Safe to run twice. Works with the app from before it (that app already asks for the code when the database wants one).
-- Rollback: private.mfa_satisfied from 20261217000300; the policies and functions below from the files named at their first definition.

alter table public.profiles add column if not exists amuwa_access text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_amuwa_access_check') then
    alter table public.profiles add constraint profiles_amuwa_access_check
      check (amuwa_access is null or (role = 'super_admin' and amuwa_access in ('full', 'billing', 'projects')));
  end if;
end $$;
create table if not exists public.amuwa_clients (
  user_id uuid not null references public.profiles (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade,
  primary key (user_id, business_id));
create index if not exists amuwa_clients_business_id_idx on public.amuwa_clients (business_id);
alter table public.amuwa_clients enable row level security;  -- no policy and no grant: only the functions below read it
revoke all on public.amuwa_clients from public, anon, authenticated;

-- ── The second code ──
create or replace function private.mfa_satisfied() returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
    or not exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin')) $$;

-- ── What an Amuwa person may see ──
/* The person's level, also while acting for a client; null for everyone else. */
create or replace function private.amuwa_level() returns text language sql stable security definer set search_path = '' as $$
  select coalesce(p.amuwa_access, 'full') from public.profiles p where p.id = auth.uid() and p.role = 'super_admin' $$;
/* Every client. While acting for one client that one is the whole world, so this is false then (private.my_role answers business_admin). */
create or replace function private.sees_all() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select private.my_role()) = 'super_admin' and (select private.amuwa_level()) = 'full', false) $$;
/* The clients of a "projects" person. An array, so a rule reads it once per query and not once per row. */
create or replace function private.my_clients() returns uuid[] language sql stable security definer set search_path = '' as $$
  select case when (select private.my_role()) = 'super_admin' and (select private.amuwa_level()) = 'projects'
    then array(select a.business_id from public.amuwa_clients a where a.user_id = auth.uid()) else '{}'::uuid[] end $$;
create or replace function private.oversees(p_business uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select private.sees_all()) or p_business = any ((select private.my_clients())::uuid[]), false) $$;

/* Refuses unless the caller is an Amuwa person of one of these levels, not acting for a client, and (for "projects") it is their client. */
create or replace function private.require_amuwa(p_levels text[], p_business uuid default null) returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select private.is_active()) or (select private.acting_business()) is not null
     or not coalesce((select private.amuwa_level()) = any (p_levels), false)
     or ((select private.amuwa_level()) = 'projects' and p_business is not null and not private.oversees(p_business)) then
    raise exception 'Only the Super Admin can do this, and not while acting for a business' using errcode = '42501';
  end if;
end $$;
-- Everything that asked for a Super Admin now asks for full access, unless it is opened to a level below.
create or replace function private.require_platform() returns void language plpgsql stable security definer set search_path = '' as $$
begin perform private.require_amuwa(array['full']); end $$;

-- Acting stops by itself when the client is no longer theirs.
create or replace function private.acting_business() returns uuid language sql stable security definer set search_path = '' as $$
  select a.business_id from public.acting_sessions a
  join public.profiles p on p.id = a.user_id and p.role = 'super_admin'
  join public.businesses b on b.id = a.business_id and b.status = 'active'
  where a.user_id = auth.uid() and a.expires_at > now()
    and (coalesce(p.amuwa_access, 'full') = 'full'
      or (p.amuwa_access = 'projects' and exists (select 1 from public.amuwa_clients c where c.user_id = p.id and c.business_id = a.business_id))) $$;

revoke execute on function private.require_amuwa(text[], uuid) from public, anon, authenticated;
grant execute on function private.amuwa_level(), private.sees_all(), private.my_clients(), private.oversees(uuid) to authenticated;

-- ── Row level security: "is a Super Admin" becomes "sees this client" ──
do $$
declare p record; rule text; old constant text := '(( SELECT private.my_role() AS my_role) = ''super_admin''::text)'; col text;
begin
  for p in select * from pg_policies where position(old in coalesce(qual, '')) > 0 and schemaname in ('public', 'storage') loop
    col := case when p.schemaname = 'storage' then '(storage.foldername(name))[1]' when p.tablename = 'businesses' then 'id' else 'business_id' end;
    rule := case
      when p.policyname like 'client_onboarding%' then '(select private.sees_all())'
      when p.schemaname = 'storage' then '((select private.sees_all()) or ' || col || ' = any ((select private.my_clients())::text[]))'
      -- Billing people need the clients' names, nothing else of them.
      when p.tablename = 'businesses' then '((select private.sees_all()) or id = any ((select private.my_clients())::uuid[]) or ((select private.amuwa_level()) = ''billing''))'
      else '((select private.sees_all()) or ' || col || ' = any ((select private.my_clients())::uuid[]))' end;
    execute format('alter policy %I on %I.%I using (%s)', p.policyname, p.schemaname, p.tablename, replace(p.qual, old, rule));
  end loop;
end $$;

-- ── Functions that let every Super Admin through ──
do $$
declare f record; def text; made text; super constant text := '\(select private\.my_role\(\)\) = ''super_admin''';
begin
  for f in select * from (values
    ('private.can_see_lead(uuid,uuid)', super, '(select private.oversees(p_business))'),
    ('private.website_project(uuid,boolean)', super, 'private.oversees(b)'),
    ('public.project_flats(uuid)', super, 'private.oversees(b)'),
    ('public.project_counts(uuid[])', super, '(select private.sees_all()) or p.business_id = any ((select private.my_clients())::uuid[])'),
    ('public.business_report(text,uuid)', super || ' then p_business', '(select private.my_role()) = ''super_admin'' then (case when private.oversees(p_business) then p_business end)'),
    ('public.team_performance_report(integer,uuid)', super || ' then p_business', '(select private.my_role()) = ''super_admin'' then (case when private.oversees(p_business) then p_business end)'),
    ('public.crocodial_call_report(integer,uuid)', super || ' then p_business', '(select private.my_role()) = ''super_admin'' then (case when private.oversees(p_business) then p_business end)'),
    ('public.set_sending_mode(text,text[])', '\(select private\.real_role\(\)\) is distinct from ''super_admin''', '(select private.amuwa_level()) is distinct from ''full''')
  ) v(name, old, new) loop
    def := pg_get_functiondef(f.name::regprocedure);
    if position(f.new in def) > 0 then continue; end if;
    made := regexp_replace(def, f.old, f.new, 'g');
    if made = def then raise exception '% is not the expected version', f.name; end if;
    execute made;
  end loop;
end $$;

create or replace function public.platform_businesses()
returns table (id uuid, name text, city text, status text, legal_name text, plan text, owner_name text, owner_email text, languages text[],
               suspended_reason text, created_at timestamptz, people int, projects int, leads_this_month int)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_amuwa(array['full', 'billing', 'projects']);
  return query
  select b.id, b.name, b.city, b.status, b.legal_name, b.plan, b.owner_name, b.owner_email, b.languages, b.suspended_reason, b.created_at,
         (select count(*)::int from public.profiles p where p.business_id = b.id),
         (select count(*)::int from public.projects p where p.business_id = b.id),
         (select count(*)::int from public.leads l where l.business_id = b.id and l.created_at >= date_trunc('month', now()))
  from public.businesses b
  where (select private.amuwa_level()) <> 'projects' or b.id = any ((select private.my_clients())::uuid[]) order by b.name;
end $$;

create or replace function public.platform_users(p_business uuid)
returns table (id uuid, name text, email text, role text, business_id uuid, status text, mfa_enabled boolean, last_sign_in_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_amuwa(case when p_business is null then array['full'] else array['full', 'projects'] end, p_business);
  return query
  select p.id, p.full_name, u.email::text, p.role, p.business_id, p.status,
         exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified'), u.last_sign_in_at
  from public.profiles p left join auth.users u on u.id = p.id
  where p_business is null or p.business_id = p_business
  order by p.full_name;
end $$;

create or replace function public.platform_website_requests() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_amuwa(array['full', 'projects']);
  return (select coalesce(jsonb_agg(x.r order by x.closed, x.at desc), '[]') from (
    select r.status = 'done' as closed, r.updated_at as at, jsonb_build_object('id', r.id, 'kind', r.kind, 'status', r.status, 'changes', r.changes, 'note', r.note,
      'by', coalesce(p.full_name, ''), 'at', r.updated_at, 'business', b.name, 'projectId', j.id, 'project', j.name, 'websiteUrl', coalesce(j.website_url, '')) as r
    from public.website_requests r join public.projects j on j.id = r.project_id join public.businesses b on b.id = j.business_id
    left join public.profiles p on p.id = r.requested_by
    where (select private.sees_all()) or b.id = any ((select private.my_clients())::uuid[])
    order by closed, r.updated_at desc limit 300) x);
end $$;

-- These two only change who may call them: the first line of the function.
do $$
declare f record; def text; made text;
begin
  for f in select * from (values
    ('public.set_website_request(uuid,text,text)', 'perform private.require_amuwa(array[''full'', ''projects''], (select j2.business_id from public.website_requests r2 join public.projects j2 on j2.id = r2.project_id where r2.id = p_request));'),
    ('public.start_acting(uuid,text)', 'perform private.require_amuwa(array[''full'', ''projects''], p_business);')
  ) v(name, new) loop
    def := pg_get_functiondef(f.name::regprocedure);
    if position(f.new in def) > 0 then continue; end if;
    made := replace(def, 'perform private.require_platform();', f.new);
    if made = def then raise exception '% is not the expected version', f.name; end if;
    execute made;
  end loop;
end $$;

-- What the API tells the screens about the signed-in person: also the level and the clients.
drop function if exists public.api_session();
create function public.api_session() returns table (user_id uuid, business_id uuid, role text, full_name text, email text, user_status text, business_status text,
  aal text, mfa_required boolean, has_factor boolean, mfa_satisfied boolean, real_role text, acting_business_id uuid, acting_until timestamptz, access text, client_ids uuid[])
language sql stable security definer set search_path = '' as $$
  select p.id, coalesce(a.business_id, p.business_id), case when a.business_id is not null then 'business_admin' else p.role end,
         p.full_name, u.email::text, p.status, coalesce(ab.status, b.status),
         coalesce(auth.jwt() ->> 'aal', 'aal1'),
         p.role = 'super_admin',
         exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified'),
         private.mfa_satisfied(),
         p.role, a.business_id, a.expires_at, private.amuwa_level(),
         case when p.role = 'super_admin' then array(select c.business_id from public.amuwa_clients c where c.user_id = p.id) end
  from public.profiles p
  left join public.businesses b on b.id = p.business_id
  left join public.acting_sessions a on a.user_id = p.id and a.business_id = private.acting_business()
  left join public.businesses ab on ab.id = a.business_id
  left join auth.users u on u.id = p.id
  where p.id = auth.uid() $$;
revoke execute on function public.api_session() from public, anon;
grant execute on function public.api_session() to authenticated;

-- ── Amuwa's team ──
alter table public.team_invites alter column business_id drop not null, add column if not exists amuwa_access text, add column if not exists amuwa_clients uuid[] not null default '{}';
alter table public.team_invites drop constraint if exists team_invites_role_check, drop constraint if exists team_invites_amuwa_check;
alter table public.team_invites add constraint team_invites_role_check check (role in ('business_admin', 'sales_manager', 'sales_executive', 'super_admin')),
  -- An invite can make somebody an Amuwa person only without a client and with a level written down.
  add constraint team_invites_amuwa_check check ((role = 'super_admin') = (business_id is null) and (role = 'super_admin') = (amuwa_access is not null)
    and (amuwa_access is null or amuwa_access in ('full', 'billing', 'projects')));

create or replace function public.amuwa_team() returns table (id uuid, name text, email text, access text, client_ids uuid[], status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_platform();
  return query
  select p.id, p.full_name, u.email::text, coalesce(p.amuwa_access, 'full'), array(select c.business_id from public.amuwa_clients c where c.user_id = p.id),
         case p.status when 'active' then 'active' else 'disabled' end
  from public.profiles p left join auth.users u on u.id = p.id where p.role = 'super_admin'
  union all
  select i.id, i.full_name, i.email, i.amuwa_access, i.amuwa_clients, 'invited' from public.team_invites i where i.role = 'super_admin' and i.status <> 'sent'
  order by 2;
end $$;

create or replace function public.invite_amuwa_member(p_name text, p_email text, p_access text, p_clients uuid[]) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare e text := lower(btrim(p_email)); new_id uuid;
begin
  perform private.require_platform();
  if p_access is null or p_access not in ('full', 'billing', 'projects') then raise exception 'Pick a level' using errcode = '22023', hint = 'FIELD:access'; end if;
  if length(btrim(coalesce(p_name, ''))) not between 2 and 60 then raise exception 'Enter the person''s name' using errcode = '22023', hint = 'FIELD:name'; end if;
  if e is null or e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a full e-mail address' using errcode = '22023', hint = 'FIELD:email'; end if;
  if exists (select 1 from auth.users u where lower(u.email) = e) or exists (select 1 from public.team_invites i where i.email = e and i.status in ('queued', 'sending')) then
    raise exception 'This address already has an account or an invite' using errcode = '22023', hint = 'FIELD:email';
  end if;
  delete from public.team_invites i where i.role = 'super_admin' and i.email = e and i.status = 'failed';  -- this one takes its place
  insert into public.team_invites (business_id, email, full_name, role, invited_by, amuwa_access, amuwa_clients)
  values (null, e, btrim(p_name), 'super_admin', auth.uid(), p_access,
          case when p_access = 'projects' then array(select b.id from public.businesses b where b.id = any (coalesce(p_clients, '{}'))) else '{}' end) returning id into new_id;
  insert into public.audit_events (business_id, actor_id, action, target, severity) values (null, auth.uid(), 'Invited to the Amuwa team', e || ' · ' || p_access, 'critical');
  return new_id;
end $$;

-- Changes a person's level and clients, or turns them off or on. An invite that has not gone out can be changed or, turned off, taken back.
create or replace function public.set_amuwa_member(p_id uuid, p_access text, p_clients uuid[], p_active boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare m public.profiles; i public.team_invites; clients uuid[]; who text;
begin
  perform private.require_platform();
  if p_access is null or p_access not in ('full', 'billing', 'projects') then raise exception 'Pick a level' using errcode = '22023', hint = 'FIELD:access'; end if;
  clients := case when p_access = 'projects' then array(select b.id from public.businesses b where b.id = any (coalesce(p_clients, '{}'))) else '{}' end;
  perform pg_advisory_xact_lock(hashtext('amuwa_team'));  -- two people at once cannot remove each other as the last one with full access
  select * into m from public.profiles p where p.id = p_id and p.role = 'super_admin' for update;
  if m.id is null then
    select * into i from public.team_invites t where t.id = p_id and t.role = 'super_admin' and t.status in ('queued', 'failed') for update;
    if i.id is null then raise exception 'Person not found' using hint = 'NOT_FOUND'; end if;
    if p_active is false then delete from public.team_invites t where t.id = i.id;
    else update public.team_invites t set amuwa_access = p_access, amuwa_clients = clients where t.id = i.id; end if;
    who := i.email;
  else
    if (p_access <> 'full' or p_active is false) and not exists (select 1 from public.profiles p where p.role = 'super_admin' and p.id <> m.id and p.status = 'active' and coalesce(p.amuwa_access, 'full') = 'full') then
      raise exception 'At least one active person needs full access' using errcode = '22023';
    end if;
    update public.profiles set amuwa_access = p_access, status = case when p_active is null then status when p_active then 'active' else 'suspended' end where id = m.id;
    delete from public.amuwa_clients c where c.user_id = m.id and c.business_id <> all (clients);
    insert into public.amuwa_clients (user_id, business_id) select m.id, x from unnest(clients) x on conflict do nothing;
    who := m.full_name;
  end if;
  insert into public.audit_events (business_id, actor_id, action, target, severity)
  values (null, auth.uid(), case when p_active is false then 'Removed Amuwa access' else 'Changed Amuwa access' end, who || ' · ' || p_access, 'critical');
end $$;

-- The invite job, now also for Amuwa's people: the inviter must still have full access, and the account gets its level and clients.
create or replace function public.finish_invite(p_invite uuid, p_user uuid, p_error text) returns void language plpgsql volatile security definer set search_path = '' as $$
declare i public.team_invites;
begin
  select * into i from public.team_invites t where t.id = p_invite for update;
  if i.id is null then return; end if;
  if p_error is not null then  -- try again later; give up after 5 tries
    update public.team_invites set status = case when i.attempts >= 5 then 'failed' else 'queued' end, last_error = left(p_error, 300) where id = p_invite;
    return;
  end if;
  insert into public.profiles (id, business_id, full_name, role, amuwa_access) values (p_user, i.business_id, i.full_name, i.role, i.amuwa_access)
  on conflict (id) do nothing;
  if not found then  -- that account already belongs somewhere: never move it
    update public.team_invites set status = 'failed', last_error = 'This account is already on the FMS' where id = p_invite;
    return;
  end if;
  insert into public.amuwa_clients (user_id, business_id) select p_user, b.id from public.businesses b where b.id = any (i.amuwa_clients) on conflict do nothing;
  update public.team_invites set status = 'sent', user_id = p_user, sent_at = now(), last_error = null where id = p_invite;
end $$;
do $$
declare def text := pg_get_functiondef('public.claim_invites(integer)'::regprocedure); made text;
begin
  if def ~ 'amuwa_access' then return; end if;
  made := replace(def, 'where t.status in (''queued'', ''sending'') and not exists (',
    'where t.status in (''queued'', ''sending'') and not (t.role = ''super_admin'' and exists (select 1 from public.profiles p where p.id = t.invited_by'
    ' and p.status = ''active'' and p.role = ''super_admin'' and coalesce(p.amuwa_access, ''full'') = ''full'')) and not exists (');
  if made = def then raise exception 'claim_invites is not the expected version'; end if;
  execute made;
end $$;

revoke execute on function public.amuwa_team(), public.invite_amuwa_member(text, text, text, uuid[]), public.set_amuwa_member(uuid, text, uuid[], boolean) from public, anon;
grant execute on function public.amuwa_team(), public.invite_amuwa_member(text, text, text, uuid[]), public.set_amuwa_member(uuid, text, uuid[], boolean) to authenticated;
