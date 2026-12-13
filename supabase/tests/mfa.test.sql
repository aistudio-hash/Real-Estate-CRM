-- Two-step verification is enforced by the database itself, whatever path the request takes, and recovery codes never
-- stand in for the second step.
begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

-- Fixtures: one lead in business A; exec2.a (a6) has set up an authenticator, exec1.a (a5) has not.
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, language, source, owner_id) values
  ('00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'MFA fixture', '+919800000101', 'Hindi', 'Walk-in', null),
  ('00000000-0000-0000-0000-00000000d002', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Owned by exec2', '+919800000102', 'Hindi', 'Walk-in', '00000000-0000-0000-0000-0000000000a6');
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret) values
  ('00000000-0000-0000-0000-00000000f006', '00000000-0000-0000-0000-0000000000a6', 'phone', 'totp', 'verified', now(), now(), 'x'),
  ('00000000-0000-0000-0000-00000000f003', '00000000-0000-0000-0000-0000000000a3', 'phone', 'totp', 'verified', now(), now(), 'x');

create function pg_temp.act_as(uid uuid, aal text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true) $$;
set local role authenticated;

-- Business admin (a3) with only a password
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3', 'aal1');
select is((select count(*)::int from public.leads), 0, 'an admin at aal1 reads no leads');
select is((select count(*)::int from public.lead_list), 0, 'an admin at aal1 reads nothing through the lead list');
select is((select count(*)::int from public.projects), 0, 'an admin at aal1 reads no projects');
select is((select count(*)::int from public.profiles), 0, 'an admin at aal1 reads no people');
select throws_ok($$select public.claim_lead('00000000-0000-0000-0000-00000000d001')$$, '42501', null, 'an admin at aal1 cannot take a lead');
select throws_ok($$select public.reveal_lead_phone('00000000-0000-0000-0000-00000000d001')$$, null, null, 'an admin at aal1 cannot reveal a number');
select throws_ok($$insert into public.leads (business_id, project_id, customer_name, phone_e164, source)
  values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Sneaked', '+919833333333', 'Walk-in')$$,
  '42501', null, 'an admin at aal1 cannot add a lead');
select results_eq('select aal, mfa_required, has_factor, mfa_satisfied from public.api_session()',
  $$values ('aal1', true, true, false)$$, 'api_session tells the API the admin still owes the second step');
select throws_ok('select public.generate_recovery_codes()', '42501', null, 'recovery codes cannot be created with a password alone');

-- The same admin after the authenticator code
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3', 'aal2');
select ok((select count(*)::int from public.leads) >= 2, 'an admin at aal2 reads their business''s leads');
select is((select count(*)::int from public.leads where business_id <> '00000000-0000-0000-0000-0000000000a1'), 0, 'and still nothing of another business');

-- Super Admin
select pg_temp.act_as('00000000-0000-0000-0000-000000000001', 'aal1');
select is((select count(*)::int from public.businesses), 0, 'the Super Admin at aal1 reads no businesses');
select pg_temp.act_as('00000000-0000-0000-0000-000000000001', 'aal2');
select ok((select count(*)::int from public.businesses) >= 2, 'the Super Admin at aal2 reads businesses');

-- Sales executives: optional, but binding once set up
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5', 'aal1');
select ok((select count(*)::int from public.lead_list where id = '00000000-0000-0000-0000-00000000d001') = 1, 'an executive without an authenticator works with a password');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6', 'aal1');
select is((select count(*)::int from public.leads), 0, 'an executive who set up an authenticator must use it');

-- Recovery codes: created at aal2, used once, by their owner only, and they never raise the level
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6', 'aal2');
create temp table codes on commit drop as select c from public.generate_recovery_codes() c;
grant select on codes to authenticated;
select is((select count(distinct c)::int from codes), 10, 'ten different codes are created');
select ok((select bool_and(c ~ '^[0-9a-f]{5}-[0-9a-f]{5}-[0-9a-f]{5}-[0-9a-f]{5}$') from codes), 'codes are 20 hex digits in four groups');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5', 'aal1');
select is(public.redeem_recovery_code((select c from codes limit 1)), false, 'someone else''s code does not work');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6', 'aal1');
select is(public.redeem_recovery_code(upper((select c from codes limit 1))), true, 'the owner''s code works (case and dashes don''t matter)');
select is(public.redeem_recovery_code((select c from codes limit 1)), false, 'the same code does not work twice');
select is((select mfa_satisfied from public.api_session()), true, 'with the authenticator removed, an executive is back to password-only');
reset role;
select is((select count(*)::int from auth.mfa_factors where user_id = '00000000-0000-0000-0000-0000000000a3'), 1, 'other people''s authenticators are untouched');

select * from finish();
rollback;
