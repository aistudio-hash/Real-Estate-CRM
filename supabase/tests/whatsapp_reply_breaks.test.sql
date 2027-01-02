-- What must hold when customers write on WhatsApp: a message delivered twice counts once, five messages make one task and a
-- "thank you" makes none, the salesperson can read what came, STOP stops the automatic messages, and a new number becomes a lead.
-- The address is .invalid and everything is rolled back, so nothing is sent.
begin;
create extension if not exists pgtap with schema extensions;
select plan(85);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
create temp table hook (id uuid, secret text);
grant all on hook to authenticated, anon;
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
reset role;
insert into hook select * from public.connect_whatsapp('tok_0123456789', 'https://wa.invalid/v1', '123456');
set local role authenticated;
reset role;
-- Every number is answered, as on the live business.
update public.businesses set sending_mode = 'test', live_for_typed_leads = true where id = '00000000-0000-0000-0000-0000000000a1';
insert into public.projects (id, business_id, name, locality, city) values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', 'Zenith Heights', 'Panvel', 'Navi Mumbai'),
  ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000a1', 'Panvel Greens', 'Panvel', 'Navi Mumbai'),
  ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000a1', 'The Star', 'Panvel', 'Navi Mumbai');

create function pg_temp.phone(n int) returns text language sql as $$ select '+91983200' || lpad(n::text, 4, '0') $$;
create function pg_temp.id(n int) returns uuid language sql as $$ select ('00000000-0000-0000-0000-0000000d' || lpad(n::text, 4, '0'))::uuid $$;
create function pg_temp.lead(n int, p_name text default 'Meera Joshi') returns void language sql as $$
  insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, owner_id) values (pg_temp.id(n), '00000000-0000-0000-0000-0000000000a1',
    '00000000-0000-0000-0000-0000000000a2', p_name, pg_temp.phone(n), 'Walk-in', '00000000-0000-0000-0000-0000000000a5') $$;
create function pg_temp.visit(n int) returns void language sql as $$
  insert into public.site_visits (business_id, lead_id, project_id, at, owner_id) values ('00000000-0000-0000-0000-0000000000a1', pg_temp.id(n),
    '00000000-0000-0000-0000-0000000000a2', now() + interval '3 days', '00000000-0000-0000-0000-0000000000a5') $$;

-- One message from a phone, as Meta shapes it, sent the way the platform does. {"text": "hi"} is short for a text message.
create sequence pg_temp.msg;
create function pg_temp.send(p_phone text, p_msg jsonb, p_name text default 'Ravi Kumar') returns text language sql as $$
  select public.receive_whatsapp_event((select id from hook), (select secret from hook), jsonb_build_object('entry', jsonb_build_array(jsonb_build_object('changes',
    jsonb_build_array(jsonb_build_object('value', jsonb_build_object('metadata', '{"display_phone_number": "+91 99999 99999"}'::jsonb,
      'contacts', jsonb_build_array(jsonb_build_object('wa_id', ltrim(p_phone, '+'), 'profile', jsonb_build_object('name', p_name))),
      'messages', jsonb_build_array(jsonb_build_object('from', ltrim(p_phone, '+'), 'id', 'wamid.' || nextval('pg_temp.msg'), 'type', 'text') || p_msg
        || case when jsonb_typeof(p_msg -> 'text') = 'string' then jsonb_build_object('text', jsonb_build_object('body', p_msg ->> 'text')) else '{}' end)))))))) $$;
-- The answer the chat queued for a text message, or null.
create function pg_temp.says(n int, p_text text) returns text language plpgsql as $$
declare last bigint := coalesce((select max(id) from net.http_request_queue), 0);
begin
  perform pg_temp.send(pg_temp.phone(n), jsonb_build_object('text', p_text));
  return (select convert_from(q.body, 'utf8')::jsonb #>> '{text,body}' from net.http_request_queue q
    where q.id > last and convert_from(q.body, 'utf8')::jsonb ->> 'type' = 'text' and convert_from(q.body, 'utf8')::jsonb ->> 'to' = ltrim(pg_temp.phone(n), '+') order by q.id desc limit 1);
end $$;
create function pg_temp.lines(n int, p_title text default 'Replied on WhatsApp') returns int language sql as $$
  select count(*)::int from public.timeline_events t join public.leads l on l.id = t.lead_id where l.phone_e164 = pg_temp.phone(n) and t.title = p_title $$;
create function pg_temp.tasks(n int) returns text[] language sql as $$
  select array_agg(t.title order by t.title) from public.lead_tasks t join public.leads l on l.id = t.lead_id where l.phone_e164 = pg_temp.phone(n) and not t.done $$;

-- ── The same message twice ──
select pg_temp.lead(n) from generate_series(1, 9) n;
select is(pg_temp.send(pg_temp.phone(1), '{"text": "What is the price?", "id": "wamid.A"}'), 'applied', 'a message is taken in');
select is(pg_temp.send(pg_temp.phone(1), '{"text": "And the area?", "id": "wamid.B"}'), 'applied', 'and the next one');
select is(pg_temp.send(pg_temp.phone(1), '{"text": "What is the price?", "id": "wamid.A"}'), 'ignored', 'the first one delivered again is ignored');
select is(pg_temp.lines(1), 2, 'so the history has each once');
select is(pg_temp.tasks(1), array['Customer replied on WhatsApp: And the area?'], 'and the task too');
insert into private.whatsapp_seen (business_id, message_id) values ('00000000-0000-0000-0000-0000000000b1', 'wamid.C');
select is(pg_temp.send(pg_temp.phone(1), '{"text": "Hello?", "id": "wamid.C"}'), 'applied', 'another business''s messages are not ours');
-- A message that could not be handled is taken in when it comes again.
create function pg_temp.break() returns trigger language plpgsql as $$ begin if new.body = 'Break' then raise exception 'boom'; end if; return new; end $$;
create trigger break before insert on public.timeline_events for each row execute function pg_temp.break();
select is(pg_temp.send(pg_temp.phone(1), '{"text": "Break", "id": "wamid.D"}'), 'failed', 'a message that could not be handled');
drop trigger break on public.timeline_events;
select is(pg_temp.send(pg_temp.phone(1), '{"text": "Break", "id": "wamid.D"}'), 'applied', 'is not remembered as known');
update private.whatsapp_seen set seen_at = now() - interval '31 days' where message_id in ('wamid.A', 'wamid.C');
select private.purge_whatsapp_events();
select is((select array_agg(message_id order by message_id) from private.whatsapp_seen where message_id ~ '^wamid\.[A-D]$'), array['wamid.B', 'wamid.D'], 'the ids are kept for 30 days');
set local role authenticated;
select throws_ok('select count(*) from private.whatsapp_seen', '42501', null, 'and nobody in the app can read them');
reset role;

-- ── Tasks ──
select pg_temp.send(pg_temp.phone(2), jsonb_build_object('text', x)) from unnest(array['Hi', 'I saw your ad', 'Is parking included?', 'And a gym?', 'Please call me']) x;
select is(pg_temp.tasks(2), array['Customer replied on WhatsApp: Please call me'], 'five messages in a row: one task, with the newest text');
select is(pg_temp.lines(2), 5, 'and five lines on the history');
update public.lead_tasks set done = true where lead_id = pg_temp.id(2);
select pg_temp.send(pg_temp.phone(2), '{"text": "Are you there?"}');
select is(pg_temp.tasks(2), array['Customer replied on WhatsApp: Are you there?'], 'once it is done, the next message makes a new one');

-- The messages, out of these, that leave a task for this person.
create function pg_temp.with_task(n int, variadic p text[]) returns text[] language plpgsql as $$
declare x text; found_ text[] := '{}';
begin
  foreach x in array p loop
    update public.lead_tasks set done = true where lead_id = pg_temp.id(n);
    perform pg_temp.send(pg_temp.phone(n), jsonb_build_object('text', x));
    if pg_temp.tasks(n) is not null then found_ := found_ || x; end if;
  end loop;
  return found_;
end $$;
select is(pg_temp.with_task(3, 'Thank you', 'thanks', 'Thanks!', 'THANK YOU SO MUCH', 'ok thanks', 'Okay, thank you 🙏', 'Thank you sir', 'dhanyavaad', 'Dhanyawad ji', 'shukriya', 'धन्यवाद', 'thx', '🙏', '👍', '👍🏽', '🙏🙏'), '{}'::text[],
  'a message that is only thanks leaves no task');
select is(pg_temp.lines(3), 16, 'but is on the history');
select is(pg_temp.with_task(3, 'no thanks', 'Yes, thank you', 'Thanks, what is the price?', 'thank you, call me tomorrow', 'Yes', 'No', '😡', 'fine', 'ok', 'Okay.', '2 BHK'),
  array['no thanks', 'Yes, thank you', 'Thanks, what is the price?', 'thank you, call me tomorrow', 'Yes', 'No', '😡', 'fine', 'ok', 'Okay.', '2 BHK'], 'every answer and question still does');
select pg_temp.visit(4);
select is(pg_temp.with_task(4, 'ok', 'Okay.', 'OK 👍', 'Yes', 'ok but later'), array['Yes', 'ok but later'], 'a bare "ok" from someone with a visit coming does not');

-- A wish to cancel is not lost under the next message.
select pg_temp.lead(10); select pg_temp.visit(10);
select pg_temp.send(pg_temp.phone(10), jsonb_build_object('text', x)) from unnest(array['Please cancel my visit', 'do you also have shops?', 'or an office']) x;
select is(pg_temp.tasks(10), array['Customer replied on WhatsApp: or an office', 'Customer wrote about changing the site visit: Please cancel my visit'], 'a cancellation keeps its own task when more messages follow');
update public.site_visits set status = 'cancelled' where lead_id = pg_temp.id(10);
select is(pg_temp.tasks(10), array['Customer replied on WhatsApp: or an office'], 'cancelling the visit ticks it');

-- ── What the salesperson reads ──
create function pg_temp.reads(p_msg jsonb) returns text language plpgsql as $$
begin
  delete from public.timeline_events where lead_id = pg_temp.id(5) and title = 'Replied on WhatsApp';
  delete from public.lead_tasks where lead_id = pg_temp.id(5);
  perform pg_temp.send(pg_temp.phone(5), p_msg);
  return (select body from public.timeline_events where lead_id = pg_temp.id(5) and title = 'Replied on WhatsApp');
end $$;
select is(pg_temp.reads('{"type": "image", "image": {"id": "1", "caption": "is this the balcony?"}}'), 'Photo: is this the balcony?', 'a photo keeps its caption');
select is(pg_temp.tasks(5), array['Customer replied on WhatsApp: Photo: is this the balcony?'], 'in the task too');
select is(pg_temp.reads('{"type": "image", "image": {"id": "1"}}'), 'Photo', 'or is just a photo');
select is(pg_temp.reads('{"type": "video", "video": {"id": "1", "caption": "The lobby"}}'), 'Video: The lobby', 'a video');
select is(pg_temp.reads('{"type": "document", "document": {"id": "1", "filename": "aadhaar.pdf"}}'), 'Document: aadhaar.pdf', 'a document');
select is(pg_temp.reads('{"type": "audio", "audio": {"id": "1", "voice": true}}'), 'Voice message. Listen to it on WhatsApp', 'a voice message');
select is(pg_temp.reads('{"type": "reaction", "reaction": {"message_id": "wamid.X", "emoji": "👍"}}'), 'Reacted 👍', 'a reaction');
select is(pg_temp.tasks(5), null, 'which leaves no task');
select is(pg_temp.reads('{"type": "reaction", "reaction": {"message_id": "wamid.X"}}'), 'Removed a reaction', 'a reaction taken back');
select is(pg_temp.reads('{"type": "location", "location": {"latitude": 19.05, "longitude": 73.07, "name": "Kharghar Station", "address": "Sector 1"}}'), 'Location: Kharghar Station', 'a place');
select is(pg_temp.reads('{"type": "location", "location": {"latitude": 19.05, "longitude": 73.07, "address": "Sector 1, Kharghar"}}'), 'Location: Sector 1, Kharghar', 'an address');
select is(pg_temp.reads('{"type": "location", "location": {"latitude": 19.05, "longitude": 73.07}}'), 'Location: https://maps.google.com/?q=19.05,73.07', 'or a point on the map');
select is(pg_temp.reads('{"type": "contacts", "contacts": [{"name": {"formatted_name": "Anil"}}]}'), 'Contact card', 'a contact card');
select is(pg_temp.reads('{"type": "sticker", "sticker": {"id": "1"}}'), 'Sticker', 'a sticker');
select is(pg_temp.reads('{"type": "unsupported", "errors": [{"code": 131051}]}'), 'A message this screen cannot show. Open it on WhatsApp', 'and anything else');
select is(pg_temp.reads('{"type": "interactive", "interactive": {"type": "list_reply", "list_reply": {"id": "a", "title": "2 BHK"}}}'), '2 BHK', 'a tapped button or list line reads as its text');

-- ── STOP and START ──
select pg_temp.lead(11);
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, created_at) values
  (pg_temp.id(12), '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000f1', 'Meera Joshi', pg_temp.phone(11), 'Walk-in', now() - interval '1 day'),
  (pg_temp.id(13), '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b2', 'Meera Joshi', pg_temp.phone(11), 'Walk-in', now());
create function pg_temp.comm() returns text[] language sql as $$ select array_agg(communication order by id) from public.leads where phone_e164 = pg_temp.phone(11) $$;
-- The messages, out of these, that stop our automatic messages.
create function pg_temp.stops(variadic p text[]) returns text[] language plpgsql as $$
declare x text; found_ text[] := '{}';
begin
  foreach x in array p loop
    update public.leads set communication = 'none' where phone_e164 = pg_temp.phone(11);
    perform pg_temp.send(pg_temp.phone(11), jsonb_build_object('text', x));
    if pg_temp.comm() = array['opted_out', 'opted_out', 'none'] then found_ := found_ || x; end if;
  end loop;
  update public.leads set communication = 'none' where phone_e164 = pg_temp.phone(11);
  delete from public.timeline_events where lead_id in (pg_temp.id(11), pg_temp.id(12));
  return found_;
end $$;
create function pg_temp.want() returns text[] language sql as $$ select array['stop', 'STOP', 'Stop.', 'stop!!', 'please stop', 'stop it', 'Stop promotions', 'stop messages', 'Stop sending me messages', 'unsubscribe', 'opt out',
  'don''t message me', 'don’t message me again', 'dont msg me', 'do not send messages', 'do not disturb', 'no more messages', 'STOP STOP', 'Stop calling me', 'Do not call me', 'don''t call me again', 'no more calls', 'call mat karo', 'कॉल मत करो', 'band karo', 'message band karo please', 'mat bhejo', 'message mat karo', 'बंद करो', 'मैसेज बंद करो', 'बंद कर दो।', 'stop, please', 'STOP 🙏'] $$;
select is(pg_temp.stops(variadic pg_temp.want()), pg_temp.want(), 'a clear stop is one, on every lead of that number in the business, not in another one');
select is(pg_temp.stops('where is the bus stop?', 'don''t call me now', 'Don''t call, I will visit', 'bus stop', 'stop', 'Is there a bus stop nearby', 'when does the work stop', 'don''t stop', 'stop by on Sunday?', 'can you stop at the gate', 'I will stop there at 4', 'don''t call me, message me',
  'no', 'cancel', 'the shop is band', 'non stop water supply?', 'start'), array['stop'], 'a sentence with the word in it is not');

update public.messaging_connections set wa_chat = true;
select is(pg_temp.says(11, 'STOP'), 'You will not get automatic messages or calls from us any more. Reply START to get them again.', 'it is answered');
select is(pg_temp.comm(), array['opted_out', 'opted_out', 'none'], '(and noted)');
select is(pg_temp.lines(11, 'Asked us to stop messages'), 2, 'with a line on each lead''s history');
select is(pg_temp.tasks(11), array['Customer replied on WhatsApp: STOP'], 'and a task for the salesperson');
-- The number is stopped, not only the leads it has today.
select set_config('fms.quiet', '', true);
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source) values
  (pg_temp.id(15), '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000f2', 'Meera Joshi', pg_temp.phone(11), 'Walk-in');
select is((select array_agg(distinct status || ': ' || error) from public.messages where lead_id = pg_temp.id(15)), array['skipped: The customer asked us to stop messages'], 'the same number as a lead of another project gets no welcome');
select is((select communication from public.leads where id = pg_temp.id(15)), 'opted_out', 'and shows that they asked us to stop');
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source) values
  (pg_temp.id(16), '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000f2', 'Wrong Digit', pg_temp.phone(16), 'Walk-in');
update public.leads set phone_e164 = pg_temp.phone(11), project_id = '00000000-0000-0000-0000-0000000000f3' where id = pg_temp.id(16);
select is((select communication from public.leads where id = pg_temp.id(16)), 'opted_out', 'so does a lead whose number is corrected to it');
delete from public.leads where id in (pg_temp.id(15), pg_temp.id(16));
select is(pg_temp.says(11, 'stop'), null, 'a second STOP is not answered again');
select is(pg_temp.lines(11, 'Asked us to stop messages'), 2, 'nor noted again');
select is(pg_temp.says(11, 'I want to visit'), null, 'the chat is silent now');
select is(pg_temp.tasks(11), array['Customer replied on WhatsApp: I want to visit'], 'the salesperson takes over');
select is(pg_temp.says(11, 'Start'), 'You will get messages from us again. To stop them, reply STOP.', 'START turns them on');
select is(pg_temp.comm(), array['none', 'none', 'none'], 'on every lead');
select is(pg_temp.lines(11, 'Asked to get messages again'), 2, 'with a line');
select ok(pg_temp.says(11, 'I want to visit') like 'Free visit times at %', 'and the chat answers again');
select ok(pg_temp.says(14, 'Stop') like 'You will not get%', 'a STOP from a new number is answered');
select is((select communication from public.leads where phone_e164 = pg_temp.phone(14)), 'opted_out', 'and kept');
update public.messaging_connections set wa_chat = false;
select is(pg_temp.says(11, 'STOP'), null, 'without the chat there is no answer');
select is(pg_temp.comm(), array['opted_out', 'opted_out', 'none'], 'but the messages stop');
update public.messaging_connections set wa_chat = true;

-- ── A new number becomes a lead ──
create function pg_temp.new_lead(n int) returns text[] language sql as $$
  select array_agg(array[l.customer_name, l.source, p.name, coalesce((l.requirements ->> 'projectGuess' = l.project_id::text)::text, 'known'), l.next_step] order by p.name)
  from public.leads l join public.projects p on p.id = l.project_id where l.phone_e164 = pg_temp.phone(n) $$;
select is(pg_temp.says(21, 'Hi, I want details'), null, 'a first message from a new number is not answered by our chat');
select is(pg_temp.new_lead(21), array[array['Ravi Kumar', 'WhatsApp', 'Aaranya Residences', 'true', 'Ask which project they want']], 'but makes a lead, whose project is marked as a guess');
select is((select array_agg(t.title order by t.at, t.title) from public.timeline_events t join public.leads l on l.id = t.lead_id where l.phone_e164 = pg_temp.phone(21)),
  array['Received from WhatsApp', 'Replied on WhatsApp'], 'with the message on its history, and no "Details updated"');
select is(pg_temp.tasks(21), array['Customer replied on WhatsApp: Hi, I want details'], 'and a task');
select is((select count(*)::int from public.messages m join public.leads l on l.id = m.lead_id where l.phone_e164 = pg_temp.phone(21)), 0, 'it gets no welcome message');
select is(pg_temp.says(22, 'Hi'), null, 'nor does a first "Hi" get our answer: the platform greets new numbers');
select pg_temp.says(23, 'Is Zenith Heights ready?'), pg_temp.says(24, '3 BHK in Panvel please'), pg_temp.says(25, 'What is the starting price?');
select is(pg_temp.new_lead(23), array[array['Ravi Kumar', 'WhatsApp', 'Zenith Heights', 'known', 'First contact']], 'a project named in the message is the lead''s project');
select is(array[(pg_temp.new_lead(24))[1][4], (pg_temp.new_lead(25))[1][4]], array['true', 'true'], 'an area, "the" or a word that holds a name is no project');
select pg_temp.send(pg_temp.phone(26), '{"text": "Hello! Can I get more info on this?", "referral": {"source_type": "ad", "headline": "2 BHK in Panvel from 65 lakh", "body": "Book a visit to Zenith Heights today"}}', 'Asha');
select is(pg_temp.new_lead(26), array[array['Asha', 'WhatsApp', 'Zenith Heights', 'known', 'First contact']], 'a customer from an ad gets the ad''s project');
select is(pg_temp.lines(26, 'Came from the ad: 2 BHK in Panvel from 65 lakh'), 1, 'and the ad is on the history');

-- Who does not become a lead.
select pg_temp.send('+919999999999', '{"text": "An echo of what we sent"}');
select pg_temp.send('+911234567890', '{"text": "Hi"}');
select pg_temp.send(pg_temp.phone(27), '{"type": "reaction", "reaction": {"message_id": "wamid.X", "emoji": "👍"}}');
select public.receive_whatsapp_event((select id from hook), (select secret from hook),
  '{"entry": [{"changes": [{"value": {"statuses": [{"id": "wamid.Y", "status": "read", "recipient_id": "919832000028"}]}}]}]}');
update public.businesses set status = 'suspended' where id = '00000000-0000-0000-0000-0000000000a1';
select is(pg_temp.says(29, 'Book a visit'), null, 'a suspended business answers nobody');
update public.businesses set status = 'active' where id = '00000000-0000-0000-0000-0000000000a1';
select is((select count(*)::int from public.leads where phone_e164 in ('+919999999999', '+911234567890', pg_temp.phone(27), pg_temp.phone(28))), 0,
  'our own number, a wrong number, a reaction and a delivery report make no lead');
select is((select count(*)::int from public.leads where phone_e164 = pg_temp.phone(29)), 1, 'but the enquiry to a suspended business is saved for later');

-- The guess ends when the customer picks.
select is((select private.message_content('details', l, '{}') ->> 'text' from public.leads l where l.phone_e164 = pg_temp.phone(21)),
  'Hi Ravi, as discussed on the call, here are the details of our project. Reply to this message with a day that suits you and we will book your site visit.', 'a guessed project is not named to the customer');
select ok(pg_temp.says(22, 'Hello') like E'Hi Ravi! Which project would you like to visit?\n1. Aaranya Residences\n2. Panvel Greens\n3. The Star\n4. Zenith Heights\nReply with a number.', 'nor when they greet again: the chat asks which one');
select ok(pg_temp.says(21, 'I want to visit') like E'Which project would you like to visit?\n1. %', 'and when they want a visit');
select ok(pg_temp.says(21, '4') like 'Free visit times at Zenith Heights:%', 'they pick one');
select is(pg_temp.new_lead(21), array[array['Ravi Kumar', 'WhatsApp', 'Zenith Heights', 'known', 'First contact']], 'and the same lead moves there');
select is(pg_temp.lines(21, 'Project is now Zenith Heights'), 1, 'with a line on its history');
select ok(pg_temp.says(21, '2') like '✅ Done! Your visit to *Zenith Heights* is booked for %', 'the visit is booked');
select is(jsonb_build_object('one', cardinality(array(select 1 from public.leads where phone_e164 = pg_temp.phone(21)))), '{"one": 1}', 'on that one lead');
select pg_temp.says(30, 'Hi, I want details');
select is((select public.whatsapp_book((select id from hook), (select secret from hook), jsonb_build_object('phone', pg_temp.phone(30), 'project', 'Aaranya Residences',
  'slot', (select id from (select (s ->> 'id')::text id from jsonb_array_elements(private.free_slots('00000000-0000-0000-0000-0000000000a2')) s limit 1) x))) ->> 'result'), 'booked', 'a booking through the chatbot');
select is(array[(pg_temp.new_lead(30))[1][3], (pg_temp.new_lead(30))[1][4]], array['Aaranya Residences', 'known'], 'settles it too, also when the guess was right');

-- An enquiry on a project's website after the message: the same lead, now with its project, name and e-mail address. A portal's enquiry
-- that names no project leaves the guess.
select pg_temp.send(pg_temp.phone(33), '{"text": "Hi"}', '.');
insert into public.lead_sources (business_id, name, secret_hash) values ('00000000-0000-0000-0000-0000000000a1', '3D website', repeat('0', 64));
select is(pg_temp.new_lead(33), array[array['WhatsApp customer', 'WhatsApp', 'Aaranya Residences', 'true', 'Ask which project they want']], 'someone without a name or a project writes first');
select private.capture_row(s, jsonb_build_object('name', 'Kiran Rao', 'phone', pg_temp.phone(33))) from public.lead_sources s where s.name = 'WhatsApp' and s.business_id = '00000000-0000-0000-0000-0000000000a1';
select is((pg_temp.new_lead(33))[1][4], 'true', 'an enquiry without a project leaves the guess');
select public.capture_landing_lead('00000000-0000-0000-0000-0000000000f1', jsonb_build_object('name', 'Kiran Rao', 'phone', pg_temp.phone(33), 'email', 'kiran@example.invalid'));
select is(pg_temp.new_lead(33), array[array['Kiran Rao', 'WhatsApp', 'Zenith Heights', 'known', 'First contact']], 'an enquiry on a website settles it, on the same lead');
select is(array[(select email from public.leads where phone_e164 = pg_temp.phone(33)), pg_temp.lines(33, 'Project is now Zenith Heights')::text], array['kiran@example.invalid', '1'], 'which gets the e-mail address and a line');
select pg_temp.send(pg_temp.phone(34), '{"text": "Hi"}');
update public.leads set requirements = requirements - 'projectGuess' where phone_e164 = pg_temp.phone(34);
select is(pg_temp.new_lead(34), array[array['Ravi Kumar', 'WhatsApp', 'Aaranya Residences', 'known', 'First contact']], 'a colleague who saves the lead settles it too');

-- Two people in one delivery keep their own names.
select public.receive_whatsapp_event((select id from hook), (select secret from hook), '{"entry": [{"changes": [{"value": {"metadata": {"display_phone_number": "919999999999"},
  "contacts": [{"wa_id": "919832000031", "profile": {"name": "Asha"}}, {"wa_id": "919832000032", "profile": {"name": "Imran"}}],
  "messages": [{"from": "919832000031", "id": "wamid.P", "type": "text", "text": {"body": "Hi"}}, {"from": "919832000032", "id": "wamid.Q", "type": "text", "text": {"body": "Hello"}}]}}]}]}');
select is((select array_agg(customer_name order by phone_e164) from public.leads where phone_e164 in (pg_temp.phone(31), pg_temp.phone(32))), array['Asha', 'Imran'], 'two new people in one delivery keep their own names');

select * from finish();
rollback;
