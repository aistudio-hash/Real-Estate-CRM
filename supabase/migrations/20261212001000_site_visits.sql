-- Site visits on real data: booking, confirming, no-shows, cancelling and the visit's outcome. Each step is one line in the
-- lead's history. No reminder is sent (messaging is phase 3). Undo: drop the functions below and public.site_visits.

create table public.site_visits (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  lead_id uuid not null references public.leads on delete cascade,
  project_id uuid not null references public.projects on delete restrict,
  at timestamptz not null,
  owner_id uuid references public.profiles on delete set null,
  status text not null default 'scheduled' check (status in ('scheduled', 'confirmed', 'completed', 'no_show', 'cancelled')),
  booked_via text not null default 'Executive' check (booked_via in ('Executive', 'AI call', '3D website')),
  outcome_interest text check (outcome_interest in ('hot', 'warm', 'cold')),
  outcome_note text check (length(outcome_note) <= 500),
  outcome_next_step text check (length(outcome_next_step) <= 120),
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index site_visits_business_at_idx on public.site_visits (business_id, at);
create index site_visits_lead_id_idx on public.site_visits (lead_id);
create index site_visits_project_id_idx on public.site_visits (project_id);
create index site_visits_owner_id_idx on public.site_visits (owner_id);
create index site_visits_created_by_idx on public.site_visits (created_by);
create trigger site_visits_touch before update on public.site_visits for each row execute function private.touch_updated_at();

alter table public.site_visits enable row level security;
revoke all on public.site_visits from anon, authenticated;
grant select on public.site_visits to authenticated;
-- A visit is visible with its lead (same rule as the lead's history and tasks), and to its host.
create policy site_visits_read on public.site_visits for select to authenticated using (
  exists (select 1 from public.leads l where l.id = lead_id)
  or (owner_id = auth.uid() and business_id = (select private.my_business_id()) and (select private.is_active())));

-- The lead, if the caller may change it (admin or manager of the business, or the lead's owner); else "not found".
create function private.editable_lead(p_lead uuid) returns public.leads language plpgsql stable security definer set search_path = '' as $$
declare r public.leads;
begin
  select * into r from public.leads l where l.id = p_lead;
  if r.id is null or not (select private.is_active()) or r.business_id is distinct from (select private.my_business_id())
     or not ((select private.my_role()) in ('business_admin', 'sales_manager') or r.owner_id = auth.uid()) then
    raise exception 'Lead not found' using hint = 'NOT_FOUND';
  end if;
  return r;
end $$;

create function private.visit_log(v public.site_visits, title text, body text default null) returns void
language sql security definer set search_path = '' as $$
  insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title, body)
  values (v.business_id, v.lead_id, 'site_visit', auth.uid(), coalesce((select full_name from public.profiles where id = auth.uid()), 'System'), title, body) $$;

create function public.schedule_site_visit(p_lead uuid, p_project uuid, p_date date, p_time text, p_owner uuid)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  l public.leads := private.editable_lead(p_lead);
  v public.site_visits;
  rank jsonb := '{"acquisition":0,"awareness":1,"qualification":2,"sales_conversation":3,"site_visit":4,"negotiation":5,"booking":6}';
begin
  if l.qualification = 'not_qualified' then
    raise exception '% is marked “Not a fit”. Requalify before booking a visit.', l.customer_name using hint = 'NOT_A_FIT';
  end if;
  if p_date < (now() at time zone 'Asia/Kolkata')::date then raise exception 'Pick today or a later date' using hint = 'FIELD:date'; end if;
  if p_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Pick a time' using hint = 'FIELD:time'; end if;
  if (p_date + p_time::time) at time zone 'Asia/Kolkata' <= now() then raise exception 'Pick a later time' using hint = 'FIELD:time'; end if;
  if not exists (select 1 from public.projects p where p.id = p_project and p.business_id = l.business_id) then
    raise exception 'Pick one of your projects' using hint = 'FIELD:projectId';
  end if;
  if p_owner is not null and not exists (select 1 from public.profiles o where o.id = p_owner and o.business_id = l.business_id and o.status = 'active') then
    raise exception 'Pick an active team member' using hint = 'FIELD:ownerId';
  end if;
  perform pg_advisory_xact_lock(hashtext('visit:' || p_lead));
  if exists (select 1 from public.site_visits s where s.lead_id = p_lead and s.status in ('scheduled', 'confirmed') and s.at >= now()) then
    raise exception '% already has a visit booked. Change that one instead.', l.customer_name using hint = 'FIELD:leadId';
  end if;
  insert into public.site_visits (business_id, lead_id, project_id, at, owner_id, created_by)
  values (l.business_id, p_lead, p_project, (p_date + p_time::time) at time zone 'Asia/Kolkata', coalesce(p_owner, l.owner_id), auth.uid())
  returning * into v;
  perform private.visit_log(v, 'Site visit booked for ' || to_char(p_date, 'YYYY-MM-DD') || ' at ' || p_time);
  if (rank ->> l.stage)::int < 4 then update public.leads set stage = 'site_visit' where id = p_lead; end if;
  return v.id;
end $$;

-- The visit, if the caller may change it: whoever may change its lead, or its host.
create function private.editable_visit(p_visit uuid) returns public.site_visits language plpgsql stable security definer set search_path = '' as $$
declare v public.site_visits;
begin
  select * into v from public.site_visits s where s.id = p_visit;
  if v.id is null or not (select private.is_active()) or v.business_id is distinct from (select private.my_business_id())
     or not ((select private.my_role()) in ('business_admin', 'sales_manager') or v.owner_id = auth.uid()
             or exists (select 1 from public.leads l where l.id = v.lead_id and l.owner_id = auth.uid())) then
    raise exception 'Visit not found' using hint = 'NOT_FOUND';
  end if;
  return v;
end $$;

create function public.set_site_visit_status(p_visit uuid, p_status text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v public.site_visits := private.editable_visit(p_visit);
begin
  if p_status not in ('confirmed', 'no_show', 'cancelled') then raise exception 'Unknown status' using errcode = '22023'; end if;
  if v.status in ('completed', 'cancelled', 'no_show') then raise exception 'This visit is already closed' using hint = 'CLOSED'; end if;
  update public.site_visits set status = p_status where id = p_visit and status in ('scheduled', 'confirmed') returning * into v;
  if v.id is null then raise exception 'This visit is already closed' using hint = 'CLOSED'; end if;  -- closed by someone else just now
  perform private.visit_log(v, case p_status when 'confirmed' then 'Site visit confirmed' when 'no_show' then 'Did not come for the site visit' else 'Site visit cancelled' end);
end $$;

create function public.record_site_visit_outcome(p_visit uuid, p_interest text, p_note text, p_next text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v public.site_visits := private.editable_visit(p_visit);
begin
  if v.status in ('cancelled', 'completed') then raise exception 'This visit is already closed' using hint = 'CLOSED'; end if;
  if p_interest is null or length(trim(coalesce(p_note, ''))) < 5 or length(trim(coalesce(p_next, ''))) < 2 then
    raise exception 'Pick the interest and write a note and the next step' using hint = 'FIELD:note';
  end if;
  update public.site_visits set status = 'completed', outcome_interest = p_interest, outcome_note = p_note, outcome_next_step = p_next
  where id = p_visit and status in ('scheduled', 'confirmed', 'no_show') returning * into v;
  if v.id is null then raise exception 'This visit is already closed' using hint = 'CLOSED'; end if;
  update public.leads set next_step = p_next where id = v.lead_id;
  perform private.visit_log(v, 'Visited: ' || p_interest || ' interest', p_note);
end $$;

-- Home: visits this month (not cancelled) and those on the coming Saturday, for the caller's business.
create function public.visit_summary() returns table (this_month int, this_saturday int)
language plpgsql stable security definer set search_path = '' as $$
declare b uuid := (select private.my_business_id());
        today date := (now() at time zone 'Asia/Kolkata')::date;
        sat date := today + ((6 - extract(dow from today)::int + 7) % 7);
        m date := date_trunc('month', today)::date;
begin
  if not (select private.is_active()) then raise exception 'Not signed in' using errcode = '42501'; end if;
  return query select
    (count(*) filter (where (s.at at time zone 'Asia/Kolkata')::date >= m and (s.at at time zone 'Asia/Kolkata')::date < (m + interval '1 month')::date))::int,
    (count(*) filter (where (s.at at time zone 'Asia/Kolkata')::date = sat))::int
  from public.site_visits s where s.business_id = b and s.status <> 'cancelled';
end $$;

revoke all on function public.schedule_site_visit(uuid, uuid, date, text, uuid), public.set_site_visit_status(uuid, text),
  public.record_site_visit_outcome(uuid, text, text, text), public.visit_summary(),
  private.editable_lead(uuid), private.editable_visit(uuid), private.visit_log(public.site_visits, text, text) from public, anon;
grant execute on function public.schedule_site_visit(uuid, uuid, date, text, uuid), public.set_site_visit_status(uuid, text),
  public.record_site_visit_outcome(uuid, text, text, text), public.visit_summary() to authenticated;
