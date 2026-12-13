-- Tenancy: each business sees only its own rows; only the Super Admin governs businesses.
-- Seed users (supabase/seed.sql): super ...001, admin.a ...0a3, manager.a ...0a4, exec1.a ...0a5, exec2.a ...0a6, exec.b ...0b5
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true);
$$;

-- exec.b sees only project B
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b5');
select results_eq('select id from public.projects', $$values ('00000000-0000-0000-0000-0000000000b2'::uuid)$$, 'exec.b sees only project B');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
select results_eq('select id from public.projects', $$values ('00000000-0000-0000-0000-0000000000a2'::uuid)$$, 'manager.a sees only project A');

select pg_temp.act_as('00000000-0000-0000-0000-000000000001');
select is((select count(*)::int from public.projects), 2, 'super admin sees both projects');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select is((select count(*)::int from public.profiles where business_id = '00000000-0000-0000-0000-0000000000b1'), 0, 'exec1.a cannot read business B profiles');
select is((select count(*)::int from public.profiles where business_id = '00000000-0000-0000-0000-0000000000a1'), 4, 'exec1.a reads every profile of business A');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$insert into public.businesses (name, city) values ('Sneaky', 'Pune')$$, '42501', null, 'a business admin cannot create businesses');
select throws_ok($$update public.profiles set role = 'super_admin' where id = auth.uid()$$, '42501', null, 'nobody can change their own role directly');

select pg_temp.act_as('00000000-0000-0000-0000-000000000001');
select lives_ok($$select public.create_business('New builder', 'Nashik', null, 'Standard', null, null, null)$$, 'super admin creates a business (through the audited function)');

-- Suspension switches access off
reset role;
update public.profiles set status = 'suspended' where id = '00000000-0000-0000-0000-0000000000a5';
update public.businesses set status = 'suspended' where id = '00000000-0000-0000-0000-0000000000b1';
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select is(private.is_active(), false, 'a suspended user is not active');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b5');
select is(private.is_active(), false, 'a user of a suspended business is not active');

select * from finish();
rollback;
