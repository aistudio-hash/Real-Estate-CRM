-- Small rules the fixes after the full test of 23 Dec 2026 share:
-- * a lead saved without a name is greeted as "there", never as "Name" or "WhatsApp";
-- * one open task of a kind per lead: a second event changes its text instead of adding another;
-- * when the system may not contact a customer by itself: a suspended business, a lead marked Not a fit, a customer who wrote STOP
--   (which holds for the number, so also for a lead added later);
-- * quiet hours (Settings, always 21:00 to 09:00 at least): no AI call in them;
-- * a lead from a WhatsApp message that names no project has the fallback project, marked as a guess (requirements.projectGuess holds its
--   id): the guess ends when the customer or a colleague names one.
-- Rollback: drop trigger leads_project_known on public.leads; drop trigger leads_stopped on public.leads; then drop function private.first_name(text), private.task_once(uuid, text,
-- text, date), private.contact_block(public.leads), private.quiet_now(uuid), private.lead_project_known(), private.lead_stopped(),
-- private.project_chosen(public.leads, uuid, text, text);

-- The word a customer is greeted with ("Hi there" when nobody gave a name).
create function private.first_name(p_name text) returns text language sql immutable set search_path = '' as $$
  select case when p_name in ('Name not given', 'WhatsApp customer') then 'there' else split_part(btrim(p_name), ' ', 1) end $$;

-- Leaves a task for the lead's salesperson. An open one that starts with p_same (or the same title) gets the new text and keeps its date.
create function private.task_once(p_lead uuid, p_title text, p_same text default null, p_due date default (now() at time zone 'Asia/Kolkata')::date)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.lead_tasks set title = left(p_title, 200) where id = (select t.id from public.lead_tasks t
    where t.lead_id = p_lead and not t.done and starts_with(t.title, left(coalesce(p_same, p_title), 200)) order by t.created_at limit 1);
  if found then return; end if;
  insert into public.lead_tasks (business_id, lead_id, title, due, owner_id)
  select l.business_id, l.id, left(p_title, 200), p_due, l.owner_id from public.leads l where l.id = p_lead;
end $$;

-- Why the system may not contact this customer by itself; null when it may.
create function private.contact_block(l public.leads) returns text language sql stable security definer set search_path = '' as $$
  select case
    when (select b.status from public.businesses b where b.id = l.business_id) <> 'active' then 'The business is suspended'
    when l.qualification = 'not_qualified' then 'The lead is marked Not a fit'
    when l.communication = 'opted_out' then 'The customer asked us to stop messages' end $$;

-- STOP is about a number: a new lead with it, or a lead that gets it, starts stopped too. START takes it back on all of them.
create function private.lead_stopped() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.leads l where l.business_id = new.business_id and l.phone_e164 = new.phone_e164 and l.id <> new.id and l.communication = 'opted_out') then
    new.communication := 'opted_out';
  end if;
  return new;
end $$;
create trigger leads_stopped before insert or update of phone_e164 on public.leads for each row execute function private.lead_stopped();

create function private.quiet_now(p_business uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select x.t >= b.quiet_start or x.t < b.quiet_end
  from public.businesses b, (select to_char(now() at time zone 'Asia/Kolkata', 'HH24:MI') as t) x where b.id = p_business $$;

-- When the project changes, or somebody takes the mark away (saving the lead's form does).
create function private.lead_project_known() returns trigger language plpgsql set search_path = '' as $$
begin
  new.requirements := new.requirements - 'projectGuess';
  if new.next_step = 'Ask which project they want' then new.next_step := 'First contact'; end if;
  return new;
end $$;
create trigger leads_project_known before update on public.leads for each row
  when (old.requirements ->> 'projectGuess' = old.project_id::text and (new.project_id <> old.project_id or not new.requirements ? 'projectGuess'))
  execute function private.lead_project_known();

-- The customer named their project: a lead with a guessed one moves there, with one line of our own instead of "Details updated".
create function private.project_chosen(l public.leads, p_project uuid, p_actor text, p_how text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if l.requirements ->> 'projectGuess' is distinct from l.project_id::text then return; end if;
  perform set_config('fms.flow', '1', true);
  update public.leads set project_id = p_project, requirements = requirements - 'projectGuess' where id = l.id;
  perform set_config('fms.flow', '', true);
  insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body, at)
  select l.business_id, l.id, 'edit', p_actor, 'Project is now ' || p.name, p_how, clock_timestamp() from public.projects p where p.id = p_project;
end $$;

revoke all on function private.first_name(text), private.task_once(uuid, text, text, date), private.contact_block(public.leads),
  private.quiet_now(uuid), private.lead_project_known(), private.lead_stopped(), private.project_chosen(public.leads, uuid, text, text) from public, anon, authenticated;
