-- What broke on AI calls: a call that cannot start becomes a person's task and never stops a lead from being saved; nobody who
-- asked us to stop is called; the end of a call is not missed, not put on another customer and not applied twice; the words,
-- budgets and visit times the AI sends are read the way people say them.
-- The API address points at bolify.invalid, and the transaction is rolled back, so pg_net never sends anything.
begin;
create extension if not exists pgtap with schema extensions;
select plan(46);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
create temp table hook (id uuid, secret text);
grant all on hook to authenticated;
-- The hour of the day does not matter here: ai_call_quiet_hours.test.sql is about that.
create or replace function private.quiet_now(p_business uuid) returns boolean language sql stable security definer set search_path = '' as $$ select false $$;

-- Lead n: id ends in n, phone +9198200003nn (the test number of the moment), owned by the first executive.
create function pg_temp.lead(n int) returns uuid language sql as $$ select ('00000000-0000-0000-0000-00000000d' || lpad(n::text, 3, '0'))::uuid $$;
create function pg_temp.test_number(n int) returns void language sql as $$
  update public.businesses set test_numbers = array['+9198200003' || lpad(n::text, 2, '0')] where id = '00000000-0000-0000-0000-0000000000a1' $$;
create function pg_temp.new_lead(n int, p_name text default 'Meera Shah', p_communication text default 'none', p_qualification text default 'new') returns void
language sql as $$
  select pg_temp.test_number(n);
  insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, owner_id, communication, qualification)
  values (pg_temp.lead(n), '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', p_name,
    '+9198200003' || lpad(n::text, 2, '0'), 'Walk-in', '00000000-0000-0000-0000-0000000000a5', p_communication, p_qualification) $$;
create function pg_temp.tasks(n int) returns text[] language sql as $$
  select coalesce(array_agg(title order by title), '{}') from public.lead_tasks where lead_id = pg_temp.lead(n) and not done $$;
create function pg_temp.call_by_hand(n int) returns uuid language sql as $$
  select pg_temp.test_number(n);
  select private.place_ai_call(l, '00000000-0000-0000-0000-0000000000a5', false) from public.leads l where l.id = pg_temp.lead(n) $$;
create function pg_temp.sent_names(n int) returns text[] language sql as $$
  select array[b ->> 'first_name', b ->> 'last_name', (b ->> 'description')::jsonb ->> 'customer_name']
  from public.ai_calls a join net.http_request_queue q on q.id = a.request_id, lateral (select convert_from(q.body, 'utf8')::jsonb as b) x
  where a.lead_id = pg_temp.lead(n) $$;
-- A lead who is on the phone with the AI, what Bolify reports about it, and how that call ended: status, outcome, open tasks and
-- the WhatsApp message that followed.
create function pg_temp.on_call(n int) returns void language sql as $$
  select pg_temp.new_lead(n);
  update public.ai_calls set status = 'placed' where lead_id = pg_temp.lead(n) $$;
create function pg_temp.report(n int, p jsonb) returns text language sql as $$
  select public.receive_ai_call_report((select id from hook), (select secret from hook), jsonb_build_object('phone_number', '98200003' || lpad(n::text, 2, '0')) || p) $$;
create function pg_temp.ended(n int) returns text[] language sql as $$
  select array[a.status, a.outcome] || pg_temp.tasks(n) || (select array_agg(m.template order by m.template desc) from public.messages m
    where m.lead_id = a.lead_id and m.channel = 'whatsapp' and m.template in ('missed_call', 'details'))
  from public.ai_calls a where a.lead_id = pg_temp.lead(n) $$;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select public.save_calling_provider('bolify');
select public.connect_calling('key_0123456789', '+919876543210', 'https://bolify.invalid');
insert into hook select * from public.set_bolify_agent('agent_1', 'dialer_1');
reset role;
select public.connect_whatsapp_webhook('https://hooks.invalid/webhook/abc123');
set local role authenticated;
select public.set_sending_mode('test', array['+919820000300']);
reset role;

-- C1. Bolify refuses the key, has no credit left, breaks, or never answers.
select pg_temp.new_lead(n) from generate_series(1, 4) n;
insert into net._http_response (id, status_code, content, created)
select a.request_id, x.code, '{}', now() from (values (1, 401), (2, 402), (3, 500)) x(n, code) join public.ai_calls a on a.lead_id = pg_temp.lead(x.n);
update public.ai_calls set created_at = now() - interval '6 minutes' where lead_id = pg_temp.lead(4);
select private.ai_calls_tick();
select results_eq($$select a.status, pg_temp.tasks(n) from generate_series(1, 4) n join public.ai_calls a on a.lead_id = pg_temp.lead(n) order by n$$,
  $$select 'failed', array['AI call could not start. Call the customer yourself'] from generate_series(1, 4)$$,
  'a call that cannot start (401, 402, 500 or no answer) leaves one task to call the customer');
select ok(not exists (select 1 from public.timeline_events where lead_id in (select pg_temp.lead(n) from generate_series(1, 4) n)
  and title = 'AI call could not start' and body ~ '\d'), 'the history says why in plain words, without an error code');
select pg_temp.call_by_hand(1);
update public.ai_calls set created_at = now() - interval '6 minutes' where lead_id = pg_temp.lead(1) and status = 'placing';
select private.ai_calls_tick();
select is(pg_temp.tasks(1), array['AI call could not start. Call the customer yourself'], 'a second failure adds no second task');

-- C1. An error of our own: the lead is saved all the same; a person who presses the button still sees the error.
create function pg_temp.broken() returns trigger language plpgsql as $$ begin raise exception 'broken on purpose'; end $$;
create trigger broken before insert on public.ai_calls for each row execute function pg_temp.broken();
select lives_ok('select pg_temp.new_lead(5)', 'a call that breaks does not stop the lead from being saved');
select is(array[(select title from public.timeline_events where lead_id = pg_temp.lead(5) and kind = 'ai_call')] || pg_temp.tasks(5),
  array['AI call could not start', 'AI call could not start. Call the customer yourself'], 'it leaves a history line and the task');
select throws_ok('select pg_temp.call_by_hand(5)', 'P0001', 'broken on purpose', 'by hand it still says what went wrong');
drop trigger broken on public.ai_calls;

-- C3. Who must not be called.
select pg_temp.new_lead(6, p_communication => 'opted_out'); select pg_temp.new_lead(7, p_qualification => 'not_qualified');
select is((select count(*)::int from public.ai_calls where lead_id in (pg_temp.lead(6), pg_temp.lead(7))), 0,
  'no automatic call to a customer who asked us to stop, nor to a lead marked Not a fit');
select throws_ok('select pg_temp.call_by_hand(6)', '22023', 'This customer asked us to stop. Do not call them', 'nor by hand after a stop');
select lives_ok('select pg_temp.call_by_hand(7)', 'a lead marked Not a fit may still be called by hand');
update public.businesses set status = 'suspended' where id = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.new_lead(8);
select is((select count(*)::int from public.ai_calls where lead_id = pg_temp.lead(8)), 0, 'a suspended business makes no automatic call');
select throws_ok('select pg_temp.call_by_hand(8)', '22023', 'This business is suspended. It cannot make AI calls', 'nor one by hand');
update public.businesses set status = 'active' where id = '00000000-0000-0000-0000-0000000000a1';

-- C11. The names the AI says.
select pg_temp.new_lead(9, 'Name not given'); select pg_temp.new_lead(10, 'WhatsApp customer'); select pg_temp.new_lead(11, 'Rohan Kulkarni');
select results_eq('select pg_temp.sent_names(n) from generate_series(9, 11) n',
  $$values (array['there', '-', 'there']), (array['there', '-', 'there']), (array['Rohan', 'Kulkarni', 'Rohan Kulkarni'])$$,
  'a lead without a name is greeted as "there", never "Name not given"');
update public.ai_calls set status = 'failed' where lead_id = pg_temp.lead(11);
update public.leads set requirements = jsonb_build_object('projectGuess', project_id) where id = pg_temp.lead(11);
select pg_temp.call_by_hand(11);
select is((select (convert_from(q.body, 'utf8')::jsonb ->> 'description')::jsonb ->> 'project_name' from net.http_request_queue q order by q.id desc limit 1), 'our project',
  'a project nobody has chosen yet is not named');

-- C4. Every end-of-call report ends the call, also one without an outcome.
select pg_temp.on_call(n) from generate_series(20, 29) n;
select pg_temp.report(20, '{"site_visit_time": "not mentioned", "property_type": "2 BHK"}');
select is((select status from public.ai_calls where lead_id = pg_temp.lead(20)), 'placed', 'answers alone keep the call open, as before');
select pg_temp.report(20, '{"call_outcome": "", "call_summary": "", "recording_url": "", "call_duration": ""}');
select pg_temp.report(21, '{"call_duration": "42"}');
select pg_temp.report(22, '{"call_outcome": "", "recording_url": "https://cdn.example/r.mp3"}');
select pg_temp.report(23, '{"call_outcome": "N/A", "call_summary": "Wants a 2 BHK near the station."}');
select pg_temp.report(24, '{"call_outcome": null, "budget_max_lakh": "80"}');
select results_eq('select pg_temp.ended(n) from generate_series(20, 24) n',
  $$select array['completed', 'unknown', 'AI call: outcome unclear. Listen to the recording'] from generate_series(1, 5)$$,
  'no outcome, but the customer talked (answers during or after the call, a duration, a recording or a summary): outcome unclear');
select pg_temp.report(25, '{"call_outcome": "", "call_summary": "", "call_duration": "0"}');
select pg_temp.report(26, '{"call_outcome": null}');
select pg_temp.report(27, '{"call_outcome": "Customer did not pick up", "call_duration": "31"}');
select pg_temp.report(28, '{"call_outcome": "Voicemail", "call_summary": "Reached the voicemail."}');
select results_eq('select pg_temp.ended(n) from generate_series(25, 28) n',
  $$select array['no_result', null, 'AI call: no answer. Call the customer yourself', 'missed_call'] from generate_series(1, 4)$$,
  'nothing at all, or nobody picked up: no answer, one task, and the missed-call message');
select is((select array_agg(title) from public.timeline_events where lead_id = pg_temp.lead(28) and kind = 'ai_call' and title <> 'AI call started automatically'),
  array['AI call: no answer'], 'the history says nobody answered');
select pg_temp.report(29, '{"call_outcome": "Interested", "call_duration": "95"}');
select is(pg_temp.ended(29), array['completed', 'interested', 'AI call: interested. Propose a site visit', 'details'], 'an outcome we understand works as before');

-- C5. No end-of-call report within 15 minutes.
select pg_temp.on_call(n) from generate_series(30, 31) n;
select pg_temp.report(30, '{"property_type": "3 BHK"}');
update public.ai_calls set created_at = now() - interval '16 minutes' where status = 'placed';
select private.ai_calls_tick();
select is(pg_temp.ended(30), array['completed', 'unknown', 'AI call: outcome unclear. Listen to the recording'],
  'a customer who talked to the AI is not told that we tried to call');
select is((select summary from public.ai_calls where lead_id = pg_temp.lead(30)),
  'The customer talked to the AI, but the final report did not arrive. Listen to the recording in Bolify.', 'and the summary says what is missing');
select is(pg_temp.ended(31), array['no_result', null, 'AI call: no result. Check it in Bolify and record what happened', 'missed_call'], 'without any answer it is no result, as before');

select pg_temp.on_call(36); select pg_temp.report(36, '{"property_type": "3 BHK"}');
update public.ai_calls set created_at = now() - interval '16 minutes' where status = 'placed';
select private.ai_calls_tick();
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select lives_ok($$select public.record_ai_call_outcome(id, 'call_back', null) from public.ai_calls where lead_id = pg_temp.lead(36)$$, 'after listening, a person can still type the outcome of such a call');

-- C6. The report comes late: after the 15 minutes, after a "could not start", or after a person typed the outcome.
select is(array[pg_temp.report(30, '{"call_outcome": "Interested", "call_summary": "Wants a 3 BHK."}'), pg_temp.report(31, '{"call_outcome": "Interested", "budget_max_lakh": "90"}')],
  array['applied', 'applied'], 'a late report still finds its call');
select results_eq('select pg_temp.ended(n) from generate_series(30, 31) n', $$values (array['completed', 'interested', 'AI call: interested. Propose a site visit', 'details']),
  (array['completed', 'interested', 'AI call: interested. Propose a site visit', 'missed_call', 'details'])$$, 'it counts in full, and the task about the missing result is ticked');
select is(array[pg_temp.report(4, '{"call_outcome": "Call back tomorrow"}')] || pg_temp.tasks(4), array['applied', 'AI call: asked to be called back'],
  'also for a call we had marked as not started');
select is(array[pg_temp.report(31, '{"call_outcome": "Interested", "budget_max_lakh": "90"}')] || pg_temp.ended(31),
  array['unmatched', 'completed', 'interested', 'AI call: interested. Propose a site visit', 'missed_call', 'details'], 'the same report a second time changes nothing');
select pg_temp.on_call(32); select pg_temp.on_call(33);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select public.record_ai_call_outcome(id, 'call_back', case when lead_id = pg_temp.lead(33) then 'She asked for Monday.' end) from public.ai_calls
where lead_id in (pg_temp.lead(32), pg_temp.lead(33));
update public.leads set requirements = '{"propertyType": "3 BHK"}' where id in (pg_temp.lead(32), pg_temp.lead(33));
select is(array[pg_temp.report(n, '{"call_outcome": "Interested", "call_summary": "Wants a 2 BHK.", "recording_url": "https://cdn.example/s.mp3", "call_duration": 60, "budget_max_lakh": "70", "property_type": "2 BHK"}'),
    pg_temp.ended(n)::text], array['applied', '{completed,call_back,"AI call: asked to be called back"}'], 'the outcome a person typed stays') from generate_series(32, 33) n;
select results_eq($$select a.summary, a.recording_url, a.duration_sec, l.requirements, e.body, e.meta ->> 'recordingUrl'
  from public.ai_calls a join public.leads l on l.id = a.lead_id join public.timeline_events e on e.lead_id = l.id and e.title = 'AI call: Call back later'
  where l.id in (pg_temp.lead(32), pg_temp.lead(33)) order by l.id$$,
  $$select x, 'https://cdn.example/s.mp3', 60, '{"budgetMax": 7000000, "propertyType": "3 BHK"}'::jsonb, x, 'https://cdn.example/s.mp3' from unnest(array['Wants a 2 BHK.', 'She asked for Monday.']) x$$,
  'only what was missing is added: answers, recording, duration, and the summary when there was no note');
-- A first report without any words, then the full one.
select pg_temp.on_call(37); select pg_temp.report(37, '{"call_duration": "42"}');
select is(array[pg_temp.report(37, '{"call_outcome": "Interested", "call_duration": "42"}')] || pg_temp.ended(37),
  array['applied', 'completed', 'interested', 'AI call: interested. Propose a site visit', 'details'], 'a fuller second report still counts, and the "unclear" task is ticked');
-- An older call of the same lead never got its report: a repeated report is not put on it.
select pg_temp.new_lead(38); update public.ai_calls set status = 'no_result', created_at = now() - interval '2 hours' where lead_id = pg_temp.lead(38);
select pg_temp.call_by_hand(38); select pg_temp.report(38, '{"call_outcome": "Interested", "recording_url": "https://cdn.example/t.mp3"}');
select is(array[pg_temp.report(38, '{"call_outcome": "Interested", "recording_url": "https://cdn.example/t.mp3"}'), pg_temp.report(38, '{"call_outcome": "Interested", "call_summary": "Again.", "recording_url": "https://cdn.example/t.mp3"}'),
    (select string_agg(status, ' ' order by created_at) from public.ai_calls where lead_id = pg_temp.lead(38))],
  array['unmatched', 'unmatched', 'no_result completed'], 'a report belongs to one call, also when it comes again');
select pg_temp.on_call(34);
update public.ai_calls set status = 'no_result', created_at = now() - interval '25 hours' where lead_id = pg_temp.lead(34);
select is(pg_temp.report(34, '{"call_outcome": "Interested"}'), 'unmatched', 'after a day a report is too old');

-- C7. Whose call it was.
update public.ai_calls set status = 'failed' where status in ('placing', 'placed');
select pg_temp.on_call(35);
select is(pg_temp.report(99, '{"call_outcome": "Not interested"}'), 'unmatched', 'a report about another number never lands on the only open call');
select is((select array_agg(public.receive_ai_call_report((select id from hook), (select secret from hook), jsonb_build_object('phone_number', x, 'home_loan', 'Yes')))
           from unnest(array['09820000335', '91 98200 00335', '+91-98200-00335', 'withheld', '']) x),
  array['live', 'live', 'live', 'live', 'live'], 'a number is read however it is written, and without one the only open call is meant');

-- C10. Visit times: day d from today at an hour in India, as the AI writes it and as a person reads it.
create function pg_temp.day(d int, hour text) returns text language sql as $$ select to_char((now() at time zone 'Asia/Kolkata')::date + d, 'YYYY-MM-DD ') || hour $$;
create function pg_temp.label(d int, hour text) returns text language sql as $$ select to_char(pg_temp.day(d, hour)::timestamp, 'DD Mon YYYY "at" HH12:MI AM') $$;
create function pg_temp.visits(n int) returns text[] language sql as $$
  select coalesce(array_agg(to_char(at at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI ') || status order by status desc, at), '{}') from public.site_visits where lead_id = pg_temp.lead(n) $$;
create function pg_temp.visit_tasks(n int) returns text[] language sql as $$
  select coalesce(array_agg(title order by title), '{}') from public.lead_tasks where lead_id = pg_temp.lead(n) and not done and title ~ 'visit on|site visit the' $$;
create function pg_temp.ask(n int, d int, hour text) returns text language sql as $$ select pg_temp.report(n, jsonb_build_object('site_visit_time', pg_temp.day(d, hour))) $$;
select pg_temp.on_call(n) from generate_series(40, 51) n;

select pg_temp.ask(40, 3, '03:00'); select pg_temp.ask(41, 3, '23:00'); select pg_temp.ask(42, 61, '11:00');
select is((select array_agg(x) from generate_series(40, 42) n, unnest(pg_temp.visits(n) || pg_temp.visit_tasks(n)) x), null, 'a visit at night or months away is not booked, and leaves no task during the call');
select pg_temp.report(40, '{"call_outcome": "Interested"}'); select pg_temp.report(41, jsonb_build_object('call_outcome', 'Interested', 'site_visit_time', pg_temp.day(3, '23:00')));
update public.ai_calls set created_at = now() - interval '16 minutes' where lead_id = pg_temp.lead(42);
select private.ai_calls_tick();
select results_eq('select pg_temp.visits(n) || pg_temp.visit_tasks(n) from generate_series(40, 42) n',
  $$select array['AI call agreed a visit on ' || pg_temp.label(d, hour) || '. Check this time with the customer'] from (values (3, '03:00'), (3, '23:00'), (61, '11:00')) x(d, hour)$$,
  'at the end of the call, also one without a final report, a person checks the time');
select pg_temp.ask(43, 5, '09:00'); select pg_temp.ask(44, 5, '19:00'); select pg_temp.report(45, jsonb_build_object('site_visit_time', replace(pg_temp.day(6, '11:00:00+05:30'), ' ', 'T')));
select results_eq('select pg_temp.visits(n) from generate_series(43, 45) n',
  $$values (array[pg_temp.day(5, '09:00 scheduled')]), (array[pg_temp.day(5, '19:00 scheduled')]), (array[pg_temp.day(6, '11:00 scheduled')])$$,
  'from 9 AM to 7 PM it is booked, also when the time comes with its time zone');

-- The customer changes the time during the call.
select pg_temp.ask(46, 4, '11:00'); select pg_temp.ask(46, 4, '15:00');
select is(pg_temp.visits(46), array[pg_temp.day(4, '15:00 scheduled'), pg_temp.day(4, '11:00 cancelled')], 'the last time counts: the visit moves');
select is((select array_agg(template order by template) from public.messages where lead_id = pg_temp.lead(46) and channel = 'whatsapp' and site_visit_id is not null), array['site_visit', 'site_visit'],
  'the customer gets the new time and no "cancelled" message');
select pg_temp.report(46, jsonb_build_object('call_outcome', 'Interested', 'site_visit_time', pg_temp.day(4, '15:00')));
select is(cardinality(pg_temp.visits(46) || pg_temp.visit_tasks(46)), 2, 'the same time again changes nothing');
-- A move to an hour that already has 2 visits keeps the first time.
select pg_temp.ask(47, 7, '10:00'); select pg_temp.ask(48, 7, '12:00'); select pg_temp.ask(49, 7, '12:30'); select pg_temp.ask(47, 7, '12:00');
select pg_temp.report(47, '{"call_outcome": "Interested"}');
select is(pg_temp.visits(47) || pg_temp.visit_tasks(47), array[pg_temp.day(7, '10:00 scheduled'),
  'AI call agreed a visit on ' || pg_temp.label(7, '12:00') || ', but that hour already has 2 visits. Offer another time'], 'a full hour does not take the booked time away');

-- A visit that was booked elsewhere is not moved by the AI.
insert into public.site_visits (business_id, lead_id, project_id, at) select business_id, id, project_id, pg_temp.day(8, '12:00')::timestamp at time zone 'Asia/Kolkata' from public.leads
where id = pg_temp.lead(50);
select pg_temp.ask(50, 8, '16:00');
select is(pg_temp.visits(50) || pg_temp.visit_tasks(50), array[pg_temp.day(8, '12:00 scheduled')], 'a visit from elsewhere stays, and during the call nobody is asked');
select pg_temp.report(50, jsonb_build_object('call_outcome', 'Interested', 'site_visit_time', pg_temp.day(8, '16:00')));
select is(pg_temp.visits(50) || pg_temp.visit_tasks(50), array[pg_temp.day(8, '12:00 scheduled'), 'AI call: the customer asked for a visit on ' || pg_temp.label(8, '16:00')
  || ', but one is booked for ' || pg_temp.label(8, '12:00') || '. Check with them'], 'at the end one task names both times');
select is((select count(*)::int from public.lead_tasks where lead_id = pg_temp.lead(50) and title like '%no salesperson%' and not done), 1, 'the other tasks of that visit stay');
select pg_temp.on_call(52);
insert into public.site_visits (business_id, lead_id, project_id, at) select business_id, id, project_id, pg_temp.day(9, '12:00')::timestamp at time zone 'Asia/Kolkata' from public.leads
where id = pg_temp.lead(52);
select pg_temp.report(52, jsonb_build_object('call_outcome', 'Interested', 'site_visit_time', pg_temp.day(9, '12:00')));
select is(pg_temp.visits(52) || pg_temp.visit_tasks(52), array[pg_temp.day(9, '12:00 scheduled')], 'the time that is already booked asks nothing');
-- A person had already typed the outcome: the late report adds its answers, it books nothing.
select public.record_ai_call_outcome(id, 'interested', null) from public.ai_calls where lead_id = pg_temp.lead(51);
select pg_temp.report(51, jsonb_build_object('call_outcome', 'Interested', 'site_visit_time', pg_temp.day(9, '15:00')));
select is(pg_temp.visits(51) || pg_temp.visit_tasks(51) || (select requirements ->> 'siteVisit' from public.leads where id = pg_temp.lead(51)), array[pg_temp.day(9, '15:00')],
  'a late report after a typed outcome books nothing');

select * from finish();
rollback;
