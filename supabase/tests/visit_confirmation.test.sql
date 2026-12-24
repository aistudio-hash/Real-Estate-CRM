-- The visit confirmation with the photo and two buttons: exactly what is asked of the platform, when the plain one goes out instead, and the
-- "Change time" tap. The API address is .invalid and the transaction is rolled back, so nothing is sent.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

create temp table hook (id uuid, secret text);
grant all on hook to authenticated;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a3", "role": "authenticated", "aal": "aal2"}', true);
insert into hook select * from public.connect_whatsapp('tok_0123456789', 'https://wa.invalid/v1', '123456');
select public.set_sending_mode('test', array['+919830000001', '+919830000002', '+919830000003']);
reset role;
insert into public.projects (id, business_id, name, locality, city, photo_url, photo_note) values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', 'Zenith Heights', 'Panvel', 'Navi Mumbai', 'https://homes.example.com/z.jpg', 'Demo project, not for sale.'),
  ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000a1', 'Orchid Plain', '', '', 'https://homes.example.com/o.jpg', null);
update public.messaging_connections set site_url = 'https://homes.example.com', wa_chat = true, wa_bot = true,
  wa_templates = '{"fms_enquiry_received": {"name": "plain_1"}, "fms_site_visit_confirmed": {"name": "visit_plain", "language": "en"}, "fms_visit_booked_photo": {"name": "visit_photo", "language": "en_US", "testOnly": true}}'
  where business_id = '00000000-0000-0000-0000-0000000000a1';

create function pg_temp.at(n int) returns timestamptz language sql as $$ select ((now() at time zone 'Asia/Kolkata')::date + n + time '11:00') at time zone 'Asia/Kolkata' $$;
create function pg_temp.visit(n int, p_project uuid) returns void language sql as $$
  insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, entered_by_hand) values
    (('00000000-0000-0000-0000-00000000f0' || lpad(n::text, 2, '0'))::uuid, '00000000-0000-0000-0000-0000000000a1', p_project, 'Meera Joshi', '+9198300000' || lpad(n::text, 2, '0'), 'Walk-in', true);
  select private.book_visit(('00000000-0000-0000-0000-00000000f0' || lpad(n::text, 2, '0'))::uuid, p_project, pg_temp.at(n + 1), null, 'WhatsApp', 'x', 'x', true) $$;
create function pg_temp.template(n int) returns jsonb language sql as $$
  select convert_from(q.body, 'utf8')::jsonb -> 'template' from net.http_request_queue q
  where convert_from(q.body, 'utf8')::jsonb ->> 'type' = 'template' and convert_from(q.body, 'utf8')::jsonb ->> 'to' = '9198300000' || lpad(n::text, 2, '0') order by q.id desc limit 1 $$;

select pg_temp.visit(1, '00000000-0000-0000-0000-0000000000f1');
select is(pg_temp.template(1), jsonb_build_object('name', 'visit_photo', 'language', '{"code": "en_US"}'::jsonb, 'components', jsonb_build_array(
  '{"type": "header", "parameters": [{"type": "image", "image": {"link": "https://homes.example.com/z.jpg"}}]}'::jsonb,
  jsonb_build_object('type', 'body', 'parameters', jsonb_build_array('{"type": "text", "text": "Meera"}'::jsonb, '{"type": "text", "text": "Zenith Heights"}'::jsonb,
    '{"type": "text", "text": "Panvel, Navi Mumbai"}'::jsonb, jsonb_build_object('type', 'text', 'text', to_char(pg_temp.at(2) at time zone 'Asia/Kolkata', 'Dy, DD Mon YYYY')),
    '{"type": "text", "text": "11:00 AM"}'::jsonb)),
  jsonb_build_object('type', 'button', 'sub_type', 'url', 'index', '1', 'parameters', jsonb_build_array(jsonb_build_object('type', 'text', 'text',
    (select code from private.visit_links where lead_id = '00000000-0000-0000-0000-00000000f001')))))), 'a booked visit gets the photo, five words and the customer''s own page');
select ok((select body like 'Hi Meera, your site visit is booked%Zenith Heights%Panvel, Navi Mumbai%11:00 AM%Demo project, not for sale.' from public.timeline_events
  where lead_id = '00000000-0000-0000-0000-00000000f001' and title = 'WhatsApp sent: Site visit confirmed'), 'and the history has the words that were sent');
select is((select count(*)::int from public.messages where lead_id = '00000000-0000-0000-0000-00000000f001' and channel = 'whatsapp' and template = 'site_visit'), 1, 'one confirmation');

select pg_temp.visit(2, '00000000-0000-0000-0000-0000000000f2');
select is(pg_temp.template(2) #>> '{components,1,parameters,2,text}', 'Orchid Plain', 'a project without a place still sends a word, which WhatsApp asks for');
update public.businesses set live_for_typed_leads = true where id = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.visit(4, '00000000-0000-0000-0000-0000000000f1');
select is(array[pg_temp.template(4) ->> 'name', jsonb_array_length(pg_temp.template(4) -> 'components')::text], array['visit_plain', '1'], 'test only: a real customer gets the plain one');
update public.messaging_connections set wa_templates = wa_templates - 'fms_visit_booked_photo' where business_id = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.visit(3, '00000000-0000-0000-0000-0000000000f1');
select is(pg_temp.template(3) ->> 'name', 'visit_plain', 'not set up: the plain one');

-- Taps, with the panel's bot on.
create function pg_temp.taps(n int, p_text text, p_id text) returns text language plpgsql as $$
declare last bigint := (select coalesce(max(id), 0) from net.http_request_queue);
begin
  perform private.whatsapp_message(k, (select id from hook), (select secret from hook), '{}',
    jsonb_build_object('from', '9198300000' || lpad(n::text, 2, '0'), 'id', p_id, 'type', 'button', 'button', jsonb_build_object('text', p_text)))
  from public.messaging_connections k where k.business_id = '00000000-0000-0000-0000-0000000000a1';
  return (select convert_from(q.body, 'utf8')::jsonb #>> '{text,body}' from net.http_request_queue q where q.id > last order by q.id desc limit 1);
end $$;
select matches(pg_temp.taps(1, 'Change time', 'm1'), '^Your visit to Zenith Heights is on .*Pick a new time:\n1\. ', '"Change time" lists new times');
select is((select count(*)::int from public.lead_tasks where lead_id = '00000000-0000-0000-0000-00000000f001' and title like 'Customer%'), 0, 'and leaves nothing for the salesperson');
select is(pg_temp.taps(1, 'More details', 'm2'), null, 'other taps are still the bot''s');
update public.site_visits set status = 'cancelled' where lead_id = '00000000-0000-0000-0000-00000000f001';
select is(pg_temp.taps(1, 'Change time', 'm3'), null, 'without a coming visit it answers nothing');
select is((select count(*)::int from public.lead_tasks where lead_id = '00000000-0000-0000-0000-00000000f001' and title like 'Customer%'), 1, 'and a person gets the task');

select * from finish();
rollback;
