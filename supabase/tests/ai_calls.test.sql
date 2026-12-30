-- Live AI calls with Bolify: who may set it up and ask for calls, test mode only reaches test numbers, Bolify's report
-- needs its secret and is stored before the rules run, and each outcome leads to the right stage, next step and task.
-- The API address points at bolify.invalid, and the transaction is rolled back, so pg_net never sends anything.
begin;
create extension if not exists pgtap with schema extensions;
select plan(34);

create function pg_temp.act_as(uid uuid, aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true) $$;
create temp table hook (id uuid, secret text);
create temp table call (id uuid);
grant all on hook, call to authenticated, anon;

insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, stage, owner_id) values
  ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Rohan Kulkarni', '+919820000001', 'Walk-in', 'acquisition', '00000000-0000-0000-0000-0000000000a5'),
  ('00000000-0000-0000-0000-00000000c002', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Sneha Patil', '+919820000002', 'Walk-in', 'acquisition', '00000000-0000-0000-0000-0000000000a5'),
  ('00000000-0000-0000-0000-00000000c003', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Not A Test Number', '+919820000003', 'Walk-in', 'acquisition', '00000000-0000-0000-0000-0000000000a5'),
  ('00000000-0000-0000-0000-00000000c004', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Colleague Lead', '+919820000004', 'Walk-in', 'acquisition', '00000000-0000-0000-0000-0000000000a6');

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5', 'aal1');
select throws_ok($$select public.set_bolify_agent('agent_1', 'dialer_1')$$, '42501', null, 'an executive cannot set up the Bolify agent');
select throws_ok($$select public.set_sending_mode('test', array['+919820000001'])$$, '42501', null, 'nor change the sending mode');
select throws_ok($$select public.request_ai_call('00000000-0000-0000-0000-00000000c001')$$, '22023', 'Connect Bolify and pick its agent first',
  'no AI call before Bolify is set up');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$select public.set_bolify_agent('agent_1', 'dialer_1')$$, '22023', 'Pick Bolify and save its API key first', 'Bolify comes first');
select public.save_calling_provider('bolify');
select public.connect_calling('key_0123456789', '+919876543210', 'https://bolify.invalid');
select throws_ok($$select public.set_bolify_agent('agent 1', 'dialer_1')$$, '22023', null, 'an agent id with spaces is refused');
insert into hook select * from public.set_bolify_agent('agent_1', 'dialer_1');
select is((select length(secret) from hook), 64, 'the admin gets the report secret once');
select is((select mode from public.sending_settings()), 'simulated', 'a business starts in Simulated mode');

-- Simulated: the request is recorded, nothing is posted.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
insert into call select public.request_ai_call('00000000-0000-0000-0000-00000000c001');
reset role;
select is((select status from public.ai_calls where id = (select id from call)), 'simulated', 'in Simulated mode the call is only recorded');
select is((select count(*)::int from net.http_request_queue), 0, 'and nothing is posted to Bolify');
select is((select title from public.timeline_events where lead_id = '00000000-0000-0000-0000-00000000c001' and kind = 'ai_call'), 'AI call (simulated)',
  'the lead''s history says it was simulated');
set local role authenticated;

-- Test mode: only the test numbers.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$select public.set_sending_mode('test', '{}')$$, '22023', 'Test mode needs at least one test number', 'test mode needs a test number');
select throws_ok($$select public.set_sending_mode('test', array['9820000001'])$$, '22023', null, 'a number without +91 is refused');
select throws_ok($$select public.set_sending_mode('live', array['+919820000001'])$$, '22023', 'Only Amuwa can turn on real messages', 'a business cannot turn on real messages itself');
select lives_ok($$select public.set_sending_mode('test', array['+919820000001', '+919820000002'])$$, 'the admin turns on test mode');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select throws_ok($$select public.request_ai_call('00000000-0000-0000-0000-00000000c003')$$, '22023',
  'In test mode, AI calls only go to the business''s test numbers', 'a number outside the test list is never called');
select throws_like($$select public.request_ai_call('00000000-0000-0000-0000-00000000c004')$$, '%not found%', 'an executive cannot call a colleague''s lead');
delete from call;
insert into call select public.request_ai_call('00000000-0000-0000-0000-00000000c001');
select throws_ok($$select public.request_ai_call('00000000-0000-0000-0000-00000000c001')$$, '22023', 'An AI call to this lead is already under way',
  'one call at a time per lead');
select is((select status from public.ai_calls where id = (select id from call)), 'placing', 'the executive''s call is being placed');
reset role;
select results_eq($$select url, headers ->> 'x-api-key', convert_from(body, 'utf8')::jsonb -> 'phone_number' ->> 0, convert_from(body, 'utf8')::jsonb ->> 'assistant_id'
                   from net.http_request_queue$$,
  $$values ('https://bolify.invalid/playground/call', 'key_0123456789', '+919820000001', 'agent_1')$$,
  'the request goes to Bolify with the key from Vault, the lead''s number and the agent');
select is((select (convert_from(body, 'utf8')::jsonb ->> 'description')::jsonb ->> 'project_name' from net.http_request_queue), 'Aaranya Residences',
  'the project name is passed for the script');

-- Bolify's report.
set local role anon;
select is(public.receive_ai_call_report((select id from hook), 'wrong', '{"phone_number": "+919820000001", "call_outcome": "Interested"}'), 'refused',
  'a report without the secret is refused');
select is(public.receive_ai_call_report((select id from hook), (select secret from hook),
  '{"phone_number": "9820000001", "call_outcome": "Interested, wants a site visit on Saturday", "call_summary": "Asked about 2 BHK prices",
    "sentiment_analysis": "Positive", "recording_url": "https://cdn.example/r.mp3", "call_duration": 184, "extra": "dropped"}'), 'applied',
  'a report with the secret is applied to the open call to that number');
select is(public.receive_ai_call_report((select id from hook), (select secret from hook), '{"phone_number": "+919820000001", "call_outcome": "Interested"}'),
  'unmatched', 'a second report for the same call finds no open call');
reset role;
select results_eq($$select result, payload ? 'extra' from public.ai_call_reports order by result$$,
  $$values ('applied', false), ('refused', false), ('unmatched', false)$$, 'every report is stored, only with the known fields; the refused one stores nothing');
select results_eq($$select status, outcome, duration_sec, recording_url from public.ai_calls where id = (select id from call)$$,
  $$values ('completed', 'interested', 184, 'https://cdn.example/r.mp3')$$, 'the call is completed with its outcome');
select results_eq($$select stage, next_step from public.leads where id = '00000000-0000-0000-0000-00000000c001'$$,
  $$values ('qualification', 'Propose a site visit')$$, 'an interested lead moves to Qualifying with a site visit as next step');
select results_eq($$select title, owner_id from public.lead_tasks where lead_id = '00000000-0000-0000-0000-00000000c001'$$,
  $$values ('AI call: interested. Propose a site visit', '00000000-0000-0000-0000-0000000000a5'::uuid)$$, 'and its owner gets a task');

select is(array[private.ai_call_outcome('Not interested'), private.ai_call_outcome('call me back tomorrow'), private.ai_call_outcome(''),
                private.ai_call_outcome('Site visit booked')],
  array['not_interested', 'call_back', 'unknown', 'interested'], 'Bolify''s words map to the four outcomes');

-- No report within 15 minutes, then the presenter records it by hand.
insert into public.ai_calls (id, business_id, lead_id, status, created_at) values
  ('00000000-0000-0000-0000-00000000c102', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c002', 'placed', now() - interval '20 minutes');
select private.ai_calls_tick();
select is((select status from public.ai_calls where id = '00000000-0000-0000-0000-00000000c102'), 'no_result', 'a call with no report after 15 minutes is marked');
select is((select count(*)::int from public.lead_tasks where lead_id = '00000000-0000-0000-0000-00000000c002' and title like 'AI call: no result%'), 1,
  'and becomes a task for a person');
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select lives_ok($$select public.record_ai_call_outcome('00000000-0000-0000-0000-00000000c102', 'not_interested', 'Bought elsewhere')$$,
  'the owner records what happened');
select results_eq($$select stage from public.lead_list where id = '00000000-0000-0000-0000-00000000c002'$$, $$values ('awareness')$$,
  'a not-interested lead is marked Contacted, never closed by itself');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000b5');
select is((select count(*)::int from public.ai_calls), 0, 'another business sees none of these calls');
select throws_ok($$select * from public.ai_call_reports$$, '42501', null, 'nobody signed in reads the raw reports');

select * from finish();
rollback;
