-- The client onboarding form: a visitor opens and changes only the form whose code they have; only the Super Admin reads them all. Rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
create function pg_temp.settings() returns jsonb language sql as $$
  select '{"name": "Test Builders", "city": "Pune", "legalName": "Test Builders LLP", "plan": "Growth", "ownerName": "Asha", "ownerEmail": "asha@example.com",
    "languages": ["Hindi"], "gstin": "", "supportPhone": "+919000000001", "officeStart": "09:30", "officeEnd": "18:30", "rule": "round_robin", "maxOpenLeads": 40}'::jsonb $$;
create temp table made (code text, id uuid);
grant all on made to anon, authenticated;

set local role anon;
insert into made (code) select public.save_client_onboarding(null, '{"v": {"biz.name": "Test Builders"}}', false) ->> 'code';
select matches((select code from made), '^[0-9a-f]{32}$', 'a visitor starts a form and gets its code');
select is(public.open_client_onboarding((select code from made)) #>> '{answers,v,biz.name}', 'Test Builders', 'the code opens it');
select is(public.open_client_onboarding('nope') ->> 'result', 'unknown', 'another code opens nothing');
select is(public.save_client_onboarding('nope', '{}', false) ->> 'result', 'unknown', 'nor saves');
select throws_ok($$select public.save_client_onboarding(null, to_jsonb(1), false)$$, '23514', null, 'the answers must be an object');
select throws_ok($$select * from private.client_onboardings$$, '42501', null, 'a visitor cannot read the table');
select throws_ok($$select * from public.client_onboardings()$$, '42501', null, 'nor list the forms');
select lives_ok($$insert into storage.objects (bucket_id, name) select 'client-onboarding', code || '/a.pdf' from made$$, 'a file goes into the form''s own folder');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('client-onboarding', 'nope/a.pdf')$$, '42501', null, 'not into any other');
select is((select count(*)::int from storage.objects where bucket_id = 'client-onboarding'), 0, 'and a visitor cannot read files back');
reset role;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$select * from public.client_onboardings()$$, '42501', null, 'a business admin cannot list the forms');
select throws_ok($$select public.approve_client_onboarding((select id from made), pg_temp.settings())$$, '42501', null, 'nor approve one');
select is((select count(*)::int from storage.objects where bucket_id = 'client-onboarding'), 0, 'nor see the files');

select pg_temp.act_as('00000000-0000-0000-0000-000000000001');
update made set id = (select f.id from public.client_onboardings() f where f.code = made.code);
select isnt((select id from made), null, 'the Super Admin sees the form');
select is((select count(*)::int from storage.objects where bucket_id = 'client-onboarding'), 1, 'and its file');
select throws_ok($$select public.approve_client_onboarding((select id from made), pg_temp.settings())$$, '22023', 'The client has not sent the form yet', 'not before it is sent');
reset role;
set local role anon;
select is(public.save_client_onboarding((select code from made), '{"v": {"biz.name": "Test Builders"}}', true) ->> 'sent', 'true', 'the client sends it');
reset role;
set local role authenticated;
select lives_ok($$select public.approve_client_onboarding((select id from made), pg_temp.settings())$$, 'then the Super Admin creates the business');
select results_eq($$select city, plan, support_phone, office_start, assignment_rule, max_open_leads from public.businesses where name = 'Test Builders'$$,
  $$values ('Pune', 'Growth', '+919000000001', '09:30', 'round_robin', 40)$$, 'with its settings');
select throws_ok($$select public.approve_client_onboarding((select id from made), pg_temp.settings())$$, '22023', 'This client already has a workspace', 'only once');
reset role;
set local role anon;
select is(public.open_client_onboarding((select code from made)), '{"result": "closed", "sent": true, "answers": null}'::jsonb, 'after that the code shows nothing');
select is(public.save_client_onboarding((select code from made), '{}', false) ->> 'result', 'closed', 'and changes nothing');
do $$ begin for i in 1..30 loop perform public.save_client_onboarding(null, '{}', false); end loop; end $$;
select is(public.save_client_onboarding(null, '{}', false) ->> 'result', 'busy', 'new forms are capped at 30 an hour');

select * from finish();
rollback;
