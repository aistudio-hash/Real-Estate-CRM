-- What broke on AI calls: a call that cannot start becomes a person's task and never stops a lead from being saved; nobody who
-- asked us to stop is called; the end of a call is not missed, not put on another customer and not applied twice; the words,
-- budgets and visit times the AI sends are read the way people say them.
-- The API address points at bolify.invalid, and the transaction is rolled back, so pg_net never sends anything.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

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

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select public.save_calling_provider('bolify');
select public.connect_calling('key_0123456789', '+919876543210', 'https://bolify.invalid');
insert into hook select * from public.set_bolify_agent('agent_1', 'dialer_1');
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

select * from finish();
rollback;
