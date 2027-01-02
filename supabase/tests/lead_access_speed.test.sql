-- With 20,000 leads the lists still open, who sees which lead is exactly as before, and which functions a visitor of the website may call.
begin;
create extension if not exists pgtap with schema extensions;
select plan(34);

create function pg_temp.act_as(uid uuid, aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true) $$;

-- Business A: one lead of each salesperson, one of the manager, one without an owner. Business B: one owned, one without an owner.
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, owner_id) values
  ('00000000-0000-0000-0000-00000000da01', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'A exec1', '+919800000101', 'Walk-in', '00000000-0000-0000-0000-0000000000a5'),
  ('00000000-0000-0000-0000-00000000da02', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'A exec2', '+919800000102', 'Walk-in', '00000000-0000-0000-0000-0000000000a6'),
  ('00000000-0000-0000-0000-00000000da03', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'A manager', '+919800000103', 'Walk-in', '00000000-0000-0000-0000-0000000000a4'),
  ('00000000-0000-0000-0000-00000000da04', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'A nobody', '+919800000104', 'Walk-in', null),
  ('00000000-0000-0000-0000-00000000da05', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b2', 'B exec', '+919800000105', 'Walk-in', '00000000-0000-0000-0000-0000000000b5'),
  ('00000000-0000-0000-0000-00000000da06', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b2', 'B nobody', '+919800000106', 'Walk-in', null);
insert into public.lead_tasks (business_id, lead_id, title, due, owner_id)
select business_id, id, 'Task of ' || customer_name, current_date - 1, '00000000-0000-0000-0000-0000000000a5' from public.leads where business_id = '00000000-0000-0000-0000-0000000000a1';

-- What one signed-in person sees: the table, the list view (with the numbers shown in full), the history lines, the tasks on Home.
create function pg_temp.sees() returns text language sql as $$
  select coalesce((select string_agg(customer_name, ', ' order by customer_name) from public.leads), 'nothing') || ' | '
      || coalesce((select string_agg(customer_name || case when phone like '%•%' then '' else '*' end, ', ' order by customer_name) from public.lead_list), 'nothing') || ' | '
      || (select count(distinct lead_id) from public.timeline_events where kind = 'created') $$;
create function pg_temp.home() returns text language sql as $$
  select coalesce(string_agg(reason, ', ' order by reason) filter (where kind = 'task'), 'nothing') from public.dashboard_attention() $$;
select is((select count(distinct lead_id)::int from public.timeline_events where kind = 'created'), 6, 'every lead has its first history line');

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select is(pg_temp.sees(), 'A exec1, A nobody | A exec1*, A nobody | 2', 'a salesperson sees their own leads and those without an owner, and only their own numbers in full');
select is(pg_temp.home(), 'Task of A exec1, Task of A nobody', 'and on Home only tasks of leads they can open');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
select is(pg_temp.sees(), 'A exec2, A nobody | A exec2*, A nobody | 2', 'the other salesperson sees theirs');
select is(pg_temp.home(), 'nothing', 'and nobody else''s tasks');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
select is(pg_temp.sees(), 'A exec1, A exec2, A manager, A nobody | A exec1, A exec2, A manager*, A nobody | 4', 'a manager sees every lead of the business');
select is(pg_temp.home(), 'Task of A exec1, Task of A exec2, Task of A manager, Task of A nobody', 'and every task');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select is(pg_temp.sees(), 'A exec1, A exec2, A manager, A nobody | A exec1, A exec2, A manager, A nobody | 4', 'and so does the admin');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b5');
select is(pg_temp.sees(), 'B exec, B nobody | B exec*, B nobody | 2', 'the other business sees only its own');
select is(pg_temp.home(), 'nothing', 'and no task of business A');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5', 'aal1');
select is(pg_temp.sees(), 'A exec1, A nobody | A exec1*, A nobody | 2', 'a session without the second step sees the same (signing in needs only the password since 17 Dec)');

select pg_temp.act_as('00000000-0000-0000-0000-000000000001');
select is(pg_temp.sees(), 'A exec1, A exec2, A manager, A nobody, B exec, B nobody | A exec1, A exec2, A manager, A nobody, B exec, B nobody | 6', 'the Super Admin reads every business');
select is(pg_temp.home(), 'nothing', 'and has no tasks of their own');
select public.start_acting('00000000-0000-0000-0000-0000000000a1', 'Access check');
select is(pg_temp.sees(), 'A exec1, A exec2, A manager, A nobody | A exec1, A exec2, A manager, A nobody | 4', 'while acting on behalf of a business, only that one');
select is(pg_temp.home(), 'Task of A exec1, Task of A exec2, Task of A manager, Task of A nobody', 'with its tasks');
select public.stop_acting();

select set_config('request.jwt.claims', '{}', true);
select is(pg_temp.sees(), 'nothing | nothing | 0', 'without a signed-in person there is nothing');
reset role;
update public.profiles set status = 'suspended' where id = '00000000-0000-0000-0000-0000000000a5';
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select is(pg_temp.sees(), 'nothing | nothing | 0', 'a suspended person sees nothing, not even their own leads');
select throws_ok('select * from public.dashboard_attention()', '42501', null, 'and has no Home');
reset role;
update public.profiles set status = 'active' where id = '00000000-0000-0000-0000-0000000000a5';
update public.businesses set status = 'suspended' where id = '00000000-0000-0000-0000-0000000000a1';
set local role authenticated;
select is(pg_temp.sees(), 'nothing | nothing | 0', 'and neither does anyone of a suspended business');
reset role;
update public.businesses set status = 'active' where id = '00000000-0000-0000-0000-0000000000a1';
set local role anon;
select throws_ok('select id from public.lead_list', '42501', null, 'a visitor of the website cannot open the list at all');
reset role;

-- 20,000 leads with history, tasks and visits. The triggers are off, so nothing is assigned, sent or called.
set session_replication_role = replica;
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, owner_id, created_at, last_activity_at, flow_started_at)
select ('10000000-0000-0000-0000-' || lpad(g::text, 12, '0'))::uuid, '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Load ' || g,
       '+9198' || lpad((10000000 + g)::text, 8, '0'), 'Walk-in', case g % 3 when 0 then '00000000-0000-0000-0000-0000000000a5'::uuid when 1 then '00000000-0000-0000-0000-0000000000a6'::uuid end,
       now() - make_interval(mins => g), now() - make_interval(mins => g), now() from generate_series(1, 20000) g;
insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, at)
select business_id, id, k, 'FMS', 'Line', created_at from public.leads, unnest(array['created', 'whatsapp']) k where customer_name like 'Load %';
insert into public.lead_tasks (business_id, lead_id, title, due, owner_id) select business_id, id, 'Call back', current_date - 2, owner_id from public.leads where customer_name like 'Load %' and owner_id is not null;
insert into public.site_visits (business_id, lead_id, project_id, at) select business_id, id, project_id, created_at from public.leads where customer_name like 'Load %' limit 2000;
set session_replication_role = origin;
analyze public.leads, public.timeline_events, public.lead_tasks, public.site_visits;

-- Before, each of these took 7 to 18 seconds, and the database stops a page's query after 8. The limit is wide, for a slow machine.
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select performs_ok('select * from public.lead_list order by last_activity_at desc, created_at desc limit 500', 2000, 'the admin''s Leads page opens in time');
select performs_ok($$select * from public.lead_list where customer_name ilike '%123%' order by last_activity_at desc limit 500$$, 2000, 'and the search');
select performs_ok($$select e.id, (select l.customer_name from public.leads l where l.id = e.lead_id) from public.timeline_events e where e.kind = 'whatsapp' order by e.at desc limit 300$$, 2000, 'and the Inbox');
select performs_ok($$select e.id, (select l.customer_name from public.leads l where l.id = e.lead_id) from public.timeline_events e where e.kind = 'created' or e.title like 'Replied%' order by e.at desc limit 20$$, 2000, 'and the bell');
select performs_ok('select * from public.site_visits order by at desc limit 1000', 2000, 'and Site visits');
select performs_ok('select * from public.dashboard_attention()', 2000, 'and Home');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select performs_ok('select * from public.lead_list order by last_activity_at desc, created_at desc limit 500', 2000, 'a salesperson''s Leads page opens in time');
select performs_ok($$select e.id, (select l.customer_name from public.leads l where l.id = e.lead_id) from public.timeline_events e where e.kind = 'whatsapp' order by e.at desc limit 300$$, 2000, 'and their Inbox');
select is((select count(*)::int from public.lead_list where customer_name like 'Load %'), 13333, 'with their own leads and those without an owner, no others');

reset role;

-- The only functions of the database that somebody without signing in may call. They check a secret, or belong to the website.
select is((select string_agg(p.proname, ', ' order by p.proname) from pg_proc p where p.pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'execute')),
  'book_landing_visit, book_visit_link, brand_by_link, capture_landing_lead, capture_lead, landing_slots, move_visit_link, open_client_onboarding, open_visit_link, receive_ai_call_report, receive_whatsapp_event, save_client_onboarding, set_project_website, whatsapp_book, whatsapp_result, whatsapp_slots',
  'a visitor may call these functions and no others (a new function must be closed to "public" and "anon", or be added here on purpose)');
select is((select count(*)::int from pg_proc p where p.pronamespace = 'public'::regnamespace and has_function_privilege('authenticated', p.oid, 'execute')
    and p.proname in ('connect_client_email', 'connect_client_whatsapp', 'create_lead_source', 'deactivate_lead_source', 'disconnect_client_channel', 'lead_source_stats',
      'messaging_connection', 'record_ai_call_outcome', 'request_ai_call', 'sending_settings', 'set_bolify_agent', 'set_live_for_typed_leads', 'set_sending_mode', 'set_test_emails')), 14,
  'signed-in people keep the 14 that were closed');
select is((select count(*)::int from pg_proc p where p.pronamespace = 'public'::regnamespace and has_function_privilege('authenticated', p.oid, 'execute')
    and p.proname in ('connect_email', 'connect_whatsapp', 'connect_whatsapp_webhook', 'disconnect_messaging')), 0, 'a client''s people no longer connect accounts');
set local role anon;
select throws_ok('select * from public.messaging_connection()', '42501', 'permission denied for function messaging_connection', 'a visitor is stopped at the door');
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select lives_ok('select * from public.messaging_connection()', 'the admin is not');
reset role;

select * from finish();
rollback;
