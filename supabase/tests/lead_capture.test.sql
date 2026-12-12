-- Phase 2: leads arrive through a source's private address and secret, land with the right person, and are counted per source.
begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

create function pg_temp.act_as(uid uuid, aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true) $$;
create temp table src (id uuid, secret text);
grant all on src to authenticated, anon;
update public.businesses set assignment_rule = 'round_robin', max_open_leads = 10 where id = '00000000-0000-0000-0000-0000000000a1';

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5', 'aal1');
select throws_ok($$select * from public.create_lead_source('99acres', null)$$, '42501', null, 'an executive cannot add a source');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
insert into src select id, secret from public.create_lead_source('99acres', null);
select is((select length(secret) from src), 64, 'the admin gets a 64-character secret, once');
reset role;
select ok((select secret_hash <> (select secret from src) from public.lead_sources where id = (select id from src)), 'only its hash is stored');
set local role authenticated;
select throws_ok($$select secret_hash from public.lead_sources$$, '42501', null, 'and nobody can read the hash back');

-- From the outside, not signed in
reset role; set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select is((select result from public.capture_lead((select id from src), 'wrong', '{"name":"Ravi Kumar","phone":"98765 00001"}')), 'refused',
  'a wrong secret is refused');
select is((select result from public.capture_lead((select id from src), (select secret from src),
  '{"name":"Ravi Kumar","phone":"98765 00001","email":"ravi@example.com","message":"2 BHK please"}')), 'created', 'the right secret creates a lead');
reset role;
select results_eq($$select l.phone_e164, l.source, l.stage from public.leads l where l.customer_name = 'Ravi Kumar'$$ ,
  $$values ('+919876500001', '99acres', 'acquisition')$$, 'with a clean phone number and its source');
set local role anon;
select is((select result from public.capture_lead((select id from src), (select secret from src), '{"name":"Ravi K","phone":"+91 98765-00001"}')),
  'duplicate', 'the same phone again does not create a second lead');
select is((select result from public.capture_lead((select id from src), (select secret from src), '{"name":"Ravi K","phone":"+91 98765-00001"}')),
  'duplicate', 'nor does a third time');
select is((select result from public.capture_lead((select id from src), (select secret from src), '{"name":"No Phone","phone":"12345"}')), 'invalid',
  'a phone that is not an Indian mobile is refused');
select throws_ok($$insert into public.leads (business_id, project_id, customer_name, phone_e164, source) values
  ('00000000-0000-0000-0000-0000000000a1', (select id from public.projects limit 1), 'Sneaky', '+919876500009', 'x')$$, '42501', null,
  'the outside cannot write leads directly');

reset role;
select ok((select owner_id is not null from public.leads where customer_name = 'Ravi Kumar'), 'taking turns: the new lead got an owner');
select ok((select role = 'sales_executive' from public.profiles where id = (select owner_id from public.leads where customer_name = 'Ravi Kumar')),
  'a sales executive');
select ok(exists (select 1 from public.timeline_events t join public.leads l on l.id = t.lead_id where l.customer_name = 'Ravi Kumar' and t.title like 'Enquired again via 99acres%'),
  'the repeat enquiry is in the lead''s history');
select is((select count(*)::int from public.timeline_events t join public.leads l on l.id = t.lead_id where l.customer_name = 'Ravi Kumar' and t.title like 'Enquired again%'), 1,
  'repeat enquiries add at most one note a day');
select is((select count(*)::int from public.capture_events where source_id = (select id from src)), 5, 'every attempt is counted, refused ones too');
select is((select payload from public.capture_events where source_id = (select id from src) and result = 'refused'), '{}'::jsonb,
  'but nothing a stranger sent is stored');
insert into public.leads (business_id, project_id, customer_name, phone_e164, source)
  values ('00000000-0000-0000-0000-0000000000a1', (select id from public.projects where business_id = '00000000-0000-0000-0000-0000000000a1' limit 1), 'Seeded Person', '+919876500077', 'Walk-in');
select ok(exists (select 1 from public.timeline_events t join public.leads l on l.id = t.lead_id where l.customer_name = 'Seeded Person' and t.title like 'Added manually%'),
  'only real captures are written as "Received from"');

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5', 'aal1');
select ok((select leads_30d >= 1 from public.lead_source_stats() where name = '99acres'), 'lead sources show real counts');
select throws_ok($$select public.capture_lead((select id from src), (select secret from src), '{}')$$, '42501', null, 'signed-in people don''t use the capture address');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select lives_ok($$select public.deactivate_lead_source((select id from src))$$, 'the admin turns a source off');
reset role; set local role anon; select set_config('request.jwt.claims', '{"role":"anon"}', true);
select is((select result from public.capture_lead((select id from src), (select secret from src), '{"name":"After Off","phone":"9876500055"}')), 'refused',
  'and its secret stops working');
reset role; set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b5', 'aal1');
select ok(not exists (select 1 from public.lead_source_stats() where name = '99acres' and leads_30d > 0), 'and another business sees none of them');

select * from finish();
rollback;
