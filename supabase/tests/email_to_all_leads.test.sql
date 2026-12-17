-- E-mails to every lead: only the business admin switches it; when on, a lead's own e-mail address gets the e-mails in
-- Test mode, while WhatsApp still goes only to test numbers. Rolled back, and Resend is never reached.
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select throws_ok($$select public.set_email_to_all_leads(true)$$, '42501', null, 'an executive cannot turn it on');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select public.connect_whatsapp_webhook('https://hooks.invalid/webhook/abc123');
select public.connect_email('re_0123456789', 'Amuwa Corporation <sales@example.com>', 'sales@example.com');
select public.set_test_emails(array['me@example.com']);
select public.set_sending_mode('test', array['+919830000001']);
reset role;

insert into public.leads (id, business_id, project_id, customer_name, phone_e164, email, source, owner_id) values
  ('00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Client One',
   '+919830000002', 'client.one@example.com', 'Walk-in', '00000000-0000-0000-0000-0000000000a5');
select is((select status from public.messages where lead_id = '00000000-0000-0000-0000-00000000f001' and channel = 'email'), 'skipped',
  'while off, a lead''s own address outside the test list gets nothing');

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select lives_ok($$select public.set_email_to_all_leads(true)$$, 'the admin turns it on');
reset role;
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, email, source, owner_id) values
  ('00000000-0000-0000-0000-00000000f002', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Client Two',
   '+919830000003', 'client.two@example.com', 'Walk-in', '00000000-0000-0000-0000-0000000000a5');
select is((select convert_from(body, 'utf8')::jsonb -> 'to' ->> 0 from net.http_request_queue where url = 'https://api.resend.com/emails'),
  'client.two@example.com', 'when on, the welcome e-mail goes to the lead''s own address');
select is((select status from public.messages where lead_id = '00000000-0000-0000-0000-00000000f002' and channel = 'whatsapp'), 'skipped',
  'and WhatsApp still skips a number outside the test list');

select * from finish();
rollback;
