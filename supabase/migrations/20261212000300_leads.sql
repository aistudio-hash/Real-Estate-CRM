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
grant select, insert, update on public.leads to authenticated;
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
create view public.lead_list with (security_invoker = on) as
  select l.id, l.business_id, l.project_id, l.customer_name, l.email, l.language, l.source, l.stage, l.qualification,
         l.automation, l.communication, l.owner_id, l.score, l.requirements, l.next_step, l.last_activity_at, l.created_at,
         case when l.owner_id = auth.uid() then l.phone_e164 else private.mask_phone(l.phone_e164) end as phone
  from public.leads l;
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
