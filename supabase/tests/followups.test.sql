-- Follow-up cycle on real data: each lead knows its cycle stage; a manager's check moves and closes leads; nothing is sent.
begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

create function pg_temp.act_as(uid uuid, aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true) $$;
create temp table ran (lead_id uuid, customer_name text, kind text, to_stage text, reason text);
grant all on ran to authenticated;

-- Seed leads as the owner (a1 = business A, a2 its project; b1/b2 = business B)
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, stage, qualification, owner_id) values
  ('00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Flow Moves', '+919800000001', 'Walk-in', 'acquisition', 'new', null),
  ('00000000-0000-0000-0000-00000000f002', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Flow Not Fit', '+919800000002', 'Walk-in', 'acquisition', 'not_qualified', null),
  ('00000000-0000-0000-0000-00000000f003', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Flow Silent', '+919800000003', 'Walk-in', 'awareness', 'new', '00000000-0000-0000-0000-0000000000a5'),
  ('00000000-0000-0000-0000-00000000f004', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Flow Running', '+919800000004', 'Walk-in', 'awareness', 'new', null),
  ('00000000-0000-0000-0000-00000000f005', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Flow Booked', '+919800000005', 'Walk-in', 'booking', 'qualified', null),
  ('00000000-0000-0000-0000-00000000f007', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Flow Worked On', '+919800000007', 'Walk-in', 'awareness', 'new', null),
  ('00000000-0000-0000-0000-00000000f006', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b2', 'Flow Other Biz', '+919800000006', 'Walk-in', 'acquisition', 'not_qualified', null);

select is((select flow_stage from public.leads where id = '00000000-0000-0000-0000-00000000f001'), 'awareness', 'a new lead starts in Awareness');
select is((select flow_stage from public.leads where id = '00000000-0000-0000-0000-00000000f005'), 'conversion', 'a booked lead starts in Conversion');
select ok((select flow_started_at > now() and flow_started_at <= now() + interval '1 day'
             and to_char(flow_started_at at time zone 'Asia/Kolkata', 'HH24:MI') = '09:00'
           from public.leads where id = '00000000-0000-0000-0000-00000000f001'), 'Day 1 is the next 09:00 India time');

-- Set the scene: one lead's funnel step moved on, one has been silent for 25 days, one booked lead is past its Day 21.
update public.leads set stage = 'sales_conversation' where id = '00000000-0000-0000-0000-00000000f001';
update public.leads set flow_started_at = now() - interval '25 days' where id in ('00000000-0000-0000-0000-00000000f003', '00000000-0000-0000-0000-00000000f005');
update public.leads set flow_started_at = now() - interval '10 days' where id = '00000000-0000-0000-0000-00000000f004';
select set_config('fms.flow', '1', true);  -- so this setup step is not itself stamped as activity
update public.leads set last_activity_at = now() - interval '30 days' where id::text like '00000000-0000-0000-0000-00000000f00%';
update public.leads set flow_started_at = now() - interval '25 days', last_activity_at = now() - interval '2 days' where id = '00000000-0000-0000-0000-00000000f007';
select set_config('fms.flow', '0', true);

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select throws_ok($$select * from public.run_follow_up_cycle()$$, '42501', null, 'an executive cannot run the check');
select throws_ok($$update public.leads set flow_stage = 'conversion' where id = '00000000-0000-0000-0000-00000000f003'$$, '42501', null,
  'nobody writes the cycle columns directly');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3', 'aal1');
select throws_ok($$select * from public.run_follow_up_cycle()$$, '42501', null, 'an admin without the second sign-in step cannot run it');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
insert into ran select * from public.run_follow_up_cycle();
select results_eq($$select customer_name, kind, to_stage, reason from ran order by customer_name$$,
  $$values ('Flow Moves', 'move', 'conversation', 'Now in conversation'),
           ('Flow Not Fit', 'close', null, 'Marked “Not a fit”'),
           ('Flow Silent', 'close', null, 'No reply or activity after Awareness Day 21')$$,
  'the manager''s check moves one lead and closes two; the running and booked leads stay; the other business is untouched');
select is((select flow_stage from public.lead_list where id = '00000000-0000-0000-0000-00000000f001'), 'conversation', 'the list shows the new cycle stage');
select ok((select flow_started_at > now() from public.lead_list where id = '00000000-0000-0000-0000-00000000f001'), 'with a fresh Day 1');
select is((select flow_closed_reason from public.lead_list where id = '00000000-0000-0000-0000-00000000f003'), 'No reply or activity after Awareness Day 21', 'and the closing reason');
select is((select count(*)::int from public.run_follow_up_cycle()), 0, 'a second check changes nothing');
reset role;

select is((select title from public.timeline_events where lead_id = '00000000-0000-0000-0000-00000000f001' and actor_name = 'Follow-up cycle'),
  'Follow-ups: moved to Conversation · Now in conversation', 'the lead''s history says what the cycle did');
select is((select count(*)::int from public.timeline_events where lead_id::text like '00000000-0000-0000-0000-00000000f00%' and kind not in ('created', 'stage', 'edit')),
  0, 'no message of any kind is written');
select is((select count(*)::int from public.leads where id::text like '00000000-0000-0000-0000-00000000f00%' and last_activity_at > now() - interval '1 day'),
  0, 'the check is not lead activity');
select is((select count(*)::int from public.audit_events where action = 'Ran follow-up check' and at = now()), 2, 'one audit line per check (two checks ran), not one per lead');
select is((select flow_closed_at from public.leads where id = '00000000-0000-0000-0000-00000000f006'), null, 'business B''s lead was not touched');
select is((select flow_closed_at from public.leads where id = '00000000-0000-0000-0000-00000000f007'), null, 'a lead the team worked on in this stage is not closed as silent');

-- Reopening
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
select throws_like($$select public.reopen_follow_ups('00000000-0000-0000-0000-00000000f003')$$, '%not found%', 'another executive cannot reopen a colleague''s lead');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select lives_ok($$select public.reopen_follow_ups('00000000-0000-0000-0000-00000000f003')$$, 'the owner reopens their closed lead');
select ok((select flow_closed_at is null and flow_stage = 'awareness' and flow_started_at > now() from public.lead_list where id = '00000000-0000-0000-0000-00000000f003'),
  'it restarts at Awareness Day 1');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select throws_like($$select public.reopen_follow_ups('00000000-0000-0000-0000-00000000f002')$$, '%Not a fit%', 'a "Not a fit" lead is not reopened');
select throws_like($$select public.reopen_follow_ups('00000000-0000-0000-0000-00000000f004')$$, '%still running%', 'nor is one still running');
select throws_like($$select public.reopen_follow_ups('00000000-0000-0000-0000-00000000f006')$$, '%not found%', 'nor another business''s lead');

select * from finish();
rollback;
