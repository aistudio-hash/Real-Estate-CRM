-- New leads find a salesperson, and one bad row of a file or of the Crocodial sync no longer stops the others.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
create function pg_temp.next_owner() returns text language sql as $$
  select coalesce((select p.full_name from public.profiles p where p.id = private.assign_captured('00000000-0000-0000-0000-0000000000a1')), 'nobody') $$;

-- 1. Sharing leads. Arjun (exec1.a) and Priya (exec2.a) each have 10 leads, the limit of this business; 9 of Arjun's are marked Not a fit.
select set_config('fms.quiet', '1', true);
insert into public.leads (business_id, project_id, customer_name, phone_e164, source, owner_id, qualification, created_at)
select '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Shared ' || g, '+9198200001' || lpad(g::text, 2, '0'), 'Walk-in',
       case when g <= 10 then '00000000-0000-0000-0000-0000000000a5'::uuid else '00000000-0000-0000-0000-0000000000a6' end, case when g between 2 and 10 then 'not_qualified' else 'new' end, now() - interval '9 days'
from generate_series(1, 20) g;
select set_config('fms.quiet', '', true);
update public.businesses set assignment_rule = 'round_robin', max_open_leads = 10 where id = '00000000-0000-0000-0000-0000000000a1';
select is(pg_temp.next_owner(), 'Arjun Mehta', 'leads marked Not a fit do not use up a salesperson''s places');
update public.leads set qualification = 'not_qualified' where customer_name = 'Shared 20';
select is(pg_temp.next_owner(), 'Arjun Mehta', 'the one with fewer open leads comes first');
update public.leads set stage = 'booking' where customer_name between 'Shared 11' and 'Shared 19';
update public.leads set qualification = 'new' where customer_name = 'Shared 20';
update public.leads set created_at = now() - interval '1 day' where customer_name = 'Shared 1';
select is(pg_temp.next_owner(), 'Priya Nair', 'with one open lead each, the one who waited longest has the turn');
update public.leads set qualification = 'not_qualified', created_at = now() where customer_name = 'Shared 2';
update public.leads set created_at = now() - interval '2 days' where customer_name = 'Shared 20';
update public.leads set created_at = now() - interval '3 days' where customer_name = 'Shared 1';
select is(pg_temp.next_owner(), 'Arjun Mehta', 'and a lead that turned out Not a fit was no turn');
update public.businesses set assignment_rule = 'by_project' where id = '00000000-0000-0000-0000-0000000000a1';
select is(pg_temp.next_owner(), 'Arjun Mehta', '"By project" takes turns too, as projects have no owner yet');
update public.businesses set assignment_rule = 'manual' where id = '00000000-0000-0000-0000-0000000000a1';
select is(pg_temp.next_owner(), 'nobody', '"Manual" stays manual');
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select results_eq($$select name, open_leads from public.business_team() where role = 'sales_executive' order by name$$, $$values ('Arjun Mehta', 1), ('Priya Nair', 1)$$,
  'the Team page counts open leads the same way');

-- 2. A file with a row the database refuses, whatever the reason.
create temp table src as select * from public.create_lead_source('99acres', null);
reset role;
create function pg_temp.refuse() returns trigger language plpgsql as $$ begin if new.customer_name = 'Bad Row' then raise exception 'refused'; end if; return new; end $$;
create trigger refuse before insert on public.leads for each row execute function pg_temp.refuse();
create function pg_temp.file(p_rows jsonb) returns text language plpgsql as $$ begin return public.import_leads((select id from src), p_rows)::text; exception when others then return 'stopped: ' || sqlerrm; end $$;
set local role authenticated;
select is(pg_temp.file('[{"name":"Good One","phone":"9820000201"},{"name":"Bad Row","phone":"9820000202"},{"name":"No Phone","phone":"1"},{"name":"Good Two","phone":"9820000203"}]'),
  '{"created": 2, "invalid": 2, "duplicate": 0, "invalidRows": [2, 3]}', 'a row that cannot be saved is skipped and named, the others are saved');
reset role;
drop trigger refuse on public.leads;
select is((select string_agg(customer_name, ', ' order by customer_name) from public.leads where phone_e164 like '+9198200002%'), 'Good One, Good Two', 'both good rows are leads');
select is(coalesce(current_setting('fms.capture', true), '') || coalesce(current_setting('fms.no_task', true), ''), '', 'and no switch is left on');

-- 3. Crocodial: each page has rows nobody can read between good ones.
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source) values
  ('00000000-0000-0000-0000-00000000de01', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Called One', '+919820000301', 'Walk-in');
create function pg_temp.sync(what text, page jsonb) returns text language plpgsql as $$
begin return private.crocodial_apply('00000000-0000-0000-0000-0000000000a1', what, page)::text; exception when others then return 'stopped: ' || sqlerrm; end $$;
select is(pg_temp.sync('employees', '[{"id":1,"name":"Asha"},{"name":"No id"},{"id":"abc","name":"Odd id"},{"id":2,"name":"Binu"}]'), '2', 'an employee without an id is skipped');
select is((select string_agg(name, ', ' order by name) from public.crocodial_staff where business_id = '00000000-0000-0000-0000-0000000000a1'), 'Asha, Binu', 'the others are saved');
select is(pg_temp.sync('call-logs', '[{"id":11,"phone_number":"9820000301","call_at":"2026-12-20T10:00:00Z","duration_seconds":"45.6","connected":true},
  {"id":12,"phone_number":"9820000301","duration_seconds":10},{"id":13,"phone_number":"9820000301","call_at":"soon"},{"id":14,"phone_number":"9820000301","call_at":"2026-12-20T11:00:00Z","duration_seconds":75}]'), '2',
  'a call without a time is skipped');
select is((select string_agg(call_id || ':' || duration_seconds, ', ' order by call_id) from public.crocodial_calls), '11:46, 14:75', 'the others are saved, and "45.6" seconds are 46');
select is((select count(*)::int from public.timeline_events where lead_id = '00000000-0000-0000-0000-00000000de01' and kind = 'call'), 2, 'with their history lines, and none for a skipped call');
select is(pg_temp.sync('recordings', '[{"id":21,"phone_number":"9820000301","recorded_at":"never","recording_url":"https://rec.invalid/a"},
  {"id":22,"phone_number":"9820000301","recorded_at":"2026-12-21T10:00:00Z","duration_seconds":"30.4","recording_url":"https://rec.invalid/b"}]'), '1', 'a recording with an odd time is skipped');
select is((select meta ->> 'durationSec' from public.timeline_events where meta ->> 'crocodial' = 'recording:22'), '30', 'the next one is saved');
select is(pg_temp.sync('remarks', '[{"id":31,"phone_number":"9820000301","remark":"Odd","created_at":"soon"},{"id":32,"phone_number":"9820000301","remark":"Wants 2 BHK"}]'), '1', 'the same for remarks');
select is(pg_temp.sync('followups', '[{"id":41,"phone_number":"9820000301","scheduled_at":"soon"},{"id":42,"phone_number":"9820000301","scheduled_at":"2026-12-25T10:00:00Z"}]'), '1', 'and follow-ups');
create function pg_temp.lock_error() returns trigger language plpgsql as $$ begin raise exception using errcode = 'deadlock_detected'; end $$;
create trigger lock_error before insert on public.crocodial_staff for each row execute function pg_temp.lock_error();
select alike(pg_temp.sync('employees', '[{"id":3,"name":"Chetan"}]'), 'stopped:%', 'a passing problem of the database is not a bad row: the round stops and is tried again');
drop trigger lock_error on public.crocodial_staff;

-- 4. Where leads come from.
select is(private.source_channel('WhatsApp'), 'WhatsApp', 'a lead from WhatsApp is counted as WhatsApp');
select is((select string_agg(n || '=' || private.source_channel(n), ', ') from unnest(array['99acres', 'Meta Ads', '3D website', 'Website chat', 'Reference', 'Walk-in']) n),
  '99acres=Portal, Meta Ads=Ads, 3D website=Website, Website chat=Website, Reference=Referral, Walk-in=Offline', 'and the others as before');

-- 5. Sharing when Arjun has 5,000 booked leads behind him. Every row of a file asks who is next, so the answer must not read his whole history.
set session_replication_role = replica;
insert into public.leads (business_id, project_id, customer_name, phone_e164, source, owner_id, stage, created_at, flow_started_at)
select '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Booked ' || g, '+9198' || lpad((30000000 + g)::text, 8, '0'), 'Walk-in',
       '00000000-0000-0000-0000-0000000000a5', 'booking', now() - make_interval(mins => g), now() from generate_series(1, 5000) g;
set session_replication_role = origin;
analyze public.leads;
update public.businesses set assignment_rule = 'round_robin', max_open_leads = 500 where id = '00000000-0000-0000-0000-0000000000a1';
create function pg_temp.leads_read() returns int language sql volatile as $$ select (seq_tup_read + idx_tup_fetch)::int from pg_stat_xact_user_tables where relid = 'public.leads'::regclass $$;
create temp table so_far as select pg_temp.leads_read() as n;
select isnt(pg_temp.next_owner(), 'nobody', 'booked leads do not use up a salesperson''s places');
select cmp_ok(pg_temp.leads_read() - (select n from so_far), '<', 200, 'and the answer reads only the open leads');

select * from finish();
rollback;
