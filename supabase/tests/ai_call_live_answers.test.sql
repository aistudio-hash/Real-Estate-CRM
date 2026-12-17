-- Answers sent during the AI call fill the requirements and keep the call open; a report without the number goes to the
-- only open call; the end-of-call report then closes it as before.
-- The API address points at bolify.invalid, and the transaction is rolled back, so pg_net never sends anything.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
create temp table hook (id uuid, secret text);
grant all on hook to authenticated;

insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, stage, owner_id, requirements) values
  ('00000000-0000-0000-0000-00000000c101', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Meera Shah',
   '+919820000101', 'Walk-in', 'acquisition', '00000000-0000-0000-0000-0000000000a5', '{}');

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select public.save_calling_provider('bolify');
select public.connect_calling('key_0123456789', '+919876543210', 'https://bolify.invalid');
insert into hook select * from public.set_bolify_agent('agent_1', 'dialer_1');
select public.set_sending_mode('test', array['+919820000101']);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select public.request_ai_call('00000000-0000-0000-0000-00000000c101');
reset role;
update public.ai_calls set status = 'placed' where lead_id = '00000000-0000-0000-0000-00000000c101';

select is(public.receive_ai_call_report((select id from hook), (select secret from hook), '{"phone_number": "9820000101", "property_type": "2 BHK"}'),
  'live', 'an answers-only report is taken as a live answer');
select is((select requirements from public.leads where id = '00000000-0000-0000-0000-00000000c101'), '{"propertyType": "2 BHK"}'::jsonb,
  'the answer is on the lead at once');
select is((select status from public.ai_calls where lead_id = '00000000-0000-0000-0000-00000000c101'), 'placed', 'the call stays open');

select is(public.receive_ai_call_report((select id from hook), (select secret from hook), '{"budget_max_lakh": "60", "call_outcome": "not mentioned"}'),
  'live', 'without a number, the report goes to the only open call');
select is((select requirements ->> 'budgetMax' from public.leads where id = '00000000-0000-0000-0000-00000000c101'), '6000000',
  'the second answer is added to the first');
select is((select result from public.ai_call_reports order by received_at desc, id limit 1), 'live', 'the report is kept as live');

select is(public.receive_ai_call_report((select id from hook), (select secret from hook), '{"phone_number": "+919820000101",
  "call_outcome": "interested", "call_summary": "Wants a 2 BHK.", "site_visit_time": "Saturday 11 AM"}'), 'applied', 'the end-of-call report is applied');
select is((select status from public.ai_calls where lead_id = '00000000-0000-0000-0000-00000000c101'), 'completed', 'and closes the call');

select * from finish();
rollback;
