-- AI calling step 1: everyone in the business reads the picked provider; only the admin picks it, any provider by name.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

create function pg_temp.act_as(uid uuid, aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true) $$;
set local role authenticated;

-- Executive of A
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5', 'aal1');
select is(public.calling_provider(), '', 'no provider is picked at first');
select throws_ok($$select public.save_calling_provider('bolna')$$, '42501', null, 'an executive cannot pick one');

-- Business admin of A
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select is(public.save_calling_provider('bolna'), 'bolna', 'the admin picks Bolna');
select is(public.save_calling_provider('Acme Voice'), 'Acme Voice', 'any other provider can be picked by name');
select throws_ok($$select public.save_calling_provider('<script>')$$, '23514', null, 'a name with markup is refused');
select is(public.save_calling_provider('bolna'), 'bolna', 'and back to Bolna');
select ok(exists (select 1 from public.audit_events where action = 'Picked the AI calling provider' and target = 'bolna'), 'the pick is in the audit log');

-- Business B is untouched
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b5', 'aal1');
select is(public.calling_provider(), '', 'business B still has none');

select * from finish();
rollback;
