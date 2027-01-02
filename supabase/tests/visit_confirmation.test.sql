-- The visit confirmation with the photo and two buttons: exactly what is asked of the platform, when the plain one goes out instead, and
-- moving the visit on the page. The API address is .invalid and the transaction is rolled back, so nothing is sent.
begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

create temp table hook (id uuid, secret text);
grant all on hook to authenticated;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a3", "role": "authenticated", "aal": "aal2"}', true);
reset role;
insert into hook select * from public.connect_whatsapp('tok_0123456789', 'https://wa.invalid/v1', '123456');
set local role authenticated;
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

create function pg_temp.button(i text) returns jsonb language sql as $$
  select jsonb_build_object('type', 'button', 'sub_type', 'url', 'index', i, 'parameters', jsonb_build_array(jsonb_build_object('type', 'text', 'text',
    (select code from private.visit_links where lead_id = '00000000-0000-0000-0000-00000000f001')))) $$;
select pg_temp.visit(1, '00000000-0000-0000-0000-0000000000f1');
select is(pg_temp.template(1), jsonb_build_object('name', 'visit_photo', 'language', '{"code": "en_US"}'::jsonb, 'components', jsonb_build_array(
  '{"type": "header", "parameters": [{"type": "image", "image": {"link": "https://homes.example.com/z.jpg"}}]}'::jsonb,
  jsonb_build_object('type', 'body', 'parameters', jsonb_build_array('{"type": "text", "text": "Meera"}'::jsonb, '{"type": "text", "text": "Zenith Heights"}'::jsonb,
    '{"type": "text", "text": "Panvel, Navi Mumbai"}'::jsonb, jsonb_build_object('type', 'text', 'text', to_char(pg_temp.at(2) at time zone 'Asia/Kolkata', 'Dy, DD Mon YYYY')),
    '{"type": "text", "text": "11:00 AM"}'::jsonb)),
  pg_temp.button('0'), pg_temp.button('1'))), 'a booked visit gets the photo, five words and their own link in both buttons');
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

-- Moving it on the page.
create temp table ans (k text, a jsonb);
create temp table link as select code from private.visit_links where lead_id = '00000000-0000-0000-0000-00000000f001';
grant all on ans, link to anon;
set local role anon;
insert into ans select 'open', public.open_visit_link((select code from link));
select ok((select (a #>> '{visit,canMove}')::boolean and not a -> 'slots' @> jsonb_build_array(jsonb_build_object('id', pg_temp.at(2))) from ans where k = 'open'),
  'the page can move the visit, to any time but its own');
select is(public.move_visit_link('nope', pg_temp.at(3)) ->> 'result', 'refused', 'an unknown code moves nothing');
select throws_ok($$select private.move_visit(null, null, now(), 'x')$$, '42501', null, 'visitors cannot move visits another way');
insert into ans select 'bad', public.move_visit_link((select code from link), pg_temp.at(3) + interval '17 minutes');
select ok((select a ->> 'result' = 'outside_hours' and jsonb_array_length(a -> 'slots') > 30 from ans where k = 'bad'), 'a time we do not offer gives the free ones');
insert into ans select 'moved', public.move_visit_link((select code from link), pg_temp.at(3));
select is((select array[a ->> 'result', a #>> '{slot,label}', a ->> 'messaged'] from ans where k = 'moved'), array['booked', private_label.l, 'true'], 'the visit moves, and the new confirmation goes out')
  from (select to_char(pg_temp.at(3) at time zone 'Asia/Kolkata', 'Dy FMDD Mon, FMHH12 AM') as l) private_label;
select is(public.move_visit_link((select code from link), pg_temp.at(3)) ->> 'result', 'booked', 'a double tap answers the same');
reset role;
select is((select string_agg(status || ' ' || (at = pg_temp.at(3)), ', ' order by status) from public.site_visits where lead_id = '00000000-0000-0000-0000-00000000f001'),
  'cancelled false, scheduled true', 'one visit stands, at the new time');
select is((select count(*)::int from public.timeline_events where lead_id = '00000000-0000-0000-0000-00000000f001' and actor_name = 'Visit page' and (title || coalesce(body, '')) like '%moved on the visit page from%'), 1,
  'and the history says where it was moved');
select is((select count(*)::int from public.messages where lead_id = '00000000-0000-0000-0000-00000000f001' and channel = 'whatsapp' and template = 'visit_cancelled'), 0, 'with no cancellation sent');
update public.site_visits set status = 'cancelled' where lead_id = '00000000-0000-0000-0000-00000000f001';
set local role anon;
select is(public.move_visit_link((select code from link), pg_temp.at(4)) ->> 'result', 'refused', 'without a coming visit there is nothing to move');
reset role;

-- The reminders and the cancellation, with buttons.
update public.messaging_connections set wa_templates = wa_templates || '{"fms_visit_tomorrow": {"name": "t_plain"}, "fms_visit_tomorrow_buttons": {"name": "t_buttons"}, "fms_visit_soon_buttons": {"name": "s_buttons"},
  "fms_visit_cancelled_buttons": {"name": "c_buttons", "testOnly": true}}' where business_id = '00000000-0000-0000-0000-0000000000a1';
create function pg_temp.buttons(n int) returns text language sql as $$
  select concat_ws(' ', pg_temp.template(n) ->> 'name', (select string_agg(coalesce(c ->> 'index', jsonb_array_length(c -> 'parameters')::text), ',' order by i)
    from jsonb_array_elements(pg_temp.template(n) -> 'components') with ordinality e(c, i))) $$;
create function pg_temp.remind(n int, t text) returns void language sql as $$
  select private.visit_message(v, 'whatsapp', t) from public.site_visits v where v.lead_id = ('00000000-0000-0000-0000-00000000f0' || lpad(n::text, 2, '0'))::uuid and v.status = 'scheduled' $$;
select pg_temp.remind(3, 'visit_tomorrow');
select is(pg_temp.buttons(3), 't_buttons 4,0,1', 'the day before: four words, "Change time" and "Add to calendar"');
select ok((select body like 'Hi Meera, your site visit is coming up%Zenith Heights%11:00 AM' from public.timeline_events where lead_id = '00000000-0000-0000-0000-00000000f003' and title like 'WhatsApp sent: Site visit reminder%'), 'with its words in the history');
select pg_temp.remind(3, 'visit_soon');
select is(pg_temp.buttons(3), 's_buttons 3,1', 'on the day: three words, "Running late" and the "Change time" link');
update public.site_visits set status = 'cancelled' where lead_id = '00000000-0000-0000-0000-00000000f003';
select is(pg_temp.buttons(3), 'c_buttons 4,0', 'cancelled: four words and "Pick another time"');
select pg_temp.remind(2, 'visit_tomorrow');
select is(pg_temp.buttons(2), 't_buttons 4,0,1', 'these need no photo');
update public.messaging_connections set wa_templates = wa_templates - 'fms_visit_tomorrow_buttons' where business_id = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.remind(4, 'visit_tomorrow');
select is(pg_temp.buttons(4), 't_plain 4', 'not set up: the plain reminder');

-- "Running late", with the panel's bot on.
create function pg_temp.taps(n int, p_text text, p_id text, p_kind text default 'button') returns text language plpgsql as $$
declare last bigint := (select coalesce(max(id), 0) from net.http_request_queue);
begin
  perform private.whatsapp_message(k, (select id from hook), (select secret from hook), '{}', jsonb_build_object('from', '9198300000' || lpad(n::text, 2, '0'), 'id', p_id, 'type', p_kind,
    p_kind, case p_kind when 'text' then jsonb_build_object('body', p_text) else jsonb_build_object('text', p_text) end))
  from public.messaging_connections k where k.business_id = '00000000-0000-0000-0000-0000000000a1';
  return (select convert_from(q.body, 'utf8')::jsonb #>> '{text,body}' from net.http_request_queue q where q.id > last order by q.id desc limit 1);
end $$;
select is(pg_temp.taps(2, 'Running late', 'm1'), null, 'days before the visit it gets no answer');
update public.site_visits set at = now() - interval '10 minutes' where lead_id = '00000000-0000-0000-0000-00000000f002';
select is(pg_temp.taps(2, 'Running late', 'm2'), 'Thank you for telling us 👍 We are letting our team know.', 'around the visit, also just after its time, the customer is thanked');
select is((select count(*)::int from public.lead_tasks where lead_id = '00000000-0000-0000-0000-00000000f002' and not done and title = 'Customer replied on WhatsApp: Running late'), 1, 'and the salesperson has one task');
select is(pg_temp.taps(2, 'Sorry, running a bit late', 'm3', 'text'), 'Thank you for telling us 👍 We are letting our team know.', 'typing it works too');
select is(pg_temp.taps(2, 'More details', 'm4'), null, 'other taps are still the bot''s');

select * from finish();
rollback;
