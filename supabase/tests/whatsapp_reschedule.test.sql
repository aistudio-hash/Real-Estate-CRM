-- Moving a visit inside WhatsApp: the free times again, a number moves it, and a time just taken changes nothing.
-- The API address is .invalid and the transaction is rolled back, so nothing is sent.
begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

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

update public.messaging_connections set wa_chat = true;
create function pg_temp.d(n int, f text default 'Dy FMDD Mon') returns text language sql as $$ select to_char((now() at time zone 'Asia/Kolkata')::date + n, f) $$;
create function pg_temp.slot(n int, h int) returns timestamptz language sql as $$ select ((now() at time zone 'Asia/Kolkata')::date + n + make_time(h, 0, 0)) at time zone 'Asia/Kolkata' $$;
create function pg_temp.visits(p_lead uuid) returns text language sql as $$
  select string_agg(status || ' ' || to_char(at at time zone 'Asia/Kolkata', 'Dy HH24') || ' ' || booked_via, ', ' order by status, at) from public.site_visits where lead_id = p_lead $$;

select is(pg_temp.says('+919830000001', 'reschedule'), null, 'with no visit booked, "reschedule" goes to the salesperson');
select private.book_visit('00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-0000000000a2', pg_temp.slot(2, 11), '00000000-0000-0000-0000-0000000000a5', 'Executive', null, 'Booked', false);
select matches(pg_temp.says('+919830000001', 'book a visit'), 'You already have a visit booked for .*To change it, reply RESCHEDULE', 'who has a visit is told how to change it');
select matches(pg_temp.says('+919830000001', m), '^Your visit to Aaranya Residences is on ' || pg_temp.d(2) || ', 11 AM. Pick a new time:\n1\. ', 'new times for: ' || m)
  from unnest(array['Reschedule', 'I can''t come, please reschedule my visit', 'I want to change the time', 'yes change it']) m;
select ok(pg_temp.says('+919830000001', 'please cancel my visit') like 'Our team will cancel your visit on %', 'a cancellation is not a reschedule: the salesperson does it');
select is(pg_temp.says('+919830000001', 'When can I move in, any time soon?'), null, 'a question about moving in is not a reschedule');
select is(pg_temp.says('+919830000001', 'reschedule my visit to zenith'), null, 'nor is another project: a person decides');
select matches(pg_temp.says('+919830000001', 'reschedule to ' || pg_temp.d(4, 'FMDay')), 'Pick a new time:\n1\. ' || pg_temp.d(4) || ', 10 AM', 'a day in the same message lists that day');
select matches(pg_temp.says('+919830000001', pg_temp.d(3, 'FMDay')), '1\. ' || pg_temp.d(3) || ', 10 AM', 'and another day can follow');

-- The hour fills up before they answer: nothing is lost.
insert into public.site_visits (business_id, lead_id, project_id, at) select '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000f003',
  '00000000-0000-0000-0000-0000000000a2', pg_temp.slot(3, 11) from generate_series(1, 2);
select matches(pg_temp.says('+919830000001', '2'), '^Sorry, ' || pg_temp.d(3) || ', 11 AM was just taken. Free times:', 'a time just taken gives new ones');
select is(pg_temp.visits('00000000-0000-0000-0000-00000000f001'), 'scheduled ' || pg_temp.d(2, 'Dy') || ' 11 Executive', 'and the old visit still stands');
select is((select count(*)::int from public.messages where lead_id = '00000000-0000-0000-0000-00000000f001' and template like '%cancelled%'), 0, 'with nobody told it was cancelled');

do $$ begin perform pg_temp.says('+919830000001', pg_temp.d(3, 'FMDay')); end $$;
select matches(pg_temp.says('+919830000001', '2'), '^✅ Done! Your visit to \*Aaranya Residences\* is moved to ' || pg_temp.d(3) || ', 12 PM\.$', 'a number moves the visit');
select is(pg_temp.visits('00000000-0000-0000-0000-00000000f001'), 'cancelled ' || pg_temp.d(2, 'Dy') || ' 11 Executive, scheduled ' || pg_temp.d(3, 'Dy') || ' 12 WhatsApp', 'the old hour is free, the new one taken');
select is((select owner_id from public.site_visits where lead_id = '00000000-0000-0000-0000-00000000f001' and status = 'scheduled'), '00000000-0000-0000-0000-0000000000a5'::uuid, 'with the same salesperson');
select is((select next_step from public.leads where id = '00000000-0000-0000-0000-00000000f001'), 'Site visit on ' || pg_temp.d(3) || ', 12 PM', 'the next step names the new time');
select is((select array_agg(template order by id) from (select distinct on (template, site_visit_id) template, id from public.messages
    where lead_id = '00000000-0000-0000-0000-00000000f001' and channel = 'whatsapp' and template in ('site_visit', 'visit_cancelled')) x),
  array['site_visit', 'site_visit'], 'the new time is confirmed on WhatsApp, and no cancellation is sent');
select is(pg_temp.says('+919830000001', '3'), null, 'a second number moves nothing');

-- Picking the time they already have.
do $$ begin perform pg_temp.says('+919830000001', 'postpone'); perform pg_temp.says('+919830000001', pg_temp.d(3, 'FMDay')); end $$;
select matches(pg_temp.says('+919830000001', '2'), 'stays on ' || pg_temp.d(3) || ', 12 PM', 'the same time again changes nothing');
select is((select count(*)::int from public.site_visits where lead_id = '00000000-0000-0000-0000-00000000f001'), 2, 'and adds no visit');

-- A visit with no salesperson: one open task to assign one, however often it moves.
update public.site_visits set status = 'cancelled' where lead_id = '00000000-0000-0000-0000-00000000f001' and status = 'scheduled';
do $$ begin
  perform private.book_visit('00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-0000000000a2', pg_temp.slot(4, 11), null, 'Executive', null, 'Booked', false);
  perform pg_temp.says('+919830000001', 'reschedule'); perform pg_temp.says('+919830000001', '1');
end $$;
select is((select count(*)::int from public.lead_tasks where lead_id = '00000000-0000-0000-0000-00000000f001' and not done and title like 'Site visit booked with no salesperson%'), 1, 'a moved visit asks once for a salesperson');

select * from finish();
rollback;
