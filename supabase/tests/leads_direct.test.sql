-- Direct table access with a user's token (what anyone can do with the public key, bypassing the API).
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

insert into public.leads (id, business_id, project_id, customer_name, phone_e164, language, source, owner_id) values
  ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Owned by exec1', '+919800000001', 'Hindi', 'Walk-in', '00000000-0000-0000-0000-0000000000a5'),
  ('00000000-0000-0000-0000-00000000c003', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Unassigned', '+919800000003', 'Hindi', 'Walk-in', null);
select public.add_lead_task('00000000-0000-0000-0000-00000000c001', 'Fixture task', '2026-12-20')
  from (select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a5","role":"authenticated","aal":"aal2"}', true)) s;

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
set local role authenticated;

-- Full numbers only through lead_list (owner) or reveal_lead_phone (audited)
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select throws_ok('select phone_e164 from public.leads', '42501', null, 'an executive cannot read raw numbers, unassigned pool included');
select throws_ok($$update public.leads set score = 99 where id = '00000000-0000-0000-0000-00000000c001'$$, '42501', null, 'nobody sets the score directly');
select throws_ok($$update public.leads set phone_e164 = '+919899999999' where id = '00000000-0000-0000-0000-00000000c001'$$, '42501', null, 'nobody rewrites a saved number directly');
select throws_ok($$insert into public.leads (business_id, project_id, customer_name, phone_e164, source, qualification)
  values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Forged', '+919811111111', 'Walk-in', 'qualified')$$,
  '42501', null, 'a new lead cannot set system fields');
select is((select phone from public.lead_list where id = '00000000-0000-0000-0000-00000000c001'), '+919800000001', 'the owner still sees their full number');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
select throws_ok('select phone_e164 from public.leads', '42501', null, 'a manager cannot read raw numbers without the audited reveal');
select pg_temp.act_as('00000000-0000-0000-0000-000000000001');
select throws_ok('select phone_e164 from public.leads', '42501', null, 'the Super Admin cannot read raw numbers');
select is((select phone from public.lead_list where id = '00000000-0000-0000-0000-00000000c001'), '+91 98•• ••0001', 'the Super Admin sees masked numbers');

-- Business B against business A
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b5');
select is((select count(*)::int from public.timeline_events where business_id = '00000000-0000-0000-0000-0000000000a1'), 0, 'exec.b reads no timeline of business A');
select is((select count(*)::int from public.lead_tasks where business_id = '00000000-0000-0000-0000-0000000000a1'), 0, 'exec.b reads no tasks of business A');
update public.leads set customer_name = 'Hijacked' where id = '00000000-0000-0000-0000-00000000c003';
select throws_ok($$insert into public.leads (business_id, project_id, customer_name, phone_e164, source)
  values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Planted', '+919822222222', 'Walk-in')$$,
  '42501', null, 'exec.b cannot add a lead to business A');
reset role;
select is((select customer_name from public.leads where id = '00000000-0000-0000-0000-00000000c003'), 'Unassigned', 'exec.b cannot change business A''s lead');

select * from finish();
rollback;
