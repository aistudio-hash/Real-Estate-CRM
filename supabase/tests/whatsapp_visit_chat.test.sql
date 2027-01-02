-- Booking a visit inside WhatsApp: greeting or "visit" gets the free times, a number books, a day name lists that day,
-- a new customer picks a project first, and everything else stays with the salesperson. The API address is .invalid and
-- the transaction is rolled back, so nothing is sent.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
create temp table hook (id uuid, secret text);
grant all on hook to anon, authenticated;
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
reset role;
insert into hook select * from public.connect_whatsapp('tok_0123456789', 'https://wa.invalid/v1', '123456');
set local role authenticated;
select public.set_sending_mode('test', array['+919830000001', '+919830000002', '+919830000003']);
reset role;
insert into public.projects (id, business_id, name) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', 'Zenith Heights');
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, owner_id) values
  ('00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Meera Joshi', '+919830000001', 'Walk-in', '00000000-0000-0000-0000-0000000000a5'),
  ('00000000-0000-0000-0000-00000000f003', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Anil Rao', '+919830000003', 'Walk-in', '00000000-0000-0000-0000-0000000000a5');

-- One message from a phone, as Meta shapes it, sent the way the platform does (signed out). The answer is the text we queued for it, or null.
create sequence pg_temp.msg;
create function pg_temp.says(p_phone text, p_text text, p_id text default null) returns text language plpgsql as $$
declare last bigint := coalesce((select max(id) from net.http_request_queue), 0);
begin
  perform public.receive_whatsapp_event((select id from hook), (select secret from hook), jsonb_build_object('entry', jsonb_build_array(jsonb_build_object('changes',
    jsonb_build_array(jsonb_build_object('value', jsonb_build_object('metadata', '{"display_phone_number": "919999999999"}'::jsonb,
      'contacts', '[{"profile": {"name": "Ravi Kumar"}}]'::jsonb,
      'messages', jsonb_build_array(jsonb_build_object('from', ltrim(p_phone, '+'), 'id', coalesce(p_id, 'm' || nextval('pg_temp.msg')), 'type', 'text',
        'text', jsonb_build_object('body', p_text))))))))));
  return (select convert_from(q.body, 'utf8')::jsonb #>> '{text,body}' from net.http_request_queue q
    where q.id > last and convert_from(q.body, 'utf8')::jsonb ->> 'type' = 'text' and convert_from(q.body, 'utf8')::jsonb ->> 'to' = ltrim(p_phone, '+') order by q.id desc limit 1);
end $$;
create function pg_temp.open_tasks(p_lead uuid) returns int language sql as $$
  select count(*)::int from public.lead_tasks where lead_id = p_lead and title like 'Customer replied on WhatsApp%' $$;

select is(pg_temp.says('+919830000001', 'I want to visit'), null, 'the chat is off until it is switched on');
select is(pg_temp.open_tasks('00000000-0000-0000-0000-00000000f001'), 1, 'and the reply leaves a task, as before');
update public.messaging_connections set wa_chat = true;

-- A known customer.
select ok(pg_temp.says('+919830000001', 'Hi') like E'Hi Meera! Would you like to visit Aaranya Residences? Free times:\n1. %Reply with a number.%send its name, like Saturday.',
  'a greeting to our message gets the free times');
select is(pg_temp.open_tasks('00000000-0000-0000-0000-00000000f001'), 1, 'and no task: the chat answered');
select is(pg_temp.says('+919830000001', '99'), 'Please reply with a number from 1 to 10.', 'a number that is not on the list is asked again');
select is(pg_temp.says('+919830000001', 'What is the price?'), null, 'a question is left to the salesperson');
select is(pg_temp.open_tasks('00000000-0000-0000-0000-00000000f001'), 1, 'with a task, the one that is open');
select ok((select r like 'Free visit times at Aaranya Residences:%' and r not like '%9. %' and r like '%1. ' || to_char((now() at time zone 'Asia/Kolkata')::date + 3, 'Dy FMDD Mon') || ', 10 AM%'
  from pg_temp.says('+919830000001', to_char((now() at time zone 'Asia/Kolkata')::date + 3, 'FMDay') || ' please') r), 'a day name lists that day only');
select ok(pg_temp.says('+919830000001', '2', 'dup') like '✅ Done! Your visit to *Aaranya Residences* is booked for %, 11 AM.%', 'a number books that time');
select is((select array[count(*)::text, min(booked_via), to_char(min(at) at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24')] from public.site_visits where lead_id = '00000000-0000-0000-0000-00000000f001'),
  array['1', 'WhatsApp', to_char((now() at time zone 'Asia/Kolkata')::date + 3, 'YYYY-MM-DD') || ' 11'], 'one visit, on the lead that wrote');
select is(pg_temp.says('+919830000001', '2', 'dup'), null, 'the same message delivered twice is answered once');
select is(pg_temp.says('+919830000001', '3'), null, 'a number after the booking books nothing more');
select ok(pg_temp.says('+919830000001', 'book a visit') like 'You already have a visit booked for %', 'a second visit is not booked');
select ok(pg_temp.says('+919830000001', 'Please cancel my visit') like 'Our team will cancel your visit on %, 11 AM and confirm it to you.%', 'a cancellation is answered, and goes to the salesperson');
select ok((select count(*) from public.timeline_events where lead_id = '00000000-0000-0000-0000-00000000f001' and title = 'WhatsApp sent: Visit chat') = 6
  and (select count(*) from public.messages where lead_id = '00000000-0000-0000-0000-00000000f001' and template = 'chat') = 6, 'every answer is on the lead''s history');

-- A new customer picks the project first.
select ok(pg_temp.says('+919830000002', 'hello') is null, 'a stranger''s greeting is left to the panel');
select is(pg_temp.says('+919830000002', 'Book site visit'), E'Which project would you like to visit?\n1. Aaranya Residences\n2. Zenith Heights\nReply with a number.', 'without a project the chat asks which one');
select ok(pg_temp.says('+919830000002', '2') like 'Free visit times at Zenith Heights:%', 'then shows its times');
select ok(pg_temp.says('+919830000002', '1.') like '✅ Done! Your visit to *Zenith Heights* is booked for %', 'and books');
select is((select array[l.customer_name, l.source, l.stage, p.name] from public.leads l join public.projects p on p.id = l.project_id where l.phone_e164 = '+919830000002'),
  array['Ravi Kumar', 'WhatsApp', 'site_visit', 'Zenith Heights'], 'a new lead with their WhatsApp name');

-- Limits.
select ok(pg_temp.says('+919830000003', 'can I visit zenith on ' || to_char((now() at time zone 'Asia/Kolkata')::date + 2, 'FMDay')) like 'Free visit times at Zenith Heights:%', 'a project and a day in one message');
update public.whatsapp_chats set replies = 30 where phone_e164 = '+919830000003';
select is(pg_temp.says('+919830000003', '1'), null, 'at most 30 answers a day to one number');
select is(pg_temp.says('+919830000009', 'book a visit'), null, 'test mode: only test numbers are answered');
update public.businesses set sending_mode = 'simulated';
select is(pg_temp.says('+919830000003', 'book a visit'), null, 'simulated mode answers nobody');

select * from finish();
rollback;
