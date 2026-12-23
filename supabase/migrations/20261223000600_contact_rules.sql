-- Small rules the fixes after the full test of 23 Dec 2026 share:
-- * a lead saved without a name is greeted as "there", never as "Name" or "WhatsApp";
-- * one open task of a kind per lead: a second event changes its text instead of adding another;
-- * when the system may not contact a customer by itself: a suspended business, a lead marked Not a fit, a customer who wrote STOP;
-- * quiet hours (Settings, always 21:00 to 09:00 at least): no AI call in them.
-- Rollback: drop function private.first_name(text), private.task_once(uuid, text, text, date), private.contact_block(public.leads),
-- private.quiet_now(uuid);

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

create function private.quiet_now(p_business uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select x.t >= b.quiet_start or x.t < b.quiet_end
  from public.businesses b, (select to_char(now() at time zone 'Asia/Kolkata', 'HH24:MI') as t) x where b.id = p_business $$;

revoke all on function private.first_name(text), private.task_once(uuid, text, text, date), private.contact_block(public.leads),
  private.quiet_now(uuid) from public, anon, authenticated;
