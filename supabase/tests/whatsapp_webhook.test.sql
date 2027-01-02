-- WhatsApp through the company's automation webhook: the address is kept in Vault, each message is posted there as
-- simple JSON, and the automation's simple reply and status shapes reach the lead. The address is .invalid and the
-- transaction is rolled back, so pg_net never sends anything.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
create temp table hook (id uuid, secret text);
grant all on hook to authenticated, anon;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
reset role;
select throws_ok($$select public.connect_whatsapp_webhook('https://hooks.invalid/webhook/abc')$$, '42501', null, 'an executive cannot connect it');
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
reset role;
select throws_ok($$select public.connect_whatsapp_webhook('http://hooks.invalid/webhook/abc')$$, '22023', null, 'an address without https is refused');
insert into hook select * from public.connect_whatsapp_webhook('https://hooks.invalid/webhook/abc123');
set local role authenticated;
select is((select row(whatsapp, wa_api_url)::text from public.messaging_connection()), '(t,)', 'WhatsApp shows as connected, address hidden');
select public.set_sending_mode('test', array['+919830000001']);
reset role;
select is((select target from public.audit_events where action = 'Connected WhatsApp automation' order by at desc limit 1), 'hooks.invalid',
  'the audit trail keeps only the host, not the secret path');

insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, owner_id) values
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Meera Joshi',
   '+919830000001', 'Walk-in', '00000000-0000-0000-0000-0000000000a5');
select is((select (convert_from(body, 'utf8')::jsonb - 'message_id' - 'lead_id')::text from net.http_request_queue where url = 'https://hooks.invalid/webhook/abc123'),
  jsonb_build_object('event', 'send_template', 'to', '919830000001', 'template', 'fms_enquiry_received', 'language', 'en',
    'variables', (select message_content -> 'params' from private.message_content('welcome',
      (select l from public.leads l where id = '00000000-0000-0000-0000-00000000e001'), '{}') message_content),
    'text', (select message_content ->> 'text' from private.message_content('welcome',
      (select l from public.leads l where id = '00000000-0000-0000-0000-00000000e001'), '{}') message_content),
    'customer_name', 'Meera Joshi')::text,
  'the welcome is posted to the automation as simple JSON with the template and its variables');
select is((select count(*)::int from net.http_request_queue where url = 'https://hooks.invalid/webhook/abc123'
  and headers ? 'Authorization'), 0, 'no key header is sent: the address is the secret');

-- The automation passes on a reply and a delivery update in its simple shape.
update public.messages set status = 'sent', provider_ref = id::text where lead_id = '00000000-0000-0000-0000-00000000e001' and channel = 'whatsapp';
select is(public.receive_whatsapp_event((select id from hook), (select secret from hook), '{"from": "919830000001", "text": "Saturday 11 baje"}'),
  'applied', 'a simple reply is applied');
select is((select body from public.timeline_events where lead_id = '00000000-0000-0000-0000-00000000e001' and title = 'Replied on WhatsApp'),
  'Saturday 11 baje', 'and lands on the lead''s history');
select is(public.receive_whatsapp_event((select id from hook), (select secret from hook), jsonb_build_object('message_id',
  (select id from public.messages where lead_id = '00000000-0000-0000-0000-00000000e001' and channel = 'whatsapp'), 'status', 'Read')), 'applied',
  'a simple status update is applied');
select is((select status from public.messages where lead_id = '00000000-0000-0000-0000-00000000e001' and channel = 'whatsapp'), 'read',
  'and the message shows as read');

select * from finish();
rollback;
