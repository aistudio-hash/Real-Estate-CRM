-- Performance page: real follow-ups per person, neglected leads, and who sees what.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

create function pg_temp.act_as(uid uuid, aal text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true) $$;
create function pg_temp.lid(n int) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-00000000d' || lpad(n::text, 3, '0'))::uuid $$;
create temp table r (j jsonb);
grant all on r to authenticated;

-- A clean slate for business A, then a known set. Arjun (a5) owns everything unless said otherwise.
delete from public.leads where business_id = '00000000-0000-0000-0000-0000000000a1';
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, stage, qualification, owner_id, created_at)
select pg_temp.lid(n), '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', name, '+9198200001' || lpad(n::text, 2, '0'),
  'Walk-in', stage, qual, owner::uuid, now() - age::interval
from (values
  (1, 'New Fresh', 'acquisition', 'new', '00000000-0000-0000-0000-0000000000a5', '1 minute'),
  (2, 'New Stale', 'acquisition', 'new', '00000000-0000-0000-0000-0000000000a5', '30 hours'),
  (3, 'Old Eight', 'qualification', 'in_progress', '00000000-0000-0000-0000-0000000000a5', '20 days'),
  (4, 'Old Six', 'qualification', 'in_progress', '00000000-0000-0000-0000-0000000000a5', '20 days'),
  (5, 'Nego Four', 'negotiation', 'qualified', '00000000-0000-0000-0000-0000000000a5', '20 days'),
  (6, 'Reassigned', 'qualification', 'in_progress', '00000000-0000-0000-0000-0000000000a6', '20 days'),
  (7, 'Not Fit', 'qualification', 'not_qualified', '00000000-0000-0000-0000-0000000000a5', '20 days'),
  (8, 'Cycle Closed', 'awareness', 'new', '00000000-0000-0000-0000-0000000000a5', '20 days'),
  (9, 'Visit Booked', 'site_visit', 'qualified', '00000000-0000-0000-0000-0000000000a5', '20 days'),
  (10, 'Counted', 'negotiation', 'qualified', '00000000-0000-0000-0000-0000000000a5', '20 days'),
  (11, 'Booked', 'booking', 'qualified', '00000000-0000-0000-0000-0000000000a5', '20 days'),
  (12, 'Priya Stale', 'awareness', 'new', '00000000-0000-0000-0000-0000000000a6', '20 days')
) v(n, name, stage, qual, owner, age);
update public.leads set owner_id = '00000000-0000-0000-0000-0000000000a5' where id = pg_temp.lid(6);  -- handed over just now
update public.leads set flow_closed_at = now() where id = pg_temp.lid(8);
insert into public.site_visits (business_id, lead_id, project_id, at, owner_id, status, booked_via) values
  ('00000000-0000-0000-0000-0000000000a1', pg_temp.lid(9), '00000000-0000-0000-0000-0000000000a2', now() + interval '2 days', '00000000-0000-0000-0000-0000000000a5', 'scheduled', 'Executive'),
  ('00000000-0000-0000-0000-0000000000a1', pg_temp.lid(10), '00000000-0000-0000-0000-0000000000a2', now() - interval '3 days', '00000000-0000-0000-0000-0000000000a5', 'completed', 'AI call');

insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title, meta, at)
select '00000000-0000-0000-0000-0000000000a1', pg_temp.lid(n), kind, actor::uuid, 'x', title, meta::jsonb, now() - age::interval
from (values
  (3, 'note', '00000000-0000-0000-0000-0000000000a5', 'Note', null, '8 days'),
  (4, 'note', '00000000-0000-0000-0000-0000000000a5', 'Note', null, '6 days'),
  (5, 'note', '00000000-0000-0000-0000-0000000000a5', 'Note', null, '4 days'),
  (6, 'note', '00000000-0000-0000-0000-0000000000a6', 'Old owner note', null, '10 days'),
  (10, 'note', '00000000-0000-0000-0000-0000000000a5', 'Note', null, '0 minutes'),
  (10, 'note', '00000000-0000-0000-0000-0000000000a5', 'Remark in Crocodial', null, '0 minutes'),
  (10, 'note', '00000000-0000-0000-0000-0000000000a5', 'Follow-up set for 20 Dec', null, '0 minutes'),
  (10, 'ai_call', '00000000-0000-0000-0000-0000000000a5', 'AI call', null, '0 minutes'),
  (10, 'edit', '00000000-0000-0000-0000-0000000000a5', 'Details updated', null, '0 minutes'),
  (2, 'note', null, 'Automated message', null, '0 minutes'),
  (10, 'stage', '00000000-0000-0000-0000-0000000000a5', 'Moved to Negotiation', '{"from":"qualification","to":"negotiation"}', '0 minutes'),
  (10, 'stage', '00000000-0000-0000-0000-0000000000a5', 'Moved to Awareness', '{"from":"qualification","to":"awareness"}', '0 minutes'),
  (11, 'stage', '00000000-0000-0000-0000-0000000000a5', 'Moved to Booking', '{"from":"negotiation","to":"booking"}', '0 minutes')
) v(n, kind, actor, title, meta, age);

insert into public.crocodial_staff (business_id, employee_id, name, profile_id) values
  ('00000000-0000-0000-0000-0000000000a1', 1, 'Arjun (Crocodial)', '00000000-0000-0000-0000-0000000000a5'),
  ('00000000-0000-0000-0000-0000000000a1', 2, 'Temp Caller', null);
insert into public.crocodial_calls (business_id, call_id, phone_e164, call_type, call_at, duration_seconds, connected, employee_id, lead_id) values
  ('00000000-0000-0000-0000-0000000000a1', 1, '+919820000110', 'outgoing', now(), 90, true, 1, pg_temp.lid(10)),
  ('00000000-0000-0000-0000-0000000000a1', 2, '+919820000110', 'outgoing', now(), 0, false, 1, pg_temp.lid(10)),
  ('00000000-0000-0000-0000-0000000000a1', 3, '+919820000110', 'incoming', now(), 0, false, 1, pg_temp.lid(10)),
  ('00000000-0000-0000-0000-0000000000a1', 4, '+919800000000', 'outgoing', now(), 30, true, 2, null);

set local role authenticated;

-- Kavya, manager of A, sees everyone.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
insert into r select public.team_performance_report(1, null);
select is((select x -> 'followedUp' from r, jsonb_array_elements(j -> 'rows') x where x ->> 'name' = 'Arjun Mehta'), '1'::jsonb,
  'today: one lead followed up, however many notes and calls it had');
select is((select x -> 'notes' from r, jsonb_array_elements(j -> 'rows') x where x ->> 'name' = 'Arjun Mehta'), '2'::jsonb,
  'a note and a Crocodial remark count; "Follow-up set for", AI calls and edits do not');
select is((select x -> 'connected' from r, jsonb_array_elements(j -> 'rows') x where x ->> 'name' = 'Arjun Mehta'), '1'::jsonb, 'one connected call');
select is((select x -> 'attempts' from r, jsonb_array_elements(j -> 'rows') x where x ->> 'name' = 'Arjun Mehta'), '1'::jsonb,
  'an unanswered outgoing call is an attempt, an unanswered incoming one is not');
select is((select x -> 'movedForward' from r, jsonb_array_elements(j -> 'rows') x where x ->> 'name' = 'Arjun Mehta'), '2'::jsonb,
  'forward stage moves count, a move backwards does not');
select is((select x -> 'newLeads' from r, jsonb_array_elements(j -> 'rows') x where x ->> 'name' = 'Arjun Mehta'), '2'::jsonb,
  'new today: the fresh lead and the one handed over');
select is((select jsonb_agg(x ->> 'name' order by x ->> 'name') from r, jsonb_array_elements(j -> 'rows') x), '["Arjun Mehta", "Kavya Rao", "Priya Nair"]'::jsonb,
  'rows for the manager and executives; the business admin owns no open lead so has no row');
select is((select j -> 'unmatched' from r), '[{"employeeId": 2, "name": "Temp Caller", "calls": 1, "connected": 1}]'::jsonb,
  'Crocodial staff not matched to anyone are listed with their calls');
select is((select jsonb_agg(x ->> 'customerName' order by x ->> 'customerName') from r, jsonb_array_elements(j -> 'attention') x),
  '["Nego Four", "New Stale", "Old Eight", "Priya Stale"]'::jsonb,
  'flagged: new and not contacted in 24 hours, 8 days untouched, 4 days in negotiation; not 6 days, handed over, not a fit, cycle closed or visit booked');
select is((select x ->> 'reason' from r, jsonb_array_elements(j -> 'attention') x where x ->> 'customerName' = 'New Stale'), 'new_not_contacted',
  'a message with no person is not a follow-up');
select is((select x -> 'daysUntouched' from r, jsonb_array_elements(j -> 'attention') x where x ->> 'customerName' = 'Old Eight'), '8'::jsonb, 'days since the last follow-up');
select is((select x ->> 'ownerName' from r, jsonb_array_elements(j -> 'attention') x where x ->> 'customerName' = 'Priya Stale'), 'Priya Nair', 'the owner is named');

delete from r;
insert into r select public.team_performance_report(30, null);
select is((select x -> 'followedUp' from r, jsonb_array_elements(j -> 'rows') x where x ->> 'name' = 'Arjun Mehta'), '4'::jsonb,
  '30 days: the four leads Arjun followed up');
select is((select x -> 'visits' from r, jsonb_array_elements(j -> 'rows') x where x ->> 'name' = 'Arjun Mehta'), '1'::jsonb, 'a completed visit he hosted');
select is((select x -> 'aiVisits' from r, jsonb_array_elements(j -> 'rows') x where x ->> 'name' = 'Arjun Mehta'), '1'::jsonb, 'and it was booked by AI');
select is((select x -> 'bookings' from r, jsonb_array_elements(j -> 'rows') x where x ->> 'name' = 'Arjun Mehta'), '1'::jsonb, 'one booking made');
select is((select x -> 'openLeads' from r, jsonb_array_elements(j -> 'rows') x where x ->> 'name' = 'Arjun Mehta'), '8'::jsonb,
  'open leads leave out booked, not a fit and cycle closed');
select is((select x -> 'followedUp' from r, jsonb_array_elements(j -> 'rows') x where x ->> 'name' = 'Priya Nair'), '1'::jsonb,
  'Priya keeps credit for her note on the lead she handed over');
select throws_ok($$select public.team_performance_report(3, null)$$, '22023', null, 'only today, 7 or 30 days');

-- Priya, an executive, sees only herself.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
delete from r;
insert into r select public.team_performance_report(30, null);
select is((select jsonb_agg(x ->> 'name') from r, jsonb_array_elements(j -> 'rows') x), '["Priya Nair"]'::jsonb, 'an executive gets only their own row');
select is((select jsonb_agg(x ->> 'customerName') from r, jsonb_array_elements(j -> 'attention') x), '["Priya Stale"]'::jsonb, 'and only their own flagged leads');
select is((select j -> 'unmatched' from r), '[]'::jsonb, 'and no unmatched Crocodial staff');

-- Business B sees nothing of A.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b5');
delete from r;
insert into r select public.team_performance_report(30, null);
select is((select jsonb_agg(x ->> 'name') from r, jsonb_array_elements(j -> 'rows') x), '["Hetal Shah"]'::jsonb, 'business B sees only its own people');
select ok(not exists (select 1 from r, jsonb_array_elements(j -> 'attention') x where x ->> 'customerName' in ('Old Eight', 'Priya Stale')), 'and none of A''s leads');

select * from finish();
rollback;
