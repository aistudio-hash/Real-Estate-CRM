-- Leads and everything hanging off them: timeline, tasks, audit. Row level security per business and role
-- (spec 5.2): executives see their own leads and the unassigned pool; managers and business admins see every lead
-- of their business; the Super Admin reads everything and changes nothing (acting on behalf comes later).
-- Timeline and audit rows are written by triggers, in the same statement as the change, so they can't be skipped.
-- Rollback: drop view public.lead_list; drop table public.lead_tasks, public.timeline_events, public.audit_events, public.leads cascade;
--           drop function public.find_duplicate_lead(text); drop function private.mask_phone(text), private.lead_audit() cascade;

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  project_id uuid not null references public.projects on delete restrict,
  customer_name text not null check (length(customer_name) between 2 and 80),
  phone_e164 text not null check (phone_e164 ~ '^\+91[6-9][0-9]{9}$'),
  email text,
  language text check (language in ('Hindi', 'English', 'Marathi', 'Gujarati')),
  source text not null,
  stage text not null default 'acquisition'
    check (stage in ('acquisition', 'awareness', 'qualification', 'sales_conversation', 'site_visit', 'negotiation', 'booking')),
  qualification text not null default 'new' check (qualification in ('new', 'in_progress', 'qualified', 'not_qualified')),
  automation text not null default 'not_enrolled',
  communication text not null default 'none',
  owner_id uuid references public.profiles on delete set null,
  score int not null default 40 check (score between 0 and 100),
  requirements jsonb not null default '{}',
  next_step text not null default 'First contact',
  last_activity_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Not unique: a person may save a known duplicate on purpose.
create index leads_business_phone_idx on public.leads (business_id, phone_e164);
create index leads_business_activity_idx on public.leads (business_id, last_activity_at desc);
create index leads_project_id_idx on public.leads (project_id);
create index leads_owner_id_idx on public.leads (owner_id);

create table public.timeline_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  lead_id uuid not null references public.leads on delete cascade,
  kind text not null check (kind in ('created', 'stage', 'ai_call', 'call', 'whatsapp', 'note', 'assignment', 'site_visit', 'edit')),
  actor_id uuid references public.profiles on delete set null,
  actor_name text not null,
  title text not null,
  body text,
  meta jsonb,
  at timestamptz not null default now()
);
create index timeline_events_lead_at_idx on public.timeline_events (lead_id, at desc);
create index timeline_events_business_id_idx on public.timeline_events (business_id);
create index timeline_events_actor_id_idx on public.timeline_events (actor_id);

create table public.lead_tasks (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  lead_id uuid not null references public.leads on delete cascade,
  title text not null,
  due date not null,
  done boolean not null default false,
  owner_id uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index lead_tasks_lead_id_idx on public.lead_tasks (lead_id);
create index lead_tasks_business_id_idx on public.lead_tasks (business_id);
create index lead_tasks_owner_id_idx on public.lead_tasks (owner_id);

create table public.audit_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references public.businesses on delete cascade,
  actor_id uuid references public.profiles on delete set null,
  action text not null,
  target text not null,
  severity text not null default 'info' check (severity in ('info', 'warning', 'critical')),
  at timestamptz not null default now()
);
create index audit_events_business_at_idx on public.audit_events (business_id, at desc);
create index audit_events_actor_id_idx on public.audit_events (actor_id);

create trigger leads_touch before update on public.leads for each row execute function private.touch_updated_at();
create trigger lead_tasks_touch before update on public.lead_tasks for each row execute function private.touch_updated_at();

create function private.mask_phone(p text) returns text language sql immutable set search_path = '' as $$
  select '+91 ' || substr(right(p, 10), 1, 2) || '•• ••' || right(p, 4) $$;

-- Writes the timeline and audit rows for every change to a lead. Security definer: callers cannot write these tables.
create function private.lead_audit() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  actor_name text := coalesce((select full_name from public.profiles where id = auth.uid()), 'System');
  stage_label jsonb := '{"acquisition":"New","awareness":"Contacted","qualification":"Qualifying","sales_conversation":"In discussion","site_visit":"Site visit","negotiation":"Negotiation","booking":"Booked"}';
begin
  if tg_op = 'INSERT' then
    insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title)
    values (new.business_id, new.id, 'created', auth.uid(), actor_name, 'Added manually · ' || new.source);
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
create trigger leads_audit after insert or update on public.leads for each row execute function private.lead_audit();

create function private.lead_activity() returns trigger language plpgsql set search_path = '' as $$
begin new.last_activity_at = now(); return new; end $$;
create trigger leads_activity before update on public.leads for each row execute function private.lead_activity();

-- Permissions
alter table public.leads enable row level security;
alter table public.timeline_events enable row level security;
alter table public.lead_tasks enable row level security;
alter table public.audit_events enable row level security;
revoke all on public.leads, public.timeline_events, public.lead_tasks, public.audit_events from anon, authenticated;
-- Column-level: nobody reads the raw number (it comes through lead_list or the audited reveal), and system fields
-- (score, qualification, automation status, times) are never written directly.
grant select (id, business_id, project_id, customer_name, email, language, source, stage, qualification, automation, communication,
              owner_id, score, requirements, next_step, last_activity_at, created_at, updated_at) on public.leads to authenticated;
grant insert (business_id, project_id, customer_name, phone_e164, email, language, source, owner_id, requirements) on public.leads to authenticated;
grant update (customer_name, email, language, project_id, source, owner_id, requirements, stage) on public.leads to authenticated;
grant select on public.timeline_events, public.lead_tasks, public.audit_events to authenticated;

-- Can the caller see this lead? (Used by leads and by everything hanging off a lead.)
create function private.can_see_lead(p_business uuid, p_owner uuid) returns boolean language sql stable set search_path = '' as $$
  select (select private.is_active()) and (
    (select private.my_role()) = 'super_admin'
    or (p_business = (select private.my_business_id())
        and ((select private.my_role()) in ('business_admin', 'sales_manager') or p_owner = auth.uid() or p_owner is null))) $$;
grant execute on function private.can_see_lead(uuid, uuid) to authenticated;

create policy leads_read on public.leads for select to authenticated using (private.can_see_lead(business_id, owner_id));
create policy leads_insert on public.leads for insert to authenticated with check (
  (select private.is_active())
  and business_id = (select private.my_business_id())
  and ((select private.my_role()) in ('business_admin', 'sales_manager') or owner_id = auth.uid() or owner_id is null)
  and exists (select 1 from public.projects p where p.id = project_id and p.business_id = leads.business_id)
  and (owner_id is null or exists (select 1 from public.profiles o where o.id = owner_id and o.business_id = leads.business_id and o.status = 'active')));
create policy leads_update on public.leads for update to authenticated
  using ((select private.is_active()) and business_id = (select private.my_business_id())
         and ((select private.my_role()) in ('business_admin', 'sales_manager') or owner_id = auth.uid()))
  with check ((select private.is_active()) and business_id = (select private.my_business_id())
         and ((select private.my_role()) in ('business_admin', 'sales_manager') or owner_id = auth.uid())
         and exists (select 1 from public.projects p where p.id = project_id and p.business_id = leads.business_id)
         and (owner_id is null or exists (select 1 from public.profiles o where o.id = owner_id and o.business_id = leads.business_id and o.status = 'active')));

create policy timeline_read on public.timeline_events for select to authenticated using (
  exists (select 1 from public.leads l where l.id = lead_id));
create policy tasks_read on public.lead_tasks for select to authenticated using (
  exists (select 1 from public.leads l where l.id = lead_id));
create policy audit_read on public.audit_events for select to authenticated using (
  (select private.is_active()) and ((select private.my_role()) = 'super_admin'
    or ((select private.my_role()) = 'business_admin' and business_id = (select private.my_business_id()))));

-- The read model the API lists from: the full number only for the lead's owner (others reveal it, audited).
-- Runs as its owner (callers can't read phone_e164), so it filters with the same rule as the leads_read policy.
create view public.lead_list with (security_barrier = on) as
  select l.id, l.business_id, l.project_id, l.customer_name, l.email, l.language, l.source, l.stage, l.qualification,
         l.automation, l.communication, l.owner_id, l.score, l.requirements, l.next_step, l.last_activity_at, l.created_at,
         case when l.owner_id = auth.uid() then l.phone_e164 else private.mask_phone(l.phone_e164) end as phone
  from public.leads l
  where private.can_see_lead(l.business_id, l.owner_id);
revoke all on public.lead_list from anon, authenticated;
grant select on public.lead_list to authenticated;
grant execute on function private.mask_phone(text) to authenticated;

-- Duplicate warning across the caller's whole business: returns only the id and name, never the colleague's lead itself.
create function public.find_duplicate_lead(p_phone text) returns table (id uuid, customer_name text)
language sql stable security definer set search_path = '' as $$
  select l.id, l.customer_name from public.leads l
  where (select private.is_active()) and l.business_id = (select private.my_business_id()) and l.phone_e164 = p_phone
  order by l.created_at limit 1 $$;
revoke execute on function public.find_duplicate_lead(text) from public, anon;
grant execute on function public.find_duplicate_lead(text) to authenticated;

-- ── Lead actions ──
-- A lead marked "Not a fit" cannot move past Qualifying until it is requalified (same rule as the prototype).
create function private.lead_stage_rule() returns trigger language plpgsql set search_path = '' as $$
declare rank jsonb := '{"acquisition":0,"awareness":1,"qualification":2,"sales_conversation":3,"site_visit":4,"negotiation":5,"booking":6}';
begin
  if new.stage is distinct from old.stage and new.qualification = 'not_qualified' and (rank ->> new.stage)::int > 2 then
    raise exception '% is marked “Not a fit”. Requalify before moving past Qualifying.', new.customer_name using hint = 'NOT_A_FIT';
  end if;
  return new;
end $$;
create trigger leads_stage_rule before update on public.leads for each row execute function private.lead_stage_rule();

-- Taking an unassigned lead. Security definer because an executive may see but not update the unassigned pool;
-- the "owner_id is null" condition makes two simultaneous claims leave exactly one owner.
create function public.claim_lead(p_lead uuid) returns uuid language plpgsql security definer set search_path = '' as $$
declare claimed uuid;
begin
  if not (select private.is_active()) or (select private.my_role()) not in ('business_admin', 'sales_manager', 'sales_executive') then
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

-- The full number for the owner, managers and business admins; every reveal by a non-owner is audited.
create function public.reveal_lead_phone(p_lead uuid) returns text language plpgsql security definer set search_path = '' as $$
declare l public.leads;
begin
  select * into l from public.leads where id = p_lead and business_id = (select private.my_business_id());
  if l.id is null or not (select private.is_active())
     or not (l.owner_id is not distinct from auth.uid() and l.owner_id is not null
             or (select private.my_role()) in ('business_admin', 'sales_manager')) then
    raise exception 'Lead not found' using hint = 'NOT_FOUND';
  end if;
  if l.owner_id is distinct from auth.uid() then
    insert into public.audit_events (business_id, actor_id, action, target) values (l.business_id, auth.uid(), 'Viewed phone number', l.customer_name);
  end if;
  return l.phone_e164;
end $$;

create function private.visible_lead(p_lead uuid) returns public.leads language plpgsql stable security definer set search_path = '' as $$
declare l public.leads;
begin
  select * into l from public.leads where id = p_lead;
  if l.id is null or not private.can_see_lead(l.business_id, l.owner_id) or l.business_id is distinct from (select private.my_business_id()) then
    raise exception 'Lead not found' using hint = 'NOT_FOUND';
  end if;
  return l;
end $$;

create function public.add_lead_note(p_lead uuid, p_body text) returns public.timeline_events language plpgsql security definer set search_path = '' as $$
declare l public.leads := private.visible_lead(p_lead); ev public.timeline_events;
begin
  insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title, body)
  values (l.business_id, l.id, 'note', auth.uid(), (select full_name from public.profiles where id = auth.uid()), 'Note', p_body)
  returning * into ev;
  update public.leads set last_activity_at = now() where id = l.id;
  return ev;
end $$;

create function public.add_lead_task(p_lead uuid, p_title text, p_due date) returns public.lead_tasks language plpgsql security definer set search_path = '' as $$
declare l public.leads := private.visible_lead(p_lead); t public.lead_tasks;
begin
  insert into public.lead_tasks (business_id, lead_id, title, due, owner_id) values (l.business_id, l.id, p_title, p_due, auth.uid()) returning * into t;
  return t;
end $$;

create function public.toggle_lead_task(p_task uuid) returns public.lead_tasks language plpgsql security definer set search_path = '' as $$
declare t public.lead_tasks;
begin
  select * into t from public.lead_tasks where id = p_task;
  if t.id is null then raise exception 'Task not found' using hint = 'NOT_FOUND'; end if;
  perform private.visible_lead(t.lead_id);
  update public.lead_tasks set done = not done where id = p_task returning * into t;
  return t;
end $$;

revoke execute on function public.claim_lead(uuid), public.reveal_lead_phone(uuid), public.add_lead_note(uuid, text),
  public.add_lead_task(uuid, text, date), public.toggle_lead_task(uuid) from public, anon;
grant execute on function public.claim_lead(uuid), public.reveal_lead_phone(uuid), public.add_lead_note(uuid, text),
  public.add_lead_task(uuid, text, date), public.toggle_lead_task(uuid) to authenticated;
