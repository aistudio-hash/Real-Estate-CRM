-- Real contacts for leads typed in by hand: only the business admin switches it; when on, a lead a signed-in user typed
-- into the FMS gets its welcome e-mail, WhatsApp and AI call at its own address and number in Test mode, while captured
-- and imported leads stay test-only. Addresses point at .invalid hosts and the transaction is rolled back: nothing is sent.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
-- The same insert the API's lead form makes with the signed-in user's token.
create function pg_temp.typed_lead(phone text, email text) returns void language sql as $$
  insert into public.leads (business_id, project_id, customer_name, phone_e164, email, source, owner_id) values
    ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Client ' || split_part(email, '@', 1), phone, email,
     'Walk-in', '00000000-0000-0000-0000-0000000000a5') $$;
create function pg_temp.lead(email text) returns uuid language sql as $$ select id from public.leads where leads.email = lead.email $$;
-- This test may run at night: AI calls to real customers wait for the morning then (ai_call_quiet_hours.test.sql).
create or replace function private.quiet_now(p_business uuid) returns boolean language sql stable security definer set search_path = '' as $$ select false $$;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select throws_ok($$select public.set_live_for_typed_leads(true)$$, '42501', null, 'an executive cannot turn it on');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
reset role;
select public.connect_whatsapp_webhook('https://hooks.invalid/webhook/abc123');
select public.connect_email('re_0123456789', 'Amuwa Corporation <sales@example.com>', 'sales@example.com');
set local role authenticated;
select public.set_test_emails(array['me@example.com']);
select public.save_calling_provider('bolify');
select public.connect_calling('key_0123456789', '+919876543210', 'https://bolify.invalid');
select public.set_bolify_agent('agent_1', 'dialer_1');
select public.set_sending_mode('test', array['+919830000001']);

-- Off: a typed lead outside the test lists gets nothing real.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select pg_temp.typed_lead('+919830000002', 'client.one@example.com');
reset role;
select is((select entered_by_hand from public.leads where id = pg_temp.lead('client.one@example.com')), true,
  'a lead a signed-in user types in is marked as entered by hand');
select is((select array_agg(status order by channel) from public.messages where lead_id = pg_temp.lead('client.one@example.com')),
  array['skipped', 'skipped'], 'while off, its e-mail and WhatsApp are skipped');
select is((select count(*)::int from public.ai_calls where lead_id = pg_temp.lead('client.one@example.com')), 0, 'and no AI call is placed');

-- On: the next typed lead gets all three at its own address and number.
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select lives_ok($$select public.set_live_for_typed_leads(true)$$, 'the admin turns it on');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select pg_temp.typed_lead('+919830000003', 'client.two@example.com');
reset role;
select is((select convert_from(body, 'utf8')::jsonb -> 'to' ->> 0 from net.http_request_queue where url = 'https://api.resend.com/emails'),
  'client.two@example.com', 'the welcome e-mail goes to the lead''s own address');
select is((select convert_from(body, 'utf8')::jsonb ->> 'to' from net.http_request_queue where url = 'https://hooks.invalid/webhook/abc123'),
  '919830000003', 'WhatsApp goes to the lead''s own number');
select is((select status from public.ai_calls where lead_id = pg_temp.lead('client.two@example.com')), 'placing',
  'and the AI call is placed to it');

-- A captured lead (website, ads, import) stays test-only even while on.
select set_config('fms.capture', '1', true);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select pg_temp.typed_lead('+919830000004', 'client.three@example.com');
select is((select (entered_by_hand, (select count(*)::int from public.ai_calls a where a.lead_id = l.id))::text
  from public.leads l where id = pg_temp.lead('client.three@example.com')), '(f,0)', 'a captured lead is not marked and gets no real call');

select * from finish();
rollback;
