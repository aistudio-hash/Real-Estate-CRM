-- The words the visit chat understands, and the ones it must leave to the salesperson. Each message is compared with one the chat
-- has always understood ("flat dikhao" gets the answer to "visit", "11 am" the answer to its number), so it holds at any hour and
-- on any day. Every message starts from the same state: what it did is undone. The address is .invalid and nothing is sent.
begin;
create extension if not exists pgtap with schema extensions;
select plan(35);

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
update public.messaging_connections set wa_chat = true;
update public.businesses set sending_mode = 'test', live_for_typed_leads = true where id = '00000000-0000-0000-0000-0000000000a1';
update public.projects set locality = 'Ulwe' where id = '00000000-0000-0000-0000-0000000000a2';
insert into public.projects (id, business_id, name, locality) values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', 'Zenith Heights', 'Panvel'),
  ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000a1', 'Kharghar Horizon', 'Kharghar');
delete from public.site_visits;

-- 1 has nothing yet, 2 has a visit coming, 3 has bought, 4 is not a fit, 5 asked about Kharghar Horizon. 9 is a new number.
create function pg_temp.phone(n int) returns text language sql as $$ select '+91983400000' || n $$;
create function pg_temp.id(n int) returns uuid language sql as $$ select ('00000000-0000-0000-0000-00000000fe0' || n)::uuid $$;
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, stage, qualification)
  select pg_temp.id(n), '00000000-0000-0000-0000-0000000000a1', ('00000000-0000-0000-0000-0000000000' || case n when 5 then 'f2' else 'a2' end)::uuid, 'Meera Joshi', pg_temp.phone(n), 'Walk-in',
    case n when 3 then 'booking' else 'acquisition' end, case n when 4 then 'not_qualified' else 'new' end from generate_series(1, 5) n;
-- A day of the coming week: its name, or its date as our list writes it.
create function pg_temp.d(i int, f text default 'FMDay') returns text language sql as $$ select to_char((now() at time zone 'Asia/Kolkata')::date + i, f) $$;
create function pg_temp.slot(i int, h int) returns timestamptz language sql as $$ select ((now() at time zone 'Asia/Kolkata')::date + i + make_time(h, 0, 0)) at time zone 'Asia/Kolkata' $$;
select private.book_visit(pg_temp.id(2), '00000000-0000-0000-0000-0000000000a2', pg_temp.slot(5, 11), '00000000-0000-0000-0000-0000000000a5', 'Executive', null, 'Booked', false);

create sequence pg_temp.msg;
create function pg_temp.says(n int, p_text text) returns text language plpgsql as $$
declare last bigint := coalesce((select max(id) from net.http_request_queue), 0);
begin
  perform public.receive_whatsapp_event((select id from hook), (select secret from hook), jsonb_build_object('entry', jsonb_build_array(jsonb_build_object('changes',
    jsonb_build_array(jsonb_build_object('value', jsonb_build_object('metadata', '{"display_phone_number": "919999999999"}'::jsonb,
      'contacts', '[{"profile": {"name": "Ravi Kumar"}}]'::jsonb,
      'messages', jsonb_build_array(jsonb_build_object('from', ltrim(pg_temp.phone(n), '+'), 'id', 'm' || nextval('pg_temp.msg'), 'type', 'text',
        'text', jsonb_build_object('body', p_text))))))))));
  return (select convert_from(q.body, 'utf8')::jsonb #>> '{text,body}' from net.http_request_queue q
    where q.id > last and convert_from(q.body, 'utf8')::jsonb ->> 'type' = 'text' and convert_from(q.body, 'utf8')::jsonb ->> 'to' = ltrim(pg_temp.phone(n), '+') order by q.id desc limit 1);
end $$;
-- The answer to one message, undone again.
create function pg_temp.tries(n int, p_text text) returns text language plpgsql as $$
declare r text;
begin
  begin
    r := pg_temp.says(n, p_text);
    raise exception using errcode = 'UNDO1';
  exception when sqlstate 'UNDO1' then null;
  end;
  return r;
end $$;
-- The messages that do not get the answer p_like gets (null: that get an answer at all), with what they got. Null when all do.
create function pg_temp.wrong(n int, p_like text, variadic p text[]) returns text language plpgsql as $$
declare x text; got text; want text := pg_temp.tries(n, p_like); out_ text;
begin
  if p_like is not null and want is null then return 'no answer to compare with: ' || p_like; end if;
  foreach x in array p loop
    got := pg_temp.tries(n, x);
    if got is distinct from want then out_ := concat_ws(E'\n', out_, x || ' -> ' || coalesce(left(replace(got, E'\n', ' '), 90), 'nothing')); end if;
  end loop;
  return out_;
end $$;

-- ── Someone who wants a visit ──
select ok(pg_temp.tries(1, 'visit ' || pg_temp.d(3)) like E'Free visit times at Aaranya Residences:\n1. ' || pg_temp.d(3, 'Dy FMDD Mon') || E', 10 AM\n%', 'the measure: "visit" and a day list that day');
select is(pg_temp.wrong(1, 'I want to visit', 'Can I see the flat?', 'can we come and see the property', 'I''d like to look at the house', 'I want to see the sample flat', 'show me the flat please',
  'my wife wants to see the 2 bhk', 'can we come to the site?', 'when can I see it?', 'can we come?', 'Yes, I want to see', 'I want to see it in person', 'I want to see Aaranya', 'thinking of visiting', 'I plan to see the flat', 'book', 'I want to book',
  'mujhe site dekhna hai', 'flat dikhao', 'visit karna hai', 'ghar dekhne aana hai', 'site dekh sakte hai?', U&'साइट वि\095Bिट', U&'साइट विज\093Cिट', 'साइट देखनी है', 'फ्लैट देखना है', U&'मुझे फ\093C्लैट दिखाओ'),
  null, 'all of these want a visit, and get the free times');
select is(pg_temp.wrong(1, 'visit ' || to_char((now() at time zone 'Asia/Kolkata')::date + greatest(6 - extract(isodow from now() at time zone 'Asia/Kolkata')::int, 0), 'FMDay'),
  'Can I see the flat this weekend?', 'we want to visit on the weekend', 'flat dekhna hai weekend ko', 'weekend'), null, 'the weekend is the coming Saturday, or today');
select is(pg_temp.wrong(1, 'visit ' || pg_temp.d(3), 'I''d like to look at the house on ' || pg_temp.d(3), 'can we see the site ' || pg_temp.d(3, 'dy') || '?', 'Can I see it on ' || pg_temp.d(3) || '?', 'I want to see the flat on ' || pg_temp.d(3, 'FMDD Mon')), null, 'with a day: that day''s times');
select is(pg_temp.wrong(1, 'visit Zenith Heights', 'I want to see Zenith Heights', 'zenith dikhao'), null, 'with a project: its times');
select is(pg_temp.wrong(1, null, 'I can''t visit', 'not visiting', 'I won''t be able to visit', 'unable to visit this week', 'visit nahi karna', 'I don’t want to see the flat', 'साइट नहीं देखनी है',
  'What is the price?', 'price of 2 bhk?', 'What is the rate per sq ft', 'show me the price list', 'flat ka price kitna hai', 'कीमत क्या है?',
  'Where is the site?', 'What is the location of the project', 'send me the location', 'how do I come to the site?', 'show me the site on the map', 'site kahan hai', 'How far is the property from the station?',
  'Do you give home loans?', 'book my loan', 'Is loan available on this flat', 'what will be the EMI', 'send me the payment schedule',
  'I''ll see', 'I will see and tell you', 'let me see', 'see you', 'see you on ' || pg_temp.d(3), 'ok let me think', 'dekhte hai', 'dekhna padega', 'I will discuss at home',
  'can I see photos of the flat', 'flat ki photo dikhao', 'show me the floor plan', 'send me the brochure', 'I want to see the agreement', 'please send your visiting card',
  'I am looking for a flat', 'We saw the flat last week', 'is the flat ready?', 'I want to book a flat', 'book 2 bhk for me', 'schedule a call', 'call me at 4 pm', 'call me tomorrow', 'please call me about the flat I want to see',
  'one second please', '2', 'two', '11 am', 'tomorrow I am busy', 'I want it by tomorrow', 'I will confirm tomorrow', 'is he available tomorrow', 'can I come back to you tomorrow?', 'can I come to your office?', pg_temp.d(3) || ', what is the address?', 'What is open on ' || pg_temp.d(2) || '?', 'cancel', 'thank you', 'where is the bus stop?'), null, 'and all of these stay with the salesperson');

-- ── A place that is also a project's first word ──
select is(pg_temp.wrong(1, 'visit Kharghar Horizon', 'I want to visit kharghar', 'visit kharghar on any day', 'kharghar dikhao'), null, 'one project in Kharghar: its free times, though Kharghar is its own locality');
update public.projects set locality = 'Kharghar' where id = '00000000-0000-0000-0000-0000000000a2';
select is(array[pg_temp.tries(1, 'I want to visit kharghar'), pg_temp.tries(9, 'I want to visit kharghar')],
  array_fill(E'Which project would you like to visit?\n1. Aaranya Residences\n2. Kharghar Horizon\n3. Zenith Heights\nReply with a number.'::text, array[2]), 'a second project there: the chat asks which one');
select is(pg_temp.wrong(5, 'visit', 'I want to visit kharghar'), null, 'but not someone who asked about Kharghar Horizon itself');
select pg_temp.says(1, 'I want to visit kharghar');
select is(pg_temp.wrong(1, '2', 'kharghar', 'Kharghar Horizon please', 'the second one', 'option two'), null, 'and in the answer to that list the first word is enough');
update public.whatsapp_chats set asked = null, options = '[]', offered_at = null;

-- ── A day alone ──
select is(pg_temp.wrong(1, 'visit ' || pg_temp.d(3), pg_temp.d(3), 'this ' || pg_temp.d(3), pg_temp.d(3) || ' please', 'on ' || pg_temp.d(3), pg_temp.d(3) || ' is fine', pg_temp.d(3, 'FMDY') || '.', 'We can come on ' || pg_temp.d(3), 'is ' || pg_temp.d(3) || ' ok?',
  pg_temp.d(3) || ' works for me 👍', pg_temp.d(3) || ' morning', pg_temp.d(3) || ' ko aa sakte hai', pg_temp.d(3) || ' 11 am', pg_temp.d(3, 'FMDD Mon')), null, 'a day alone, without a list before, gets that day''s times');
select is(pg_temp.wrong(1, 'visit tomorrow', 'tomorrow is fine', 'Tomorrow', 'tmrw', 'can we come tomorrow?'), null, 'so does tomorrow');
select is(pg_temp.wrong(1, null, 'not ' || pg_temp.d(3), pg_temp.d(3) || ' is not possible', pg_temp.d(3) || ' I am busy', 'I am out until ' || pg_temp.d(3), 'is ' || pg_temp.d(3) || ' a holiday', 'my son''s exam is on ' || pg_temp.d(3)), null, 'a day in another sentence does not');
select is(pg_temp.wrong(2, null, pg_temp.d(3), 'tomorrow is fine'), null, 'nor does it from someone with a visit coming');
select is(pg_temp.wrong(3, null, pg_temp.d(3), 'tomorrow is fine', 'can we come tomorrow?', 'we want to come', 'We can come on ' || pg_temp.d(3), 'I want to book ' || pg_temp.d(3)), null,
  'nor from a buyer: our message asked them for a day to sign');
select is(pg_temp.wrong(3, 'visit', 'Can I see the flat?', 'we want to come for a visit'), null, 'a buyer who wants to see it again gets the free times');
select is(pg_temp.wrong(4, null, pg_temp.d(3), 'tomorrow is fine'), null, 'nor from someone marked Not a fit');
select is(pg_temp.wrong(9, null, pg_temp.d(3), 'Hi', 'details please'), null, 'nor from a new number');
select ok(pg_temp.tries(9, 'flat dikhao') like 'Which project would you like to visit?%', 'a new number that wants a visit is asked which project');

-- ── A choice from our list, here of one day: 1 is 10 AM, 8 is 5 PM ──
select pg_temp.says(1, 'visit ' || pg_temp.d(2));
select ok(pg_temp.tries(1, '2') like '✅ Done! Your visit to *Aaranya Residences* is booked for ' || pg_temp.d(2, 'Dy FMDD Mon') || ', 11 AM.%', 'the measure: 2 books 11 AM');
select is(pg_temp.wrong(1, '2', 'two', 'Two.', 'option two', 'option 2 please', 'number 2', 'no. 2', '2nd', '2nd one', 'second', 'the second one please', 'Second option', 'ok 2', 'I''ll take the second one', '2 is fine', '2️⃣', '2 👍'), null, 'a number in words');
select is(pg_temp.wrong(1, '1', 'one', 'the first one please', '1st', 'first'), null, 'the first one');
select is(concat_ws(E'\n', pg_temp.wrong(1, '3', 'number 3', 'three', 'third'), pg_temp.wrong(1, '8', 'eight', '8th', 'eighth one')), '', 'and the others');
select is(pg_temp.wrong(1, '2', '11 am', '11am', '11:00', '11.00 AM', 'at 11', 'at 11 am please', pg_temp.d(2) || ' 11am', pg_temp.d(2) || ' at 11 am', pg_temp.d(2, 'Dy FMDD Mon') || ', 11 AM', '11 baje', 'I will come at 11 am', 'confirm 11 am', 'I''ll take 11 am', '11 am confirmed'), null, 'a clock time that fits one of them is the choice');
select is(concat_ws(E'\n', pg_temp.wrong(1, '7', 'at 4 pm', '4 pm', '4 p.m.', 'at 4', 'by 4 pm', '16:00', '4 o''clock'), pg_temp.wrong(1, '3', '12 pm', '12 noon')), '', 'in the afternoon too');
select is(concat_ws(E'\n', pg_temp.wrong(1, pg_temp.d(2), pg_temp.d(2) || ' 9 am', pg_temp.d(2) || ' 11:30', 'at 11 pm ' || pg_temp.d(2)), pg_temp.wrong(1, pg_temp.d(3), pg_temp.d(3) || ' 11 am', pg_temp.d(3) || ' at 4 pm'),
  pg_temp.wrong(1, 'visit', '9 am', '8 pm', '11:30 am', 'at 4:30')), '', 'a time we did not offer gets that day''s times, or the list again');
select is(pg_temp.wrong(1, null, 'one second please', 'one minute', '2 bhk', '2 of us will come', 'we are two', 'first tell me the price', 'second floor', '2?', '1 or 2', '10%', 'call me at 4 pm', 'call me tomorrow', 'what is the price?', 'price of Zenith?', 'ok let me think',
  '11 am or 12 pm', 'my office is until 4 pm', 'neither', 'not 2', 'I''ll see', 'see you', 'book my loan', 'where is the site?', 'any time'), null, 'and these are no choice');
-- Three times on two days.
update public.whatsapp_chats set options = (select jsonb_agg(jsonb_build_object('id', x, 'label', private.visit_label(x))) from unnest(array[pg_temp.slot(2, 11), pg_temp.slot(2, 16), pg_temp.slot(3, 11)]) x) where phone_e164 = pg_temp.phone(1);
select is(concat_ws(E'\n', pg_temp.wrong(1, '2', '4 pm'), pg_temp.wrong(1, '3', pg_temp.d(3) || ' 11 am')), '', 'of times on several days, the one that fits');
select is(pg_temp.tries(1, '11 am'), 'Free visit times at Aaranya Residences:' || E'\n1. ' || pg_temp.d(2, 'Dy FMDD Mon') || E', 11 AM\n2. ' || pg_temp.d(3, 'Dy FMDD Mon')
  || E', 11 AM\nReply with a number.\nFor another day, send its name, like Saturday.', 'or, when two fit, only those');
select ok(pg_temp.tries(1, 'is 4 pm possible?') like E'Free visit times at %:\n1. ' || pg_temp.d(2, 'Dy FMDD Mon') || E', 4 PM\nReply%' and pg_temp.wrong(1, 'is 4 pm possible?', 'maybe 4 pm', '4 baje aa sakte hai kya') is null, 'a question books nothing yet');

-- ── With a visit coming ──
select is(pg_temp.wrong(2, 'please cancel my visit', 'cancel', 'Cancel it please', 'I want to cancel the appointment', 'can''t come, please cancel', 'visit cancel kar do'), null, 'all of these cancel');
select is(pg_temp.wrong(2, null, 'don''t cancel my visit', 'I don''t want to cancel', 'why did you cancel my visit?', 'are there cancellation charges?', 'I can''t visit', 'not visiting'), null, 'and these do not');
select is(pg_temp.says(2, 'Please cancel my visit.'), 'Our team will cancel your visit on ' || pg_temp.d(5, 'Dy FMDD Mon') || ', 11 AM and confirm it to you. To pick another time instead, reply RESCHEDULE.', 'they are told what happens now');
select is((select array[(select status from public.site_visits where lead_id = pg_temp.id(2)), (select string_agg(title, '|') from public.lead_tasks where lead_id = pg_temp.id(2) and title like 'Customer %')]),
  array['scheduled', 'Customer wrote about changing the site visit: Please cancel my visit.'], 'the visit stays until the salesperson cancels it: their task says so');
select pg_temp.says(2, 'reschedule to ' || pg_temp.d(4));
select is(pg_temp.wrong(2, '7', '4 pm', pg_temp.d(4) || ' 4 pm', 'the seventh one'), null, 'and a new time can be picked in the same words');

select * from finish();
rollback;
