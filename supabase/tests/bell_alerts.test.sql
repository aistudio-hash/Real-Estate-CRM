-- Who hears what about client requests and recharges. Rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000e1', 'leena@amuwa.test'), ('00000000-0000-0000-0000-0000000000e2', 'isha@amuwa.test'),
  ('00000000-0000-0000-0000-0000000000e3', 'farhan@amuwa.test'), ('00000000-0000-0000-0000-0000000000b3', 'admin.b@demo.test');
insert into public.profiles (id, full_name, role, amuwa_access) values ('00000000-0000-0000-0000-0000000000e1', 'Leena', 'super_admin', 'billing'),
  ('00000000-0000-0000-0000-0000000000e2', 'Isha', 'super_admin', 'projects'), ('00000000-0000-0000-0000-0000000000e3', 'Farhan', 'super_admin', 'projects');
insert into public.profiles (id, business_id, full_name, role) values ('00000000-0000-0000-0000-0000000000b3', '00000000-0000-0000-0000-0000000000b1', 'Admin of B', 'business_admin');
insert into public.amuwa_clients values ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000a1');
create function pg_temp.act_as(uid text, aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000' || uid, 'role', 'authenticated', 'aal', aal)::text, true) $$;
create function pg_temp.id(x text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000000' || x)::uuid $$;
create function pg_temp.req(p_title text) returns uuid language sql security definer as $$ select id from public.client_requests where title = p_title $$;
create function pg_temp.top(p_pot text) returns uuid language sql security definer as $$ select id from public.recharge_requests where pot = p_pot $$;
-- What somebody hears, in the order of the alphabet: everything in a test happens at the same moment.
create function pg_temp.hears(uid text) returns text language plpgsql as $$ begin
  perform pg_temp.act_as(uid);
  return (select coalesce(string_agg(concat_ws(' ', a ->> 'what', nullif(a ->> 'title', ''), a ->> 'price', a ->> 'pot'), ', ' order by a ->> 'what', a ->> 'title', a ->> 'pot'), '-') from jsonb_array_elements(public.my_alerts() -> 'alerts') a);
end $$;
grant execute on all functions in schema pg_temp to authenticated;
set local role authenticated;
select pg_temp.act_as('01');
select lives_ok($$ select public.renew_package(pg_temp.id('a1'), current_date, current_date + 30, 30000, current_date + 7) $$, 'client A has a package');

select pg_temp.act_as('a3');
select public.ask_request('change', 'Priced one', ''); select public.ask_request('change', 'Free one', ''); select public.ask_request('change', 'Not possible', ''); select public.ask_request('change', 'Too dear', '');
select public.ask_recharge('messages', 5000, ''); select public.ask_recharge('calls', 500, '');
select is(pg_temp.hears('01'), 'asked Free one, asked Not possible, asked Priced one, asked Too dear, recharge_asked calls, recharge_asked messages', 'full access hears of every request and recharge');
select is((select a ->> 'client' from jsonb_array_elements(public.my_alerts() -> 'alerts') a limit 1), 'Aaranya Developers', 'and from whom');
select is(public.my_alerts() ->> 'amuwa', 'true', 'leads are not the news of Amuwa''s people');
select is(pg_temp.hears('e1'), 'recharge_asked calls, recharge_asked messages', 'billing hears of recharges only');
select is(pg_temp.hears('e2'), '-', 'a projects person hears nothing yet');
select is(pg_temp.hears('a3'), '-', 'the client does not hear what it asked itself');
select is(public.my_alerts() ->> 'amuwa', 'false', 'and keeps the lead news');

select pg_temp.act_as('01');
select public.answer_request(pg_temp.req('Priced one'), 'price', 9000, '', pg_temp.id('e2')); select public.answer_request(pg_temp.req('Too dear'), 'price', 90000, '', pg_temp.id('e2'));
select public.answer_request(pg_temp.req('Free one'), 'accept', null, '', null); select public.answer_request(pg_temp.req('Not possible'), 'decline', null, 'Not in this app', null);
select public.decline_recharge(pg_temp.top('calls'), 'Not this month'); select public.add_charge(pg_temp.id('a1'), 'messages', 1000, current_date + 7, 5000, '', pg_temp.top('messages'));
select is(pg_temp.hears('a3'), 'accepted Free one, declined Not possible, price_waiting Priced one 9000, price_waiting Too dear 90000, recharge_added messages, recharge_declined calls', 'the admin hears every answer');
select is(pg_temp.hears(x), '-', 'nothing for ' || x) from unnest(array['a4', 'a5', 'b3', 'e2']) x;  -- manager, salesperson, another client's admin, projects person

select pg_temp.act_as('a3');
select public.decide_request(pg_temp.req('Priced one'), true); select public.decide_request(pg_temp.req('Too dear'), false);
select matches(pg_temp.hears('01'), 'no Too dear 90000, .*yes Priced one 9000', 'full access hears the yes and the no');
select is(pg_temp.hears('e2'), 'task Priced one 9000', 'who does the work hears of the yes');
select is(pg_temp.hears('e3'), '-', 'a colleague with the same client does not');
select matches(pg_temp.hears('a3'), 'price Priced one 9000, price Too dear 90000', 'an answered price no longer asks for an answer');
select is((select count(*)::int - count(distinct a ->> 'id')::int from (select pg_temp.act_as('01')) z, jsonb_array_elements(public.my_alerts() -> 'alerts') a), 0, 'every line has its own id');
select is(jsonb_array_length(public.my_alerts() -> 'alerts'), 8, 'four requests, two recharges, a yes and a no');
select pg_temp.act_as('a3'); select public.ask_request('change', 'More ' || n, '') from generate_series(1, 5) n;
select pg_temp.act_as('01'); select is(jsonb_array_length(public.my_alerts() -> 'alerts'), 10, 'never more than ten');

select pg_temp.act_as('01', 'aal1');
select is(public.my_alerts(), '{"amuwa": false, "alerts": []}', 'nothing without the second code');
select pg_temp.act_as('01');
select lives_ok($$ select public.start_acting(pg_temp.id('a1'), 'Helping with a setting') $$, 'acting for client A');
select is(public.my_alerts(), '{"amuwa": false, "alerts": []}', 'nothing while acting for a client');
reset role;
select is((select count(*)::int from public.client_requests where decided = 'new' and replied_at is not null), 0, 'no answer time without an answer');
select throws_ok('set local role anon; select public.my_alerts()', '42501', null, 'nobody without a login');
select * from finish();
rollback;
