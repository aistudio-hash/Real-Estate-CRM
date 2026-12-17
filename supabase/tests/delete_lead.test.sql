-- Removing a lead: only someone who may edit it, nothing of another business, its history goes with it, and it is audited.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, owner_id) values
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Demo One', '+919840000001', 'Walk-in', '00000000-0000-0000-0000-0000000000a5'),
  ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Demo Two', '+919840000002', 'Walk-in', '00000000-0000-0000-0000-0000000000a5');
insert into public.timeline_events (business_id, lead_id, kind, actor_name, title)
  values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000e001', 'note', 'Test', 'A note');

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
select throws_ok($$select public.delete_lead('00000000-0000-0000-0000-00000000e001')$$, null, 'Lead not found', 'another executive cannot remove someone else''s lead');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b5');
select throws_ok($$select public.delete_lead('00000000-0000-0000-0000-00000000e001')$$, null, 'Lead not found', 'nor can someone from another business');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select lives_ok($$select public.delete_lead('00000000-0000-0000-0000-00000000e001')$$, 'the owner removes their lead');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select lives_ok($$select public.delete_lead('00000000-0000-0000-0000-00000000e002')$$, 'the business admin removes any lead of the business');
reset role;

select is((select count(*)::int from public.leads where id in ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-00000000e002'))
  + (select count(*)::int from public.timeline_events where lead_id = '00000000-0000-0000-0000-00000000e001'), 0, 'the leads and their history are gone');
select is((select count(*)::int from public.audit_events where action = 'Removed lead' and target in ('Demo One', 'Demo Two')), 2, 'each removal is audited');

select * from finish();
rollback;
