-- The personal "Book a visit" link and the e-mail design: what a code shows (never the full name or number), booking for the lead's own
-- project and another one, one coming visit per number, and the button in the e-mail. Rolled back; nothing is sent.
begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

create temp table t (k text primary key, v text);
create temp table ans (k text, a jsonb);
grant all on t, ans to anon;
insert into public.projects (id, business_id, name, locality, city, photo_url, photo_note) values
  ('00000000-0000-0000-0000-00000000e0a9', '00000000-0000-0000-0000-0000000000a1', 'Karnala Test Villas', 'Panvel', 'Navi Mumbai', 'https://homes.example.com/k.jpg', 'Demo project, not for sale.');
insert into public.messaging_connections (business_id, wa_secret_id, wa_api_url, wa_phone_number_id, email_secret_id, email_from, site_url) values
  ('00000000-0000-0000-0000-0000000000a1', vault.create_secret('tok_0123456789', 'visit-links-wa'), 'https://wa.invalid/v1', '123456', vault.create_secret('re_0123456789', 'visit-links-mail'),
   'A <a@example.com>', 'https://homes.example.com');
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, email, source, owner_id) values
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Rohan Deshmukh', '+919830000143', 'rohan@example.com', 'Walk-in', '00000000-0000-0000-0000-0000000000a5'),
  ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Second Buyer', '+919830000144', null, 'Walk-in', null);
insert into t select 'own', private.visit_link('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-0000000000a2');
insert into t select 'other', private.visit_link('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-00000000e0a9');
insert into t select 'second', private.visit_link('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-0000000000a2');
select matches((select v from t where k = 'own'), '^[0-9a-f]{32}$', 'a code is 32 random characters');
select is(private.visit_link('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-0000000000a2'), (select v from t where k = 'own'), 'every message to a lead has the same link');

-- Opening.
set local role anon;
select throws_ok('select * from private.visit_links', '42501', null, 'visitors cannot read the codes');
select throws_ok($$select private.visit_link('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-0000000000a2')$$, '42501', null, 'nor make one');
select is(public.open_visit_link('nope'), '{"result": "unknown"}'::jsonb, 'an unknown code shows nothing');
insert into ans select 'open', public.open_visit_link((select v from t where k = 'other'));
select is((select array[a ->> 'result', a ->> 'firstName', a ->> 'phoneEnd', a #>> '{project,name}', a #>> '{project,photoUrl}', a ->> 'visit'] from ans where k = 'open'),
  array['ok', 'Rohan', '43', 'Karnala Test Villas', 'https://homes.example.com/k.jpg', null], 'a code shows the project, the first name and two digits');
select ok((select a::text !~ 'Deshmukh|983000|rohan@|00000000e001' from ans where k = 'open'), 'and never the full name, the number, the e-mail or the lead');
select cmp_ok((select jsonb_array_length(a -> 'slots') from ans where k = 'open'), '>', 40, 'with the free times of the whole week');
select lives_ok($$select public.open_visit_link((select v from t where k = 'other'))$$, 'it opens again');
reset role;
select is((select count(*)::int from public.timeline_events where lead_id = '00000000-0000-0000-0000-00000000e001' and title = 'Opened the visit page for Karnala Test Villas'), 1,
  'the lead''s history has the first opening, once');
select is((select count(*)::int from public.site_visits where lead_id = '00000000-0000-0000-0000-00000000e001'), 0, 'opening books nothing');

-- Booking for another project than the lead's own.
set local role anon;
select is(public.book_visit_link('nope', now() + interval '2 days') ->> 'result', 'refused', 'an unknown code cannot book');
select is(public.book_visit_link((select v from t where k = 'other'), date_trunc('hour', now()) + interval '2 days 17 minutes') ->> 'result', 'outside_hours', 'nor can a time we do not offer');
insert into ans select 'booked', public.book_visit_link((select v from t where k = 'other'), (select (a #>> '{slots,20,id}')::timestamptz from ans where k = 'open'));
select is((select a ->> 'result' from ans where k = 'booked'), 'booked', 'the customer books a free time');
select is((select (a ->> 'messaged')::boolean from ans where k = 'booked'), false, 'and the page does not promise a WhatsApp that was not sent');
select is(public.book_visit_link((select v from t where k = 'other'), (select (a #>> '{slots,20,id}')::timestamptz from ans where k = 'open')) ->> 'result', 'booked', 'a double tap answers the same');
select is(public.book_visit_link((select v from t where k = 'own'), (select (a #>> '{slots,22,id}')::timestamptz from ans where k = 'open')) #>> '{visit,project}', 'Karnala Test Villas',
  'the link of another card answers with the visit they have');
select is(public.open_visit_link((select v from t where k = 'own')) #>> '{visit,project}', 'Karnala Test Villas', 'and its page shows it');
select matches(public.open_visit_link((select v from t where k = 'own')) #>> '{visit,calendar}', '^https://calendar\.google\.com/calendar/render\?action=TEMPLATE&dates=\d{8}T\d{6}Z/\d{8}T\d{6}Z&text=Site%20visit%3A%20Karnala%20Test%20Villas&location=Karnala%20Test%20Villas%2C%20Panvel%2C%20Navi%20Mumbai$',
  'with a link that adds it to their calendar');
select is(public.open_visit_link((select v from t where k = 'own')) #>> '{visit,canMove}', 'false', 'but it is not moved on another project''s page');
reset role;
select results_eq($$select l.customer_name, l.owner_id, s.booked_via, count(*) over ()::int from public.site_visits s join public.leads l on l.id = s.lead_id where l.phone_e164 = '+919830000143'$$,
  $$values ('Rohan Deshmukh', '00000000-0000-0000-0000-0000000000a5'::uuid, 'WhatsApp', 1)$$, 'one visit, on their lead for that project, with the same salesperson');
select is((select count(*)::int from public.messages m join public.leads l on l.id = m.lead_id where l.phone_e164 = '+919830000143' and m.template = 'welcome' and m.channel = 'whatsapp'), 1,
  'the lead made by booking gets no second welcome');

-- Own project, a full hour, Not a fit, an old link.
set local role anon;
insert into ans select 'open2', public.open_visit_link((select v from t where k = 'second'));
reset role;
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source) select ('00000000-0000-0000-0000-00000000e01' || n)::uuid, '00000000-0000-0000-0000-0000000000a1',
  '00000000-0000-0000-0000-0000000000a2', 'Full ' || n, '+91983000015' || n, 'Walk-in' from generate_series(1, 2) n;
select private.book_visit(('00000000-0000-0000-0000-00000000e01' || n)::uuid, '00000000-0000-0000-0000-0000000000a2', (select (a #>> '{slots,9,id}')::timestamptz from ans where k = 'open2'), null, 'WhatsApp', 'x', 'x', true)
  from generate_series(1, 2) n;
set local role anon;
insert into ans select 'full', public.book_visit_link((select v from t where k = 'second'), (select (a #>> '{slots,9,id}')::timestamptz from ans where k = 'open2'));
select is((select a ->> 'result' from ans where k = 'full'), 'slot_full', 'a time taken meanwhile is refused');
select ok((select jsonb_array_length(a -> 'slots') > 40 and not a -> 'slots' @> jsonb_build_array((select a #> '{slots,9}' from ans where k = 'open2')) from ans where k = 'full'),
  'with the week''s other times');
select is(public.book_visit_link((select v from t where k = 'second'), (select (a #>> '{slots,10,id}')::timestamptz from ans where k = 'open2')) ->> 'result', 'booked', 'another time books, on the lead''s own project');
reset role;
select is((select count(*)::int from public.leads where phone_e164 = '+919830000144'), 1, 'without a second lead');
update private.visit_links set expires_at = now() - interval '1 day' where code = (select v from t where k = 'other');
set local role anon;
select is((select array[a ->> 'result', a #>> '{project,name}', a ->> 'firstName'] from (select public.open_visit_link((select v from t where k = 'other')) as a) x),
  array['expired', 'Karnala Test Villas', null], 'an old link still shows its project, and nobody''s name');
select is(public.book_visit_link((select v from t where k = 'other'), now() + interval '2 days') ->> 'result', 'refused', 'and cannot book');
reset role;

-- The e-mail.
select ok(private.email_html('A & B <Homes>', 'Hi "you"', E'One\n<script>', 'https://x.example/p.jpg"onload=', 'Note', 'Book', 'javascript:alert(1)') !~ '<script>|"onload|javascript:|<Homes>',
  'names and links cannot add anything to the e-mail');
select ok(private.email_html('A', 'H', 'T', null, null, null, null) !~ '<img|<a ', 'without a photo and a link it has neither');
update public.businesses set sending_mode = 'test', test_emails = array['asha@example.com'], test_numbers = '{}' where id = '00000000-0000-0000-0000-0000000000a1';
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, email, source) values
  ('00000000-0000-0000-0000-00000000e003', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000e0a9', 'Asha Rao', '+919830000145', 'asha@example.com', 'Walk-in');
select ok((select b ->> 'html' like '%src="https://homes.example.com/k.jpg"%' and b ->> 'html' like '%Demo project, not for sale.%'
    and b ->> 'html' like '%href="https://homes.example.com/visit/' || (select code from private.visit_links where lead_id = '00000000-0000-0000-0000-00000000e003') || '"%Book a visit%'
    and b ->> 'text' like 'Hi Asha, thank you%' and b ->> 'text' not like '%<%'
  from (select convert_from(body, 'utf8')::jsonb as b from net.http_request_queue where url = 'https://api.resend.com/emails') x),
  'the welcome e-mail has the photo, the note and the personal button, and keeps its plain text');

select * from finish();
rollback;
