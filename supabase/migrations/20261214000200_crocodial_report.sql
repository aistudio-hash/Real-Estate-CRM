-- Staff calling report: per Crocodial staff member, the calls, connected calls, talk time and leads called in the period
-- (today, 7 or 30 days, India time), and their open leads never called from Crocodial. An executive sees their own row only.
-- Rollback: drop function public.crocodial_call_report(int, uuid);

create function public.crocodial_call_report(p_days int, p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  b uuid := case when (select private.my_role()) = 'super_admin' then p_business else (select private.my_business_id()) end;
  mine uuid := case when (select private.my_role()) = 'sales_executive' then auth.uid() end;
  -- "Today" starts at midnight India time; 7 and 30 days count today too.
  start timestamptz := (date_trunc('day', now() at time zone 'Asia/Kolkata') - (p_days - 1) * interval '1 day') at time zone 'Asia/Kolkata';
begin
  if not (select private.is_active()) or b is null then raise exception 'Reports are for people in a business' using errcode = '42501'; end if;
  if p_days not in (1, 7, 30) then raise exception 'Unknown period' using errcode = '22023'; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'employeeId', s.employee_id, 'name', coalesce(p.full_name, s.name), 'matched', p.id is not null,
      'calls', coalesce(c.calls, 0), 'connected', coalesce(c.connected, 0), 'talkSeconds', coalesce(c.talk, 0), 'leadsCalled', coalesce(c.leads, 0),
      'notCalled', case when p.id is null then null else (
        select count(*)::int from public.leads l where l.business_id = b and l.owner_id = p.id and l.stage <> 'booking'
          and not exists (select 1 from public.crocodial_calls k where k.business_id = b and k.lead_id = l.id)) end)
      order by coalesce(c.calls, 0) desc, coalesce(p.full_name, s.name)), '[]')
    from public.crocodial_staff s
    left join public.profiles p on p.id = s.profile_id
    left join lateral (
      select count(*)::int calls, (count(*) filter (where k.connected))::int connected, sum(k.duration_seconds)::int talk, count(distinct k.lead_id)::int leads
      from public.crocodial_calls k where k.business_id = b and k.employee_id = s.employee_id and k.call_at >= start
    ) c on true
    where s.business_id = b and (mine is null or s.profile_id = mine)
  );
end $$;

revoke execute on function public.crocodial_call_report(int, uuid) from public, anon;
grant execute on function public.crocodial_call_report(int, uuid) to authenticated;
