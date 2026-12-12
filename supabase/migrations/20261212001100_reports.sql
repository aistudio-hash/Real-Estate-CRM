-- Reports on real data, counted in the database: the funnel (leads that reached each step), leads and bookings over time,
-- source quality and the team. Booking value and first-reply time stay unknown (null) until bookings carry a price and
-- messages are recorded. An executive's report covers their own leads only. Undo: drop function public.business_report.

create function public.business_report(p_range text, p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  b uuid := case when (select private.my_role()) = 'super_admin' then p_business else (select private.my_business_id()) end;
  mine uuid := case when (select private.my_role()) = 'sales_executive' then auth.uid() end;
  start timestamptz := now() - case p_range when '30d' then interval '30 days' when '90d' then interval '90 days' else interval '12 months' end;
  bucket text := case p_range when '30d' then 'week' else 'month' end;
  rank jsonb := '{"acquisition":0,"awareness":1,"qualification":2,"sales_conversation":3,"site_visit":4,"negotiation":5,"booking":6}';
  result jsonb;
begin
  if not (select private.is_active()) or b is null then raise exception 'Reports are for people in a business' using errcode = '42501'; end if;
  if p_range not in ('30d', '90d', '12m') then raise exception 'Unknown period' using errcode = '22023'; end if;

  with l as (
    select x.*, (rank ->> x.stage)::int as r from public.leads x
    where x.business_id = b and x.created_at >= start and (mine is null or x.owner_id = mine)
  ),
  periods as (  -- every week or month of the period, India time, so empty ones show as zero
    select g as p from generate_series(date_trunc(bucket, start at time zone 'Asia/Kolkata'), date_trunc(bucket, now() at time zone 'Asia/Kolkata'),
                                       ('1 ' || bucket)::interval) g
  )
  select jsonb_build_object(
    'range', p_range,
    'funnel', (select jsonb_object_agg(k, (select count(*) from l where l.r >= (rank ->> k)::int)) from jsonb_object_keys(rank) k),
    'bookingValue', null,
    'trend', (select coalesce(jsonb_agg(jsonb_build_object(
                'label', to_char(pp.p, case when bucket = 'week' then 'DD Mon' when p_range = '12m' then 'Mon YY' else 'Mon' end),
                'leads', (select count(*) from l where date_trunc(bucket, l.created_at at time zone 'Asia/Kolkata') = pp.p),
                'bookings', (select count(*) from l where l.stage = 'booking' and date_trunc(bucket, l.created_at at time zone 'Asia/Kolkata') = pp.p))
              order by pp.p), '[]') from periods pp),
    'sources', (select coalesce(jsonb_agg(jsonb_build_object('name', s.source, 'leads', s.n, 'qualifiedPct', s.q, 'bookings', s.bk) order by s.n desc, s.source), '[]')
                from (select l.source, count(*)::int n, round(100.0 * count(*) filter (where l.qualification = 'qualified') / count(*))::int q,
                             count(*) filter (where l.stage = 'booking')::int bk from l group by l.source) s),
    'team', (select coalesce(jsonb_agg(jsonb_build_object('ownerId', p.id, 'name', p.full_name,
                'leads', (select count(*) from l where l.owner_id = p.id),
                'visits', (select count(*) from public.site_visits v where v.business_id = b and v.owner_id = p.id and v.status = 'completed' and v.at >= start),
                'bookings', (select count(*) from l where l.owner_id = p.id and l.stage = 'booking'),
                'firstReplyMins', null) order by p.full_name), '[]')
             from public.profiles p
             where p.business_id = b and p.status = 'active' and p.role in ('sales_manager', 'sales_executive', 'business_admin') and (mine is null or p.id = mine))
  ) into result;
  return result;
end $$;
revoke all on function public.business_report(text, uuid) from public, anon;
grant execute on function public.business_report(text, uuid) to authenticated;
