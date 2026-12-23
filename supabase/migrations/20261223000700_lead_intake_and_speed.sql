-- Fixes after the full test of 23 Dec 2026, part "leads": no enquiry is lost, nobody is missed, and the lists open with many leads.
-- * With 20,000 leads every list, Home and the bell took more than 8 seconds and stopped: who may see a lead is now worked out
--   once per page and not once per lead. Who sees what stays the same.
-- Rollback: run again, from the files named below, the functions "copied from", the policy leads_read (20261212000300) and the view
-- lead_list (20261212000900).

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
