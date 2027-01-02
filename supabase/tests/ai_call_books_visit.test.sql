-- The AI call books the site visit when the customer gives a clear date and time; an unclear time leaves a task instead.
-- The API address points at bolify.invalid, and the transaction is rolled back, so pg_net never sends anything.
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
create temp table hook (id uuid, secret text);
grant all on hook to authenticated;
-- A visit time so many days from now, as the AI writes it (it books at most 60 days ahead).
create function pg_temp.day(d int, hour text) returns text language sql as $$ select to_char((now() at time zone 'Asia/Kolkata')::date + d, 'YYYY-MM-DD ') || hour $$;

insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, stage, owner_id, requirements) values
  ('00000000-0000-0000-0000-00000000c101', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Meera Shah',
   '+919820000101', 'Walk-in', 'acquisition', '00000000-0000-0000-0000-0000000000a5', '{}'),
  ('00000000-0000-0000-0000-00000000c102', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Kabir Rao',
   '+919820000102', 'Walk-in', 'acquisition', '00000000-0000-0000-0000-0000000000a5', '{}'),
  ('00000000-0000-0000-0000-00000000c103', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Nisha Pai',
   '+919820000103', 'Walk-in', 'acquisition', '00000000-0000-0000-0000-0000000000a5', '{}');

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select public.save_calling_provider('bolify');
select public.connect_calling('key_0123456789', '+919876543210', 'https://bolify.invalid');
insert into hook select * from public.set_bolify_agent('agent_1', 'dialer_1');
reset role;
select public.connect_whatsapp_webhook('https://hooks.invalid/webhook/abc123');
set local role authenticated;
select public.set_sending_mode('test', array['+919820000101', '+919820000102', '+919820000103']);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select public.request_ai_call('00000000-0000-0000-0000-00000000c101');
reset role;
update public.ai_calls set status = 'placed' where lead_id = '00000000-0000-0000-0000-00000000c101';

select is(private.ai_visit_at('20/12/2099 4:30 pm'), '2099-12-20 11:00:00+00'::timestamptz, 'a date and time is read as India time');
select is(private.ai_visit_at('Saturday 11 AM'), null, 'a day name alone is not a time');

select is(public.receive_ai_call_report((select id from hook), (select secret from hook), jsonb_build_object('phone_number', '9820000101', 'site_visit_time', pg_temp.day(20, '11:00'))),
  'live', 'the answer is taken during the call');
select is((select array[booked_via, status, to_char(at at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI')] from public.site_visits
  where lead_id = '00000000-0000-0000-0000-00000000c101'), array['AI call', 'scheduled', pg_temp.day(20, '11:00')], 'the visit is booked by the AI call');
select is((select stage from public.leads where id = '00000000-0000-0000-0000-00000000c101'), 'site_visit', 'the lead moves to Site visit');
select ok(exists (select 1 from public.messages where lead_id = '00000000-0000-0000-0000-00000000c101' and template = 'site_visit'),
  'and the visit confirmation goes out');

select is(public.receive_ai_call_report((select id from hook), (select secret from hook), jsonb_build_object('phone_number', '9820000101',
  'call_outcome', 'interested', 'call_summary', 'Visit booked.', 'site_visit_time', pg_temp.day(21, '10:00'))), 'applied', 'the end-of-call report is applied');
select is((select count(*)::int from public.site_visits where lead_id = '00000000-0000-0000-0000-00000000c101' and status = 'scheduled'), 1, 'a second time does not book twice');
select is((select next_step from public.leads where id = '00000000-0000-0000-0000-00000000c101'), 'Site visit on ' || private.visit_label((pg_temp.day(21, '10:00') || '+05:30')::timestamptz), 'the next step is the visit, not proposing one');
select is((select count(*)::int from public.lead_tasks where lead_id = '00000000-0000-0000-0000-00000000c101' and not done and title like '%Propose a site visit'), 0,
  'and no open task asks to propose one');

-- An unclear time: no visit, a task for the owner once the call ends.
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select public.request_ai_call('00000000-0000-0000-0000-00000000c102');
reset role;
update public.ai_calls set status = 'placed' where lead_id = '00000000-0000-0000-0000-00000000c102';
select public.receive_ai_call_report((select id from hook), (select secret from hook), '{"phone_number": "9820000102",
  "call_outcome": "interested", "call_summary": "Wants to visit.", "site_visit_time": "Saturday morning"}');
select is((select array[(select count(*) from public.site_visits where lead_id = '00000000-0000-0000-0000-00000000c102')::text, title]
  from public.lead_tasks where lead_id = '00000000-0000-0000-0000-00000000c102' and title like 'Book the site visit%'),
  array['0', 'Book the site visit the customer asked for on the AI call: Saturday morning'], 'an unclear time leaves a task, not a visit');

-- A full hour: no visit; at the end of the call (not during it) a task for the owner to offer another time.
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, owner_id)
select ('00000000-0000-0000-0000-00000000c1' || n)::uuid, '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2',
  'Filler ' || n, '+9198200001' || n, 'Walk-in', '00000000-0000-0000-0000-0000000000a5' from generate_series(10, 11) n;
select private.book_visit(('00000000-0000-0000-0000-00000000c1' || n)::uuid, '00000000-0000-0000-0000-0000000000a2', (pg_temp.day(22, '16:00') || '+05:30')::timestamptz,
  '00000000-0000-0000-0000-0000000000a5', 'Executive', null, 'Filler', false) from generate_series(10, 11) n;
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select public.request_ai_call('00000000-0000-0000-0000-00000000c103');
reset role;
update public.ai_calls set status = 'placed' where lead_id = '00000000-0000-0000-0000-00000000c103';
select public.receive_ai_call_report((select id from hook), (select secret from hook), jsonb_build_object('phone_number', '9820000103', 'site_visit_time', pg_temp.day(22, '16:00')));
select is((select count(*)::int from public.lead_tasks where lead_id = '00000000-0000-0000-0000-00000000c103'), 0, 'a full hour leaves no task during the call');
select public.receive_ai_call_report((select id from hook), (select secret from hook), jsonb_build_object('phone_number', '9820000103',
  'call_outcome', 'interested', 'call_summary', 'Wants 4 PM.', 'site_visit_time', pg_temp.day(22, '16:00')));
select is((select count(*)::int from public.site_visits where lead_id = '00000000-0000-0000-0000-00000000c103'), 0, 'a full hour books nothing');
select is((select title from public.lead_tasks where lead_id = '00000000-0000-0000-0000-00000000c103' and title like 'AI call agreed%'),
  'AI call agreed a visit on ' || to_char(pg_temp.day(22, '16:00')::timestamp, 'DD Mon YYYY') || ' at 04:00 PM, but that hour already has 2 visits. Offer another time', 'and leaves the owner a task at the end');

update public.site_visits set status = 'cancelled' where lead_id = '00000000-0000-0000-0000-00000000c101';
select is((select next_step from public.leads where id = '00000000-0000-0000-0000-00000000c101'), 'Agree a new visit time', 'a cancelled visit asks for a new time');

select * from finish();
rollback;
