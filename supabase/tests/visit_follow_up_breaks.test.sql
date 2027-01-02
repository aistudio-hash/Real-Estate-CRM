-- What broke on site visits, bookings and follow-ups: a passed visit asks how it went, a customer who did not come gets a call,
-- the next step of a booked lead, calendar files with short lines, no visit years away; follow-ups wait while "not interested" is
-- not confirmed and go out in small groups. Simulated mode and a rollback: nothing is sent.
begin;
create extension if not exists pgtap with schema extensions;
select plan(25);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
create function pg_temp.lead(n int) returns uuid language sql as $$ select ('00000000-0000-0000-0000-00000000d' || lpad(n::text, 3, '0'))::uuid $$;
create function pg_temp.new_lead(n int, p_communication text default 'none') returns void language sql as $$
  insert into public.leads (id, business_id, project_id, customer_name, phone_e164, email, source, owner_id, communication)
  values (pg_temp.lead(n), '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Meera Shah', '+919820001' || lpad(n::text, 3, '0'),
    'lead' || n || '@example.invalid', 'Walk-in', '00000000-0000-0000-0000-0000000000a5', p_communication) $$;
-- A visit of lead n that started so long ago (or starts in so long); its id is the lead's.
create function pg_temp.visit(n int, ago interval, p_owner uuid default '00000000-0000-0000-0000-0000000000a6') returns void language sql as $$
  insert into public.site_visits (id, business_id, lead_id, project_id, at, owner_id)
  values (pg_temp.lead(n), '00000000-0000-0000-0000-0000000000a1', pg_temp.lead(n), '00000000-0000-0000-0000-0000000000a2', now() - ago, p_owner) $$;
create function pg_temp.set_visit(n int, p_status text) returns void language sql as $$ update public.site_visits set status = p_status where id = pg_temp.lead(n) $$;
-- The visit tasks of lead n with the visit's own day and hour left out; "done" behind the ticked ones.
create function pg_temp.tasks(n int) returns text[] language sql as $$
  select coalesce(array_agg(replace(t.title, private.visit_label(v.at), '<label>') || case when t.done then ' (done)' else '' end order by t.title), '{}')
  from public.lead_tasks t join public.site_visits v on v.id = t.lead_id where t.lead_id = pg_temp.lead(n) and t.title ~* 'site visit' $$;
create function pg_temp.next_step(n int) returns text language sql as $$ select next_step from public.leads where id = pg_temp.lead(n) $$;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
reset role;
select public.connect_whatsapp_webhook('https://hooks.invalid/webhook/abc123');
select public.connect_email('re_0123456789', 'Aaranya Homes <hello@example.invalid>', 'sales@example.invalid');
set local role authenticated;
reset role;

-- C12. Nobody wrote down how the visit went.
select pg_temp.new_lead(n) from generate_series(1, 9) n;
select pg_temp.visit(1, '2 hours 5 minutes'); select pg_temp.visit(2, '1 hour 55 minutes'); select pg_temp.visit(3, '2 days 23 hours', null); select pg_temp.visit(4, '3 days 1 hour');
select pg_temp.visit(5, '3 hours'); select pg_temp.set_visit(5, 'completed');
update public.site_visits set status = 'confirmed' where id = pg_temp.lead(1);
select private.visit_reminders_tick(); select private.visit_reminders_tick();
select results_eq('select pg_temp.tasks(n) from generate_series(1, 5) n', $$values (array['Site visit on <label>: write down how it went']), ('{}'::text[]),
  (array['Site visit on <label>: write down how it went']), ('{}'), ('{}')$$, 'from 2 hours until 3 days after the start, a visit without an outcome leaves one task');
select results_eq($$select owner_id from public.lead_tasks where lead_id in (pg_temp.lead(1), pg_temp.lead(3)) and title like 'Site visit on %' order by lead_id$$,
  $$values ('00000000-0000-0000-0000-0000000000a6'::uuid), ('00000000-0000-0000-0000-0000000000a5')$$, 'for the visit''s salesperson, else the lead''s');
update public.lead_tasks set done = true where lead_id = pg_temp.lead(1);
select private.visit_reminders_tick();
select is(pg_temp.tasks(1), array['Site visit on <label>: write down how it went (done)'], 'once per visit, also after it was ticked');
select pg_temp.set_visit(3, 'completed');
select is(pg_temp.tasks(3), array['Site visit on <label>: write down how it went (done)'], 'the outcome ticks it');

-- C12. The customer did not come.
select pg_temp.visit(6, '4 hours'); select private.visit_reminders_tick(); select pg_temp.set_visit(6, 'no_show'); select pg_temp.set_visit(6, 'no_show');
select is(pg_temp.tasks(6), array['Did not come to the site visit on <label>. Call to agree a new time', 'Site visit on <label>: write down how it went (done)'],
  'a customer who did not come gets a call');
select is((select owner_id from public.lead_tasks where lead_id = pg_temp.lead(6) and title like 'Did not come%'), '00000000-0000-0000-0000-0000000000a6'::uuid, 'from the visit''s salesperson');
insert into public.lead_tasks (business_id, lead_id, title, due) select '00000000-0000-0000-0000-0000000000a1', pg_temp.lead(6), x, current_date from unnest(array[
  'Book the site visit the customer asked for on the AI call: Saturday', 'AI call agreed a visit on 1 Jan. Check this time with the customer',
  'AI call: the customer asked for a visit on 1 Jan, but one is booked for 2 Jan. Check with them', 'Site visit on Mon 1 Jan, 9 AM: write down how it went', 'Send the brochure']) x;
insert into public.site_visits (business_id, lead_id, project_id, at) values ('00000000-0000-0000-0000-0000000000a1', pg_temp.lead(6), '00000000-0000-0000-0000-0000000000a2', now() + interval '3 days');
select is((select array_agg(title order by title) from public.lead_tasks where lead_id = pg_temp.lead(6) and not done and title not like '%no salesperson%'),
  array['Send the brochure', 'Site visit on Mon 1 Jan, 9 AM: write down how it went'], 'a new visit answers the tasks that asked for one, and no other');
select pg_temp.visit(7, '5 hours'); select pg_temp.set_visit(7, 'no_show'); select pg_temp.set_visit(7, 'completed');
select is(pg_temp.tasks(7), array['Did not come to the site visit on <label>. Call to agree a new time (done)'], 'an outcome after all ticks the call');
select pg_temp.visit(8, '5 hours'); select private.visit_reminders_tick(); select pg_temp.set_visit(8, 'cancelled');
select is(pg_temp.tasks(8), array['Site visit on <label>: write down how it went (done)'], 'a cancelled visit has nothing to write down');

-- C15. Booked: the next step is the booking.
select pg_temp.visit(9, '-1 day');
update public.leads set stage = 'booking' where id = pg_temp.lead(9);
select is(pg_temp.next_step(9), 'Share the booking steps: documents and payment', 'a booked lead''s next step is the booking, not the visit');
select pg_temp.set_visit(9, 'cancelled');
select is(pg_temp.next_step(9), 'Share the booking steps: documents and payment', 'also when its old visit is cancelled');
select is(pg_temp.next_step(8), 'Agree a new visit time', 'any other lead agrees a new time, as before');

-- C16. Calendar files: no line longer than 75 bytes, and joined again they say the same.
update public.projects set name = repeat('आरण्य रेसिडेन्सी ', 8) || 'Z' where id = '00000000-0000-0000-0000-0000000000a2';
create temp table ics as select private.visit_ics(v, false, false, 'a.very.long.address.of.a.customer.who.likes.long.addresses@example.invalid') as f from public.site_visits v where id = pg_temp.lead(9);
select is((select max(octet_length(line)) from ics, regexp_split_to_table(f, E'\r\n') line) <= 75, true, 'every line has at most 75 bytes');
select ok((select position(E'\r\nSUMMARY:Site visit: ' || repeat('आरण्य रेसिडेन्सी ', 8) || E'Z\r\n' in replace(f, E'\r\n ', '')) > 0
  and position('mailto:a.very.long.address.of.a.customer.who.likes.long.addresses@example.invalid' in replace(f, E'\r\n ', '')) > 0 from ics), 'joined again it is the same text');
select is((select f from ics) like E'%\nEND:VCALENDAR\r\n' and (select f from ics) like E'BEGIN:VCALENDAR\r\nVERSION:2.0\r\n%', true, 'short lines are left alone');

-- C17. A visit ten years away.
select pg_temp.new_lead(10);
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
create function pg_temp.book(d date) returns text language plpgsql as $$ declare h text; begin
  perform public.schedule_site_visit(pg_temp.lead(10), '00000000-0000-0000-0000-0000000000a2', d, '11:15', null); return 'booked';
exception when others then get stacked diagnostics h = pg_exception_hint; return sqlerrm || ' ' || h; end $$;
select is(pg_temp.book(((now() at time zone 'Asia/Kolkata')::date + interval '1 year 1 day')::date), 'Pick a date within the next year FIELD:date', 'a visit more than a year away is refused at the date field');
select is(pg_temp.book(((now() at time zone 'Asia/Kolkata')::date + interval '1 year')::date), 'booked', 'a year from today is fine');
reset role;

-- C13, C14. Follow-ups: day 1 of lead n was due n minutes ago (at normal speed).
update public.leads set flow_closed_at = now() where flow_closed_at is null;
create function pg_temp.due(n int, ago interval) returns void language sql as $$
  select set_config('fms.flow', '1', true); update public.leads set flow_started_at = now() - ago where id = pg_temp.lead(n); select set_config('fms.flow', '0', true) $$;
create function pg_temp.sent(from_n int, to_n int) returns int[] language sql as $$
  select coalesce(array_agg(n order by n), '{}') from generate_series(from_n, to_n) n where exists (select 1 from public.messages m where m.lead_id = pg_temp.lead(n) and m.template like 'flow:%') $$;
select pg_temp.new_lead(n) from generate_series(21, 34) n;
select pg_temp.due(n, n * interval '1 minute') from generate_series(21, 34) n;
select private.flow_tick();
select is(pg_temp.sent(21, 34), array[25, 26, 27, 28, 29, 30, 31, 32, 33, 34], 'at most 10 leads in one run, the longest waiting first');
select private.flow_tick();
select is(pg_temp.sent(21, 34), array[21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34], 'the rest in the next one');
select private.flow_tick();
select is((select count(*)::int from public.messages m where m.template like 'flow:%'), 28, 'each once on both channels');
select pg_temp.new_lead(35); select pg_temp.new_lead(36); select pg_temp.due(35, '7 hours 59 minutes'); select pg_temp.due(36, '8 hours 1 minute');
select private.flow_tick();
select is(pg_temp.sent(35, 36), array[35], 'a list that takes hours still goes out the same day, after 8 hours it is too late');
-- Only WhatsApp connected: the e-mails that never go do not hold up the next leads.
update public.messaging_connections set email_secret_id = null where business_id = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.new_lead(n) from generate_series(41, 52) n; select pg_temp.due(n, n * interval '1 minute') from generate_series(41, 52) n;
select private.flow_tick(); select private.flow_tick();
select is(cardinality(pg_temp.sent(41, 52)), 12, 'one channel that is not connected does not block the list');

-- An imported list in test mode (only "skipped" lines) does not take the places of a lead that is really written to.
update public.businesses set sending_mode = 'test', live_for_typed_leads = true where id = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.new_lead(n) from generate_series(71, 95) n; select pg_temp.due(n, n * interval '1 minute') from generate_series(71, 95) n;
update public.leads set entered_by_hand = false where id in (select pg_temp.lead(n) from generate_series(72, 95) n);
select private.flow_tick();
select is((select array_agg(m.status || ' ' || x.c order by m.status) from (select m.status, count(*) c from public.messages m where m.template like 'flow:%' and m.lead_id between pg_temp.lead(71) and pg_temp.lead(95) group by 1) x(status, c), lateral (select x.status) m),
  array['sending 1', 'skipped 24'], 'one live lead behind 24 that only get a skipped line is written to in the same run');
update public.businesses set sending_mode = 'simulated' where id = '00000000-0000-0000-0000-0000000000a1';

-- C13. "Not interested" waits for a person; nobody who may not be contacted is even considered.
select pg_temp.new_lead(61); select pg_temp.new_lead(62); select pg_temp.new_lead(63, 'opted_out'); select pg_temp.due(n, '5 minutes') from generate_series(61, 63) n;
insert into public.lead_tasks (business_id, lead_id, title, due) values ('00000000-0000-0000-0000-0000000000a1', pg_temp.lead(61), 'AI call: not interested. Confirm before closing', current_date),
  ('00000000-0000-0000-0000-0000000000a1', pg_temp.lead(62), 'WhatsApp: not interested. Confirm before closing', current_date);
select private.flow_tick();
select is(pg_temp.sent(61, 63), '{}', 'no follow-up while "not interested" is not confirmed, and none after a stop, also not as a skipped line');
update public.lead_tasks set done = true where lead_id in (pg_temp.lead(61), pg_temp.lead(62));
select private.flow_tick();
select is(pg_temp.sent(61, 63), array[61, 62], 'it goes on when a person ticks the task');

select * from finish();
rollback;
