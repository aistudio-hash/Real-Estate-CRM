-- One booking function for every channel: at most 2 visits per project per hour, visit hours only for public booking,
-- a confirmation per visit, and quiet leads that get no welcome or AI call. Two sessions booking at once are covered by
-- the API integration test; here the rules themselves. Addresses point at .invalid and the transaction is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
create function pg_temp.book(lead text, at text, pub boolean) returns text language sql as $$
  select result from private.book_visit(('00000000-0000-0000-0000-00000000' || lead)::uuid, '00000000-0000-0000-0000-0000000000a2',
    at::timestamptz, '00000000-0000-0000-0000-0000000000a5', 'WhatsApp', 'WhatsApp chatbot', 'Site visit booked (test)', pub) $$;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
reset role;
select public.connect_whatsapp('tok_0123456789', 'https://wa.invalid/v1/', '123456');
select public.connect_email('re_0123456789', 'Aaranya Homes <hello@example.com>', 'sales@example.com');
set local role authenticated;
reset role;

insert into public.leads (id, business_id, project_id, customer_name, phone_e164, email, source, qualification, owner_id)
select ('00000000-0000-0000-0000-00000000f00' || n)::uuid, '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2',
  'Booking Lead ' || n, '+91984000000' || n, 'lead' || n || '@example.com', 'Walk-in', case when n = 5 then 'not_qualified' else 'new' end,
  '00000000-0000-0000-0000-0000000000a5'
from generate_series(1, 6) n;

-- Free hours for public booking.
select is((select count(*)::int from private.visit_slots('00000000-0000-0000-0000-0000000000a2', '2099-12-20 12:00+05:30', 1)), 8,
  'a day has 8 slots, 10 AM to 5 PM');
select is((select label from private.visit_slots('00000000-0000-0000-0000-0000000000a2', '2099-12-20 12:00+05:30', 1) limit 1),
  'Sun 20 Dec, 10 AM', 'each slot has a label the chatbot can send');

-- The limit and the order of checks.
select is(pg_temp.book('f001', '2099-12-20 11:00+05:30', true), 'booked', 'a free hour is booked');
select is(pg_temp.book('f001', '2099-12-20 11:00+05:30', true), 'booked', 'the same booking again answers booked');
select is((select count(*)::int from public.site_visits where lead_id = '00000000-0000-0000-0000-00000000f001'), 1, 'and makes no second visit');
select is(pg_temp.book('f001', '2099-12-20 15:00+05:30', true), 'has_visit', 'a lead with a visit coming is refused');
select is(pg_temp.book('f002', '2099-12-20 11:30+05:30', false), 'booked', 'the screen may book any minute of an hour with a place left');
select is(pg_temp.book('f003', '2099-12-20 11:00+05:30', true), 'slot_full', 'a 3rd visit in the same hour is refused');
select is((select row(taken, free)::text from private.visit_slots('00000000-0000-0000-0000-0000000000a2', '2099-12-20 00:00+05:30', 1) where label like '%11 AM'),
  '(2,f)', 'the full hour shows as taken');
set local timezone = 'UTC';
select is(pg_temp.book('f004', '2099-12-20 05:45+00', false), 'slot_full', 'the hour is India time whatever the session''s time zone');
reset timezone;
select is(pg_temp.book('f003', '2099-12-20 09:00+05:30', true), 'outside_hours', 'public booking before 10 AM is refused');
select is(pg_temp.book('f003', '2099-12-20 12:30+05:30', true), 'outside_hours', 'and so is a time that is not on the hour');
select is(pg_temp.book('f003', ((now() at time zone 'Asia/Kolkata')::date - 1 + time '11:00')::text || '+05:30', true), 'too_soon',
  'public booking needs at least 1 hour''s notice');
select is(pg_temp.book('f003', '2099-12-21 09:30+05:30', false), 'booked', 'the screen and the AI call keep their own hours');
select is(pg_temp.book('f005', '2099-12-22 11:00+05:30', true), 'not_a_fit', 'a lead marked Not a fit is refused');

-- The CRM screen. It takes dates within a year only, so the full hour first moves to 100 days from now.
create temp table near as select (now() at time zone 'Asia/Kolkata')::date + 100 as d;
grant select on near to authenticated;
update public.site_visits set at = ((select d from near) + time '11:00') at time zone 'Asia/Kolkata' where lead_id in ('00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-00000000f002');
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select throws_like($$select public.schedule_site_visit('00000000-0000-0000-0000-00000000f006', '00000000-0000-0000-0000-0000000000a2', (select d from near), '11:15', null)$$,
  '%already has 2 visits%', 'the screen says the hour is full');
reset role;

-- A confirmation per visit.
select is((select count(*)::int from public.messages where lead_id = '00000000-0000-0000-0000-00000000f001' and template = 'site_visit'), 2,
  'a visit gets its confirmation on WhatsApp and by e-mail');
update public.site_visits set status = 'cancelled' where lead_id = '00000000-0000-0000-0000-00000000f001';
select pg_temp.book('f001', '2099-12-21 12:00+05:30', true);
select is((select count(*)::int from public.messages where lead_id = '00000000-0000-0000-0000-00000000f001' and template = 'site_visit'), 4,
  'a second visit after a cancel gets its own confirmation');
select private.send_message('00000000-0000-0000-0000-00000000f001', 'whatsapp', 'site_visit',
  jsonb_build_object('date', '21 Dec 2099', 'time', '12:00 PM', 'visitId', (select id from public.site_visits
    where lead_id = '00000000-0000-0000-0000-00000000f001' and status = 'scheduled')));
select is((select count(*)::int from public.messages where lead_id = '00000000-0000-0000-0000-00000000f001' and template = 'site_visit'), 4,
  'the same visit is never confirmed twice');

-- Quiet leads.
select set_config('fms.quiet', '1', true);
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, owner_id) values
  ('00000000-0000-0000-0000-00000000f007', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Quiet Lead',
   '+919840000007', 'WhatsApp', '00000000-0000-0000-0000-0000000000a5');
select set_config('fms.quiet', '', true);
select is((select count(*)::int from public.messages where lead_id = '00000000-0000-0000-0000-00000000f007')
        + (select count(*)::int from public.ai_calls where lead_id = '00000000-0000-0000-0000-00000000f007'), 0,
  'a quiet lead gets no welcome and no AI call');

select * from finish();
rollback;
