-- A known number that fills the landing page form again gets a fresh AI call on the same lead, at most one every
-- 5 minutes; the same number for another project is a new lead of that project. Simulated mode, rolled back: nothing is posted to Bolify.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
create function pg_temp.calls() returns int language sql as $$
  select count(*)::int from public.ai_calls a join public.leads l on l.id = a.lead_id where l.phone_e164 = '+919830000031' $$;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select * from public.create_lead_source('3D website', '00000000-0000-0000-0000-0000000000a2');
select public.save_calling_provider('bolify');
select public.connect_calling('key_0123456789', '+919876543210', 'https://bolify.invalid');
select * from public.set_bolify_agent('agent_1', 'dialer_1');
reset role;

set local role anon;
select is((select result from public.capture_landing_lead('00000000-0000-0000-0000-0000000000a2', '{"name": "Asha Rao", "phone": "9830000031"}')),
  'created', 'the first form fill creates the lead');
select is((select result from public.capture_landing_lead('00000000-0000-0000-0000-0000000000a2', '{"name": "Asha Rao", "phone": "9830000031"}')),
  'duplicate', 'the same number again stays one lead');
reset role;
select is(pg_temp.calls(), 1, 'within 5 minutes of the last call, no second call');

update public.ai_calls set created_at = now() - interval '10 minutes'
where lead_id = (select id from public.leads where phone_e164 = '+919830000031');
set local role anon;
select * from public.capture_landing_lead('00000000-0000-0000-0000-0000000000a2', '{"name": "Asha Rao", "phone": "9830000031"}');
reset role;
select is(pg_temp.calls(), 2, 'later, filling the form again starts a fresh AI call on the same lead');
select is((select count(*)::int from public.leads where phone_e164 = '+919830000031'), 1, 'and still only one lead');

-- The same person enquiring about another project becomes a lead of that project too.
insert into public.projects (id, business_id, name, locality, city) values
  ('00000000-0000-0000-0000-0000000000a9', '00000000-0000-0000-0000-0000000000a1', 'Second Tower', 'Ulwe', 'Navi Mumbai');
select is((select c.result from public.lead_sources src, private.capture_row(src, '{"name": "Asha Rao", "phone": "9830000031", "project": "Second Tower"}') c
           where src.name = '3D website' and src.business_id = '00000000-0000-0000-0000-0000000000a1'),
  'created', 'the same number for another project is a new lead');
select is((select array_agg(p.name order by p.name) from public.leads l join public.projects p on p.id = l.project_id where l.phone_e164 = '+919830000031'),
  array['Aaranya Residences', 'Second Tower']::text[], 'one lead per project');

select * from finish();
rollback;
