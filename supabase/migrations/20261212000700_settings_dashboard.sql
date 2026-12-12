-- Plan 5: business settings, and the Home numbers counted in the database (exact, whoever is looking).
-- Rollback: drop function public.business_settings(), public.save_business_settings(jsonb), public.dashboard_summary(),
-- public.dashboard_attention(); alter table public.businesses drop the added columns and constraints.

alter table public.businesses
  add column gstin text not null default '' check (gstin = '' or gstin ~ '^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  add column support_phone text not null default '' check (support_phone = '' or support_phone ~ '^\+91[6-9]\d{9}$'),
  add column office_start text not null default '10:00' check (office_start ~ '^([01]\d|2[0-3]):[0-5]\d$'),
  add column office_end text not null default '19:00' check (office_end ~ '^([01]\d|2[0-3]):[0-5]\d$'),
  add column quiet_start text not null default '21:00' check (quiet_start ~ '^([01]\d|2[0-3]):[0-5]\d$'),
  add column quiet_end text not null default '09:00' check (quiet_end ~ '^([01]\d|2[0-3]):[0-5]\d$'),
  add column notify_new_lead boolean not null default true,
  add column notify_visit_booked boolean not null default true,
  add column daily_summary boolean not null default false,
  add constraint businesses_office_hours check (office_end > office_start),
  -- India's telemarketing rules: no promotional calls between 21:00 and 09:00, so quiet hours must cover that window.
  add constraint businesses_quiet_hours check (quiet_start <= '21:00' and quiet_end >= '09:00' and quiet_start > quiet_end);

-- Settings as the screens use them (BusinessSettings), for everyone in the business.
create function public.business_settings() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare b public.businesses;
begin
  if not (select private.is_active()) then raise exception 'Not signed in' using errcode = '42501'; end if;
  select * into b from public.businesses where id = (select private.my_business_id());
  if b.id is null then raise exception 'No business' using errcode = '42501'; end if;
  return jsonb_build_object('displayName', b.name, 'legalName', coalesce(b.legal_name, b.name), 'gstin', b.gstin, 'supportPhone', b.support_phone,
    'officeStart', b.office_start, 'officeEnd', b.office_end, 'quietStart', b.quiet_start, 'quietEnd', b.quiet_end, 'languages', to_jsonb(b.languages),
    'notifyNewLead', b.notify_new_lead, 'notifyVisitBooked', b.notify_visit_booked, 'dailySummary', b.daily_summary);
end $$;

-- The business admin saves them (the API checks the form rules first; the constraints above check them again).
create function public.save_business_settings(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := (select private.my_business_id());
begin
  if not (select private.is_active()) or (select private.my_role()) is distinct from 'business_admin' or b is null then
    raise exception 'Only a business admin can change business settings' using errcode = '42501';
  end if;
  update public.businesses set
    name = trim(p ->> 'displayName'), legal_name = trim(p ->> 'legalName'), gstin = upper(trim(p ->> 'gstin')), support_phone = p ->> 'supportPhone',
    office_start = p ->> 'officeStart', office_end = p ->> 'officeEnd', quiet_start = p ->> 'quietStart', quiet_end = p ->> 'quietEnd',
    languages = array(select jsonb_array_elements_text(p -> 'languages')),
    notify_new_lead = (p ->> 'notifyNewLead')::boolean, notify_visit_booked = (p ->> 'notifyVisitBooked')::boolean,
    daily_summary = (p ->> 'dailySummary')::boolean
  where id = b;
  insert into public.audit_events (business_id, actor_id, action, target) values (b, auth.uid(), 'Changed business settings', trim(p ->> 'displayName'));
  return public.business_settings();
end $$;

-- Home numbers for the caller's business, this month (India time) against last month. Counts every lead, not only readable ones.
create function public.dashboard_summary()
returns table (new_leads int, new_leads_prev int, qualified int, bookings int, stage_counts jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare b uuid := (select private.my_business_id());
        m timestamptz := date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata';
begin
  if not (select private.is_active()) then raise exception 'Not signed in' using errcode = '42501'; end if;
  return query
  select (count(*) filter (where l.created_at >= m))::int,
         (count(*) filter (where l.created_at >= m - interval '1 month' and l.created_at < m))::int,
         (count(*) filter (where l.created_at >= m and l.qualification = 'qualified'))::int,
         -- Bookings among this month's new leads, so conversion (bookings / new leads) compares like with like.
         (count(*) filter (where l.created_at >= m and l.stage = 'booking'))::int,
         (select coalesce(jsonb_object_agg(s.stage, s.n), '{}'::jsonb) from (select stage, count(*)::int n from public.leads where business_id = b group by stage) s)
  from public.leads l where l.business_id = b;
end $$;

-- "Needs your attention": open tasks due today or earlier (own tasks; every task for admins and managers), and leads from the
-- last three days with no owner (admins and managers). Overdue first, at most 20.
create function public.dashboard_attention()
returns table (id uuid, kind text, lead_id uuid, customer_name text, urgency text, reason text, due date)
language plpgsql stable security definer set search_path = '' as $$
declare b uuid := (select private.my_business_id());
        lead_role boolean := (select private.my_role()) in ('business_admin', 'sales_manager');
        today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if not (select private.is_active()) then raise exception 'Not signed in' using errcode = '42501'; end if;
  return query
  select * from (
    select t.id as x_id, 'task'::text as x_kind, t.lead_id as x_lead, l.customer_name as x_name,
           case when t.due < today then 'overdue' else 'today' end as x_urgency, t.title as x_reason, t.due as x_due
    from public.lead_tasks t join public.leads l on l.id = t.lead_id
    where t.business_id = b and not t.done and t.due <= today and (lead_role or t.owner_id = auth.uid())
      and private.can_see_lead(l.business_id, l.owner_id)  -- never a lead the caller can't open (e.g. reassigned since)
    union all
    select l.id, 'lead'::text, l.id, l.customer_name, 'new', 'New lead, no owner yet', null::date
    from public.leads l
    where lead_role and l.business_id = b and l.owner_id is null and l.created_at > now() - interval '3 days'
  ) a order by case a.x_urgency when 'overdue' then 0 when 'today' then 1 else 2 end, a.x_due nulls last
  limit 20;
end $$;

revoke execute on function public.business_settings(), public.save_business_settings(jsonb), public.dashboard_summary(), public.dashboard_attention()
  from public, anon;
grant execute on function public.business_settings(), public.save_business_settings(jsonb), public.dashboard_summary(), public.dashboard_attention()
  to authenticated;
