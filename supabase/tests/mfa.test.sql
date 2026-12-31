-- Sign-in is password-only for everybody at a client (the owner's decision); Amuwa's own people need the second step (amuwa_levels.test.sql).
-- Recovery codes need the second step to be created.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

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

-- Password-only sign-in: since 20261217000300 nobody needs the authenticator code, admins and those who set one up included.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3', 'aal1');
select ok((select count(*)::int from public.leads) >= 2, 'an admin with only a password reads their business''s leads');
select is((select count(*)::int from public.leads where business_id <> '00000000-0000-0000-0000-0000000000a1'), 0, 'and still nothing of another business');
select results_eq('select aal, mfa_satisfied from public.api_session()', $$values ('aal1', true)$$, 'api_session tells the API the password is enough');
select throws_ok('select public.generate_recovery_codes()', '42501', null, 'recovery codes still cannot be created with a password alone');
select pg_temp.act_as('00000000-0000-0000-0000-000000000001', 'aal1');
select is((select count(*)::int from public.businesses), 0, 'Amuwa''s people are the exception since 31 Dec: a password alone shows a Super Admin nothing');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6', 'aal1');
select ok((select count(*)::int from public.leads) >= 1, 'an executive who set up an authenticator is not asked for it');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5', 'aal1');
select ok((select count(*)::int from public.lead_list where id = '00000000-0000-0000-0000-00000000d001') = 1, 'an executive without one works with a password');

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
reset role;
select is((select count(*)::int from auth.mfa_factors where user_id = '00000000-0000-0000-0000-0000000000a6'), 0, 'redeeming a code removes the owner''s authenticator');
select is((select count(*)::int from auth.mfa_factors where user_id = '00000000-0000-0000-0000-0000000000a3'), 1, 'other people''s authenticators are untouched');

select * from finish();
rollback;
