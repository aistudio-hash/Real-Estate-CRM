-- Fixes after the full test of 23 Dec 2026, part "leads": no enquiry is lost, nobody is missed, and the lists open with many leads.
-- * With 20,000 leads every list, Home and the bell took more than 8 seconds and stopped: who may see a lead is now worked out
--   once per page and not once per lead. Who sees what stays the same.
-- * A salesperson could change or delete a lead that nobody owns: comparing an empty owner with the caller gives "unknown", not "no".
-- * A person can mark a lead Qualified or Not a fit (new: set_lead_qualification).
-- Rollback: run again, from the files named below, the functions "copied from", the policy leads_read (20261212000300) and the view
-- lead_list (20261212000900); drop function public.set_lead_qualification(uuid, text, text).

-- 1. The lists. The same rule as private.can_see_lead, written so that the caller's role and business are read once per query.
drop policy leads_read on public.leads;
create policy leads_read on public.leads for select to authenticated using (
  (select private.is_active()) and ((select private.my_role()) = 'super_admin'
    or (business_id = (select private.my_business_id())
        and ((select private.my_role()) in ('business_admin', 'sales_manager') or owner_id = (select auth.uid()) or owner_id is null))));

-- Copied from 20261212000900_followups.sql; new: the condition and the caller's id are worked out once.
create or replace view public.lead_list with (security_barrier = on) as
  select l.id, l.business_id, l.project_id, l.customer_name, l.email, l.language, l.source, l.stage, l.qualification,
         l.automation, l.communication, l.owner_id, l.score, l.requirements, l.next_step, l.last_activity_at, l.created_at,
         case when l.owner_id = (select auth.uid()) then l.phone_e164 else private.mask_phone(l.phone_e164) end as phone,
         l.flow_stage, l.flow_started_at, l.flow_last_reply_at, l.flow_closed_at, l.flow_closed_reason
  from public.leads l
  where (select private.is_active()) and ((select private.my_role()) = 'super_admin'
    or (l.business_id = (select private.my_business_id())
        and ((select private.my_role()) in ('business_admin', 'sales_manager') or l.owner_id = (select auth.uid()) or l.owner_id is null)));

-- Copied from 20261212000700_settings_dashboard.sql; new: the same rule on values worked out once.
create or replace function public.dashboard_attention()
returns table (id uuid, kind text, lead_id uuid, customer_name text, urgency text, reason text, due date)
language plpgsql stable security definer set search_path = '' as $$
declare b uuid := (select private.my_business_id());
        lead_role boolean := (select private.my_role()) in ('business_admin', 'sales_manager');
        me uuid := auth.uid();
        today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if not (select private.is_active()) then raise exception 'Not signed in' using errcode = '42501'; end if;
  return query
  select * from (
    select t.id as x_id, 'task'::text as x_kind, t.lead_id as x_lead, l.customer_name as x_name,
           case when t.due < today then 'overdue' else 'today' end as x_urgency, t.title as x_reason, t.due as x_due
    from public.lead_tasks t join public.leads l on l.id = t.lead_id
    where t.business_id = b and not t.done and t.due <= today and (lead_role or t.owner_id = me)
      and l.business_id = b and (lead_role or l.owner_id = me or l.owner_id is null)  -- never a lead the caller can't open (e.g. reassigned since)
    union all
    select l.id, 'lead'::text, l.id, l.customer_name, 'new', 'New lead, no owner yet', null::date
    from public.leads l
    where lead_role and l.business_id = b and l.owner_id is null and l.created_at > now() - interval '3 days'
  ) a order by case a.x_urgency when 'overdue' then 0 when 'today' then 1 else 2 end, a.x_due nulls last
  limit 20;
end $$;

-- 2. Who may change a lead or a visit. A lead nobody owns must be taken first (claim_lead); managers and the admin may change any.
-- Copied from 20261212001000_site_visits.sql; new: an empty owner is not the caller.
create or replace function private.editable_lead(p_lead uuid) returns public.leads
language plpgsql stable security definer set search_path = '' as $$
declare r public.leads;
begin
  select * into r from public.leads l where l.id = p_lead;
  if r.id is null or not (select private.is_active()) or r.business_id is distinct from (select private.my_business_id())
     or not ((select private.my_role()) in ('business_admin', 'sales_manager') or coalesce(r.owner_id = auth.uid(), false)) then
    raise exception 'Lead not found' using hint = 'NOT_FOUND';
  end if;
  return r;
end $$;

-- Copied from 20261212001000_site_visits.sql; new: an empty owner is not the caller.
create or replace function private.editable_visit(p_visit uuid) returns public.site_visits
language plpgsql stable security definer set search_path = '' as $$
declare v public.site_visits;
begin
  select * into v from public.site_visits s where s.id = p_visit;
  if v.id is null or not (select private.is_active()) or v.business_id is distinct from (select private.my_business_id())
     or not ((select private.my_role()) in ('business_admin', 'sales_manager') or coalesce(v.owner_id = auth.uid(), false)
             or exists (select 1 from public.leads l where l.id = v.lead_id and l.owner_id = auth.uid())) then
    raise exception 'Visit not found' using hint = 'NOT_FOUND';
  end if;
  return v;
end $$;

-- Copied from 20261217000600_live_follow_up_cycle.sql; new: an empty owner is not the caller.
create or replace function public.reopen_follow_ups(p_lead uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  r public.leads;
  label jsonb := '{"awareness":"Awareness","conversation":"Conversation","conversion":"Conversion"}';
  who text := (select full_name from public.profiles where id = auth.uid());
begin
  select * into r from public.leads l where l.id = p_lead for update;
  if r.id is null or not (select private.is_active()) or r.business_id is distinct from (select private.my_business_id())
     or not ((select private.my_role()) in ('business_admin', 'sales_manager') or coalesce(r.owner_id = auth.uid(), false)) then
    raise exception 'Lead not found' using hint = 'NOT_FOUND';
  end if;
  if r.qualification = 'not_qualified' then
    raise exception '% is marked “Not a fit”. Requalify first.', r.customer_name using hint = 'NOT_A_FIT';
  end if;
  if r.flow_closed_at is null then raise exception 'This lead’s follow-ups are still running.' using hint = 'FLOW_RUNNING'; end if;
  perform set_config('fms.flow', '1', true);
  update public.leads set flow_stage = private.flow_stage_of(r.stage), flow_started_at = private.flow_start(r.business_id),
    flow_last_reply_at = null, flow_closed_at = null, flow_closed_reason = null where id = p_lead;
  perform set_config('fms.flow', '0', true);
  insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title)
  values (r.business_id, p_lead, 'edit', auth.uid(), coalesce(who, 'System'),
          'Follow-ups reopened · ' || (label ->> private.flow_stage_of(r.stage)) || ' Day 1 next');
  insert into public.audit_events (business_id, actor_id, action, target) values (r.business_id, auth.uid(), 'Reopened follow-ups', r.customer_name);
end $$;

-- 3. Qualified, Not a fit (with a reason) or back to in progress, by whoever may edit the lead. The follow-up cycle closes a lead marked
-- Not a fit by itself, and "Reopen follow-ups" starts it again after it is back in progress.
create function public.set_lead_qualification(p_lead uuid, p_value text, p_reason text default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  l public.leads := private.editable_lead(p_lead);
  reason text := case when p_value = 'not_qualified' then nullif(btrim(left(btrim(p_reason), 120)), '') end;
  title text := case p_value when 'qualified' then 'Marked Qualified' when 'not_qualified' then 'Marked Not a fit' when 'in_progress' then 'Back to in progress' end;
  changed uuid;
begin
  if title is null then raise exception 'Pick Qualified or Not a fit' using errcode = '22023'; end if;
  perform set_config('fms.flow', '1', true);  -- the line below says more than the trigger's "Details updated"
  update public.leads x set qualification = p_value, last_activity_at = now(),
    requirements = case when p_value <> 'not_qualified' then x.requirements - 'closeReason'
                        else x.requirements || jsonb_strip_nulls(jsonb_build_object('closeReason', reason)) end
  where x.id = l.id and x.qualification <> p_value returning x.id into changed;
  perform set_config('fms.flow', '0', true);
  if changed is null then return; end if;
  insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title, body)
  values (l.business_id, l.id, 'edit', auth.uid(), coalesce((select p.full_name from public.profiles p where p.id = auth.uid()), 'System'), title, reason);
  insert into public.audit_events (business_id, actor_id, action, target) values (l.business_id, auth.uid(), title, l.customer_name);
end $$;
revoke all on function public.set_lead_qualification(uuid, text, text) from public, anon;
grant execute on function public.set_lead_qualification(uuid, text, text) to authenticated;
