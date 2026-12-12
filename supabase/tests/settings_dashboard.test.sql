-- Plan 5: business settings and the Home numbers. Counts cover every lead of the business; only the admin saves settings.
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

create function pg_temp.act_as(uid uuid, aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true) $$;

-- Leads of business A: two this month (one booked, one qualified), one last month, one new and unassigned. Tasks for the executive.
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, owner_id, stage, qualification, created_at)
select v.id::uuid, '00000000-0000-0000-0000-0000000000a1', (select id from public.projects where business_id = '00000000-0000-0000-0000-0000000000a1' limit 1),
       v.name, v.phone, 'Walk-in', v.owner::uuid, v.stage, v.qual, v.created::timestamptz
from (values
  ('00000000-0000-0000-0000-00000000d001', 'Dash One', '+919870000101', '00000000-0000-0000-0000-0000000000a3', 'booking', 'qualified', now()),
  ('00000000-0000-0000-0000-00000000d002', 'Dash Two', '+919870000102', '00000000-0000-0000-0000-0000000000a5', 'awareness', 'qualified', now()),
  ('00000000-0000-0000-0000-00000000d003', 'Dash Three', '+919870000103', '00000000-0000-0000-0000-0000000000a3', 'booking', 'new', date_trunc('month', now()) - interval '3 days'),
  ('00000000-0000-0000-0000-00000000d004', 'Dash Four', '+919870000104', null, 'acquisition', 'new', now()),
  ('00000000-0000-0000-0000-00000000d005', 'Dash Five', '+919870000105', '00000000-0000-0000-0000-0000000000a4', 'awareness', 'new', now())
) as v(id, name, phone, owner, stage, qual, created);
insert into public.lead_tasks (business_id, lead_id, title, due, owner_id) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000d002', 'Call back', (now() at time zone 'Asia/Kolkata')::date - 1, '00000000-0000-0000-0000-0000000000a5'),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000d002', 'Send brochure', (now() at time zone 'Asia/Kolkata')::date, '00000000-0000-0000-0000-0000000000a5'),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000d002', 'Next week', (now() at time zone 'Asia/Kolkata')::date + 7, '00000000-0000-0000-0000-0000000000a5'),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000d005', 'Reassigned away', (now() at time zone 'Asia/Kolkata')::date, '00000000-0000-0000-0000-0000000000a5');
-- An old booking edited today must not count as a booking this month.
update public.leads set updated_at = now() where id = '00000000-0000-0000-0000-00000000d003';
set local role authenticated;

-- Executive of A: business-wide numbers, own tasks
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5', 'aal1');
select results_eq($$select new_leads >= 3, qualified >= 2, bookings >= 1 from public.dashboard_summary()$$, $$values (true, true, true)$$,
  'the numbers count leads the executive cannot open');
select ok((select (stage_counts ->> 'booking')::int >= 1 from public.dashboard_summary()), 'with counts by stage');
select results_eq($$select urgency, reason from public.dashboard_attention() where lead_id = '00000000-0000-0000-0000-00000000d002' order by urgency$$,
  $$values ('overdue', 'Call back'), ('today', 'Send brochure')$$, 'their overdue and today''s tasks need attention, not next week''s');
select ok(not exists (select 1 from public.dashboard_attention() where urgency = 'new'), 'new unassigned leads are for admins and managers');
select ok(not exists (select 1 from public.dashboard_attention() where reason = 'Reassigned away'), 'a task on a lead now owned by someone else stays hidden');
select is((select bookings from public.dashboard_summary()), 1, 'bookings count this month''s leads only (an old booking edited today does not count)');
select is((select settings ->> 'officeStart' from public.business_settings() as settings), '10:00', 'everyone reads the settings');
select throws_ok($$select public.save_business_settings('{"displayName":"X Builders"}'::jsonb)$$, '42501', null, 'but only the admin saves them');

-- Business admin of A
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select ok(exists (select 1 from public.dashboard_attention() where urgency = 'new' and lead_id = '00000000-0000-0000-0000-00000000d004'),
  'the admin sees the new unassigned lead');
select ok(exists (select 1 from public.dashboard_attention() where reason = 'Call back'), 'and every task of the business');
select lives_ok($$select public.save_business_settings('{"displayName":"Aaranya Homes","legalName":"Aaranya Developers Pvt Ltd","gstin":"27ABCDE1234F1Z5",
  "supportPhone":"+919876543210","officeStart":"09:30","officeEnd":"19:00","quietStart":"21:00","quietEnd":"09:00","languages":["English","Marathi"],
  "notifyNewLead":true,"notifyVisitBooked":false,"dailySummary":true}'::jsonb)$$, 'the admin saves the settings');
select results_eq($$select name, gstin, office_start, languages from public.businesses where id = '00000000-0000-0000-0000-0000000000a1'$$,
  $$values ('Aaranya Homes', '27ABCDE1234F1Z5', '09:30', array['English', 'Marathi'])$$, 'and they are stored');
select throws_ok($$select public.save_business_settings('{"displayName":"Aaranya Homes","legalName":"Aaranya Developers Pvt Ltd","gstin":"27ABCDE1234F1Z5",
  "supportPhone":"+919876543210","officeStart":"09:30","officeEnd":"19:00","quietStart":"22:00","quietEnd":"09:00","languages":["English"],
  "notifyNewLead":true,"notifyVisitBooked":false,"dailySummary":true}'::jsonb)$$, '23514', null, 'quiet hours must cover 21:00 to 09:00');

-- Business B sees none of A
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b5', 'aal1');
select ok(not exists (select 1 from public.dashboard_attention() where lead_id::text like '00000000-0000-0000-0000-00000000d00%'), 'business B sees no attention items of A');
select is((select new_leads from public.dashboard_summary()), 0, 'and none of its numbers');

select * from finish();
rollback;
