-- Amuwa connects a client's WhatsApp and e-mail: who may, what stays, that no key comes back, and the test message.
-- The addresses point at .invalid and the transaction is rolled back, so pg_net never sends anything.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000e1', 'leena@amuwa.test'), ('00000000-0000-0000-0000-0000000000e2', 'isha@amuwa.test');
insert into public.profiles (id, full_name, role, amuwa_access) values ('00000000-0000-0000-0000-0000000000e1', 'Leena', 'super_admin', 'billing'), ('00000000-0000-0000-0000-0000000000e2', 'Isha', 'super_admin', 'projects');
insert into public.amuwa_clients values ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000a1');
create function pg_temp.act_as(uid text, aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000' || uid, 'role', 'authenticated', 'aal', aal)::text, true) $$;
create function pg_temp.a() returns uuid language sql immutable as $$ select '00000000-0000-0000-0000-0000000000a1'::uuid $$;
create function pg_temp.b() returns uuid language sql immutable as $$ select '00000000-0000-0000-0000-0000000000b1'::uuid $$;
create function pg_temp.conn() returns public.messaging_connections language sql security definer as $$ select * from public.messaging_connections where business_id = pg_temp.a() $$;
-- The provider's answer to the last test.
create function pg_temp.answer(p_channel text, p_code int, p_body text) returns void language sql security definer as $$
  insert into net._http_response (id, status_code, content, created) select request_id, p_code, p_body, now() from private.connection_tests where channel = p_channel $$;
create function pg_temp.later() returns void language sql security definer as $$ update private.connection_tests set sent_at = sent_at - interval '1 minute' $$;
create function pg_temp.test(p_channel text) returns jsonb language sql as $$ select public.client_messaging(pg_temp.a()) #> array['tests', p_channel] $$;
grant execute on all functions in schema pg_temp to authenticated;
create temp table calls as select * from (values ('client_messaging', 'select public.client_messaging(%s)'), ('connect_client_whatsapp', 'select public.connect_client_whatsapp(%s, ''tok_0123456789'', ''https://wa.invalid/v1'', ''1'')'),
  ('new_reply_address', 'select public.new_reply_address(%s)'), ('connect_client_email', 'select public.connect_client_email(%s, ''re_0123456789'', ''a@example.com'', '''')'),
  ('disconnect_client_channel', 'select public.disconnect_client_channel(%s, ''email'')'), ('save_test_contacts', 'select public.save_test_contacts(%s, ''{}'', ''{}'')'),
  ('send_connection_test', 'select public.send_connection_test(%s, ''email'', ''a@example.com'')')) v(name, call);
grant select on calls to authenticated;
set local role authenticated;

-- ── Who may ──
select pg_temp.act_as('a3');
select throws_ok(format(call, 'pg_temp.a()'), '42501', null, 'the client''s own admin: ' || name) from calls;
select throws_ok($$select * from public.connect_whatsapp('tok_0123456789', 'https://wa.invalid/v1', '1')$$, '42501', 'permission denied for function connect_whatsapp', 'nor the old way');
select pg_temp.act_as('a5');
select throws_ok(format(call, 'pg_temp.a()'), '42501', null, 'a salesperson: ' || name) from calls;
select pg_temp.act_as('e1');
select throws_ok(format(call, 'pg_temp.a()'), '42501', null, 'a billing person: ' || name) from calls;
select pg_temp.act_as('e2');
select throws_ok(format(call, 'pg_temp.b()'), '42501', null, 'a projects person for another client: ' || name) from calls;
select throws_ok(format(call, 'null'), 'P0001', 'Business not found', 'nor without a client: ' || name) from calls;
select pg_temp.act_as('01', 'aal1');
select throws_ok(format(call, 'pg_temp.a()'), '42501', null, 'nobody without the second code: ' || name) from calls;
select pg_temp.act_as('01');
select throws_ok(format(call, 'gen_random_uuid()'), 'P0001', 'Business not found', 'a client that is not there: ' || name) from calls;

-- ── Connecting, by the projects person of this client ──
select pg_temp.act_as('e2');
select is(public.client_messaging(pg_temp.a()) -> 'whatsapp', 'null'::jsonb, 'nothing is connected');
select throws_ok($$select public.connect_client_whatsapp(pg_temp.a(), '', 'https://wa.invalid/v1', '1')$$, '22023', 'Paste the access token from the WhatsApp panel', 'a key is needed');
select throws_ok($$select public.connect_client_whatsapp(pg_temp.a(), 'tok_0123456789', 'http://wa.invalid/v1', '1')$$, '22023', 'The panel address must start with https://', 'and a safe address');
select throws_ok($$select public.connect_client_email(pg_temp.a(), 'sk_0123456789', 'a@example.com', '')$$, '22023', null, 'a key that is not Resend''s');
select throws_ok($$select public.connect_client_email(pg_temp.a(), 're_0123456789', 'Homes <a@example.com', '')$$, '22023', null, 'a sender that is half an address');
select set_config('test.hook', public.connect_client_whatsapp(pg_temp.a(), 'tok_0123456789', 'https://wa.invalid/v1/', '123456')::text, true);
select matches(current_setting('test.hook')::jsonb ->> 'secret', '^[0-9a-f]{64}$', 'the first time it answers the address for replies');
select is(public.client_messaging(pg_temp.a()) -> 'whatsapp', '{"via": "panel", "apiUrl": "https://wa.invalid/v1", "phoneNumberId": "123456", "language": "en", "keyEnd": "6789", "lastNews": null}'::jsonb, 'connected, with the last 4 characters');
reset role;
update public.messaging_connections set wa_templates = '{"fms_enquiry_received": {"name": "panel_77", "language": "en_US"}}', site_url = 'https://homes.invalid', wa_chat = true, wa_bot = true where business_id = pg_temp.a();
set local role authenticated;
select is(public.connect_client_whatsapp(pg_temp.a(), 'tok_NEWKEY_4321', 'https://wa.invalid/v2', '999'), null, 'replacing the key makes no new address for replies');
select is((select row(wa_hook_id, wa_templates #>> '{fms_enquiry_received,name}', site_url, wa_chat, wa_bot)::text from pg_temp.conn()),
  '(' || (current_setting('test.hook')::jsonb ->> 'hookId') || ',panel_77,https://homes.invalid,t,t)', 'and keeps everything else');
select isnt(public.new_reply_address(pg_temp.a()) ->> 'hookId', current_setting('test.hook')::jsonb ->> 'hookId', 'a new address on request');
select lives_ok($$select public.connect_client_email(pg_temp.a(), 're_0123456789', 'Aaranya Homes <hello@example.com>', 'sales@example.com')$$, 'e-mail connects');
select is(public.client_messaging(pg_temp.a()) -> 'email', '{"from": "Aaranya Homes <hello@example.com>", "replyTo": "sales@example.com", "keyEnd": "6789"}'::jsonb, 'with its last 4 characters');
select is(public.client_messaging(pg_temp.a()) ->> 'panelUrl', 'https://wa.invalid/v2', 'the panel''s address is ready for the next client');

-- ── The test message ──
select throws_ok($$select public.save_test_contacts(pg_temp.a(), array['9830000001'], '{}')$$, '22023', 'Enter each test number like +919876543210', 'a number needs +91');
select throws_ok($$select public.save_test_contacts(pg_temp.a(), '{}', array['me'])$$, '22023', 'Enter each test e-mail address in full', 'an address has to be whole');
select lives_ok($$select public.save_test_contacts(pg_temp.a(), array['+919830000001'], array['Me@Example.com'])$$, 'test contacts are saved');
select throws_ok($$select public.send_connection_test(pg_temp.a(), 'whatsapp', '+919830000002')$$, '22023', 'Pick one of the saved test contacts', 'nobody else gets a test');
select lives_ok($$select public.send_connection_test(pg_temp.a(), 'whatsapp', '+919830000001')$$, 'a test goes out, also with messages off');
select throws_ok($$select public.send_connection_test(pg_temp.a(), 'whatsapp', '+919830000001')$$, '22023', 'A test went out a moment ago. Wait a little', 'not twice at once');
select is(pg_temp.test('whatsapp') ->> 'status', 'sending', 'on its way');
reset role;
select results_eq($$select url, headers ->> 'Authorization', convert_from(body, 'utf8')::jsonb ->> 'to', convert_from(body, 'utf8')::jsonb #>> '{template,name}', convert_from(body, 'utf8')::jsonb #>> '{template,language,code}' from net.http_request_queue$$,
  $$values ('https://wa.invalid/v2/999/messages', 'Bearer tok_NEWKEY_4321', '919830000001', 'panel_77', 'en_US')$$, 'with the new key, to the new number id, under the panel''s own name');
set local role authenticated;
select pg_temp.answer('whatsapp', 401, '{"error": {"message": "Invalid token tok_NEWKEY_4321 given"}}');
select is(pg_temp.test('whatsapp') ->> 'error', 'The key was refused. Copy it again: Invalid token (the key) given', 'a refused key is said in plain words, without the key');
select pg_temp.later(); select public.send_connection_test(pg_temp.a(), 'whatsapp', '+919830000001');
select pg_temp.answer('whatsapp', 404, '{"error": {"message": "Template name does not exist"}}');
select matches(pg_temp.test('whatsapp') ->> 'error', '^The key works, but the ready-made message is not approved yet', 'a missing template is not a wrong key');
select pg_temp.later(); select public.send_connection_test(pg_temp.a(), 'whatsapp', '+919830000001');
select pg_temp.answer('whatsapp', 200, '{"messages": [{"id": "wamid.T1"}]}');
select is(pg_temp.test('whatsapp') ->> 'status', 'accepted', 'accepted is not yet arrived');
reset role;
insert into public.whatsapp_events (business_id, payload, result) values (pg_temp.a(), '{"entry": [{"changes": [{"value": {"statuses": [{"id": "wamid.OTHER", "status": "failed"}, {"id": "wamid.T1", "status": "sent"}]}}]}]}', 'ignored');
set local role authenticated;
select is(pg_temp.test('whatsapp') ->> 'status', 'accepted', 'nor does another message''s report count');
reset role;
insert into public.whatsapp_events (business_id, payload, result) values (pg_temp.a(), '{"entry": [{"changes": [{"value": {"statuses": [{"id": "wamid.T1", "status": "delivered"}]}}]}]}', 'ignored');
set local role authenticated;
select is(pg_temp.test('whatsapp') ->> 'status', 'delivered', 'WhatsApp reports that it arrived');
select ok(public.client_messaging(pg_temp.a()) #>> '{whatsapp,lastNews}' is not null, 'so the address for replies works too');
select public.send_connection_test(pg_temp.a(), 'email', 'me@example.com');
select pg_temp.answer('email', 403, '{"message": "The example.com domain is not verified"}');
select matches(pg_temp.test('email') ->> 'error', 'domain is not verified', 'the e-mail service''s own reason is shown');
select pg_temp.later(); select public.send_connection_test(pg_temp.a(), 'email', 'me@example.com');
select pg_temp.answer('email', 200, '{"id": "e1"}');
select is(pg_temp.test('email'), jsonb_build_object('to', 'me@example.com', 'at', pg_temp.test('email') -> 'at', 'status', 'accepted', 'error', null), 'an e-mail is accepted');
select pg_temp.later(); select public.send_connection_test(pg_temp.a(), 'email', 'me@example.com');
reset role;
update private.connection_tests set sent_at = now() - interval '3 minutes' where channel = 'email';
set local role authenticated;
select is(pg_temp.test('email') ->> 'error', 'No answer came back. Try again', 'a lost answer does not wait for ever');
select unalike(public.client_messaging(pg_temp.a())::text, '%0123456789%', 'no key in what the screen gets');
select unalike(public.client_messaging(pg_temp.a())::text, '%NEWKEY%', 'nor the other one');
reset role;
select is((select count(*)::int from public.messages), 0, 'a test is no message to a customer');
select is((select count(*)::int from public.usage_events), 0, 'and does not count in the package');
select is((select count(*)::int from public.audit_events where action like '%tok\_%' or action like '%re\_0%'), 0, 'no key in the log');
select is((select count(*)::int from public.audit_events where business_id = pg_temp.a()), 0, 'and nothing of it in the client''s own log');
select ok((select count(*) from public.audit_events where action ~ '^(Connected|Made|Changed the test|Sent a test)') >= 8, 'every step is in Amuwa''s log');

-- ── Test mode, the automation, and disconnecting ──
update public.businesses set sending_mode = 'test' where id = pg_temp.a();
set local role authenticated;
select throws_ok($$select public.save_test_contacts(pg_temp.a(), '{}', '{}')$$, '22023', 'This client is in Test mode, so keep at least one test number', 'Test mode keeps a number');
reset role;
select pg_temp.act_as('a3');
select public.connect_whatsapp_webhook('https://hooks.invalid/webhook/SECRETPATH');
delete from private.connection_tests; delete from net.http_request_queue;
set local role authenticated;
select pg_temp.act_as('01');
select is(public.client_messaging(pg_temp.a()) #> '{whatsapp,via}', '"automation"', 'connected through an automation');
select unalike(public.client_messaging(pg_temp.a())::text, '%PATH%', 'whose address is a key, so no part of it shows');
select public.send_connection_test(pg_temp.a(), 'whatsapp', '+919830000001');
reset role;
select is((select url from net.http_request_queue), 'https://hooks.invalid/webhook/SECRETPATH', 'the test goes the same way as the messages');
set local role authenticated;
select pg_temp.answer('whatsapp', 404, '{"message": "The webhook SECRETPATH is not registered"}');
select is(pg_temp.test('whatsapp') ->> 'error', 'Our automation answered with an error (404). Check it there', 'and its words, which can name the address, are not shown');
select is(public.connect_client_whatsapp(pg_temp.a(), 'tok_0123456789', 'https://wa.invalid/v1', '5'), null, 'a token replaces the automation and keeps the address for replies');
select lives_ok($$select public.disconnect_client_channel(pg_temp.a(), 'whatsapp')$$, 'disconnected');
select throws_ok($$select public.disconnect_client_channel(pg_temp.a(), 'whatsapp')$$, '22023', 'Not connected', 'once');
select is(public.client_messaging(pg_temp.a()) -> 'whatsapp', 'null'::jsonb, 'and it shows');
select isnt(public.client_messaging(pg_temp.a()) -> 'email', 'null'::jsonb, 'e-mail stays');
-- A long key, repeated by the provider in its answer.
select public.connect_client_whatsapp(pg_temp.a(), repeat('EAAbCd1234', 25), 'https://wa.invalid/v1', '5');
select public.send_connection_test(pg_temp.a(), 'whatsapp', '+919830000001');
select pg_temp.answer('whatsapp', 401, json_build_object('error', json_build_object('message', 'Bad token ' || repeat('EAAbCd1234', 25) || ' or its start ' || repeat('EAAbCd1234', 20)))::text);
select is(pg_temp.test('whatsapp') ->> 'error', 'The key was refused. Copy it again: Bad token (the key) or its start (…)', 'no part of a long key is kept');
select public.disconnect_client_channel(pg_temp.a(), 'whatsapp');
select throws_ok($$select public.new_reply_address(pg_temp.a())$$, '22023', 'Connect WhatsApp first', 'no address without WhatsApp');
reset role;
select is((select count(*)::int from vault.secrets where name = 'whatsapp:' || pg_temp.a()), 0, 'the key is gone');
set local role authenticated;
select lives_ok($$select public.start_acting(pg_temp.a(), 'Looking at the settings')$$, 'acting for the client');
select throws_ok(format(call, 'pg_temp.a()'), '42501', null, 'not while acting: ' || name) from calls;
select * from finish();
rollback;
