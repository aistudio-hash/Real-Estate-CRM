-- No enquiry with a usable phone number is lost: odd names, untidy phone fields, project names written differently, customers who come back.
-- Everything is rolled back, and the AI caller and WhatsApp addresses do not exist (.invalid).
begin;
create extension if not exists pgtap with schema extensions;
select plan(64);

-- An automatic AI call may wait for the morning; here it is always day.
create or replace function private.quiet_now(p_business uuid) returns boolean language sql stable security definer set search_path = '' as 'select false';
create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
create temp table src as select * from public.create_lead_source('99acres', null);
create temp table web as select * from public.create_lead_source('3D website', null);
reset role;
select set_config('request.jwt.claims', '{}', true);
-- What a portal sends to the private address of the source.
create function pg_temp.send(p jsonb) returns text language sql as $$ select result from public.capture_lead((select id from src), (select secret from src), p) $$;
create function pg_temp.lead(p_phone text) returns public.leads language sql as $$ select l from public.leads l where l.phone_e164 = p_phone and l.business_id = '00000000-0000-0000-0000-0000000000a1' order by l.created_at limit 1 $$;
create function pg_temp.open_tasks(p_phone text) returns text language sql as $$
  select coalesce(string_agg(t.title, '; ' order by t.title), 'none') from public.lead_tasks t join public.leads l on l.id = t.lead_id where l.phone_e164 = p_phone and not t.done $$;

-- 1. Names.
create temp table names(n int, sent jsonb, saved text);
insert into names values
  (1, '{}', 'Name not given'), (2, '{"name":""}', 'Name not given'), (3, '{"name":"   "}', 'Name not given'), (4, '{"name":null}', 'Name not given'), (5, '{"name":" - "}', 'Name not given'),
  (6, '{"name":"R"}', 'R.'), (7, '{"name":" r "}', 'r.'), (8, '{"name":"र"}', 'र.'), (9, jsonb_build_object('name', repeat('Long name ', 12)), btrim(left(repeat('Long name ', 12), 80))),
  (10, '{"name":"Om"}', 'Om'), (11, '{"name":" Meera \n  Joshi "}', 'Meera Joshi'), (12, '{"name":"रवि कुमार"}', 'रवि कुमार');
select is(pg_temp.send(sent || jsonb_build_object('phone', '98100000' || lpad(n::text, 2, '0'))), 'created', 'an enquiry is kept with the name ' || sent::text) from names order by n;
select is((select string_agg((pg_temp.lead('+9198100000' || lpad(n::text, 2, '0'))).customer_name, ', ' order by n) from names), (select string_agg(saved, ', ' order by n) from names),
  'each with a name people can read');
select is(pg_temp.send('{"name":"Meera Joshi","phone":"9810000001"}'), 'duplicate', 'the person without a name writes again, now with it');
select is((pg_temp.lead('+919810000001')).customer_name, 'Meera Joshi', 'and the lead gets the name');

-- 2. Phone fields. What could be read before must read the same, so those come first.
create temp table phones(sent text, number text);
insert into phones values
  ('98765 43210', '+919876543210'), ('+91 98765-43210', '+919876543210'), ('09876543210', '+919876543210'), ('919876543210', '+919876543210'), ('0091 98765 43210', '+919876543210'),
  ('p:+919876543210', '+919876543210'), ('Mobile9876543210', '+919876543210'), ('+44 20 7946 0958', '+442079460958'), ('00971 50 123 4567', '+971501234567'),
  ('98765 43210 / 91234 56789', '+919876543210'), ('9876543210, 9123456780', '+919876543210'), ('+91 (0) 98765 43210', '+919876543210'), ('+91-098765-43210', '+919876543210'),
  ('9876543210;', '+919876543210'), ('9876543210 9123456780', '+919876543210'), ('+91 98765 43210 - 91234 56789', '+919876543210'), ('919191234567 9876543210', '+919191234567'),
  ('98765 43210 or 91234 56789', '+919876543210'), ('98765 43210 (WhatsApp)', '+919876543210'), ('9876543210' || chr(10) || '9123456780', '+919876543210'),
  ('+91 +91 98765 43210', '+919876543210'), (chr(8234) || '+91 98765 43210' || chr(8236), '+919876543210'), ('98765–43210', '+919876543210'),
  ('022 2756 1234 / 98765 43210', '+919876543210'), ('+971 50 123 4567, +91 98765 43210', '+971501234567'), ('+1 987 654 3210 / 98765 43210', '+19876543210'), ('+44 (0) 20 7946 0958', '+442079460958'),
  -- refused, as before: too short, too long, letters, wrong Indian numbers
  ('12345', null), ('98765 4321', null), ('98765432101', null), ('call me', null), ('98765abc10', null), ('98765O3210', null), ('9876543210abc', null), ('5876543210', null), ('+91 58765 43210', null), ('+91 98765 4321', null),
  ('022 2756 1234', null), ('12345 / 23456', null), ('415 555 0100', null), ('0000000000', null), ('', null), (null, null);
select is((select string_agg(coalesce(sent, 'null') || ' -> ' || coalesce(private.normalize_phone(sent), 'refused'), ', ') from phones where private.normalize_phone(sent) is distinct from number), null,
  'the first usable number of an untidy phone field is taken, and what cannot be a number is refused');
select is(pg_temp.send('{"name":"Two Numbers","phone":"98100 00101 / 98100 00102","message":"2 BHK please"}'), 'created', 'an enquiry with two numbers in the field is kept');
select is((pg_temp.lead('+919810000101')).requirements ->> 'notes', E'2 BHK please\nPhone as sent: 98100 00101 / 98100 00102', 'and the notes keep both');
select is(pg_temp.send('{"name":"One Number","phone":"+91 (0) 98100-00103"}'), 'created', 'an enquiry with one number, untidily written');
select is((pg_temp.lead('+919810000103')).requirements, '{}'::jsonb, 'needs no note');
select is(pg_temp.send('{"name":"No Number","phone":"98100"}'), 'invalid', 'one without a usable number is refused as before');

-- 3. Projects. The first project of the business (Aaranya Residences) is where an enquiry lands that names none.
insert into public.projects (id, business_id, name, locality, city, created_at) values
  ('00000000-0000-0000-0000-00000000dd01', '00000000-0000-0000-0000-0000000000a1', 'Altair Sky Residences', 'Vashi', 'Navi Mumbai', now() + interval '1 second'),
  ('00000000-0000-0000-0000-00000000dd02', '00000000-0000-0000-0000-0000000000a1', 'Kharghar Horizon Residency', 'Kharghar', 'Navi Mumbai', now() + interval '2 seconds'),
  ('00000000-0000-0000-0000-00000000dd03', '00000000-0000-0000-0000-0000000000a1', 'Saffron Hills', 'Karjat', 'Navi Mumbai', now() + interval '3 seconds'),
  ('00000000-0000-0000-0000-00000000dd04', '00000000-0000-0000-0000-0000000000a1', 'Saffron Court', 'Karjat', 'Navi Mumbai', now() + interval '4 seconds'),
  ('00000000-0000-0000-0000-00000000dd05', '00000000-0000-0000-0000-0000000000a1', 'The Oak', 'Karjat', 'Navi Mumbai', now() + interval '5 seconds');
create temp table named(n int, said text, project text);
insert into named values
  (1, 'Altair Sky Residences', 'Altair Sky Residences'), (2, ' altair sky RESIDENCES ', 'Altair Sky Residences'), (3, 'Altair Sky', 'Altair Sky Residences'), (4, 'AltairSky', 'Altair Sky Residences'),
  (5, 'altair sky residences - Kharghar', 'Altair Sky Residences'), (6, 'Altair-Sky Residences (2 BHK)', 'Altair Sky Residences'), (7, 'Kharghar Horizons', 'Kharghar Horizon Residency'),
  (8, 'Horizon', 'Kharghar Horizon Residency'), (9, '3 BHK in Altair', 'Altair Sky Residences'), (10, 'Altair Heights', 'Altair Sky Residences'), (11, 'saffron hills, karjat', 'Saffron Hills'),
  (12, 'Saffron', null), (13, 'Saffron Heights', null), (14, 'Residences', null), (15, 'Altair or Kharghar', null), (16, 'Sky', null), (17, 'The Address', null), (18, 'Lodha Palava', null),
  (19, 'Riverfront Heights', null);
select pg_temp.send(jsonb_build_object('name', 'Project Test', 'phone', '98100004' || lpad(n::text, 2, '0'), 'project', said)) from named;
select is((select string_agg(said || ' -> ' || p.name || case when a.told then ', not found' else '' end, '; ' order by n) from named, lateral (select pg_temp.lead('+9198100004' || lpad(n::text, 2, '0')) as l) x
    join public.projects p on p.id = (x.l).project_id, lateral (select exists (select 1 from public.timeline_events t where t.lead_id = (x.l).id and t.title like 'Asked about%, which is not one of your projects') as told) a
  where (p.name, a.told) is distinct from (coalesce(project, 'Aaranya Residences'), project is null)), null,
  'a project name written a little differently finds its project; two that fit, or another business''s project, are no match');
select is((pg_temp.lead('+919810000410')).requirements ->> 'notes', 'Asked about “Altair Heights”, taken as Altair Sky Residences', 'when only the first word fits, the lead shows what they wrote');
select is(pg_temp.send('{"name":"Sky Buyer","phone":"9810000201","project":"altair sky residences - Kharghar"}'), 'created', 'an enquiry for "altair sky residences - Kharghar"');
select is((select p.name from public.projects p where p.id = (pg_temp.lead('+919810000201')).project_id) || '|' || (pg_temp.lead('+919810000201')).requirements::text, 'Altair Sky Residences|{}', 'lands on Altair Sky Residences, with nothing to explain');
select is(pg_temp.send('{"name":"Lost Buyer","phone":"9810000202","project":" Lodha  Palava ","message":"Is it ready?"}'), 'created', 'an enquiry for a project nobody here sells is kept');
select is((select p.name from public.projects p where p.id = (pg_temp.lead('+919810000202')).project_id), 'Aaranya Residences', 'on the first project, as before');
select results_eq($$select kind, actor_name, title from public.timeline_events where lead_id = (pg_temp.lead('+919810000202')).id and title like 'Asked about%'$$,
  $$values ('note', 'Lead capture', 'Asked about “Lodha Palava”, which is not one of your projects')$$, 'and the history says what they asked about');
select is((pg_temp.lead('+919810000202')).requirements ->> 'notes', E'Is it ready?\nAsked about “Lodha Palava”, which is not one of your projects', 'and so do the notes');
select pg_temp.send('{"name":"Lost Buyer","phone":"9810000202","project":"Lodha Palava"}');
select is((select count(*)::int from public.timeline_events where lead_id = (pg_temp.lead('+919810000202')).id and title like 'Asked about%'), 1, 'asking again the same day adds no second line');
select is(pg_temp.send('{"name":"No Project","phone":"9810000203","project":" - "}'), 'created', 'an enquiry that names no project');
select is((select count(*)::int from public.timeline_events where lead_id = (pg_temp.lead('+919810000203')).id and title like 'Asked about%'), 0, 'has nothing to explain');

-- Two projects of the same name: a landing page stands for one of them, a portal's text for the older one.
insert into public.projects (id, business_id, name, locality, city, created_at) values
  ('00000000-0000-0000-0000-00000000dd06', '00000000-0000-0000-0000-0000000000a1', 'Saffron Hills', 'Panvel', 'Navi Mumbai', now() + interval '6 seconds');
select is((select result from public.capture_landing_lead('00000000-0000-0000-0000-00000000dd06', '{"name":"Page Visitor","phone":"9810000204"}')) || ', ' || pg_temp.send('{"name":"Portal Buyer","phone":"9810000205","project":"Saffron Hills"}'),
  'created, created', 'two projects are called Saffron Hills');
select is(array[(pg_temp.lead('+919810000204')).project_id, (pg_temp.lead('+919810000205')).project_id],
  array['00000000-0000-0000-0000-00000000dd06', '00000000-0000-0000-0000-00000000dd03']::uuid[], 'an enquiry on a landing page belongs to the project of that page, one from a portal to the older project');

-- A place that is also the first word of a project: the project may be right, and the lead shows what they wrote.
insert into public.projects (id, business_id, name, locality, city, created_at) values
  ('00000000-0000-0000-0000-00000000dd07', '00000000-0000-0000-0000-0000000000a1', 'Panvel Greens', 'Panvel', 'Navi Mumbai', now() + interval '7 seconds');
select pg_temp.send('{"name":"Area Buyer","phone":"9810000206","project":"3 BHK in Panvel"}');
select is((select p.name from public.projects p where p.id = (pg_temp.lead('+919810000206')).project_id) || ': ' || ((pg_temp.lead('+919810000206')).requirements ->> 'notes'),
  'Panvel Greens: Asked about “3 BHK in Panvel”, taken as Panvel Greens', 'an area that is in a project''s name is not taken for it silently');

-- 4. A customer who comes back.
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, created_at) values
  ('00000000-0000-0000-0000-00000000dd14', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000dd05', 'Oak Customer', '+919810000304', 'Walk-in', now() - interval '40 days');
select is(pg_temp.send('{"name":"Oak Customer","phone":"9810000304"}') || ', ' || (select count(*) from public.leads where phone_e164 = '+919810000304'), 'duplicate, 1',
  'a customer of another project who names none this time stays the lead they are');
select is(pg_temp.open_tasks('+919810000304'), 'Enquired again via 99acres. Call them', 'and the salesperson hears about it');
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, owner_id, created_at) values
  ('00000000-0000-0000-0000-00000000dd11', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Old Customer', '+919810000301', 'Walk-in', '00000000-0000-0000-0000-0000000000a5', now() - interval '40 days');
select is(pg_temp.send('{"name":"Old Customer","phone":"9810000301"}'), 'duplicate', 'a lead from 40 days ago enquires again');
select is((select string_agg(title || ' / ' || due || ' / ' || owner_id, ';') from public.lead_tasks where lead_id = '00000000-0000-0000-0000-00000000dd11'),
  'Enquired again via 99acres. Call them / ' || (now() at time zone 'Asia/Kolkata')::date || ' / 00000000-0000-0000-0000-0000000000a5', 'and their salesperson gets a task for today');
select pg_temp.send('{"name":"Old Customer","phone":"9810000301"}');
select is(pg_temp.open_tasks('+919810000301'), 'Enquired again via 99acres. Call them', 'a second enquiry the same day adds nothing');
update public.lead_tasks set done = true where lead_id = '00000000-0000-0000-0000-00000000dd11';
select pg_temp.send('{"name":"Old Customer","phone":"9810000301"}');
select is(pg_temp.open_tasks('+919810000301'), 'none', 'not even after the call is ticked');
update public.lead_tasks set created_at = now() - interval '2 days' where lead_id = '00000000-0000-0000-0000-00000000dd11';
select pg_temp.send('{"name":"Old Customer","phone":"9810000301"}');
select is(pg_temp.open_tasks('+919810000301'), 'Enquired again via 99acres. Call them', 'two days later there is a new task');
select is(pg_temp.send('{"name":"Double Click","phone":"9810000302"}') || ', ' || pg_temp.send('{"name":"Double Click","phone":"9810000302"}'), 'created, duplicate', 'a double click');
select is(pg_temp.open_tasks('+919810000302'), 'none', 'is not a returning customer');
update public.leads set created_at = now() - interval '5 hours' where phone_e164 = '+919810000302';
select pg_temp.send('{"name":"Double Click","phone":"9810000302"}');
select is(pg_temp.open_tasks('+919810000302'), 'Enquired again via 99acres. Call them', 'but the one who writes again five hours later is');
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, created_at) values
  ('00000000-0000-0000-0000-00000000dd12', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'In The File', '+919810000303', 'Walk-in', now() - interval '40 days');
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select is(public.import_leads((select id from src), '[{"name":"In The File","phone":"9810000303"}]') ->> 'duplicate', '1', 'a known lead in an imported file');
reset role;
select set_config('request.jwt.claims', '{}', true);
select is(pg_temp.open_tasks('+919810000303'), 'none', 'makes no task');
select pg_temp.send('{"name":"In The File","phone":"9810000303"}');
select is(pg_temp.open_tasks('+919810000303'), 'Enquired again via 99acres. Call them', 'an enquiry of their own on the same day does');

-- 5. A bot on the website: up to 30 enquiries in 10 minutes are normal; the ones after that are saved, but nothing starts for them.
update public.capture_events set received_at = received_at - interval '11 minutes';  -- the ones above came earlier
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select public.save_calling_provider('bolify');
select public.connect_calling('key_0123456789', '+919876543210', 'https://bolify.invalid');
select * from public.set_bolify_agent('agent_1', 'dialer_1');
reset role;
select * from public.connect_whatsapp('tok_0123456789', 'https://wa.invalid/v1/', '123456');
set local role authenticated;
-- A list imported into the website source is not a flood.
select is(public.import_leads((select id from web), (select jsonb_agg(jsonb_build_object('name', 'Imported', 'phone', '98110001' || lpad(g::text, 2, '0'))) from generate_series(1, 35) g)) ->> 'created', '35', 'a file with 35 website leads is imported');
reset role;
select set_config('request.jwt.claims', '{}', true);
select set_config('fms.quiet', '1', true);
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, created_at) values
  ('00000000-0000-0000-0000-00000000dd13', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Known Buyer', '+919811000300', 'Walk-in', now() - interval '40 days');
select set_config('fms.quiet', '', true);
create function pg_temp.started(p_from text, p_to text) returns text language sql security definer as $$
  select count(distinct l.id) || ' leads, ' || count(distinct a.lead_id) || ' with an AI call, ' || count(distinct m.lead_id) || ' with a message, ' || count(distinct v.lead_id) || ' with a visit, '
      || count(distinct l.id) filter (where l.flow_closed_at is null) || ' in the follow-up cycle'
  from public.leads l left join public.ai_calls a on a.lead_id = l.id left join public.messages m on m.lead_id = l.id left join public.site_visits v on v.lead_id = l.id
  where l.phone_e164 between p_from and p_to $$;
create function pg_temp.flood_tasks() returns text language sql as $$
  select coalesce(string_agg(l.phone_e164 || ': ' || t.title, '; '), 'none') from public.lead_tasks t join public.leads l on l.id = t.lead_id where t.title like 'Many website%' $$;
create function pg_temp.web(n int) returns text language sql as $$
  select result from public.capture_landing_lead('00000000-0000-0000-0000-0000000000a2', jsonb_build_object('name', 'Website Buyer', 'phone', '98110002' || lpad(n::text, 2, '0'), 'email', 'buyer@example.invalid')) $$;
create function pg_temp.book(p_phone text) returns jsonb language sql as $$
  select public.book_landing_visit('00000000-0000-0000-0000-0000000000a2', jsonb_build_object('name', 'Website Buyer', 'phone', p_phone, 'slot',
    public.landing_slots('00000000-0000-0000-0000-0000000000a2') #>> '{slots,0,id}')) $$;
set local role anon;
select is((select string_agg(distinct pg_temp.web(g), ',') from generate_series(1, 40) g), 'created', '40 enquiries in one second are all saved');
reset role;
select is(pg_temp.started('+919811000201', '+919811000230'), '30 leads, 30 with an AI call, 30 with a message, 0 with a visit, 30 in the follow-up cycle', 'the first 30 are treated as always');
select is(pg_temp.started('+919811000231', '+919811000240'), '10 leads, 0 with an AI call, 0 with a message, 0 with a visit, 0 in the follow-up cycle', 'for the others no call, message or follow-up starts');
select is(pg_temp.flood_tasks(), '+919811000231: Many website enquiries at once. Check if they are real, then call them. Automatic calls and messages are paused for them.', 'and one task says so, on the first of them');
set local role anon;
select is((select result from public.capture_landing_lead('00000000-0000-0000-0000-0000000000a2', '{"name":"Known Buyer","phone":"9811000300"}')), 'duplicate', 'a known customer in the middle of it');
reset role;
select is(pg_temp.started('+919811000300', '+919811000300') || ', task: ' || pg_temp.open_tasks('+919811000300'), '1 leads, 0 with an AI call, 0 with a message, 0 with a visit, 1 in the follow-up cycle, task: none', 'is not called by the AI either, and gets no task of their own');
set local role anon;
select is(pg_temp.book('9811000241') - 'slot', '{"result":"no_slots","slots":[],"text":"Thank you. Our team will call you to fix the time."}', 'a visit booking is answered in the usual shape: the team will call');
reset role;
select is(pg_temp.started('+919811000241', '+919811000241'), '1 leads, 0 with an AI call, 0 with a message, 0 with a visit, 0 in the follow-up cycle', 'it is saved as an enquiry, without a visit');
select is((select count(*)::int from public.timeline_events t join public.leads l on l.id = t.lead_id where l.phone_e164 = '+919811000241' and t.title like 'Wanted a visit on %. Not booked: many website enquiries at once'), 1, 'and the history has the time they wanted');
select is((select count(*)::int from public.lead_tasks where title like 'Many website%' or title like 'Landing page: wanted%'), 1, 'there is still one task');
insert into public.lead_sources (business_id, name, secret_hash) values ('00000000-0000-0000-0000-0000000000b1', '3D website', 'x');
select is((select result from public.capture_landing_lead('00000000-0000-0000-0000-0000000000b2', '{"name":"Other Business","phone":"9811000401"}')) || ', ' || pg_temp.flood_tasks(), 'created, ' || pg_temp.flood_tasks(), 'another business''s website is not affected');
select is((select flow_closed_at from public.leads where phone_e164 = '+919811000401'), null, 'its lead is in the follow-up cycle');
update public.capture_events set received_at = received_at - interval '11 minutes';
set local role anon;
select is(pg_temp.web(50) || ', ' || (pg_temp.book('9811000251') ->> 'result'), 'created, booked', 'ten minutes later the website works as always');
reset role;
select is(pg_temp.started('+919811000250', '+919811000251'), '2 leads, 1 with an AI call, 2 with a message, 1 with a visit, 2 in the follow-up cycle', 'with its call, messages and visit');
select is(coalesce(current_setting('fms.quiet', true), '') || coalesce(current_setting('fms.no_task', true), '') || coalesce(current_setting('fms.landing', true), ''), '', 'and no switch is left on for what follows');

select * from finish();
rollback;
