-- The live follow-up cycle: demo speed (admin only), the minute tick sending each due day once on both channels, a stage
-- move restarting the cycle, and a silent lead closing after Day 21 + 3. Simulated mode and a rollback: nothing is sent.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
create function pg_temp.sent(l uuid) returns text[] language sql as $$
  select coalesce(array_agg(split_part(template, ':', 2) || ':' || split_part(template, ':', 3) || ':' || channel order by template, channel), '{}')
  from public.messages where lead_id = l and template like 'flow:%' $$;
-- Moves a lead's cycle start back, as if that much time had passed.
create function pg_temp.age(l uuid, by interval) returns void language sql as $$
  select set_config('fms.flow', '1', true);  -- not team activity
  update public.leads set flow_started_at = flow_started_at - by, last_activity_at = last_activity_at - by - interval '1 hour' where id = l;
  select set_config('fms.flow', '0', true) $$;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select throws_ok($$select public.set_flow_demo_speed(true)$$, '42501', null, 'an executive cannot change the speed');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
select is((select demo_speed from public.flow_settings()), false, 'a manager sees the speed, off by default');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
reset role;
select public.connect_whatsapp_webhook('https://hooks.invalid/webhook/abc123');
select public.connect_email('re_0123456789', 'Amuwa Corporation <sales@example.com>', 'sales@example.com');
set local role authenticated;
select public.set_flow_demo_speed(true);
insert into public.leads (business_id, project_id, customer_name, phone_e164, email, source, owner_id) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Asha Rao', '+919830000011', 'asha@example.com',
   'Walk-in', '00000000-0000-0000-0000-0000000000a5');
reset role;
create temp table t as select id from public.leads where email = 'asha@example.com';
select ok((select flow_started_at between now() + interval '59 seconds' and now() + interval '61 seconds' from public.leads where id = (select id from t)),
  'at demo speed Day 1 starts a minute after the lead is added');

select private.flow_tick();
select is(pg_temp.sent((select id from t)), '{}', 'nothing goes before Day 1');
select pg_temp.age((select id from t), interval '1 minute');
select private.flow_tick();
select private.flow_tick();
select is(pg_temp.sent((select id from t)), array['awareness:1:email', 'awareness:1:whatsapp'], 'Day 1 goes once on each channel');
select is((select array_agg(status) from public.messages where lead_id = (select id from t) and template like 'flow:%'), array['simulated', 'simulated'],
  'through the sending mode (Simulated here)');
select pg_temp.age((select id from t), interval '2 minutes');
select private.flow_tick();
select is((pg_temp.sent((select id from t)))[3:4], array['awareness:3:email', 'awareness:3:whatsapp'], 'two minutes later, Day 3');
select pg_temp.age((select id from t), interval '20 minutes');
select private.flow_tick();
select is(cardinality(pg_temp.sent((select id from t))), 4, 'a day missed by more than two minutes is not sent late');

-- A reply moves the lead to Conversation: its cycle restarts.
update public.leads set stage = 'qualification' where id = (select id from t);
select pg_temp.age((select id from t), interval '0');
select private.flow_tick();
select is((select flow_stage from public.leads where id = (select id from t)), 'conversation', 'the tick moves a lead whose stage changed');
select ok((select flow_started_at > now() from public.leads where id = (select id from t)), 'and starts its new stage fresh');

-- Silent for Day 21 + 3 (in minutes): closed.
select pg_temp.age((select id from t), interval '24 minutes');
select private.flow_tick();
select is((select flow_closed_reason from public.leads where id = (select id from t)), 'No reply or activity after Conversation Day 21',
  'a silent lead closes after Day 21 + 3');

-- At normal speed a new lead's Day 1 is at 09:00 India time.
update public.businesses set flow_demo_speed = false where id = '00000000-0000-0000-0000-0000000000a1';
insert into public.leads (business_id, project_id, customer_name, phone_e164, source) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Ravi Kumar', '+919830000012', 'Walk-in');
select is((select flow_started_at from public.leads where phone_e164 = '+919830000012'), private.next_nine_ist(now()), 'normal speed starts at 09:00 IST');

select * from finish();
rollback;
