-- One salesperson is not booked at two projects at once: blocked for customers, a warning for the team. And no visits to a property that is sold.
begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
create function pg_temp.id(x text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-00000000' || x)::uuid $$;
create temp table near as select (now() at time zone 'Asia/Kolkata')::date + 3 as d;
grant select on near to authenticated;
create function pg_temp.at(t text) returns timestamptz language sql stable as $$ select ((select d from near) + t::time) at time zone 'Asia/Kolkata' $$;
create function pg_temp.book(lead text, project text, t text, host text default '00a5', pub boolean default true, via text default 'WhatsApp') returns text language sql as $$
  select result from private.book_visit(pg_temp.id(lead), pg_temp.id(project), pg_temp.at(t), pg_temp.id(host), via, 'Test', 'Site visit booked (test)', pub) $$;
create function pg_temp.free(project text, t text, host text default null) returns boolean language sql as $$
  select free from private.visit_slots(pg_temp.id(project), p_host => pg_temp.id(host)) where slot_at = pg_temp.at(t) $$;

-- Business A: Arjun (00a5) and Priya (00a6) are its sales executives.
insert into public.projects (id, business_id, name) values (pg_temp.id('00c1'), pg_temp.id('00a1'), 'Altair Sky'), (pg_temp.id('00c2'), pg_temp.id('00a1'), 'Karnala Ridge');
insert into public.projects (id, business_id, kind, name) values (pg_temp.id('00d1'), pg_temp.id('00a1'), 'resale', '2 BHK resale, Sai Heights');
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, owner_id)
select pg_temp.id('f20' || n), pg_temp.id('00a1'), pg_temp.id('00a2'), 'Clash Lead ' || n, '+91983000000' || n, 'Walk-in', pg_temp.id('00a5') from generate_series(1, 9) n;

select is(pg_temp.book('f201', '00c1', '16:00'), 'booked', 'Arjun has a visit at 4 PM');
select is(pg_temp.free('00a2', '16:00', '00a5'), false, 'so a customer of Arjun is not offered 4 PM at another project');
select is(pg_temp.free('00a2', '15:00', '00a5'), true, 'but is offered the hour before');
select is(pg_temp.free('00a2', '17:00', '00a5'), true, 'and the hour after');
select is(pg_temp.free('00a2', '16:00', '00a6'), true, 'a customer of Priya is offered 4 PM');
select is(pg_temp.free('00a2', '16:00'), true, 'and so is somebody new, as Priya can host');
select is(pg_temp.book('f202', '00a2', '16:00'), 'slot_full', 'booking it anyway is refused');
select is(pg_temp.book('f202', '00c1', '16:00'), 'booked', 'at the same project Arjun shows both around');
select is(pg_temp.book('f203', '00a2', '16:30', pub => false, via => 'AI call'), 'host_busy', 'the AI call cannot book half an hour later either');

-- The team is told, and decides.
set local role authenticated;
select pg_temp.act_as(pg_temp.id('00a4'));
select throws_ok($$select public.schedule_site_visit(pg_temp.id('f203'), pg_temp.id('00a2'), (select d from near), '16:30', null, false)$$, null,
  'Arjun Mehta already has a visit at Altair Sky on ' || private_label, 'the screen says who is busy, where and when')
from (select to_char(pg_temp.at('16:00') at time zone 'Asia/Kolkata', 'Dy FMDD Mon, FMHH12 AM') as private_label) x;
select lives_ok($$select public.schedule_site_visit(pg_temp.id('f203'), pg_temp.id('00a2'), (select d from near), '16:30', null, true)$$, 'and books when told to');
select lives_ok($$select public.schedule_site_visit(pg_temp.id('f204'), pg_temp.id('00c2'), (select d from near), '16:00', null)$$, 'the API of before this change books as before');
reset role;

-- Moving a visit is not stopped by that same visit.
select is(pg_temp.book('f205', '00a2', '11:00'), 'booked', 'a visit at 11 AM');
select is((select private.move_visit(v, p, pg_temp.at('12:00')) ->> 'result' from public.site_visits v join public.projects p on p.id = v.project_id
  where v.lead_id = pg_temp.id('f205') and v.status = 'scheduled'), 'booked', 'is moved to noon');
select is(pg_temp.free('00c1', '11:00', '00a5'), true, 'and 11 AM is free again');

-- Visits without a host need somebody too.
select is(pg_temp.book('f206', '00c1', '10:00', null), 'booked', 'a visit nobody hosts yet');
select is(pg_temp.free('00a2', '10:00'), true, 'one of the two takes it, the other is free');
select is(pg_temp.book('f207', '00a2', '10:00', null), 'booked', 'so a second one fits');
select is(pg_temp.free('00c2', '10:00'), false, 'a third project does not');
select is(pg_temp.free('00c2', '10:00', '00a5'), false, 'not for a customer of Arjun either');
update public.profiles set status = 'suspended' where id = pg_temp.id('00a6');
select is(pg_temp.book('f208', '00c1', '13:00', null), 'booked', 'a business with one salesperson');
select is(pg_temp.free('00a2', '13:00'), false, 'has one visit at a time, also when nobody is assigned');

-- A lead handed over.
update public.profiles set status = 'active' where id = pg_temp.id('00a6');
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, owner_id)
  values (pg_temp.id('f210'), pg_temp.id('00a1'), pg_temp.id('00a2'), 'Handed Over', '+919830000010', 'Walk-in', pg_temp.id('00a6'));
select is(pg_temp.book('f210', '00a2', '16:00', '00a6'), 'booked', 'Priya has a visit at 4 PM');
update public.leads set owner_id = pg_temp.id('00a5') where id = pg_temp.id('f210');
select ok(exists (select 1 from public.lead_tasks where lead_id = pg_temp.id('f210') and title like 'Two site visits at the same time on %'), 'given to Arjun it leaves a task');

-- Sold or on hold.
select is(pg_temp.free('00d1', '15:00', '00a5'), true, 'a resale property for sale is shown');
update public.projects set status = 'paused' where id = pg_temp.id('00d1');
select is((select count(*)::int from private.visit_slots(pg_temp.id('00d1')) where free), 0, 'on hold it has no free times');
select is(pg_temp.book('f209', '00d1', '15:00'), 'not_available', 'and takes no booking from a customer');
set local role authenticated;
select throws_like($$select public.schedule_site_visit(pg_temp.id('f209'), pg_temp.id('00d1'), (select d from near), '15:00', null, true)$$, '%sold or on hold%', 'nor from the team');
reset role;
select ok((private.booking_answer('not_available', p, null, null) ->> 'text') like '2 BHK resale, Sai Heights is no longer available%', 'the customer is told')
from public.projects p where p.id = pg_temp.id('00d1');

select * from finish();
rollback;
