-- The panel chatbot's three calls (free times, book, chat result) and booking from a landing page: checked by the
-- WhatsApp hook secret, quiet new leads, the 2-per-hour limit, and chat results on the lead. Rolled back; nothing is sent.
begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
create temp table hook (id uuid, secret text);
create temp table ans (k text, a jsonb);
grant all on hook, ans to anon, authenticated;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
insert into hook select * from public.connect_whatsapp('tok_0123456789', 'https://wa.invalid/v1/', '123456');
reset role;
insert into public.unit_types (business_id, project_id, configuration, carpet_sqft, price, total, available) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', '2 BHK', 650, 8500000, 40, 12),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', '3 BHK', 980, 12500000, 20, 5);

set local role anon;
-- The secret.
select is(array[public.whatsapp_slots((select id from hook), 'wrong', '{}') ->> 'result',
                public.whatsapp_book((select id from hook), 'wrong', '{}') ->> 'result',
                public.whatsapp_result((select id from hook), 'wrong', '{}') ->> 'result'],
  array['refused', 'refused', 'refused'], 'a wrong secret is refused by all three calls');

-- Free times.
insert into ans select 'slots', public.whatsapp_slots((select id from hook), (select secret from hook), '{"phone": "9850000001", "project": "aaranya residences"}');
select is((select array[a ->> 'result', a ->> 'project'] from ans where k = 'slots'), array['slots', 'Aaranya Residences'], 'free times for a project named in any case');
select is((select jsonb_array_length(a -> 'slots') from ans where k = 'slots'), 10, 'the next 10 free times');
select ok((select a ->> 'text' like 'Free visit times at Aaranya Residences:' || E'\n1. %Reply with a number.' from ans where k = 'slots'), 'with a ready-to-send list');
reset role;
select is((select count(*)::int from public.leads where phone_e164 = '+919850000001'), 0, 'asking for times makes no lead');
set local role anon;
select is(public.whatsapp_slots((select id from hook), (select secret from hook), '{"project": "Nowhere"}') -> 'projects',
  '["Aaranya Residences"]'::jsonb, 'an unknown project answers with the project names');

-- Booking.
insert into ans select 'book1', public.whatsapp_book((select id from hook), (select secret from hook),
  jsonb_build_object('phone', '9850000001', 'project', 'Aaranya Residences', 'slot', (select a -> 'slots' -> 0 ->> 'id' from ans where k = 'slots')));
select is((select a ->> 'result' from ans where k = 'book1'), 'booked', 'an unknown phone books a free time');
select ok((select a ->> 'text' like 'Your visit to Aaranya Residences is booked for %. See you there!' || E'\nAdd it to your calendar: https://calendar.google.com/calendar/render?action=TEMPLATE&dates=%'
  || '&text=Site%20visit%3A%20Aaranya%20Residences&location=Aaranya%20Residences%2C%20Kharghar%2C%20Navi%20Mumbai' from ans where k = 'book1'),
  'and is told so, with a link that adds it to their calendar');
select is(public.whatsapp_book((select id from hook), (select secret from hook),
  jsonb_build_object('phone', '+91 98500 00001', 'project', 'Aaranya Residences', 'slot', (select a -> 'slots' -> 0 ->> 'id' from ans where k = 'slots'))) ->> 'result',
  'booked', 'the same booking again (a retry) still answers booked');
reset role;
select is((select array[l.source, l.customer_name, v.booked_via, (select count(*) from public.site_visits s where s.lead_id = l.id)::text]
  from public.leads l join public.site_visits v on v.lead_id = l.id where l.phone_e164 = '+919850000001'),
  array['WhatsApp', 'WhatsApp customer', 'WhatsApp', '1'], 'a WhatsApp lead with one visit booked via WhatsApp');
select is((select count(*)::int from public.messages m join public.leads l on l.id = m.lead_id where l.phone_e164 = '+919850000001' and m.template = 'welcome')
        + (select count(*)::int from public.ai_calls a join public.leads l on l.id = a.lead_id where l.phone_e164 = '+919850000001'), 0,
  'no welcome message and no AI call');
select is((select count(*)::int from public.lead_sources where business_id = '00000000-0000-0000-0000-0000000000a1' and name = 'WhatsApp'), 1,
  'the business gets one WhatsApp source');
set local role anon;
select public.whatsapp_book((select id from hook), (select secret from hook), jsonb_build_object('phone', '9850000002', 'name', 'Ravi Kumar',
  'project', 'Aaranya Residences', 'slot', (select a -> 'slots' -> 0 ->> 'id' from ans where k = 'slots')));
insert into ans select 'full', public.whatsapp_book((select id from hook), (select secret from hook), jsonb_build_object('phone', '9850000003',
  'project', 'Aaranya Residences', 'slot', (select a -> 'slots' -> 0 ->> 'id' from ans where k = 'slots')));
select is((select a ->> 'result' from ans where k = 'full'), 'slot_full', 'a 3rd buyer in the same hour is refused');
select ok((select a ->> 'text' like 'Sorry, % was just taken. Free times:%' and jsonb_array_length(a -> 'slots') = 10 from ans where k = 'full'),
  'and offered the next free times');
select is(public.whatsapp_book((select id from hook), (select secret from hook), '{"phone": "9850000004", "project": "Aaranya Residences", "slot": "soon"}') ->> 'result',
  'invalid', 'a slot that is not a time is invalid');
reset role;
select is((select array_agg(result || coalesce(':' || error, '') order by result || coalesce(':' || error, '')) from public.whatsapp_events
  where business_id = '00000000-0000-0000-0000-0000000000a1' and result <> 'refused'),
  array['booked', 'booked', 'booked', 'invalid:slot', 'invalid:unknown_project', 'not_booked:slot_full', 'slots'], 'every call leaves one event');

-- Chat results.
set local role anon;
select is(public.whatsapp_result((select id from hook), (select secret from hook), '{"phone": "9850000001", "result": "call_back", "note": "After 6 PM"}') ->> 'result',
  'applied', 'a chat result for a known phone is applied');
reset role;
select is((select array[communication, (select title || ' / ' || (due - (now() at time zone 'Asia/Kolkata')::date) from public.lead_tasks t where t.lead_id = l.id and t.title like 'WhatsApp:%')]
  from public.leads l where phone_e164 = '+919850000001'),
  array['callback_requested', 'WhatsApp: asked to be called back / 1'], 'a call back sets the status and a task for tomorrow');
select is((select body from public.timeline_events t join public.leads l on l.id = t.lead_id where l.phone_e164 = '+919850000001' and t.title = 'WhatsApp chat: asked for a call back'),
  'After 6 PM', 'and is on the lead''s history with the note');
set local role anon;
select public.whatsapp_result((select id from hook), (select secret from hook), '{"phone": "9850000002", "project": "Aaranya Residences", "result": "wrong_number"}');
select public.whatsapp_result((select id from hook), (select secret from hook), '{"phone": "9850000005", "project": "Aaranya Residences", "result": "budget_mismatch"}');
reset role;
select is((select array[qualification, requirements ->> 'closeReason'] from public.leads where phone_e164 = '+919850000002'),
  array['not_qualified', 'Wrong number'], 'a wrong number marks the lead Not a fit');
select is((select array[l.stage, l.requirements ->> 'closeReason', t.title] from public.leads l join public.lead_tasks t on t.lead_id = l.id where l.phone_e164 = '+919850000005'),
  array['awareness', 'Budget does not match', 'WhatsApp: budget doesn''t match. Keep for another project?'], 'a budget mismatch from a new phone makes a lead with the reason and a task');
set local role anon;
select is(array[public.whatsapp_result((select id from hook), (select secret from hook), '{"phone": "9850000009", "result": "interested"}') ->> 'result',
                public.whatsapp_result((select id from hook), (select secret from hook), '{"phone": "9850000001", "result": "maybe"}') ->> 'result'],
  array['invalid', 'invalid'], 'an unknown phone without a project, or an unknown result, is invalid');

-- Landing pages.
select is(public.landing_slots('00000000-0000-0000-0000-0000000000a2') ->> 'result', 'refused', 'a project without a 3D website source can''t book');
reset role;
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select * from public.create_lead_source('3D website', '00000000-0000-0000-0000-0000000000a2');
reset role;
set local role anon;
insert into ans select 'landing', public.landing_slots('00000000-0000-0000-0000-0000000000a2');
select is((select a -> 'facts' -> 'unitTypes' -> 0 ->> 'configuration' || ' ' || (a -> 'facts' -> 'configurations')::text from ans where k = 'landing'),
  '2 BHK ["2 BHK", "3 BHK"]', 'the landing page gets the project''s homes and prices for the chat');
insert into ans select 'lbook', public.book_landing_visit('00000000-0000-0000-0000-0000000000a2',
  jsonb_build_object('name', 'Asha Rao', 'phone', '9850000011', 'slot', (select a -> 'slots' -> 1 ->> 'id' from ans where k = 'landing')));
select is((select a ->> 'result' from ans where k = 'lbook'), 'booked', 'a landing page buyer books a free time');
reset role;
select is((select array[l.source, v.booked_via, (select count(*) from public.ai_calls a where a.lead_id = l.id)::text]
  from public.leads l join public.site_visits v on v.lead_id = l.id where l.phone_e164 = '+919850000011'),
  array['3D website', '3D website', '0'], 'as a 3D website lead and visit, with no AI call');
set local role anon;
select public.book_landing_visit('00000000-0000-0000-0000-0000000000a2', jsonb_build_object('name', 'Dev Shah', 'phone', '9850000012',
  'slot', (select a -> 'slots' -> 1 ->> 'id' from ans where k = 'landing')));
insert into ans select 'lfull', public.book_landing_visit('00000000-0000-0000-0000-0000000000a2', jsonb_build_object('name', 'Ira Sen', 'phone', '9850000013',
  'slot', (select a -> 'slots' -> 1 ->> 'id' from ans where k = 'landing')));
reset role;
select is((select array[(select a ->> 'result' from ans where k = 'lfull'), t.title] from public.lead_tasks t join public.leads l on l.id = t.lead_id
  where l.phone_e164 = '+919850000013'), array['slot_full', 'Landing page: wanted a visit, none booked yet. Call back'],
  'a new buyer refused a full hour is left as a task for the owner');

select * from finish();
rollback;
