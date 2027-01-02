-- WhatsApp and e-mail along the journey: who connects them, the keys stay in Vault, Simulated only records, Test only reaches
-- test numbers and addresses, each step sends once, and replies and delivery updates come back to the lead.
-- The addresses point at .invalid and the transaction is rolled back, so pg_net never sends anything.
begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

create function pg_temp.act_as(uid uuid, aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true) $$;
create temp table hook (id uuid, secret text);
grant all on hook to authenticated, anon;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5', 'aal1');
reset role;
select throws_ok($$select public.connect_whatsapp('tok_0123456789', 'https://wa.invalid/v1', '123456')$$, '42501', null, 'an executive cannot connect WhatsApp');
select throws_ok($$select public.connect_email('re_0123456789', 'Demo <demo@example.com>', '')$$, '42501', null, 'nor e-mail');
set local role authenticated;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
reset role;
select throws_ok($$select public.connect_email('sk_0123456789', 'Demo <demo@example.com>', '')$$, '22023', null, 'a key that is not a Resend key is refused');
select throws_ok($$select public.connect_email('re_0123456789', 'not an address', '')$$, '22023', null, 'a sender without an address is refused');
select throws_ok($$select public.connect_whatsapp('tok_0123456789', 'http://wa.invalid/v1', '123456')$$, '22023', null, 'a WhatsApp address without https is refused');
insert into hook select * from public.connect_whatsapp('tok_0123456789', 'https://wa.invalid/v1/', '123456');
select lives_ok($$select public.connect_email('re_0123456789', 'Aaranya Homes <hello@example.com>', 'sales@example.com')$$, 'a script in the SQL editor still connects e-mail for a client');
set local role authenticated;
select is((select row(whatsapp, wa_api_url, email, email_from)::text from public.messaging_connection()),
  '(t,https://wa.invalid/v1,t,"Aaranya Homes <hello@example.com>")', 'both show as connected, without their keys');
select throws_ok($$select * from public.messaging_connections$$, '42501', null, 'nobody signed in reads the connection table');

-- Simulated (the default): recorded on the lead, nothing posted.
reset role;
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, email, source, owner_id) values
  ('00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Meera Joshi', '+919830000001', 'meera@example.com', 'Walk-in', '00000000-0000-0000-0000-0000000000a5');
select results_eq($$select channel, status from public.messages where lead_id = '00000000-0000-0000-0000-00000000d001' order by channel$$,
  $$values ('email', 'simulated'), ('whatsapp', 'simulated')$$, 'a new lead gets the welcome on both channels, simulated');
select is((select count(*)::int from public.timeline_events where lead_id = '00000000-0000-0000-0000-00000000d001' and title like '% (simulated): Welcome'), 2,
  'and both are on the lead''s history');
select is((select count(*)::int from net.http_request_queue), 0, 'nothing is posted in Simulated mode');

-- Test mode.
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select public.set_sending_mode('test', array['+919830000002']);
select throws_ok($$select public.set_test_emails(array['nope'])$$, '22023', null, 'a test e-mail must be a full address');
select public.set_test_emails(array['Ravi@Example.com']);
reset role;
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, email, source, owner_id) values
  ('00000000-0000-0000-0000-00000000d002', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Ravi Shah', '+919830000002', 'ravi@example.com', 'Walk-in', '00000000-0000-0000-0000-0000000000a5'),
  ('00000000-0000-0000-0000-00000000d003', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Outside Test', '+919830000003', 'other@example.com', 'Walk-in', '00000000-0000-0000-0000-0000000000a5');
select results_eq($$select channel, status from public.messages where lead_id = '00000000-0000-0000-0000-00000000d003' order by channel$$,
  $$values ('email', 'skipped'), ('whatsapp', 'skipped')$$, 'in Test mode a lead outside the test lists gets nothing');
select results_eq($$select channel, status from public.messages where lead_id = '00000000-0000-0000-0000-00000000d002' order by channel$$,
  $$values ('email', 'sending'), ('whatsapp', 'sending')$$, 'a test lead''s welcome is being sent on both channels');
select results_eq($$select url, headers ->> 'Authorization', convert_from(body, 'utf8')::jsonb ->> 'to', convert_from(body, 'utf8')::jsonb #>> '{template,name}',
                          convert_from(body, 'utf8')::jsonb #>> '{template,components,0,parameters,1,text}'
                   from net.http_request_queue where url like 'https://wa.invalid/%'$$,
  $$values ('https://wa.invalid/v1/123456/messages', 'Bearer tok_0123456789', '919830000002', 'fms_enquiry_received', 'Aaranya Residences')$$,
  'the WhatsApp template goes to the platform with the token from Vault and the project name');
select results_eq($$select headers ->> 'Authorization', convert_from(body, 'utf8')::jsonb ->> 'from', convert_from(body, 'utf8')::jsonb -> 'to' ->> 0,
                          convert_from(body, 'utf8')::jsonb ->> 'reply_to'
                   from net.http_request_queue where url = 'https://api.resend.com/emails'$$,
  $$values ('Bearer re_0123456789', 'Aaranya Homes <hello@example.com>', 'ravi@example.com', 'sales@example.com')$$, 'the e-mail goes to Resend with the key from Vault');

select private.send_message('00000000-0000-0000-0000-00000000d002', 'whatsapp', 'welcome');
select is((select count(*)::int from public.messages where lead_id = '00000000-0000-0000-0000-00000000d002' and template = 'welcome' and channel = 'whatsapp'), 1,
  'the same step never sends twice');

-- The platform accepts it, then reports delivery; the customer replies.
insert into net._http_response (id, status_code, content, created) select request_id, 200, '{"messages":[{"id":"wamid.ABC"}]}', now()
  from public.messages where lead_id = '00000000-0000-0000-0000-00000000d002' and channel = 'whatsapp';
insert into net._http_response (id, status_code, content, created) select request_id, 422, '{"message":"domain not verified"}', now()
  from public.messages where lead_id = '00000000-0000-0000-0000-00000000d002' and channel = 'email';
select private.messages_tick();
select results_eq($$select channel, status, provider_ref from public.messages where lead_id = '00000000-0000-0000-0000-00000000d002' order by channel$$,
  $$values ('email', 'failed', null::text), ('whatsapp', 'sent', 'wamid.ABC')$$, 'accepted messages are sent, refused ones failed');
select is((select title from public.timeline_events where lead_id = '00000000-0000-0000-0000-00000000d002' and title like '%could not be sent'),
  'E-mail could not be sent', 'a failed message is on the lead''s history');

set local role anon;
select is(public.receive_whatsapp_event((select id from hook), 'wrong', '{}'), 'refused', 'an event without the secret is refused');
select is(public.receive_whatsapp_event((select id from hook), (select secret from hook),
  '{"entry":[{"changes":[{"value":{"statuses":[{"id":"wamid.ABC","status":"read"}],
     "messages":[{"from":"919830000002","type":"text","text":{"body":"Can I visit on Sunday?"}}]}}]}]}'), 'applied', 'a read receipt and a reply are applied');
reset role;
select is((select status from public.messages where provider_ref = 'wamid.ABC'), 'read', 'the message shows as read');
select is((select body from public.timeline_events where lead_id = '00000000-0000-0000-0000-00000000d002' and title = 'Replied on WhatsApp'),
  'Can I visit on Sunday?', 'the reply is on the lead''s history');
select ok((select flow_last_reply_at is not null from public.leads where id = '00000000-0000-0000-0000-00000000d002'), 'and counts as a reply for the follow-up cycle');
select is((select count(*)::int from public.lead_tasks where lead_id = '00000000-0000-0000-0000-00000000d002' and title like 'Customer replied%'), 1,
  'the owner gets a task to answer');

-- Later steps.
update public.leads set stage = 'booking', qualification = 'qualified' where id = '00000000-0000-0000-0000-00000000d002';
select is((select count(*)::int from public.messages where lead_id = '00000000-0000-0000-0000-00000000d002' and template = 'booking'), 2,
  'moving to Booked sends the booking confirmation on both channels');

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b5');
select is((select count(*)::int from public.messages), 0, 'another business sees none of these messages');
select throws_ok($$select * from public.whatsapp_events$$, '42501', null, 'nobody signed in reads the raw WhatsApp events');

-- The platform's own template name and language replace the FMS's.
reset role;
update public.messaging_connections set wa_templates = '{"fms_enquiry_received": {"name": "adsfgh_4365", "language": "az"}}'
where business_id = '00000000-0000-0000-0000-0000000000a1';
update public.businesses set test_numbers = array['+919830000004'] where id = '00000000-0000-0000-0000-0000000000a1';
insert into public.leads (business_id, project_id, customer_name, phone_e164, source, owner_id) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Asha Rao', '+919830000004', 'Walk-in', '00000000-0000-0000-0000-0000000000a5');
select results_eq($$select convert_from(body, 'utf8')::jsonb #>> '{template,name}', convert_from(body, 'utf8')::jsonb #>> '{template,language,code}'
                   from net.http_request_queue where url like 'https://wa.invalid/%' and convert_from(body, 'utf8')::jsonb ->> 'to' = '919830000004'$$,
  $$values ('adsfgh_4365', 'az')$$, 'the platform''s own template name and language are used');

select * from finish();
rollback;
