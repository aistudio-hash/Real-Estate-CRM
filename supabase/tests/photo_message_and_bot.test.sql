-- The first WhatsApp with a photo and buttons, and the panel's bot beside the CRM's chat: when the photo goes out and exactly what is asked of the
-- platform, one lead per customer however many projects they look at, and who answers what. The API address is .invalid and the transaction is
-- rolled back, so nothing is sent.
begin;
create extension if not exists pgtap with schema extensions;
select plan(54);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
create temp table hook (id uuid, secret text);
create temp table ans (k text, a jsonb);
grant all on hook, ans to anon, authenticated;
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
reset role;
insert into hook select * from public.connect_whatsapp('tok_0123456789', 'https://wa.invalid/v1', '123456');
set local role authenticated;
select public.set_sending_mode('test', array['+919830000001', '+919830000002', '+919830000003', '+919830000004', '+919830000005', '+919830000006', '+919830000007']);
reset role;
insert into public.projects (id, business_id, name, locality, city, website_url, photo_url, photo_note) values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', 'Zenith Heights Residency', 'Panvel', 'Navi Mumbai', 'https://homes.example.com/zenith', 'https://homes.example.com/z.jpg', 'Demo project, not for sale.'),
  ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000a1', 'Orchid Plain', '', '', null, null, null);
update public.messaging_connections set site_url = 'https://homes.example.com',
  wa_templates = '{"fms_enquiry_received": {"name": "plain_1", "language": "en"}, "fms_enquiry_photo": {"name": "photo_1", "language": "en_US", "testOnly": true}}'
  where business_id = '00000000-0000-0000-0000-0000000000a1';

-- ── The photo message ──
create function pg_temp.lead(n int, p_project uuid, p_more jsonb default '{}') returns uuid language sql as $$
  insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, owner_id, requirements, entered_by_hand)
  values (('00000000-0000-0000-0000-00000000f0' || lpad(n::text, 2, '0'))::uuid, '00000000-0000-0000-0000-0000000000a1', p_project, 'Meera Joshi',
    '+9198300000' || lpad(n::text, 2, '0'), 'Walk-in', '00000000-0000-0000-0000-0000000000a5', p_more, true) returning id $$;
create function pg_temp.template(n int) returns jsonb language sql as $$
  select convert_from(q.body, 'utf8')::jsonb -> 'template' from net.http_request_queue q
  where convert_from(q.body, 'utf8')::jsonb ->> 'type' = 'template' and convert_from(q.body, 'utf8')::jsonb ->> 'to' = '9198300000' || lpad(n::text, 2, '0') order by q.id desc limit 1 $$;
select pg_temp.lead(1, '00000000-0000-0000-0000-0000000000f1');
select is(pg_temp.template(1), jsonb_build_object('name', 'photo_1', 'language', '{"code": "en_US"}'::jsonb, 'components', jsonb_build_array(
  '{"type": "header", "parameters": [{"type": "image", "image": {"link": "https://homes.example.com/z.jpg"}}]}'::jsonb,
  jsonb_build_object('type', 'body', 'parameters', jsonb_build_array('{"type": "text", "text": "Meera"}'::jsonb, '{"type": "text", "text": "Zenith Heights Residency"}'::jsonb,
    jsonb_build_object('type', 'text', 'text', (select name from public.businesses where id = '00000000-0000-0000-0000-0000000000a1')))),
  jsonb_build_object('type', 'button', 'sub_type', 'url', 'index', '1', 'parameters', jsonb_build_array(jsonb_build_object('type', 'text', 'text',
    (select code from private.visit_links where lead_id = '00000000-0000-0000-0000-00000000f001')))))), 'a new lead gets the photo, three words and their own booking link');
select is((select array[count(*)::text, min(template), min(status)] from public.messages where lead_id = '00000000-0000-0000-0000-00000000f001' and channel = 'whatsapp'),
  array['1', 'welcome', 'sending'], 'one message, recorded as the welcome');
select ok((select body like '%Pick a time to visit, or ask for more details, with the buttons below.%Demo project, not for sale.' from public.timeline_events where lead_id = '00000000-0000-0000-0000-00000000f001' and title = 'WhatsApp sent: Welcome'),
  'and the history has the words that were sent');
select private.send_message('00000000-0000-0000-0000-00000000f001', 'whatsapp', 'welcome');
select is((select count(*)::int from net.http_request_queue where convert_from(body, 'utf8')::jsonb ->> 'to' = '919830000001'), 1, 'it goes out once');

select pg_temp.lead(2, '00000000-0000-0000-0000-0000000000f2');
select is(array[pg_temp.template(2) ->> 'name', jsonb_array_length(pg_temp.template(2) -> 'components')::text], array['plain_1', '1'], 'a project without a photo: the plain message');
select pg_temp.lead(3, '00000000-0000-0000-0000-0000000000f1', '{"projectGuess": "00000000-0000-0000-0000-0000000000f1"}');
select is(pg_temp.template(3) ->> 'name', 'plain_1', 'a guessed project: the plain message, which does not name it');
update public.messaging_connections set site_url = null where business_id = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.lead(4, '00000000-0000-0000-0000-0000000000f1');
select is(pg_temp.template(4) ->> 'name', 'plain_1', 'no site address: the plain message');
update public.messaging_connections set site_url = 'https://homes.example.com', wa_templates = wa_templates - 'fms_enquiry_photo' where business_id = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.lead(5, '00000000-0000-0000-0000-0000000000f1');
select is(pg_temp.template(5) ->> 'name', 'plain_1', 'the template is not set up: the plain message');
update public.messaging_connections set wa_mode = 'webhook', wa_templates = wa_templates || '{"fms_enquiry_photo": {"name": "photo_1", "language": "en_US", "testOnly": true}}' where business_id = '00000000-0000-0000-0000-0000000000a1';
select vault.update_secret((select wa_secret_id from public.messaging_connections where business_id = '00000000-0000-0000-0000-0000000000a1'), 'https://automation.invalid/hook');
select pg_temp.lead(6, '00000000-0000-0000-0000-0000000000f1');
select is((select convert_from(body, 'utf8')::jsonb ->> 'template' from net.http_request_queue where convert_from(body, 'utf8')::jsonb ->> 'to' = '919830000006'), 'fms_enquiry_received',
  'through the company''s automation: the plain message');
select vault.update_secret((select wa_secret_id from public.messaging_connections where business_id = '00000000-0000-0000-0000-0000000000a1'), 'tok_0123456789');
update public.messaging_connections set wa_mode = 'api' where business_id = '00000000-0000-0000-0000-0000000000a1';
update public.businesses set live_for_typed_leads = true where id = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.lead(11, '00000000-0000-0000-0000-0000000000f1');
select is(pg_temp.template(11) ->> 'name', 'plain_1', 'test only: a real customer gets the plain message');
update public.messaging_connections set wa_templates = wa_templates #- '{fms_enquiry_photo,testOnly}' where business_id = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.lead(12, '00000000-0000-0000-0000-0000000000f1');
select is(pg_temp.template(12) ->> 'name', 'photo_1', 'and the photo once that is taken off');
update public.businesses set live_for_typed_leads = false where id = '00000000-0000-0000-0000-0000000000a1';

-- ── The bot tells us which project they like ──
create function pg_temp.likes(p_phone text, p_project text, p_result text default 'interested') returns jsonb language sql as $$
  select public.whatsapp_result((select id from hook), (select secret from hook), jsonb_build_object('phone', p_phone, 'project', p_project, 'result', p_result)) $$;
create function pg_temp.leads_of(p_phone text) returns text language sql as $$
  select string_agg(p.name || '/' || coalesce(right(l.owner_id::text, 2), '-'), ', ' order by p.name) from public.leads l join public.projects p on p.id = l.project_id where l.phone_e164 = p_phone $$;
set local role anon;
insert into ans select 'zenith', pg_temp.likes('9830000002', 'Zenith Heights');
reset role;
select is((select a from ans where k = 'zenith'), jsonb_build_object('result', 'applied', 'text', E'🏡 *Zenith Heights Residency*\n📍 Panvel\n\n📸 Homes, photos and details:\nhttps://homes.example.com/zenith\n\n📅 Pick a time to visit:\nhttps://homes.example.com/visit/'
  || (select code from private.visit_links where lead_id = '00000000-0000-0000-0000-00000000f002' and project_id = '00000000-0000-0000-0000-0000000000f1') || E'\n\n_Demo project, not for sale._'),
  'a short project name gets a finished message with the project''s page and the customer''s own link');
select is(pg_temp.leads_of('+919830000002'), 'Orchid Plain/a5', 'another project keeps the customer''s one lead and salesperson');
select is((select count(*)::int from public.timeline_events where lead_id = '00000000-0000-0000-0000-00000000f002' and title = 'WhatsApp chat: interested in Zenith Heights Residency'), 1, 'its history names the project');
select is((select pg_temp.likes('9830000002', 'Orchid Plain') ->> 'text') ~ E'^🏡 \\*Orchid Plain\\*\n\n📅 Pick a time to visit:\nhttps://homes\\.example\\.com/visit/[0-9a-f]{32}$', true, 'what a project does not have is left out');
select is((select array_agg(title) from public.lead_tasks where lead_id = '00000000-0000-0000-0000-00000000f002' and not done), array['WhatsApp: interested. Propose a site visit'], 'two choices are one task');
select is((select public.book_visit_link(code, (select slot_at from private.visit_slots(project_id) where free order by slot_at offset 12 limit 1)) ->> 'result' from private.visit_links
  where lead_id = '00000000-0000-0000-0000-00000000f002' and project_id = '00000000-0000-0000-0000-0000000000f1'), 'booked', 'the link books');
select is(pg_temp.leads_of('+919830000002'), 'Orchid Plain/a5, Zenith Heights Residency/a5', 'and only then is there a second lead, with the same salesperson');

select is(pg_temp.likes('9830000003', 'Orchid Plain') ->> 'result', 'applied', 'a customer whose project was only guessed chooses one');
select is(pg_temp.leads_of('+919830000003'), 'Orchid Plain/a5', 'and their lead moves to it');
select is(pg_temp.likes('9830000004', 'Orchid Plain', 'wrong_number') ->> 'result', 'applied', 'a wrong number for another project');
select is((select qualification from public.leads where id = '00000000-0000-0000-0000-00000000f004'), 'new', 'does not close the lead they have');
update public.leads set qualification = 'not_qualified' where id = '00000000-0000-0000-0000-00000000f005';
select is(pg_temp.likes('9830000005', 'Zenith Heights') ->> 'text' ~ 'Pick a time', false, 'a lead marked Not a fit gets no booking link');
select is(pg_temp.likes('9830000005', 'Orchid Plain') ->> 'text' ~ 'Pick a time', true, 'but may like another project');
select is(pg_temp.leads_of('+919830000005') ~ 'Orchid Plain.*Zenith', true, 'which is a lead of its own');
select is(pg_temp.likes('9830000077', 'Zenith Heights') ->> 'text' ~ 'Pick a time', true, 'an unknown number gets a lead and the link');
select is((select count(*)::int from public.leads where phone_e164 = '+919830000077'), 1, 'one lead');
select is(pg_temp.likes('9830000001', 'Sea View') ->> 'result', 'unknown_project', 'a project we do not have is asked again');
select is(pg_temp.likes('9830000001', 'Zenith Heights Residency', 'call_back') ->> 'text', 'Thanks, we''ve noted that.', 'other results answer as before');
update public.messaging_connections set site_url = null where business_id = '00000000-0000-0000-0000-0000000000a1';
select is(pg_temp.likes('9830000001', 'Zenith Heights') ->> 'text', E'🏡 *Zenith Heights Residency*\n📍 Panvel\n\n📸 Homes, photos and details:\nhttps://homes.example.com/zenith\n\n_Demo project, not for sale._',
  'without a site address the message has the project''s page only');
update public.messaging_connections set site_url = 'https://homes.example.com', wa_chat = true where business_id = '00000000-0000-0000-0000-0000000000a1';

-- ── Who answers what ──
-- One message as Meta shapes it, typed or tapped. The answer is the text we queued for it, or null.
create sequence pg_temp.msg;
create function pg_temp.says(n int, p_text text, p_kind text default 'text') returns text language plpgsql as $$
declare last bigint := coalesce((select max(id) from net.http_request_queue), 0); phone text := '9198300000' || lpad(n::text, 2, '0');
begin
  perform public.receive_whatsapp_event((select id from hook), (select secret from hook), jsonb_build_object('entry', jsonb_build_array(jsonb_build_object('changes',
    jsonb_build_array(jsonb_build_object('value', jsonb_build_object('metadata', '{"display_phone_number": "919999999999"}'::jsonb,
      'messages', jsonb_build_array(jsonb_build_object('from', phone, 'id', 'm' || nextval('pg_temp.msg'), 'type', case when p_kind = 'list' then 'interactive' else p_kind end)
        || case p_kind when 'text' then jsonb_build_object('text', jsonb_build_object('body', p_text)) when 'button' then jsonb_build_object('button', jsonb_build_object('text', p_text, 'payload', p_text))
          when 'list' then jsonb_build_object('interactive', jsonb_build_object('type', 'list_reply', 'list_reply', jsonb_build_object('id', '1', 'title', p_text)))
          else jsonb_build_object('interactive', jsonb_build_object('type', 'button_reply', 'button_reply', jsonb_build_object('id', '1', 'title', p_text))) end))))))));
  return (select convert_from(q.body, 'utf8')::jsonb #>> '{text,body}' from net.http_request_queue q
    where q.id > last and convert_from(q.body, 'utf8')::jsonb ->> 'type' = 'text' and convert_from(q.body, 'utf8')::jsonb ->> 'to' = phone order by q.id desc limit 1);
end $$;
create function pg_temp.tasks(n int) returns text[] language sql as $$
  select coalesce(array_agg(t.title order by t.title), '{}') from public.lead_tasks t join public.leads l on l.id = t.lead_id
  where l.phone_e164 = '+9198300000' || lpad(n::text, 2, '0') and not t.done $$;

-- The switch is off: as before.
select pg_temp.lead(7, '00000000-0000-0000-0000-0000000000f1');
select ok(pg_temp.says(7, 'Hi') like 'Hi Meera! Would you like to visit Zenith Heights Residency? Free times:%', 'without the bot, a greeting gets the free times');
select ok(pg_temp.says(7, 'I want to visit') like 'Free visit times at Zenith Heights Residency:%', 'and "visit" too');
select is(pg_temp.says(7, 'More details', 'button'), null, 'a tap we have no answer to');
select is(pg_temp.tasks(7), array['Customer replied on WhatsApp: More details'], 'leaves a task');
update public.lead_tasks set done = true where lead_id = '00000000-0000-0000-0000-00000000f007';
delete from public.whatsapp_chats;
update public.messaging_connections set wa_bot = true where business_id = '00000000-0000-0000-0000-0000000000a1';

select is(pg_temp.says(7, 'More details', 'button'), null, 'with the bot, a tap is the bot''s');
select is(pg_temp.says(7, 'Orchid Plain', 'list'), null, 'and so is a project from its list');
select is(pg_temp.tasks(7), '{}'::text[], 'neither leaves a task');
select is((select count(*)::int from public.timeline_events where lead_id = '00000000-0000-0000-0000-00000000f007' and title = 'Replied on WhatsApp' and body in ('More details', 'Orchid Plain')), 3, 'both are in the history');
select is(pg_temp.says(7, 'Talk to our team', 'interactive'), null, 'asking for a person');
select is(pg_temp.says(7, 'More details', 'button'), null, 'and tapping on');
select is(pg_temp.tasks(7), array['WhatsApp: wants to talk to our team'], 'keeps that task');
select is(pg_temp.says(7, 'Hi'), null, 'a greeting is the bot''s');
select is(pg_temp.says(7, 'I want to visit'), E'📅 Pick a time to visit *Zenith Heights Residency*:\nhttps://homes.example.com/visit/'
  || (select code from private.visit_links where lead_id = '00000000-0000-0000-0000-00000000f007' and project_id = '00000000-0000-0000-0000-0000000000f1'), '"visit" gets the booking link');
select ok(pg_temp.says(7, 'can I visit orchid on ' || to_char((now() at time zone 'Asia/Kolkata')::date + 2, 'FMDay')) like E'📅 Pick a time to visit *Orchid Plain*:\nhttps://homes.example.com/visit/%', 'another project too');
select is(pg_temp.leads_of('+919830000007'), 'Zenith Heights Residency/a5', 'still one lead');
select is(pg_temp.tasks(7), array['Customer replied on WhatsApp: Hi', 'WhatsApp: wants to talk to our team'], 'an answered message leaves no task');
select ok((select public.book_visit_link(code, (select slot_at from private.visit_slots(project_id) where free order by slot_at desc limit 1)) ->> 'result' = 'booked' from private.visit_links
  where lead_id = '00000000-0000-0000-0000-00000000f007' and project_id = '00000000-0000-0000-0000-0000000000f1'), 'the page books');
select matches(pg_temp.says(7, 'book a visit'), E'^📅 Your visit to \\*Zenith Heights Residency\\* is on [^\n]+\\.\n\nPick a new time here:\nhttps://homes\\.example\\.com/visit/[0-9a-f]{32}$', 'one visit at a time: the page moves it');
select matches(pg_temp.says(7, 'RESCHEDULE'), 'Pick a new time here:\nhttps://homes\.example\.com/visit/', 'and so is asking for another time');
select is(pg_temp.says(7, '2'), null, 'no numbered list is waiting');
select ok(pg_temp.says(7, 'STOP') like 'You will not get automatic messages%', 'STOP is answered');
select is((select communication from public.leads where id = '00000000-0000-0000-0000-00000000f007'), 'opted_out', 'and kept');
select ok(pg_temp.says(7, 'START', 'interactive') like 'You will get messages from us again.%', 'a tapped START counts as well');
select ok(pg_temp.says(6, 'book a visit') like '📅 Pick a time to visit *Zenith%', 'a customer on another number');

select * from finish();
rollback;
