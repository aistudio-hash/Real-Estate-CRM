-- Packages, bills, recharges, renewals and the counting of messages and calls. Rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000e1', 'leena@amuwa.test'), ('00000000-0000-0000-0000-0000000000e2', 'isha@amuwa.test');
insert into public.profiles (id, full_name, role, amuwa_access) values ('00000000-0000-0000-0000-0000000000e1', 'Leena', 'super_admin', 'billing'), ('00000000-0000-0000-0000-0000000000e2', 'Isha', 'super_admin', 'projects');
insert into public.amuwa_clients values ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000a1');
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source) values
  ('00000000-0000-0000-0000-00000000da01', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Lead of A', '+919811100001', 'Walk-in'),
  ('00000000-0000-0000-0000-00000000da02', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b2', 'Lead of B', '+919811100002', 'Walk-in');
update public.projects set website_url = null where business_id = '00000000-0000-0000-0000-0000000000a1';

create function pg_temp.act_as(uid text, aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000' || uid, 'role', 'authenticated', 'aal', aal)::text, true) $$;
create temp sequence phones;
create function pg_temp.day(n int) returns date language sql as $$ select (now() at time zone 'Asia/Kolkata')::date + n $$;
create function pg_temp.a() returns uuid language sql immutable as $$ select '00000000-0000-0000-0000-0000000000a1'::uuid $$;
/* n messages that WhatsApp took, at a moment, as the send job writes them down. */
create function pg_temp.usage(pot text) returns text language sql as $$
  select concat_ws(' ', u ->> 'included', u ->> 'used', u ->> 'extra', u ->> 'over') from (select f.facts -> 'usage' -> pot as u from private.package_facts(pg_temp.a()) f) x $$;
/* n messages in one state, at a moment, as the send job writes them down. Each has a lead of its own: a lead gets a template only once. */
create function pg_temp.sent(n int, p_at timestamptz, p_status text default 'sent', p_channel text default 'whatsapp', p_template text default 'welcome') returns void language sql as $$
  with l as (insert into public.leads (business_id, project_id, customer_name, phone_e164, source)
    select pg_temp.a(), '00000000-0000-0000-0000-0000000000a2', 'Counted', '+9170' || lpad((nextval('pg_temp.phones'))::text, 8, '0'), 'Walk-in' from generate_series(1, n) returning id)
  insert into public.messages (business_id, lead_id, channel, template, status, created_at) select pg_temp.a(), l.id, p_channel, p_template, p_status, p_at from l $$;
create function pg_temp.entry(p_kind text) returns uuid language sql as $$ select id from public.bill_entries where kind = p_kind and cancelled is null order by seq desc limit 1 $$;
/* The ten-second guard against a second click looks at the clock; the tests are quicker than people. */
create function pg_temp.later() returns void language sql as $$ update public.bill_entries set created_at = created_at - interval '1 minute' $$;
grant execute on all functions in schema pg_temp to authenticated;

-- ── Before anybody starts a package, nothing changes ──
select is((select count(*)::int from public.packages), 0, 'no existing client gets a package from the update');
select pg_temp.sent(1, now());
select is((select count(*)::int from private.package_facts()), 0, 'and is not measured against anything');
set local role authenticated;
select pg_temp.act_as('a3');
select is(public.client_package(), null, 'the client is told there is no package yet');
select throws_ok($$select public.ask_recharge('messages', 10, '')$$, '22023', 'Start the package of this client first', 'and cannot ask for a recharge of nothing');

-- ── Who may ──
select throws_ok('select * from public.packages', '42501', null, 'nobody reads the tables directly');
select throws_ok('select * from public.bill_entries', '42501', null, 'bills neither');
select throws_ok('select * from public.usage_events', '42501', null, 'nor the counts');
create temp table refused as select * from (values
  ('billing_accounts', 'select public.billing_accounts()'),
  ('billing_entries', 'select public.billing_entries(pg_temp.a())'),
  ('billing_requests', 'select public.billing_requests()'),
  ('renew_package', 'select public.renew_package(pg_temp.a(), pg_temp.day(0), pg_temp.day(30), 1, pg_temp.day(0))'),
  ('save_package', 'select public.save_package(pg_temp.a(), 1, 1000, 1, 1, 1, 1)'),
  ('add_charge', 'select public.add_charge(pg_temp.a(), ''other'', 1, pg_temp.day(0), 0, ''x'')'),
  ('add_payment', 'select public.add_payment(pg_temp.a(), 1, pg_temp.day(0), ''UPI'', '''', '''')'),
  ('change_bill_due', 'select public.change_bill_due(gen_random_uuid(), pg_temp.day(0))'),
  ('cancel_bill_entry', 'select public.cancel_bill_entry(gen_random_uuid(), ''a reason'')'),
  ('decline_recharge', 'select public.decline_recharge(gen_random_uuid(), ''a reason'')')) v(name, call);
select throws_ok(call, '42501', null, 'a client''s admin: ' || name) from refused;
select pg_temp.act_as('a4');
select throws_ok(call, '42501', null, 'a manager: ' || name) from refused;
select pg_temp.act_as('a5');
select throws_ok(call, '42501', null, 'a salesperson: ' || name) from refused;
select throws_ok('select public.client_package()', '42501', null, 'a salesperson does not see the package');
select pg_temp.act_as('e2');
select throws_ok(call, '42501', null, 'a projects person: ' || name) from refused;
select pg_temp.act_as('e1', 'aal1');
select throws_ok(call, '42501', null, 'a billing person with only a password: ' || name) from refused;
select pg_temp.act_as('01');
select lives_ok($$select * from public.start_acting(pg_temp.a(), 'Checking the billing')$$, 'full access, acting for a client');
select throws_ok(call, '42501', null, 'not while acting for a client: ' || name) from refused;
select public.stop_acting();
set local role anon;
select throws_ok('select public.billing_accounts()', '42501', null, 'nor without signing in');
select throws_ok('select public.client_package()', '42501', null, 'the package neither');
set local role authenticated;

-- ── Starting a package ──
select pg_temp.act_as('e1');
select throws_ok($$select public.add_charge(pg_temp.a(), 'setup_fee', 5000, pg_temp.day(7), 0, '')$$, '22023', 'Start the package of this client first', 'bills come after the package');
select throws_ok($$select public.renew_package(pg_temp.a(), pg_temp.day(0), pg_temp.day(0), 30000, pg_temp.day(0))$$, '22023', null, 'a period has an end after its start');
select throws_ok($$select public.renew_package('00000000-0000-0000-0000-00000000ffff', pg_temp.day(0), pg_temp.day(30), 30000, pg_temp.day(0))$$, 'P0001', 'Business not found', 'an unknown client');
select lives_ok($$select public.renew_package(pg_temp.a(), pg_temp.day(-20), pg_temp.day(9), 30000, pg_temp.day(-15))$$, 'a billing person starts the package, also from an earlier day');
select is(jsonb_array_length(public.billing_accounts()), 1, 'only that client has an account');
select is((select concat_ws(' ', x -> 'monthlyFee', x #> '{users,included}', x #> '{crocodialUsers,included}', x #> '{entries,0,kind}', x #> '{entries,0,amount}') from jsonb_array_elements(public.billing_accounts()) x),
  '30000 6 2 "monthly_fee" 30000', 'with the agreed package and the first bill');
reset role;
select is(pg_temp.usage('messages'), '10000 1 0 0', 'the message from before counts, because it was sent in this period');

-- ── What counts ──
select pg_temp.sent(2, now(), 'delivered');
select pg_temp.sent(1, now(), 'read');
select pg_temp.sent(1, now(), s) from unnest(array['simulated', 'skipped', 'sending', 'failed']) s;
select pg_temp.sent(1, now(), 'sent', 'email');
select pg_temp.sent(1, now(), 'sent', 'whatsapp', 'chat');
select is(pg_temp.usage('messages'), '10000 4 0 0', 'sent, delivered and read count; simulated, skipped, waiting, failed, e-mail and chat answers do not');
update public.messages set status = 'delivered' where status = 'sent' and channel = 'whatsapp';
update public.messages set status = 'read' where status = 'delivered' and channel = 'whatsapp';
select is(pg_temp.usage('messages'), '10000 4 0 0', 'a message counts once, however many reports arrive');
update public.messages set status = 'sent' where status = 'sending';
select is(pg_temp.usage('messages'), '10000 5 0 0', 'and from the moment WhatsApp took it');
update public.messages set status = 'failed' where id = (select source from public.usage_events where pot = 'messages' limit 1);
select is(pg_temp.usage('messages'), '10000 4 0 0', 'not when WhatsApp reports a failure afterwards');
delete from public.leads where customer_name = 'Counted';
select is(pg_temp.usage('messages'), '10000 4 0 0', 'deleting the leads does not give the messages back');
insert into public.ai_calls (business_id, lead_id, status, duration_sec) values (pg_temp.a(), '00000000-0000-0000-0000-00000000da01', 'completed', 90), (pg_temp.a(), '00000000-0000-0000-0000-00000000da01', 'simulated', 500);
insert into public.ai_calls (id, business_id, lead_id, status) values ('00000000-0000-0000-0000-00000000ca11', pg_temp.a(), '00000000-0000-0000-0000-00000000da01', 'placed');
update public.ai_calls set duration_sec = 30, status = 'completed' where id = '00000000-0000-0000-0000-00000000ca11';
update public.ai_calls set duration_sec = 40 where id = '00000000-0000-0000-0000-00000000ca11';
select is((select concat_ws(' ', facts #> '{usage,calls,seconds}', facts #> '{usage,calls,used}') from private.package_facts(pg_temp.a())), '130 0', 'real calls count their time, a corrected time replaces the first; no rupees until the price is agreed');

-- A broken counter must never stop a message or a call report.
alter table public.usage_events add constraint broken check (at < '2000-01-01') not valid;
select lives_ok('select pg_temp.sent(1, now())', 'a message is written down even when it cannot be counted');
select lives_ok($$update public.ai_calls set duration_sec = 41 where id = '00000000-0000-0000-0000-00000000ca11'$$, 'a call report too');
alter table public.usage_events drop constraint broken;

-- ── The day changes at midnight in India, and what is used after the end still belongs to the period ──
delete from public.usage_events;
select pg_temp.sent(1, (pg_temp.day(-20)::timestamp at time zone 'Asia/Kolkata') - interval '1 second');
select is(pg_temp.usage('messages'), '10000 0 0 0', 'one second before the first day is not in the period');
select pg_temp.sent(1, pg_temp.day(-20)::timestamp at time zone 'Asia/Kolkata');
select is(pg_temp.usage('messages'), '10000 1 0 0', 'midnight in India is');
update public.package_periods set ends_on = pg_temp.day(-5);
select pg_temp.sent(1, now());
select is(pg_temp.usage('messages'), '10000 2 0 0', 'after the last day the count goes on: nothing is lost and nothing stops');
update public.package_periods set ends_on = pg_temp.day(9);

-- ── Renewing early ──
set local role authenticated;
select throws_ok($$select public.renew_package(pg_temp.a(), pg_temp.day(9), pg_temp.day(40), 30000, pg_temp.day(10))$$, '22023', null, 'periods do not overlap');
select lives_ok($$select public.renew_package(pg_temp.a(), pg_temp.day(10), pg_temp.day(40), 30000, pg_temp.day(-15))$$, 'renewed before the end');
reset role;
select is((select count(*)::int from public.bill_entries where kind = 'monthly_fee'), 2, 'every period has its own fee, whatever its pay-by date');
select is((select concat_ws(' ', (facts ->> 'startsOn')::date - pg_temp.day(0), (facts ->> 'endsOn')::date - pg_temp.day(0), (facts ->> 'nextStartsOn')::date - pg_temp.day(0), facts #> '{usage,messages,used}') from private.package_facts(pg_temp.a())),
  '-20 40 10 2', 'the running period keeps its count, and the next start is known');

-- ── Changing the package ──
set local role authenticated;
select lives_ok($$select public.save_package(pg_temp.a(), 25000, 8, 5, 500, 1, 3)$$, 'a package of their own');
select throws_ok($$select public.save_package(pg_temp.a(), 25000, 1, 5, 500, 1, 3)$$, '22023', null, 'not fewer users than there are');
reset role;
select is((select user_limit from public.businesses where id = pg_temp.a()), 8, 'the user limit is the one the invites already check');
select is((select array_agg(messages) from public.package_periods), array[5, 5], 'the running and the next period follow');

-- ── Recharges: they pay for what a period uses above its package, in every period ──
set local role authenticated;
select lives_ok($$select public.add_charge(pg_temp.a(), 'messages', 700, pg_temp.day(7), 10, '')$$, '10 more messages');
select throws_ok($$select public.add_charge(pg_temp.a(), 'messages', 700, pg_temp.day(7), 10, '')$$, '22023', 'This was added a moment ago', 'a second click adds nothing');
select throws_ok($$select public.add_charge(pg_temp.a(), 'messages', 700, pg_temp.day(7), 0, '')$$, '22023', null, 'a recharge says how much');
select throws_ok($$select public.add_charge(pg_temp.a(), 'monthly_fee', 25000, pg_temp.day(-20), 0, '')$$, '22023', 'This client already has a monthly fee for that month', 'one monthly fee a month');
reset role;
select is(pg_temp.usage('messages'), '5 2 10 0', 'ready at once, and the package is used first');
select pg_temp.sent(6, now());
select is(pg_temp.usage('messages'), '5 8 7 0', '3 above the package come out of the recharge');
update public.package_periods set starts_on = starts_on - 20, ends_on = ends_on - 20;  -- the next period has begun
update public.usage_events set at = at - interval '20 days';
select is(pg_temp.usage('messages'), '5 0 7 0', 'after a renewal the package is full again and the recharge is not');
select pg_temp.sent(7, now());
select is(pg_temp.usage('messages'), '5 7 5 0', 'the second period takes from what the first one left');
update public.packages set messages = 100;
select is(pg_temp.usage('messages'), '5 7 5 0', 'a later package does not rewrite the months before');
select pg_temp.later();
set local role authenticated;
reset role;
select set_config('test.entry', pg_temp.entry('messages')::text, true);
set local role authenticated;
select throws_ok($$select public.cancel_bill_entry(current_setting('test.entry')::uuid, 'no')$$, '22023', null, 'cancelling needs a reason');
select lives_ok($$select public.cancel_bill_entry(current_setting('test.entry')::uuid, 'Typed twice')$$, 'a mistake is taken back');
select throws_ok($$select public.cancel_bill_entry(current_setting('test.entry')::uuid, 'Typed twice')$$, 'P0001', 'Entry not found', 'once');
reset role;
select is(pg_temp.usage('messages'), '5 7 0 5', 'what was used of it is now above the package');
set local role authenticated;
select lives_ok($$select public.add_charge(pg_temp.a(), 'messages', 900, pg_temp.day(7), 8, '')$$, 'the next recharge');
reset role;
select is(pg_temp.usage('messages'), '5 7 3 0', 'covers that first');
select is((select concat_ws(' ', facts #> '{usage,pages,used}', facts #> '{usage,pages,extra}', facts #> '{usage,pages,over}') from private.package_facts(pg_temp.a())), '0 0 0', 'no project page yet');
update public.projects set website_url = 'https://a.example' where id = '00000000-0000-0000-0000-0000000000a2';
select is((select (facts #> '{usage,pages,used}')::int from private.package_facts(pg_temp.a())), 1, 'a project with a website uses one');

-- ── Payments ──
select pg_temp.later();
set local role authenticated;
select lives_ok($$select public.add_payment(pg_temp.a(), 30000, pg_temp.day(0), 'UPI', 'UTR-1', '')$$, 'a payment');
select throws_ok($$select public.add_payment(pg_temp.a(), 500, pg_temp.day(0), 'UPI', ' utr-1 ', '')$$, '22023', 'A payment with this reference is already recorded', 'the same reference is refused, also in small letters');
select throws_ok($$select public.add_payment(pg_temp.a(), 500, pg_temp.day(1), 'UPI', '', '')$$, '22023', null, 'not from the future');
select lives_ok($$select public.add_payment(pg_temp.a(), 500, pg_temp.day(0), 'Cash', '', '')$$, 'without a reference');
select throws_ok($$select public.add_payment(pg_temp.a(), 500, pg_temp.day(0), 'Cash', '', '')$$, '22023', 'This payment was recorded a moment ago', 'a second click records nothing');
reset role;
select set_config('test.fee', (select f.id::text from public.bill_entries f where f.kind = 'monthly_fee' order by f.seq limit 1), true), set_config('test.more', pg_temp.entry('messages')::text, true), set_config('test.pay', id::text, true) from public.bill_entries where reference = 'UTR-1';
set local role authenticated;
select throws_ok($$select public.change_bill_due(current_setting('test.fee')::uuid, pg_temp.day(3))$$, '22023', 'This charge is already paid', 'the oldest bill is paid first');
select throws_ok($$select public.change_bill_due(current_setting('test.more')::uuid, pg_temp.day(-1))$$, '22023', null, 'not to a day that has passed');
select lives_ok($$select public.change_bill_due(current_setting('test.more')::uuid, pg_temp.day(12))$$, 'an unpaid one can move');
select throws_ok($$select public.change_bill_due(current_setting('test.pay')::uuid, pg_temp.day(3))$$, 'P0001', 'Charge not found', 'a payment has no due date');
select lives_ok($$select public.cancel_bill_entry(current_setting('test.pay')::uuid, 'Wrong client')$$, 'a wrong payment is taken back');
select lives_ok($$select public.add_payment(pg_temp.a(), 30000, pg_temp.day(0), 'UPI', 'UTR-1', '')$$, 'and its reference can be used again');

-- ── The client: its own package, no bills ──
select pg_temp.act_as('a3');
select is((select array_agg(k order by k) from jsonb_object_keys(public.client_package()) k), array['businessId', 'crocodialUsers', 'endsOn', 'nextStartsOn', 'requests', 'startsOn', 'usage', 'users'], 'no fee, no bills, no balance');
select is(public.client_package('00000000-0000-0000-0000-0000000000b1') ->> 'businessId', pg_temp.a()::text, 'asking for another client gives its own');
select is((select count(*)::int from public.audit_events where action ~* 'payment|bill|package|recharge|due date'), 0, 'and the client''s own log says nothing of bills');
select lives_ok($$select public.ask_recharge('messages', 1000, ' For the launch ')$$, 'the admin asks for more');
select throws_ok($$select public.ask_recharge('messages', 2000, '')$$, '22023', null, 'one request at a time');
select lives_ok($$select public.ask_recharge('calls', 500, '')$$, 'something else can be asked');
select pg_temp.act_as('a4');
select ok(public.client_package() is not null, 'a manager sees the package');
select throws_ok($$select public.ask_recharge('pages', 1, '')$$, '42501', null, 'but does not ask');
select pg_temp.act_as('b5');
select throws_ok('select public.client_package()', '42501', null, 'a salesperson elsewhere sees nothing');
select pg_temp.act_as('e2');
select ok(public.client_package(pg_temp.a()) is not null, 'a projects person sees the package of their client');
select throws_ok($$select public.client_package('00000000-0000-0000-0000-0000000000b1')$$, '42501', null, 'and not of another');

-- ── Answering a request ──
select pg_temp.act_as('01');
select is(jsonb_array_length(public.billing_requests()), 2, 'Amuwa sees both');
select set_config('test.ask', (select r ->> 'id' from jsonb_array_elements(public.billing_requests()) r where r ->> 'pot' = 'messages'), true),
  set_config('test.calls', (select r ->> 'id' from jsonb_array_elements(public.billing_requests()) r where r ->> 'pot' = 'calls'), true);
select throws_ok($$select public.add_charge(pg_temp.a(), 'page', 5000, pg_temp.day(7), 1, '', current_setting('test.ask')::uuid)$$, '22023', 'This request is already answered', 'a page does not answer a request for messages');
select lives_ok($$select public.add_charge(pg_temp.a(), 'messages', 800, pg_temp.day(7), 1000, '', current_setting('test.ask')::uuid)$$, 'added');
select throws_ok($$select public.add_charge(pg_temp.a(), 'messages', 801, pg_temp.day(7), 1000, '', current_setting('test.ask')::uuid)$$, '22023', 'This request is already answered', 'two people cannot answer it twice');
select throws_ok($$select public.decline_recharge(current_setting('test.calls')::uuid, '  no ')$$, '22023', 'Tell the client why, in 5 to 200 characters', 'not without a reason');
select lives_ok($$select public.decline_recharge(current_setting('test.calls')::uuid, ' Settle the old bill first ')$$, 'declined');
select throws_ok($$select public.decline_recharge(current_setting('test.calls')::uuid, 'Another reason')$$, '22023', 'This request is already answered', 'once');
select is((select string_agg(r ->> 'status', ',' order by r ->> 'pot') from jsonb_array_elements(public.billing_requests()) r), 'declined,added', 'both are answered');
select pg_temp.act_as('a3');
select is((select string_agg(r ->> 'reply', ',' order by r ->> 'pot') from jsonb_array_elements(public.client_package() -> 'requests') r), 'Settle the old bill first,', 'the client reads why');
reset role;
select ok((select count(*) from public.audit_events where business_id is null and target = (select name from public.businesses where id = pg_temp.a())) >= 12, 'every change is in Amuwa''s log');
select throws_ok('delete from public.businesses where id = pg_temp.a()', '23503', null, 'a client with bills cannot be deleted by accident');

-- ── A late fee with an agreed new date never swallows the next month's fee (fixed days, so the months are always the same) ──
create function pg_temp.fees() returns text language sql security definer as $$
  select string_agg(to_char(fee_month, 'Mon') || ' ' || amount || case when period_id is null then ' open' else '' end, ', ' order by seq) from public.bill_entries
  where business_id = '00000000-0000-0000-0000-0000000000b1' and cancelled is null and kind = 'monthly_fee' $$;
grant execute on function pg_temp.fees() to authenticated;
set local role authenticated;
select pg_temp.act_as('e1');
select public.renew_package('00000000-0000-0000-0000-0000000000b1', '2098-01-05', '2098-02-04', 30000, '2098-01-05');
select public.change_bill_due((select (e ->> 'id')::uuid from jsonb_array_elements(public.billing_entries('00000000-0000-0000-0000-0000000000b1')) e), '2098-02-10');
select public.renew_package('00000000-0000-0000-0000-0000000000b1', '2098-02-05', '2098-03-04', 31000, '2098-02-05');
select is(pg_temp.fees(), 'Jan 30000, Feb 31000', 'January''s fee moved into February, and February is still billed');
select lives_ok($$select public.add_charge('00000000-0000-0000-0000-0000000000b1', 'monthly_fee', 32000, '2098-03-01', 0, '')$$, 'March''s fee added by hand first');
select public.renew_package('00000000-0000-0000-0000-0000000000b1', '2098-03-05', '2098-03-30', 33000, '2098-03-05');
select is(pg_temp.fees(), 'Jan 30000, Feb 31000, Mar 32000', 'then the renewal uses that one');
select public.renew_package('00000000-0000-0000-0000-0000000000b1', '2098-03-31', '2098-04-30', 34000, '2098-03-31');
select is(pg_temp.fees(), 'Jan 30000, Feb 31000, Mar 32000, Mar 34000', 'but only once: a second period starting in March has its own fee');
reset role;

select * from finish();
rollback;
