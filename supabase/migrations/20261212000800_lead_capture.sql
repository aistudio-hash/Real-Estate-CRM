-- Phase 2: lead capture. Each source has a private address and a secret (stored as a hash); leads arrive through
-- capture_lead(), which anyone may call but which does nothing without the right secret. Raw payloads are kept 30 days.
-- Rollback: drop function public.capture_lead(uuid, text, jsonb), public.create_lead_source(text, uuid), public.deactivate_lead_source(uuid), public.lead_source_stats(),
-- private.assign_captured(uuid), private.source_channel(text), private.purge_capture_events(); drop table public.capture_events,
-- public.lead_sources; restore private.lead_audit from 20261212000300_leads.sql.

create function private.source_channel(p_name text) returns text language sql immutable set search_path = '' as $$
  select case when p_name in ('99acres', 'MagicBricks', 'Housing.com') then 'Portal' when p_name in ('Meta Ads', 'Google Ads') then 'Ads'
              when p_name in ('3D website', 'Website chat') then 'Website' when p_name = 'Reference' then 'Referral' else 'Offline' end $$;

create table public.lead_sources (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  name text not null check (name in ('3D website', 'Meta Ads', '99acres', 'Google Ads', 'MagicBricks', 'Housing.com', 'Website chat')),
  project_id uuid references public.projects on delete set null,
  secret_hash text not null,
  active boolean not null default true,
  last_lead_at timestamptz,
  created_at timestamptz not null default now()
);
create index lead_sources_business_id_idx on public.lead_sources (business_id);
create index lead_sources_project_id_idx on public.lead_sources (project_id);
alter table public.lead_sources enable row level security;
revoke all on public.lead_sources from anon, authenticated;
-- Everyone in the business sees its sources; nobody reads the secret's hash back.
grant select (id, business_id, name, project_id, active, last_lead_at, created_at) on public.lead_sources to authenticated;
create policy lead_sources_read on public.lead_sources for select to authenticated using (
  (select private.is_active()) and ((select private.my_role()) = 'super_admin' or business_id = (select private.my_business_id())));

create table public.capture_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  source_id uuid not null references public.lead_sources on delete cascade,
  received_at timestamptz not null default now(),
  payload jsonb not null,
  result text not null check (result in ('created', 'duplicate', 'refused', 'invalid')),
  lead_id uuid references public.leads on delete set null
);
create index capture_events_source_received_idx on public.capture_events (source_id, received_at desc);
create index capture_events_business_id_idx on public.capture_events (business_id);
create index capture_events_lead_id_idx on public.capture_events (lead_id);
alter table public.capture_events enable row level security;
revoke all on public.capture_events from anon, authenticated;  -- support reads them with the service role only

-- A captured lead is written as "Lead capture" in its history, not as a person.
create or replace function private.lead_audit() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  captured boolean := current_setting('fms.capture', true) = '1';  -- set only inside capture_lead
  actor_name text := coalesce((select full_name from public.profiles where id = auth.uid()), case when captured then 'Lead capture' else 'System' end);
  stage_label jsonb := '{"acquisition":"New","awareness":"Contacted","qualification":"Qualifying","sales_conversation":"In discussion","site_visit":"Site visit","negotiation":"Negotiation","booking":"Booked"}';
begin
  if tg_op = 'INSERT' then
    insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title)
    values (new.business_id, new.id, 'created', auth.uid(), actor_name,
            case when captured then 'Received from ' || new.source else 'Added manually · ' || new.source end);
    insert into public.audit_events (business_id, actor_id, action, target) values (new.business_id, auth.uid(), 'Created lead', new.customer_name);
    return new;
  end if;
  if new.stage is distinct from old.stage then
    insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title, meta)
    values (new.business_id, new.id, 'stage', auth.uid(), actor_name, 'Moved to ' || (stage_label ->> new.stage),
            jsonb_build_object('from', old.stage, 'to', new.stage));
  end if;
  if new.owner_id is distinct from old.owner_id then
    insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title)
    values (new.business_id, new.id, 'assignment', auth.uid(), actor_name,
            coalesce('Assigned to ' || (select full_name from public.profiles where id = new.owner_id), 'Moved to the unassigned pool'));
  end if;
  if (new.customer_name, new.email, new.language, new.project_id, new.source, new.requirements)
     is distinct from (old.customer_name, old.email, old.language, old.project_id, old.source, old.requirements) then
    insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title)
    values (new.business_id, new.id, 'edit', auth.uid(), actor_name, 'Details updated');
  end if;
  insert into public.audit_events (business_id, actor_id, action, target) values (new.business_id, auth.uid(), 'Updated lead', new.customer_name);
  return new;
end $$;

-- The business admin adds a source and gets its secret once.
create function public.create_lead_source(p_name text, p_project uuid) returns table (id uuid, secret text)
language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := (select private.my_business_id()); raw text := encode(extensions.gen_random_bytes(32), 'hex'); new_id uuid;
begin
  if not (select private.is_active()) or (select private.my_role()) is distinct from 'business_admin' or b is null then
    raise exception 'Only a business admin can add lead sources' using errcode = '42501';
  end if;
  if p_project is not null and not exists (select 1 from public.projects p where p.id = p_project and p.business_id = b) then
    raise exception 'Pick one of your projects' using errcode = '22023';
  end if;
  insert into public.lead_sources (business_id, name, project_id, secret_hash)
  values (b, p_name, p_project, encode(extensions.digest(raw, 'sha256'), 'hex')) returning lead_sources.id into new_id;
  insert into public.audit_events (business_id, actor_id, action, target, severity) values (b, auth.uid(), 'Added lead source', p_name, 'warning');
  return query select new_id, raw;
end $$;

-- Turning a source off stops its secret working at once (for a leaked secret: turn off, then connect a new one).
create function public.deactivate_lead_source(p_source uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := (select private.my_business_id());
begin
  if not (select private.is_active()) or (select private.my_role()) is distinct from 'business_admin' or b is null then
    raise exception 'Only a business admin can turn off lead sources' using errcode = '42501';
  end if;
  update public.lead_sources set active = false where id = p_source and business_id = b;
  if not found then raise exception 'Source not found' using errcode = '22023'; end if;
  insert into public.audit_events (business_id, actor_id, action, target, severity)
  values (b, auth.uid(), 'Turned off lead source', (select name from public.lead_sources where id = p_source), 'warning');
end $$;

-- Taking turns: the active sales executive with the fewest open leads under the limit; a tie goes to whoever got one least recently.
create function private.assign_captured(p_business uuid) returns uuid language sql stable security definer set search_path = '' as $$
  select p.id from public.profiles p, public.businesses b
  where b.id = p_business and b.assignment_rule = 'round_robin' and p.business_id = p_business and p.role = 'sales_executive' and p.status = 'active'
    and (select count(*) from public.leads l where l.owner_id = p.id and l.stage <> 'booking') < b.max_open_leads
  order by (select count(*) from public.leads l where l.owner_id = p.id and l.stage <> 'booking'),
           (select max(l.created_at) from public.leads l where l.owner_id = p.id) nulls first, p.id
  limit 1 $$;

-- The private address. Anyone may call it; without the right secret it only records the refusal.
create function public.capture_lead(p_source uuid, p_secret text, p_payload jsonb) returns table (result text, lead_id uuid)
language plpgsql volatile security definer set search_path = '' as $$
declare s public.lead_sources; digits text; phone text; existing uuid; project uuid; created uuid; name text;
begin
  select * into s from public.lead_sources where id = p_source and active;
  if s.id is null then return query select 'refused'::text, null::uuid; return; end if;
  if s.secret_hash is distinct from encode(extensions.digest(coalesce(p_secret, ''), 'sha256'), 'hex')
     or exists (select 1 from public.businesses b where b.id = s.business_id and b.status <> 'active') then
    -- Counted, but nothing a caller without the secret sent is stored.
    insert into public.capture_events (business_id, source_id, payload, result) values (s.business_id, s.id, '{}', 'refused');
    return query select 'refused'::text, null::uuid; return;
  end if;
  -- Keep only the known fields, trimmed to size, whatever was sent (this function is reachable without the API in front).
  p_payload := jsonb_strip_nulls(jsonb_build_object('name', left(p_payload ->> 'name', 200), 'phone', left(p_payload ->> 'phone', 40),
    'email', left(p_payload ->> 'email', 200), 'project', left(p_payload ->> 'project', 120), 'message', left(p_payload ->> 'message', 2000)));
  name := trim(coalesce(p_payload ->> 'name', ''));
  digits := regexp_replace(coalesce(p_payload ->> 'phone', ''), '\D', '', 'g');
  phone := case when digits ~ '^[6-9]\d{9}$' then '+91' || digits when digits ~ '^91[6-9]\d{9}$' then '+' || digits end;
  if phone is null or length(name) < 2 or length(name) > 80 then
    insert into public.capture_events (business_id, source_id, payload, result) values (s.business_id, s.id, p_payload, 'invalid');
    return query select 'invalid'::text, null::uuid; return;
  end if;
  -- One capture at a time per phone in a business, so two posts at once can't create two leads.
  perform pg_advisory_xact_lock(hashtext(s.business_id::text || phone));
  select l.id into existing from public.leads l where l.business_id = s.business_id and l.phone_e164 = phone limit 1;
  if existing is not null then
    if not exists (select 1 from public.timeline_events t where t.lead_id = existing and t.title like 'Enquired again via %' and t.at > now() - interval '1 day') then
      insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body)
      values (s.business_id, existing, 'note', 'Lead capture', 'Enquired again via ' || s.name, left(p_payload ->> 'message', 1000));
    end if;
    insert into public.capture_events (business_id, source_id, payload, result, lead_id) values (s.business_id, s.id, p_payload, 'duplicate', existing);
    update public.lead_sources set last_lead_at = now() where id = s.id;
    return query select 'duplicate'::text, existing; return;
  end if;
  select p.id into project from public.projects p where p.business_id = s.business_id and lower(p.name) = lower(trim(p_payload ->> 'project'));
  project := coalesce(project, s.project_id, (select p.id from public.projects p where p.business_id = s.business_id order by p.created_at limit 1));
  if project is null then
    insert into public.capture_events (business_id, source_id, payload, result) values (s.business_id, s.id, p_payload, 'invalid');
    return query select 'invalid'::text, null::uuid; return;
  end if;
  perform set_config('fms.capture', '1', true);
  insert into public.leads (business_id, project_id, customer_name, phone_e164, email, source, owner_id, requirements)
  values (s.business_id, project, name, phone, nullif(left(trim(p_payload ->> 'email'), 200), ''), s.name, private.assign_captured(s.business_id),
          case when p_payload ? 'message' then jsonb_build_object('notes', left(p_payload ->> 'message', 1000)) else '{}'::jsonb end)
  returning id into created;
  perform set_config('fms.capture', '', true);
  insert into public.capture_events (business_id, source_id, payload, result, lead_id) values (s.business_id, s.id, p_payload, 'created', created);
  update public.lead_sources set last_lead_at = now() where id = s.id;
  return query select 'created'::text, created;
end $$;

-- Lead sources page: every source with leads in the last 30 days, the share qualified and the last lead; connected sources too.
create function public.lead_source_stats()
returns table (name text, channel text, status text, source_id uuid, leads_30d int, qualified_pct int, last_lead_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare b uuid := (select private.my_business_id());
begin
  if not (select private.is_active()) then raise exception 'Not signed in' using errcode = '42501'; end if;
  return query
  with counts as (
    select l.source, count(*) filter (where l.created_at > now() - interval '30 days') as n,
           count(*) filter (where l.created_at > now() - interval '30 days' and l.qualification = 'qualified') as q, max(l.created_at) as last
    from public.leads l where l.business_id = b group by l.source
  ), names as (select c.source as nm from counts c union select s.name from public.lead_sources s where s.business_id = b and s.active)
  select nm, private.source_channel(nm),
         case when exists (select 1 from public.lead_sources s where s.business_id = b and s.name = nm and s.active) then 'connected' else 'manual' end,
         (select s.id from public.lead_sources s where s.business_id = b and s.name = nm and s.active order by s.created_at desc limit 1),
         coalesce(c.n, 0)::int, (case when coalesce(c.n, 0) = 0 then 0 else round(100.0 * c.q / c.n) end)::int, c.last
  from names left join counts c on c.source = nm
  order by coalesce(c.n, 0) desc, nm;
end $$;

-- Raw payloads are kept 30 days (run daily once background jobs exist; until then by hand).
create function private.purge_capture_events() returns void language sql security definer set search_path = '' as $$
  delete from public.capture_events where received_at < now() - interval '30 days' $$;

revoke execute on function public.create_lead_source(text, uuid), public.deactivate_lead_source(uuid), public.capture_lead(uuid, text, jsonb),
  public.lead_source_stats() from public;
grant execute on function public.create_lead_source(text, uuid), public.deactivate_lead_source(uuid), public.lead_source_stats() to authenticated;
-- Only the outside (portals, ads) uses the capture address; signed-in people add leads through the app.
grant execute on function public.capture_lead(uuid, text, jsonb) to anon;
revoke execute on function public.capture_lead(uuid, text, jsonb) from authenticated;
revoke execute on function private.assign_captured(uuid), private.purge_capture_events() from public, anon, authenticated;
