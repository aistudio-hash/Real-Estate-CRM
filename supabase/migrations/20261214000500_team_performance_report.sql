-- Performance page (docs/designs/sales_performance.md): per team member, for today, 7 or 30 days (India time), how they
-- worked their leads, plus the open leads that have clearly been neglected. No score: plain counts and a list of leads.
-- A real follow-up is a connected Crocodial call, a note written by a person (not "Follow-up set for …"), or a WhatsApp
-- line written by a person. AI calls, edits, assignments and lines with no person never count.
-- An executive sees only their own row and their own leads.
-- Rollback: drop function public.team_performance_report(int, uuid); drop index public.timeline_events_business_at_idx;

create index timeline_events_business_at_idx on public.timeline_events (business_id, at);

create function public.team_performance_report(p_days int, p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  b uuid := case when (select private.my_role()) = 'super_admin' then p_business else (select private.my_business_id()) end;
  mine uuid := case when (select private.my_role()) = 'sales_executive' then auth.uid() end;
  start timestamptz := (date_trunc('day', now() at time zone 'Asia/Kolkata') - (p_days - 1) * interval '1 day') at time zone 'Asia/Kolkata';
  stages text[] := array['acquisition', 'awareness', 'qualification', 'sales_conversation', 'site_visit', 'negotiation', 'booking'];
begin
  if not (select private.is_active()) or b is null then raise exception 'Reports are for people in a business' using errcode = '42501'; end if;
  if p_days not in (1, 7, 30) then raise exception 'Unknown period' using errcode = '22023'; end if;
  return (
    with
    -- Real follow-ups in the period: who did it, on which lead.
    fu as (
      select t.actor_id who, t.lead_id, t.kind = 'note' is_note
      from public.timeline_events t
      where t.business_id = b and t.at >= start and t.actor_id is not null
        and (t.kind = 'whatsapp' or (t.kind = 'note' and t.title not like 'Follow-up set for%'))
      union all
      select s.profile_id, k.lead_id, false
      from public.crocodial_calls k join public.crocodial_staff s on s.business_id = k.business_id and s.employee_id = k.employee_id
      where k.business_id = b and k.call_at >= start and k.connected and k.lead_id is not null and s.profile_id is not null
    ),
    open_leads as (
      select l.id, l.customer_name, l.owner_id, l.stage, l.created_at,
        greatest(l.created_at, (select max(a.at) from public.timeline_events a where a.lead_id = l.id and a.kind = 'assignment')) received_at
      from public.leads l
      where l.business_id = b and l.stage <> 'booking' and l.qualification <> 'not_qualified' and l.flow_closed_at is null
        and (mine is null or l.owner_id = mine)
    ),
    -- Latest real follow-up since the current owner received the lead (any period), read per lead through its indexes.
    touched as (
      select o.*, greatest(
        (select max(t.at) from public.timeline_events t where t.lead_id = o.id and t.at >= o.received_at and t.actor_id is not null
           and (t.kind = 'whatsapp' or (t.kind = 'note' and t.title not like 'Follow-up set for%'))),
        (select max(k.call_at) from public.crocodial_calls k join public.crocodial_staff s on s.business_id = k.business_id and s.employee_id = k.employee_id
           where k.lead_id = o.id and k.connected and k.call_at >= o.received_at and s.profile_id is not null)) last_fu
      from open_leads o
    ),
    attention as (
      select t.*, extract(epoch from now() - coalesce(t.last_fu, t.received_at)) / 86400 idle_days
      from touched t
      where t.owner_id is not null
        and not exists (select 1 from public.site_visits v where v.lead_id = t.id and v.status in ('scheduled', 'confirmed') and v.at > now())
        and ((t.last_fu is null and t.received_at < now() - interval '24 hours')
          or coalesce(t.last_fu, t.received_at) < now() - case when t.stage = 'negotiation' then interval '3 days' else interval '7 days' end)
    ),
    people as (
      select p.id, p.full_name, p.role from public.profiles p
      where p.business_id = b and p.status = 'active' and (mine is null or p.id = mine)
        and (p.role in ('sales_manager', 'sales_executive') or exists (select 1 from open_leads o where o.owner_id = p.id))
    )
    select jsonb_build_object(
      'rows', coalesce((select jsonb_agg(jsonb_build_object(
          'profileId', p.id, 'name', p.full_name, 'role', p.role,
          'newLeads', (select count(*) from public.leads l where l.business_id = b and l.owner_id = p.id
              and greatest(l.created_at, (select max(a.at) from public.timeline_events a where a.lead_id = l.id and a.kind = 'assignment')) >= start)::int,
          'openLeads', (select count(*) from open_leads o where o.owner_id = p.id)::int,
          'followedUp', (select count(distinct f.lead_id) from fu f where f.who = p.id)::int,
          'connected', c.connected, 'attempts', c.attempts,
          'notes', (select count(*) from fu f where f.who = p.id and f.is_note)::int,
          'movedForward', (select count(*) from public.timeline_events t where t.business_id = b and t.kind = 'stage' and t.actor_id = p.id
              and t.at >= start and array_position(stages, t.meta ->> 'to') > array_position(stages, t.meta ->> 'from'))::int,
          'visits', (select count(*) from public.site_visits v where v.business_id = b and v.owner_id = p.id and v.status = 'completed'
              and v.at >= start and v.at <= now())::int,
          'aiVisits', (select count(*) from public.site_visits v where v.business_id = b and v.owner_id = p.id and v.status = 'completed'
              and v.at >= start and v.at <= now() and v.booked_via = 'AI call')::int,
          'bookings', (select count(distinct t.lead_id) from public.timeline_events t join public.leads l on l.id = t.lead_id
              where t.business_id = b and t.kind = 'stage' and t.meta ->> 'to' = 'booking' and t.at >= start and l.owner_id = p.id)::int)
          order by p.full_name)
        from people p
        cross join lateral (
          select (count(*) filter (where k.connected))::int connected,
                 (count(*) filter (where not k.connected and k.call_type like 'outgoing%'))::int attempts
          from public.crocodial_calls k join public.crocodial_staff s on s.business_id = k.business_id and s.employee_id = k.employee_id
          where k.business_id = b and s.profile_id = p.id and k.call_at >= start
        ) c), '[]'),
      'unmatched', case when mine is not null then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object(
          'employeeId', s.employee_id, 'name', s.name, 'calls', u.calls, 'connected', u.connected) order by s.name)
        from public.crocodial_staff s
        cross join lateral (
          select count(*)::int calls, (count(*) filter (where k.connected))::int connected from public.crocodial_calls k
          where k.business_id = b and k.employee_id = s.employee_id and k.call_at >= start
        ) u
        where s.business_id = b and s.profile_id is null and u.calls > 0), '[]') end,
      'attention', coalesce((select jsonb_agg(jsonb_build_object(
          'leadId', a.id, 'customerName', a.customer_name, 'ownerId', a.owner_id,
          'ownerName', (select full_name from public.profiles where id = a.owner_id), 'stage', a.stage,
          'daysUntouched', floor(a.idle_days)::int,
          'reason', case when a.last_fu is null then 'new_not_contacted' else 'untouched' end)
          order by a.idle_days desc)
        from attention a), '[]')
    )
  );
end $$;

revoke execute on function public.team_performance_report(int, uuid) from public, anon;
grant execute on function public.team_performance_report(int, uuid) to authenticated;
