-- AI calling step 2: only the admin saves the key and number; the key stays in Vault and is never read back; picking another
-- provider drops it. System health: admins and managers see the checks, executives don't.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

create function pg_temp.act_as(uid uuid, aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true) $$;
set local role authenticated;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5', 'aal1');
select throws_ok($$select public.connect_calling('key_0123456789', '+919876543210')$$, '42501', null, 'an executive cannot connect AI calling');
select throws_ok($$select public.system_health()$$, '42501', null, 'nor see system health');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$select public.connect_calling('key_0123456789', '+919876543210')$$, '22023', 'Pick a provider first', 'a provider comes first');
select public.save_calling_provider('Acme Voice');
select throws_ok($$select public.connect_calling('short', '+919876543210')$$, '22023', null, 'a key that is too short is refused');
select throws_ok($$select public.connect_calling('key_0123456789', '9876543210')$$, '22023', null, 'a number without its country code is refused');
select throws_ok($$select public.connect_calling('key_0123456789', '+919876543210', 'http://acme.example')$$, '22023', null, 'an API address without https is refused');
select lives_ok($$select public.connect_calling('key_0123456789', '+919876543210', 'https://api.acme.example/v1')$$, 'the admin connects it');
select is((select row(connected, phone, key_hint)::text from public.calling_connection()), '(t,+919876543210,6789)', 'it shows the number and the key''s last 4');
select throws_ok($$select * from public.calling_connections$$, '42501', null, 'nobody signed in can read the connection table');
select ok(public.system_health() -> 'services' @> '[{"id": "calling", "status": "operational"}, {"id": "messaging", "status": "off"}]', 'system health shows AI calling as connected and messaging as not');

reset role;
select is((select decrypted_secret from vault.decrypted_secrets where name = 'calling:00000000-0000-0000-0000-0000000000a1'), 'key_0123456789', 'the key is kept in Vault');
set local role authenticated;

select public.save_calling_provider('bolna');
select is((select connected from public.calling_connection()), false, 'picking another provider drops the saved key');
reset role;
select is((select count(*)::int from vault.secrets where name = 'calling:00000000-0000-0000-0000-0000000000a1'), 0, 'and deletes it from Vault');
set local role authenticated;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
select ok(jsonb_typeof(public.system_health() -> 'incidents') = 'array', 'a manager sees system health');

select * from finish();
rollback;
