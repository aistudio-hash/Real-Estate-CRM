-- Follow-up cycle on real data (no sending): each lead's place in the Day 1/3/7/15/21 cycle, a manager's check that moves
-- and closes leads (the rules of packages/shared/src/flow.ts, decideFlow), and reopening. Nothing here sends a message.

-- 09:00 India time strictly after t (same as nextNineIST).
create function private.next_nine_ist(t timestamptz) returns timestamptz language sql immutable set search_path = '' as $$
  select case when nine > t then nine else nine + interval '1 day' end
  from (select (date_trunc('day', t at time zone 'Asia/Kolkata') + interval '9 hours') at time zone 'Asia/Kolkata' as nine) x $$;
-- Which cycle stage a funnel step belongs to (same as flowStageOf).
create function private.flow_stage_of(stage text) returns text language sql immutable set search_path = '' as $$
  select case when stage in ('acquisition', 'awareness') then 'awareness' when stage = 'booking' then 'conversion' else 'conversation' end $$;

alter table public.leads
  add column flow_stage text not null default 'awareness' check (flow_stage in ('awareness', 'conversation', 'conversion')),
  add column flow_started_at timestamptz,
  add column flow_last_reply_at timestamptz,  -- filled once inbound messages exist (phase 3)
  add column flow_closed_at timestamptz,
  add column flow_closed_reason text;
-- Existing leads start their current stage fresh (Day 1 at the next 09:00): nothing was ever sent to them, so none is overdue.
update public.leads set flow_stage = private.flow_stage_of(stage), flow_started_at = private.next_nine_ist(now());
alter table public.leads alter column flow_started_at set not null;
-- Readable, never written directly (only the functions below change them).
grant select (flow_stage, flow_started_at, flow_last_reply_at, flow_closed_at, flow_closed_reason) on public.leads to authenticated;

create function private.lead_flow_start() returns trigger language plpgsql set search_path = '' as $$
begin
  new.flow_stage := private.flow_stage_of(new.stage);
  new.flow_started_at := private.next_nine_ist(now());
  new.flow_last_reply_at := null; new.flow_closed_at := null; new.flow_closed_reason := null;
  return new;
end $$;
create trigger leads_flow_start before insert on public.leads for each row execute function private.lead_flow_start();

-- A cycle change is not lead activity and is not a per-lead "Updated lead" audit line (fms.flow is set only below).
drop trigger leads_audit on public.leads;
create trigger leads_audit after insert or update on public.leads for each row
  when (current_setting('fms.flow', true) is distinct from '1') execute function private.lead_audit();
drop trigger leads_activity on public.leads;
create trigger leads_activity before update on public.leads for each row
  when (current_setting('fms.flow', true) is distinct from '1') execute function private.lead_activity();

-- The list read model gains the cycle columns (appended, so the view keeps its other columns as they were).
create or replace view public.lead_list with (security_barrier = on) as
  select l.id, l.business_id, l.project_id, l.customer_name, l.email, l.language, l.source, l.stage, l.qualification,
         l.automation, l.communication, l.owner_id, l.score, l.requirements, l.next_step, l.last_activity_at, l.created_at,
         case when l.owner_id = auth.uid() then l.phone_e164 else private.mask_phone(l.phone_e164) end as phone,
         l.flow_stage, l.flow_started_at, l.flow_last_reply_at, l.flow_closed_at, l.flow_closed_reason
  from public.leads l
  where private.can_see_lead(l.business_id, l.owner_id);

-- "Check replies and bookings now": the caller's whole business, in one go. Admins and managers only.
create function public.run_follow_up_cycle()
returns table (lead_id uuid, customer_name text, kind text, to_stage text, reason text)
language plpgsql volatile security definer set search_path = '' as $$
declare
  b uuid := (select private.my_business_id());
  rank jsonb := '{"awareness":0,"conversation":1,"conversion":2}';
  label jsonb := '{"awareness":"Awareness","conversation":"Conversation","conversion":"Conversion"}';
  r record; target text; n int := 0;
begin
  if not (select private.is_active()) or (select private.my_role()) not in ('business_admin', 'sales_manager') or b is null then
    raise exception 'Only an admin or a sales manager can run the follow-up check' using errcode = '42501';
  end if;
  perform set_config('fms.flow', '1', true);
  for r in select l.* from public.leads l where l.business_id = b and l.flow_closed_at is null order by l.created_at for update loop
    target := private.flow_stage_of(r.stage);
    lead_id := r.id; customer_name := r.customer_name; to_stage := null;
    if r.qualification = 'not_qualified' then
      kind := 'close'; reason := 'Marked “Not a fit”';
    elsif (rank ->> target)::int > (rank ->> r.flow_stage)::int then
      kind := 'move'; to_stage := target; reason := case when target = 'conversion' then 'Booking made' else 'Now in conversation' end;
    -- Silent = no reply and no work by the team since the stage started (replies are only recorded from phase 3).
    elsif r.flow_stage <> 'conversion' and (r.flow_last_reply_at is null or r.flow_last_reply_at < r.flow_started_at)
          and r.last_activity_at < r.flow_started_at
          and now() >= r.flow_started_at + interval '23 days' then  -- Day 21 plus CLOSE_AFTER_DAYS (3)
      kind := 'close'; reason := 'No reply or activity after ' || (label ->> r.flow_stage) || ' Day 21';
    else
      continue;
    end if;
    if kind = 'move' then
      update public.leads set flow_stage = target, flow_started_at = private.next_nine_ist(now()), flow_last_reply_at = null where id = r.id;
    else
      update public.leads set flow_closed_at = now(), flow_closed_reason = reason where id = r.id;
    end if;
    insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title)
    values (b, r.id, 'edit', auth.uid(), 'Follow-up cycle',
            case when kind = 'move' then 'Follow-ups: moved to ' || (label ->> target) || ' · ' || reason else 'Follow-ups: closed · ' || reason end);
    n := n + 1;
    return next;
  end loop;
  perform set_config('fms.flow', '0', true);
  insert into public.audit_events (business_id, actor_id, action, target) values (b, auth.uid(), 'Ran follow-up check', n || ' changed');
end $$;

-- Restart a closed lead's cycle at its funnel step. Whoever may edit the lead may reopen it.
create function public.reopen_follow_ups(p_lead uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  r public.leads;
  label jsonb := '{"awareness":"Awareness","conversation":"Conversation","conversion":"Conversion"}';
  who text := (select full_name from public.profiles where id = auth.uid());
begin
  select * into r from public.leads l where l.id = p_lead for update;
  if r.id is null or not (select private.is_active()) or r.business_id is distinct from (select private.my_business_id())
     or not ((select private.my_role()) in ('business_admin', 'sales_manager') or r.owner_id = auth.uid()) then
    raise exception 'Lead not found' using hint = 'NOT_FOUND';
  end if;
  if r.qualification = 'not_qualified' then
    raise exception '% is marked “Not a fit”. Requalify first.', r.customer_name using hint = 'NOT_A_FIT';
  end if;
  if r.flow_closed_at is null then raise exception 'This lead’s follow-ups are still running.' using hint = 'FLOW_RUNNING'; end if;
  perform set_config('fms.flow', '1', true);
  update public.leads set flow_stage = private.flow_stage_of(r.stage), flow_started_at = private.next_nine_ist(now()),
    flow_last_reply_at = null, flow_closed_at = null, flow_closed_reason = null where id = p_lead;
  perform set_config('fms.flow', '0', true);
  insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title)
  values (r.business_id, p_lead, 'edit', auth.uid(), coalesce(who, 'System'),
          'Follow-ups reopened · ' || (label ->> private.flow_stage_of(r.stage)) || ' Day 1 next');
  insert into public.audit_events (business_id, actor_id, action, target) values (r.business_id, auth.uid(), 'Reopened follow-ups', r.customer_name);
end $$;

revoke all on function public.run_follow_up_cycle(), public.reopen_follow_ups(uuid) from public, anon;
grant execute on function public.run_follow_up_cycle(), public.reopen_follow_ups(uuid) to authenticated;
