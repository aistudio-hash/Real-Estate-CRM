-- The lead's next step follows its site visit. A visit booked by the AI call, the website or a chatbot left the lead on
-- "Propose a site visit" (or "First contact"), with an open task to propose one.
-- Rollback: drop trigger site_visits_next_step on public.site_visits; drop function private.visit_next_step();
-- recreate private.apply_contact_result from 20261221000200_chatbot_and_landing_booking.sql.

create function private.visit_next_step() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('cancelled', 'no_show') then
    update public.leads set next_step = 'Agree a new visit time' where id = new.lead_id;
  elsif tg_op = 'INSERT' and new.status in ('scheduled', 'confirmed') then
    update public.leads set next_step = 'Site visit on ' || private.visit_label(new.at) where id = new.lead_id;
    update public.lead_tasks set done = true where lead_id = new.lead_id and not done and title like '%: interested. Propose a site visit';
  end if;
  return null;
end $$;
create trigger site_visits_next_step after insert or update of status on public.site_visits for each row execute function private.visit_next_step();
revoke all on function private.visit_next_step() from public, anon, authenticated;

-- Copied from 20261221000200_chatbot_and_landing_booking.sql; only the "already booked" branch is new.
create or replace function private.apply_contact_result(p_lead uuid, p_result text, p_channel text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  l public.leads; who text := case p_channel when 'ai_call' then 'AI call' else 'WhatsApp' end; task text;
  due date := (now() at time zone 'Asia/Kolkata')::date;
  reason text := case p_result when 'budget_mismatch' then 'Budget does not match' when 'location_mismatch' then 'Location does not match'
                               when 'wrong_number' then 'Wrong number' when 'bought_elsewhere' then 'Bought elsewhere' end;
begin
  select * into l from public.leads where id = p_lead for update;
  if p_result = 'interested' and exists (select 1 from public.site_visits s where s.lead_id = l.id and s.status in ('scheduled', 'confirmed') and s.at >= now()) then
    update public.leads set last_activity_at = now() where id = l.id;  -- the visit is already booked: nothing to propose
  elsif p_result = 'interested' then
    task := who || ': interested. Propose a site visit';
    if l.stage in ('acquisition', 'awareness') and l.qualification <> 'not_qualified' then
      update public.leads set stage = 'qualification', next_step = 'Propose a site visit', last_activity_at = now() where id = l.id;
    else
      update public.leads set next_step = 'Propose a site visit', last_activity_at = now() where id = l.id;
    end if;
  elsif p_result in ('wrong_number', 'bought_elsewhere') then
    update public.leads set qualification = 'not_qualified', requirements = requirements || jsonb_build_object('closeReason', reason),
      last_activity_at = now() where id = l.id;
  else
    update public.leads set
      stage = case when l.stage = 'acquisition' and p_result <> 'unknown' then 'awareness' else stage end,
      communication = case when p_result = 'call_back' and p_channel = 'whatsapp' then 'callback_requested' else communication end,
      requirements = case when reason is null then requirements else requirements || jsonb_build_object('closeReason', reason) end,
      last_activity_at = now()
    where id = l.id;
    task := case p_result when 'call_back' then who || ': asked to be called back'
                          when 'not_interested' then who || ': not interested. Confirm before closing'
                          when 'budget_mismatch' then who || ': budget doesn''t match. Keep for another project?'
                          when 'location_mismatch' then who || ': location doesn''t match. Keep for another project?'
                          else 'AI call: outcome unclear. Listen to the recording' end;
    if p_result = 'call_back' then due := due + 1; end if;
  end if;
  if task is not null then
    insert into public.lead_tasks (business_id, lead_id, title, due, owner_id) values (l.business_id, l.id, task, due, l.owner_id);
  end if;
end $$;
