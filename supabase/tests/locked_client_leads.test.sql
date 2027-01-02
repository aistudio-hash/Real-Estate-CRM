-- A client whose access is stopped: new enquiries are saved, nobody is contacted, nobody of the client gets in. Rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

create temp table src as
  select gen_random_uuid() as id, '00000000-0000-0000-0000-0000000000a1'::uuid as business, (select id from public.projects where business_id = '00000000-0000-0000-0000-0000000000a1' order by created_at limit 1) as project;
grant select on src to anon;
insert into public.lead_sources (id, business_id, name, secret_hash) select id, business, '99acres', encode(extensions.digest('right', 'sha256'), 'hex') from src;
insert into public.lead_sources (business_id, name, secret_hash) select business, '3D website', 'x' from src
  where not exists (select 1 from public.lead_sources l where l.business_id = src.business and l.name = '3D website' and l.active);
update public.businesses set status = 'suspended', suspended_reason = 'Not renewed' where id = (select business from src);

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select is((select result from public.capture_lead((select id from src), 'right', '{"name":"Portal Person","phone":"98765 11001"}')), 'created', 'a portal lead is saved while access is stopped');
select is((select result from public.capture_lead((select id from src), 'wrong', '{"name":"Stranger","phone":"98765 11009"}')), 'refused', 'a wrong secret is still refused');
select is((select result from public.capture_landing_lead((select project from src), '{"name":"Website Person","phone":"98765 11002"}')), 'created', 'so is one from the website form');
reset role;
select is((select count(*)::int from public.leads where customer_name in ('Portal Person', 'Website Person')), 2, 'both are there');
select ok((select bool_and(owner_id is not null or b.assignment_rule = 'manual') from public.leads l join public.businesses b on b.id = l.business_id where l.customer_name = 'Portal Person'), 'and shared out as usual');
select is((select count(*)::int from public.ai_calls c join public.leads l on l.id = c.lead_id where l.customer_name in ('Portal Person', 'Website Person')), 0, 'no AI call is made');
select is((select count(*)::int from public.messages m join public.leads l on l.id = m.lead_id where l.customer_name in ('Portal Person', 'Website Person') and m.status <> 'skipped'), 0, 'no message is sent');
select is((private.landing_source((select project from src))).id, null, 'visits cannot be booked on the website meanwhile');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a3","role":"authenticated","aal":"aal2"}', true);
select is((select count(*)::int from public.leads), 0, 'the client''s admin sees nothing until access is restored');
reset role;
update public.businesses set status = 'active', suspended_reason = null where id = (select business from src);
set local role authenticated;
select is((select count(*)::int from public.leads where customer_name in ('Portal Person', 'Website Person')), 2, 'and finds the new leads afterwards');
reset role;
select ok((private.landing_source((select project from src))).id is not null, 'and visits can be booked again');

select * from finish();
rollback;
