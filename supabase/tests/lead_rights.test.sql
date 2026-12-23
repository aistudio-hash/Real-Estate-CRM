-- Who may change a lead: a salesperson only their own, never one that nobody owns; and marking a lead Qualified or Not a fit.
begin;
create extension if not exists pgtap with schema extensions;
select plan(42);

-- A call may be refused at night; here it is always day.
create or replace function private.quiet_now(p_business uuid) returns boolean language sql stable security definer set search_path = '' as 'select false';
create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
-- What a call answers: "done", or its hint or error code with the message.
create function pg_temp.try(q text) returns text language plpgsql as $$
declare h text; c text; m text;
begin
  execute q; return 'done';
exception when others then
  get stacked diagnostics h = pg_exception_hint, c = returned_sqlstate, m = message_text;
  return coalesce(nullif(h, ''), c) || ': ' || m;
end $$;

-- Free One and Free Two: nobody's. Mine: exec1.a's. Theirs: exec2.a's. The follow-ups of all are closed.
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, owner_id) values
  ('00000000-0000-0000-0000-00000000db01', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Free One', '+919800000201', 'Walk-in', null),
  ('00000000-0000-0000-0000-00000000db02', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Free Two', '+919800000202', 'Walk-in', null),
  ('00000000-0000-0000-0000-00000000db03', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Mine', '+919800000203', 'Walk-in', '00000000-0000-0000-0000-0000000000a5'),
  ('00000000-0000-0000-0000-00000000db04', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Theirs', '+919800000204', 'Walk-in', '00000000-0000-0000-0000-0000000000a6');
select set_config('fms.flow', '1', true);
update public.leads set flow_closed_at = now(), flow_closed_reason = 'Test' where id::text like '%db0_';
select set_config('fms.flow', '', true);
insert into public.site_visits (id, business_id, lead_id, project_id, at, owner_id) values
  ('00000000-0000-0000-0000-00000000dc01', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000db01', '00000000-0000-0000-0000-0000000000a2', now() + interval '3 days', null),
  ('00000000-0000-0000-0000-00000000dc03', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000db03', '00000000-0000-0000-0000-0000000000a2', now() + interval '3 days', null);
update public.site_visits set owner_id = null where id in ('00000000-0000-0000-0000-00000000dc01', '00000000-0000-0000-0000-00000000dc03');

create function pg_temp.visit_for(lead text) returns text language sql as $$
  select format('select public.schedule_site_visit(%L, %L, (now() at time zone ''Asia/Kolkata'')::date + 5, ''11:00'', null)', '00000000-0000-0000-0000-00000000' || lead, '00000000-0000-0000-0000-0000000000a2') $$;
-- Everything about the leads of this test that a refused call could have changed.
create function pg_temp.state() returns text language sql security definer as $$
  select (select string_agg(l::text, ';' order by l.id) from public.leads l where l.id::text like '%db0_') || (select string_agg(v::text, ';' order by v.id) from public.site_visits v)
    || (select count(*) from public.timeline_events) || '/' || (select count(*) from public.audit_events) || '/' || (select count(*) from public.ai_calls) || '/' || (select count(*) from public.lead_tasks) $$;
-- The AI caller is connected; the sending mode is Simulated, so no call is placed.
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select public.save_calling_provider('bolify');
select public.connect_calling('key_0123456789', '+919876543210', 'https://bolify.invalid');
select * from public.set_bolify_agent('agent_1', 'dialer_1');
reset role;
create temp table before as select pg_temp.state() as s;
grant select on before to authenticated;

-- 1. A salesperson and a lead that nobody owns.
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select is(pg_temp.try(pg_temp.visit_for('db02')), 'NOT_FOUND: Lead not found', 'a salesperson cannot book a visit for a lead that nobody owns');
select is(pg_temp.try($$select public.request_ai_call('00000000-0000-0000-0000-00000000db01')$$), 'NOT_FOUND: Lead not found', 'nor start an AI call to it');
select is(pg_temp.try($$select public.reopen_follow_ups('00000000-0000-0000-0000-00000000db01')$$), 'NOT_FOUND: Lead not found', 'nor reopen its follow-ups');
select is(pg_temp.try($$select public.set_lead_qualification('00000000-0000-0000-0000-00000000db01', 'qualified')$$), 'NOT_FOUND: Lead not found', 'nor mark it');
select is(pg_temp.try($$select public.set_site_visit_status('00000000-0000-0000-0000-00000000dc01', 'cancelled')$$), 'NOT_FOUND: Visit not found', 'nor cancel its visit');
select is(pg_temp.try($$select public.set_lead_qualification('00000000-0000-0000-0000-00000000db04', 'qualified')$$), 'NOT_FOUND: Lead not found', 'nor mark a colleague''s lead');
select is(pg_temp.try($$select public.delete_lead('00000000-0000-0000-0000-00000000db01')$$), 'NOT_FOUND: Lead not found', 'nor remove a lead that nobody owns');
select is(pg_temp.state(), (select s from before), 'and nothing was changed by trying');
select is(pg_temp.try($$select public.set_site_visit_status('00000000-0000-0000-0000-00000000dc03', 'confirmed')$$), 'done', 'a visit without a salesperson is theirs when the lead is');

select public.claim_lead('00000000-0000-0000-0000-00000000db02');
select is(pg_temp.try($$select public.reopen_follow_ups('00000000-0000-0000-0000-00000000db02')$$), 'done', 'after taking the lead they reopen its follow-ups');
select is(pg_temp.try($$select public.set_lead_qualification('00000000-0000-0000-0000-00000000db02', 'qualified')$$), 'done', 'mark it');
select is(pg_temp.try(pg_temp.visit_for('db02')), 'done', 'book a visit');
select is(pg_temp.try($$select public.request_ai_call('00000000-0000-0000-0000-00000000db02')$$), 'done', 'ask for an AI call');
select is(pg_temp.try($$select public.delete_lead('00000000-0000-0000-0000-00000000db02')$$), 'done', 'and remove it');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
select is(pg_temp.try($$select public.reopen_follow_ups('00000000-0000-0000-0000-00000000db01')$$), 'done', 'a manager does all of it without taking the lead');
select is(pg_temp.try($$select public.set_lead_qualification('00000000-0000-0000-0000-00000000db01', 'qualified')$$), 'done', 'marks it');
select is(pg_temp.try($$select public.set_site_visit_status('00000000-0000-0000-0000-00000000dc01', 'cancelled')$$), 'done', 'cancels its visit');
select is(pg_temp.try(pg_temp.visit_for('db01')), 'done', 'books another');
select is(pg_temp.try($$select public.request_ai_call('00000000-0000-0000-0000-00000000db01')$$), 'done', 'asks for an AI call');
select is(pg_temp.try($$select public.delete_lead('00000000-0000-0000-0000-00000000db01')$$), 'done', 'and removes it');

-- 2. Qualified, Not a fit, and back.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
create function pg_temp.mine() returns text language sql as $$
  select qualification || ' / ' || coalesce(requirements ->> 'closeReason', '-') || ' / ' || coalesce(requirements ->> 'notes', '-') from public.leads where id = '00000000-0000-0000-0000-00000000db03' $$;
create function pg_temp.lines() returns text language sql as $$
  select coalesce(string_agg(kind || ': ' || title || coalesce(' (' || body || ')', '') || ' by ' || actor_name, '; ' order by title), '-') from public.timeline_events
  where lead_id = '00000000-0000-0000-0000-00000000db03' and (title like 'Marked%' or title like 'Back to%' or title = 'Details updated') $$;
create function pg_temp.mark(v text, why text default null) returns text language sql as $$
  select pg_temp.try(format('select public.set_lead_qualification(%L, %L, %L)', '00000000-0000-0000-0000-00000000db03', v, why)) $$;
update public.leads set requirements = '{"notes":"2 BHK"}' where id = '00000000-0000-0000-0000-00000000db03';
reset role;
delete from public.timeline_events where lead_id = '00000000-0000-0000-0000-00000000db03';
select set_config('fms.flow', '1', true);
update public.leads set last_activity_at = now() - interval '9 days', flow_closed_at = null, flow_closed_reason = null where id = '00000000-0000-0000-0000-00000000db03';
select set_config('fms.flow', '', true);
set local role authenticated;
select is(pg_temp.mark('maybe'), '22023: Pick Qualified or Not a fit', 'anything else is refused in plain words');
select is(pg_temp.mark(null), '22023: Pick Qualified or Not a fit', 'and so is nothing');
select is(pg_temp.mark('new'), '22023: Pick Qualified or Not a fit', 'and "new"');
select is(pg_temp.mark('qualified', 'not used'), 'done', 'the owner marks the lead Qualified');
select is(pg_temp.mine() || ' | ' || pg_temp.lines(), 'qualified / - / 2 BHK | edit: Marked Qualified by Arjun Mehta', 'it is saved, with one history line in their name');
select ok((select last_activity_at > now() - interval '1 minute' from public.leads where id = '00000000-0000-0000-0000-00000000db03'), 'and counts as work on the lead');
select is(pg_temp.mark('qualified'), 'done', 'marking it again');
select is(pg_temp.lines(), 'edit: Marked Qualified by Arjun Mehta', 'writes nothing');
select is(pg_temp.mark('not_qualified', '  ' || repeat('Budget too low ', 10)), 'done', 'marks it Not a fit with a long reason');
select is(pg_temp.mine(), 'not_qualified / ' || btrim(left(repeat('Budget too low ', 10), 120)) || ' / 2 BHK', 'the reason is kept, 120 letters at most, next to what was there');
select is((select body from public.timeline_events where lead_id = '00000000-0000-0000-0000-00000000db03' and title = 'Marked Not a fit'), btrim(left(repeat('Budget too low ', 10), 120)), 'and is on the history line');
select is(pg_temp.mark('not_qualified', 'Wrong number'), 'done', 'marking it Not a fit again');
select is((select count(*)::int from public.timeline_events where lead_id = '00000000-0000-0000-0000-00000000db03' and title = 'Marked Not a fit'), 1, 'changes and writes nothing');
reset role;
select private.flow_check('00000000-0000-0000-0000-0000000000a1', null);
select is((select flow_closed_reason from public.leads where id = '00000000-0000-0000-0000-00000000db03'), 'Marked “Not a fit”', 'the follow-ups stop by themselves');
set local role authenticated;
select is(pg_temp.try(pg_temp.visit_for('db03')), 'NOT_A_FIT: Mine is marked “Not a fit”. Requalify before booking a visit.', 'and no visit can be booked');
select is(pg_temp.mark('in_progress'), 'done', 'back to in progress');
select is(pg_temp.mine(), 'in_progress / - / 2 BHK', 'takes the reason away and nothing else');
select is((select count(*)::int from public.timeline_events where lead_id = '00000000-0000-0000-0000-00000000db03' and title = 'Back to in progress' and body is null and actor_id = '00000000-0000-0000-0000-0000000000a5'), 1, 'with its own history line');
select is(pg_temp.try($$select public.reopen_follow_ups('00000000-0000-0000-0000-00000000db03')$$), 'done', 'and the follow-ups can be reopened');
select ok(pg_temp.lines() not like '%Details updated%', 'no "Details updated" line next to these');
reset role;
select is((select string_agg(action, ', ' order by action) from public.audit_events where target = 'Mine' and action like '%Marked%' or target = 'Mine' and action like 'Back to%'), 'Back to in progress, Marked Not a fit, Marked Qualified', 'the audit trail has each change once');
set local role anon;
select throws_ok($$select public.set_lead_qualification('00000000-0000-0000-0000-00000000db03', 'qualified')$$, '42501', null, 'a visitor of the website cannot use it');
reset role;

select * from finish();
rollback;
