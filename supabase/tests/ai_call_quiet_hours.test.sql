-- Quiet hours for AI calls: an automatic call at night waits for the morning and is checked again before it starts; by hand only
-- a test number can be called at night. A waiting call is not "on a call": no report, 15-minute rule or health line counts it.
-- The API address points at bolify.invalid, and the transaction is rolled back, so pg_net never sends anything.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
create temp table hook (id uuid, secret text);
grant all on hook to authenticated;
-- The test decides what time of day it is.
create function pg_temp.night(yes boolean) returns void language plpgsql as $$ begin
  execute format('create or replace function private.quiet_now(p_business uuid) returns boolean language sql stable security definer set search_path = '''' as %L', 'select ' || yes); end $$;

-- Lead n: id ends in n, phone +9198200004nn, typed by the first executive (a real contact in test mode).
create function pg_temp.lead(n int) returns uuid language sql as $$ select ('00000000-0000-0000-0000-00000000d' || lpad(n::text, 3, '0'))::uuid $$;
create function pg_temp.new_lead(n int) returns void language sql as $$
  insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, owner_id)
  values (pg_temp.lead(n), '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Meera Shah',
    '+9198200004' || lpad(n::text, 2, '0'), 'Walk-in', '00000000-0000-0000-0000-0000000000a5');
  -- One moment for the whole transaction: the lead with the lower number wrote first.
  update public.ai_calls set created_at = now() - interval '1 hour' + n * interval '1 minute' where lead_id = pg_temp.lead(n) and status = 'waiting' $$;
create function pg_temp.calls(from_n int, to_n int) returns text[] language sql as $$
  select array_agg(coalesce(a.status, 'none') order by n) from generate_series(from_n, to_n) n left join public.ai_calls a on a.lead_id = pg_temp.lead(n) $$;
create function pg_temp.history(n int) returns text[] language sql as $$
  select array_agg(title || coalesce('. ' || body, '') order by title) from public.timeline_events where lead_id = pg_temp.lead(n) and kind = 'ai_call' $$;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select public.save_calling_provider('bolify');
select public.connect_calling('key_0123456789', '+919876543210', 'https://bolify.invalid');
insert into hook select * from public.set_bolify_agent('agent_1', 'dialer_1');
select public.set_sending_mode('test', array['+919820000420']);
select public.set_live_for_typed_leads(true);
reset role;

-- At night.
select pg_temp.night(true);
select pg_temp.new_lead(1);
select is(pg_temp.calls(1, 1), array['waiting'], 'an automatic call at night waits');
select is(pg_temp.history(1), array['AI call will start after quiet hours. The AI calls from 9:00 AM.'], 'and the history says when the AI calls');
select private.place_ai_call(l, null, true) from public.leads l where l.id = pg_temp.lead(1);
select is(array[cardinality(pg_temp.calls(1, 1)), cardinality(pg_temp.history(1))], array[1, 1], 'a second enquiry in the same night adds nothing');
select is((select count(*)::int from net.http_request_queue), 0, 'nobody is called');

update public.ai_calls set created_at = now() - interval '3 hours' where lead_id = pg_temp.lead(1);
select private.ai_calls_tick();
select is(pg_temp.calls(1, 1), array['waiting'], 'it keeps waiting while it is quiet, also after 15 minutes');
select is(array[public.receive_ai_call_report((select id from hook), (select secret from hook), '{"phone_number": "9820000401", "call_outcome": "Interested"}'),
                public.receive_ai_call_report((select id from hook), (select secret from hook), '{"call_outcome": "Interested"}')],
  array['unmatched', 'unmatched'], 'no report is matched to a call that has not started');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select is((select s ->> 'note' from jsonb_array_elements(public.system_health() -> 'services') s where s ->> 'id' = 'calling'), 'Connected, no calls yet',
  'and it is not the last call in System health');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select throws_ok($$select public.request_ai_call(pg_temp.lead(1))$$, '22023',
  'It is quiet hours now. Call after 9:00 AM, or add this number to your test numbers.', 'by hand the call is refused at night');
select pg_temp.new_lead(20);
select is(pg_temp.calls(20, 20), array['placing'], 'a test number is called at any hour');
delete from public.ai_calls where lead_id = pg_temp.lead(20);
select lives_ok($$select public.request_ai_call(pg_temp.lead(20))$$, 'also by hand');

-- In the morning: oldest first, 5 a minute.
select pg_temp.new_lead(n) from generate_series(2, 7) n;
select pg_temp.night(false);
select private.ai_calls_tick();
select is(pg_temp.calls(1, 7), array['placing', 'placing', 'placing', 'placing', 'placing', 'waiting', 'waiting'], 'the 5 that waited longest are called first');
select is((select array_agg(convert_from(q.body, 'utf8')::jsonb -> 'phone_number' ->> 0 order by q.id) from net.http_request_queue q, public.ai_calls a
           where a.request_id = q.id and a.lead_id <> pg_temp.lead(20)),
  array['+919820000401', '+919820000402', '+919820000403', '+919820000404', '+919820000405'], 'through the same request as any other call');
select private.ai_calls_tick();
select is(pg_temp.calls(1, 7), array_fill('placing'::text, array[7]), 'the others a minute later');

-- Checked again before it starts: what changed overnight counts.
select pg_temp.night(true);
select pg_temp.new_lead(n) from generate_series(8, 13) n;
select pg_temp.night(false);
update public.leads set communication = 'opted_out' where id = pg_temp.lead(8);
update public.leads set qualification = 'not_qualified' where id = pg_temp.lead(9);
update public.leads set stage = 'qualification' where id = pg_temp.lead(10);
insert into public.site_visits (business_id, lead_id, project_id, at)
select business_id, id, project_id, now() + interval '1 day' from public.leads where id = pg_temp.lead(11);
update public.leads set stage = 'awareness' where id in (pg_temp.lead(11), pg_temp.lead(12));
select private.ai_calls_tick(); select private.ai_calls_tick();
select is(pg_temp.calls(8, 13), array['none', 'none', 'none', 'none', 'placing', 'placing'],
  'not called: asked us to stop, Not a fit, already talking to us, or a visit is booked');
select is((select array_agg(distinct pg_temp.history(n)) from generate_series(8, 11) n),
  array[['AI call not needed any more', 'AI call will start after quiet hours. The AI calls from 9:00 AM.']], 'their history says so');

-- By hand in the morning, before the job came to it: one call, not two.
select pg_temp.night(true); select pg_temp.new_lead(14); select pg_temp.night(false);
select public.request_ai_call(pg_temp.lead(14));
select private.ai_calls_tick();
select is((select array_agg(status) from public.ai_calls where lead_id = pg_temp.lead(14)), array['placing'], 'a call by hand replaces the waiting one');

-- Typed leads are no longer real contacts: a waiting call may not go out either. One that breaks is not "not needed".
select pg_temp.night(true); select pg_temp.new_lead(15); select pg_temp.new_lead(16); select pg_temp.night(false);
update public.leads set entered_by_hand = false where id = pg_temp.lead(15);
create function pg_temp.broken() returns trigger language plpgsql as $$ begin raise exception 'broken on purpose'; end $$;
create trigger broken before insert on public.ai_calls for each row execute function pg_temp.broken();
select private.ai_calls_tick();
drop trigger broken on public.ai_calls;
select is(pg_temp.history(15), array['AI call not needed any more', 'AI call will start after quiet hours. The AI calls from 9:00 AM.'],
  'test mode still decides who may be called');
select ok(pg_temp.history(16)::text like '%AI call could not start%' and pg_temp.history(16)::text not like '%not needed%' and exists (select 1 from public.lead_tasks
  where lead_id = pg_temp.lead(16) and title = 'AI call could not start. Call the customer yourself'), 'a waiting call that breaks becomes a person''s task');

select * from finish();
rollback;
