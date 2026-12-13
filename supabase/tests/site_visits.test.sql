-- Site visits on real data: booked by whoever may edit the lead, visible with the lead, recorded in its history. No reminder is sent.
begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

create function pg_temp.act_as(uid uuid, aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true) $$;
create temp table v (id uuid);
grant all on v to authenticated;
create temp table tomorrow as select ((now() at time zone 'Asia/Kolkata')::date + 1) as d;
grant select on tomorrow to authenticated;

insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, stage, qualification, owner_id) values
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Visit Mine', '+919810000001', 'Walk-in', 'qualification', 'qualified', '00000000-0000-0000-0000-0000000000a5'),
  ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Visit Not Fit', '+919810000002', 'Walk-in', 'acquisition', 'not_qualified', '00000000-0000-0000-0000-0000000000a5'),
  ('00000000-0000-0000-0000-00000000e003', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Visit Colleague', '+919810000003', 'Walk-in', 'negotiation', 'qualified', '00000000-0000-0000-0000-0000000000a6');

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
insert into v select public.schedule_site_visit('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-0000000000a2', (select d from tomorrow), '11:00', null);
select is((select status from public.site_visits where id = (select id from v)), 'scheduled', 'the owner books a visit for their lead');
select is((select owner_id from public.site_visits where id = (select id from v)), '00000000-0000-0000-0000-0000000000a5'::uuid, 'with the lead''s owner as host by default');
select is((select to_char(at at time zone 'Asia/Kolkata', 'HH24:MI') from public.site_visits where id = (select id from v)), '11:00', 'at 11:00 India time');
select is((select stage from public.lead_list where id = '00000000-0000-0000-0000-00000000e001'), 'site_visit', 'the lead moves to Site visit');
select throws_like($$select public.schedule_site_visit('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-0000000000a2', (select d from tomorrow), '12:00', null)$$,
  '%already has a visit%', 'a second upcoming visit for the same lead is refused');
select throws_like($$select public.schedule_site_visit('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-0000000000a2', (select d from tomorrow), '11:00', null)$$,
  '%Not a fit%', 'a "Not a fit" lead cannot be booked');
select throws_like($$select public.schedule_site_visit('00000000-0000-0000-0000-00000000e003', '00000000-0000-0000-0000-0000000000a2', (select d from tomorrow), '11:00', null)$$,
  '%not found%', 'an executive cannot book a colleague''s lead');
select throws_like($$select public.schedule_site_visit('00000000-0000-0000-0000-00000000e003', '00000000-0000-0000-0000-0000000000a2', (select d - 2 from tomorrow), '11:00', null)$$,
  '%not found%', 'still not found for a past date (the lead check comes first)');
select is((select count(*)::int from public.site_visits where lead_id = '00000000-0000-0000-0000-00000000e003'), 0, 'and cannot see visits of leads they cannot see');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
select throws_like($$select public.schedule_site_visit('00000000-0000-0000-0000-00000000e003', '00000000-0000-0000-0000-0000000000a2', (select d - 2 from tomorrow), '11:00', null)$$,
  '%today or a later date%', 'a past date is refused');
select throws_like($$select public.schedule_site_visit('00000000-0000-0000-0000-00000000e003', '00000000-0000-0000-0000-0000000000b2', (select d from tomorrow), '11:00', null)$$,
  '%one of your projects%', 'another business''s project is refused');
select lives_ok($$select public.schedule_site_visit('00000000-0000-0000-0000-00000000e003', '00000000-0000-0000-0000-0000000000a2', (select d from tomorrow), '16:30', '00000000-0000-0000-0000-0000000000a5')$$,
  'a manager books any lead, with another host');
select is((select stage from public.lead_list where id = '00000000-0000-0000-0000-00000000e003'), 'negotiation', 'a lead already past Site visit is not moved back');
select throws_like($$select public.schedule_site_visit('00000000-0000-0000-0000-00000000e003', '00000000-0000-0000-0000-0000000000a2', (now() at time zone 'Asia/Kolkata')::date, '00:00', null)$$,
  '%later time%', 'a time already gone today is refused');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select is((select count(*)::int from public.site_visits where lead_id = '00000000-0000-0000-0000-00000000e003'), 1, 'the host sees a visit on a colleague''s lead');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select lives_ok($$select public.set_site_visit_status((select id from v), 'confirmed')$$, 'the host confirms');
select lives_ok($$select public.record_site_visit_outcome((select id from v), 'hot', 'Loved the 2 BHK sample flat', 'Send the price sheet')$$, 'and records how it went');
select results_eq($$select status, outcome_interest, outcome_note from public.site_visits where id = (select id from v)$$,
  $$values ('completed', 'hot', 'Loved the 2 BHK sample flat')$$, 'the visit is completed with its outcome');
select is((select next_step from public.lead_list where id = '00000000-0000-0000-0000-00000000e001'), 'Send the price sheet', 'and the lead''s next step is set');
select throws_like($$select public.set_site_visit_status((select id from v), 'cancelled')$$, '%already closed%', 'a completed visit cannot be cancelled');
select throws_ok($$insert into public.site_visits (business_id, lead_id, project_id, at) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-0000000000a2', now())$$,
  '42501', null, 'nobody writes visits directly');
reset role;
select is((select array_agg(title order by title) from public.timeline_events where lead_id = '00000000-0000-0000-0000-00000000e001' and kind = 'site_visit'),
  array['Site visit booked for ' || to_char((select d from tomorrow), 'YYYY-MM-DD') || ' at 11:00', 'Site visit confirmed', 'Visited: hot interest'],
  'each step is one line in the lead''s history');

select * from finish();
rollback;
