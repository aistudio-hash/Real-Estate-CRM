-- Who sees which leads, and when the full phone number is shown.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

-- Fixtures (as postgres): exec1.a owns L1, exec2.a owns L2, L3 is unassigned (all business A); L4 is business B.
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, language, source, owner_id) values
  ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Owned by exec1', '+919800000001', 'Hindi', 'Walk-in', '00000000-0000-0000-0000-0000000000a5'),
  ('00000000-0000-0000-0000-00000000c002', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Owned by exec2', '+919800000002', 'Hindi', 'Walk-in', '00000000-0000-0000-0000-0000000000a6'),
  ('00000000-0000-0000-0000-00000000c003', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Unassigned', '+919800000003', 'Hindi', 'Walk-in', null),
  ('00000000-0000-0000-0000-00000000c004', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b2', 'Business B', '+919800000004', 'Gujarati', 'Walk-in', null);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
set local role authenticated;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select results_eq('select customer_name from public.lead_list order by customer_name',
  $$values ('Owned by exec1'), ('Unassigned')$$, 'exec1.a sees own and unassigned leads only');
select is((select phone from public.lead_list where customer_name = 'Owned by exec1'), '+919800000001', 'the owner sees the full number');
select is((select phone from public.lead_list where customer_name = 'Unassigned'), '+91 98•• ••0003', 'an unassigned lead shows a masked number');
select results_eq($$select customer_name from public.find_duplicate_lead('+919800000002')$$, $$values ('Owned by exec2')$$,
  'the duplicate check searches the whole business');
select is((select count(*)::int from public.leads where owner_id = '00000000-0000-0000-0000-0000000000a6'), 0,
  'the base table hides colleagues'' leads from an executive');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
select is((select count(*)::int from public.lead_list), 3, 'manager.a sees every lead of business A');
select is((select phone from public.lead_list where customer_name = 'Owned by exec1'), '+91 98•• ••0001', 'a manager sees a masked number until they reveal it');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000b5');
select results_eq('select customer_name from public.lead_list', $$values ('Business B')$$, 'exec.b sees none of business A');
select is((select count(*)::int from public.find_duplicate_lead('+919800000001')), 0, 'the duplicate check never crosses businesses');

select * from finish();
rollback;
