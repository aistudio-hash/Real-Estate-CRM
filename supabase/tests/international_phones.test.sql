-- Numbers from other countries: captured and typed leads keep their country code, Indian mobiles still work without
-- +91, and AI calls stay India-only. Calling points at a .invalid host and the transaction is rolled back: nothing is sent.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
create function pg_temp.landing(phone text) returns text language sql as $$
  select result from public.capture_landing_lead('00000000-0000-0000-0000-0000000000a2', jsonb_build_object('name', 'Asha Rao', 'phone', phone)) $$;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select public.create_lead_source('3D website', '00000000-0000-0000-0000-0000000000a2');
select public.save_calling_provider('bolify');
select public.connect_calling('key_0123456789', '+919876543210', 'https://bolify.invalid');
select public.set_bolify_agent('agent_1', 'dialer_1');
select public.set_sending_mode('test', array['+919830000001']);
select public.set_live_for_typed_leads(true);
reset role;

set local role anon;
select is(pg_temp.landing('+44 7700 900123'), 'created', 'a UK number with its country code is taken');
select is(pg_temp.landing('0044 7700 900123'), 'duplicate', 'the same number written with 00 is the same lead');
select is(pg_temp.landing('p:+919830000077'), 'created', 'an Indian number with a label in front still works');
select is(pg_temp.landing('+91 5830000077'), 'invalid', 'an Indian number must still be a mobile');
select is(pg_temp.landing('4155550100'), 'invalid', 'a foreign number without its country code is refused');
reset role;
select is((select count(*)::int from public.leads where phone_e164 in ('+447700900123', '+919830000077')), 2, 'both are stored in full form');
select throws_ok($$insert into public.leads (business_id, project_id, customer_name, phone_e164, source)
  values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Bad', '+915830000077', 'Walk-in')$$,
  '23514', null, 'the table refuses an Indian number that is not a mobile');
select is(private.mask_phone('+971501234567'), '+971 •••• 4567', 'a masked foreign number keeps its country code');

-- A typed lead with a foreign number: the automatic AI call is skipped with a note, and a manual one is refused.
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
insert into public.leads (business_id, project_id, customer_name, phone_e164, source, owner_id) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Neel Shah', '+14155550100', 'Walk-in', '00000000-0000-0000-0000-0000000000a5');
reset role;
create temp table abroad as select id from public.leads where phone_e164 = '+14155550100';
grant select on abroad to public;
select is((select count(*)::int from public.ai_calls a join public.leads l on l.id = a.lead_id where l.phone_e164 = '+14155550100'), 0, 'no AI call is placed abroad');
select is((select count(*)::int from public.timeline_events t join public.leads l on l.id = t.lead_id
  where l.phone_e164 = '+14155550100' and t.title = 'AI call skipped'), 1, 'the timeline says why');
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select throws_ok(format('select public.request_ai_call(%L)', (select id from abroad)),
  '22023', 'AI calls only go to Indian (+91) numbers. Call or WhatsApp this customer yourself.', 'a manual AI call abroad is refused');
reset role;

select * from finish();
rollback;
