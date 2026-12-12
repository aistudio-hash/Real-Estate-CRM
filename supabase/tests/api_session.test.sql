-- api_session(): one call that tells the API who is calling and whether they may.
begin;
create extension if not exists pgtap with schema extensions;
select plan(3);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a5","role":"authenticated","aal":"aal2"}', true);
select results_eq(
  'select user_id, business_id, role, user_status, business_status from public.api_session()',
  $$values ('00000000-0000-0000-0000-0000000000a5'::uuid, '00000000-0000-0000-0000-0000000000a1'::uuid, 'sales_executive', 'active', 'active')$$,
  'exec1.a gets their role and business');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select is((select business_status from public.api_session()), null, 'the Super Admin has no business');

reset role;
set local role anon;
select throws_ok('select * from public.api_session()', '42501', null, 'anonymous callers cannot call it');

select * from finish();
rollback;
