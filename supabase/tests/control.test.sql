-- Tasks, project updates, client requests, feature switches, a client's look and the set-up tasks of a new client. Rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000e1', 'leena@amuwa.test'), ('00000000-0000-0000-0000-0000000000e2', 'isha@amuwa.test'),
  ('00000000-0000-0000-0000-0000000000e3', 'farhan@amuwa.test'), ('00000000-0000-0000-0000-0000000000e4', 'left@amuwa.test'), ('00000000-0000-0000-0000-0000000000b3', 'admin.b@demo.test');
insert into public.profiles (id, full_name, role, amuwa_access) values ('00000000-0000-0000-0000-0000000000e1', 'Leena', 'super_admin', 'billing'),
  ('00000000-0000-0000-0000-0000000000e2', 'Isha', 'super_admin', 'projects'), ('00000000-0000-0000-0000-0000000000e3', 'Farhan', 'super_admin', 'projects'), ('00000000-0000-0000-0000-0000000000e4', 'Left', 'super_admin', 'full');
insert into public.profiles (id, business_id, full_name, role) values ('00000000-0000-0000-0000-0000000000b3', '00000000-0000-0000-0000-0000000000b1', 'Admin of B', 'business_admin');
insert into public.amuwa_clients values ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000b1');

create function pg_temp.act_as(uid text, aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000' || uid, 'role', 'authenticated', 'aal', aal)::text, true) $$;
create function pg_temp.id(x text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000000' || x)::uuid $$;
create function pg_temp.task(p_title text) returns uuid language sql security definer as $$ select id from public.work_tasks where title = p_title $$;
create function pg_temp.req(p_title text) returns uuid language sql security definer as $$ select id from public.client_requests where title = p_title $$;
create function pg_temp.titles() returns text language sql as $$ select coalesce(string_agg(t ->> 'title', ', ' order by t ->> 'title'), '-') from jsonb_array_elements(public.work_tasks()) t $$;
create function pg_temp.stage(p_title text) returns text language sql as $$ select r ->> 'stage' from jsonb_array_elements(public.my_requests()) r where r ->> 'title' = p_title $$;
grant execute on all functions in schema pg_temp to authenticated;
set local role authenticated;

-- ── Nobody else gets in ──
create temp table amuwa_only as select * from (values
  ('work_people', 'select public.work_people()'), ('work_tasks', 'select public.work_tasks()'), ('project_updates', 'select public.project_updates()'),
  ('save_task', 'select public.save_task(null, null, ''Sneaky'', '''', null, ''todo'', ''normal'', null)'), ('set_task_status', 'select public.set_task_status(gen_random_uuid(), ''done'')'),
  ('add_task_note', 'select public.add_task_note(gen_random_uuid(), ''x'')'), ('post_project_update', 'select public.post_project_update(pg_temp.id(''a1''), ''on_track'', ''Sneaky'')'),
  ('all_requests', 'select public.all_requests()'), ('answer_request', 'select public.answer_request(gen_random_uuid(), ''accept'', null, '''', null)'),
  ('set_feature', 'select public.set_feature(''inbox'', ''everyone'', ''{}'')'), ('save_brand', 'select public.save_brand(pg_temp.id(''a1''), null, null)')) v(name, call);
create temp table client_only as select * from (values ('ask_request', 'select public.ask_request(''change'', ''Sneaky one'', '''')'), ('decide_request', 'select public.decide_request(gen_random_uuid(), true)')) v(name, call);
select pg_temp.act_as('a3');
select throws_ok(call, '42501', null, 'a client''s admin: ' || name) from amuwa_only;
select pg_temp.act_as('a4');
select throws_ok(call, '42501', null, 'a manager: ' || name) from (table amuwa_only union all table client_only) x;
select throws_ok('select public.my_requests()', '42501', null, 'a manager does not read the requests');
select pg_temp.act_as('a5');
select throws_ok(call, '42501', null, 'a salesperson: ' || name) from (table amuwa_only union all table client_only) x;
select pg_temp.act_as('e1');
select throws_ok(call, '42501', null, 'a billing person: ' || name) from (table amuwa_only union all table client_only) x;
select pg_temp.act_as('01', 'aal1');
select throws_ok(call, '42501', null, 'only a password: ' || name) from (table amuwa_only union all table client_only) x;
select throws_ok('select public.feature_list()', '42501', null, 'only a password: the feature rules');
select pg_temp.act_as('e2');
select throws_ok(call, '42501', null, 'a projects person: ' || name) from amuwa_only where name in ('all_requests', 'answer_request', 'set_feature', 'save_brand');
select throws_ok(call, '42501', null, 'a projects person is not a client: ' || name) from client_only;
select throws_ok('select * from public.' || t, '42501', null, 'nobody reads the table ' || t) from unnest(array['work_tasks', 'work_notes', 'project_updates', 'client_requests', 'feature_rules', 'feature_clients', 'client_brands']) t;
set local role anon;
select throws_ok(call, '42501', null, 'without signing in: ' || call) from unnest(array['select public.work_tasks()', 'select public.my_requests()', 'select public.feature_list()', 'select public.client_brand()', 'select public.work_people()']) call;
set local role authenticated;

-- ── Tasks ──
select pg_temp.act_as('01');
select lives_ok($$select public.save_task(null, pg_temp.id('a1'), 'Task of A', 'More', pg_temp.id('e2'), 'todo', 'high', current_date)$$, 'a task for a client');
select lives_ok($$select public.save_task(null, pg_temp.id('b1'), 'Task of B', '', pg_temp.id('e3'), 'doing', 'normal', null)$$, 'and for another');
select lives_ok($$select public.save_task(null, null, 'Own work', '', null, 'todo', 'low', null)$$, 'and Amuwa''s own');
select throws_ok($$select public.save_task(null, pg_temp.id('b1'), 'Task', '', pg_temp.id('e2'), 'todo', 'low', null)$$, '22023', null, 'not to somebody who does not have this client');
select throws_ok($$select public.save_task(null, null, 'Task', '', pg_temp.id('e1'), 'todo', 'low', null)$$, '22023', null, 'not to a billing person');
select throws_ok($$select public.save_task(null, null, 'Task', '', pg_temp.id('a3'), 'todo', 'low', null)$$, '22023', null, 'not to somebody at a client');
select throws_ok($$select public.save_task(null, null, 'Task', '', null, 'doing', 'low', null)$$, '22023', null, 'it does not start without a person');
select throws_ok($$select public.set_task_status(pg_temp.task('Own work'), 'done')$$, '22023', null, 'nor by moving it');
select is(pg_temp.titles(), 'Own work, Task of A, Task of B', 'full access sees every task');
select pg_temp.act_as('e2');
select is(pg_temp.titles(), 'Own work, Task of A', 'a projects person those of their clients, and Amuwa''s own');
select throws_ok($$select public.set_task_status(pg_temp.task('Task of B'), 'done')$$, 'P0001', 'Task not found', 'somebody else''s task is not there');
select throws_ok($$select public.add_task_note(pg_temp.task('Task of B'), 'x')$$, 'P0001', 'Task not found', 'not for a note either');
select throws_ok($$select public.save_task(pg_temp.task('Task of B'), pg_temp.id('a1'), 'Taken over', '', null, 'todo', 'low', null)$$, 'P0001', 'Task not found', 'nor to pull it over to their own client');
select throws_ok($$select public.save_task(pg_temp.task('Task of A'), pg_temp.id('b1'), 'Pushed', '', null, 'todo', 'low', null)$$, '42501', null, 'nor to push one of theirs away');
select lives_ok($$select public.set_task_status(pg_temp.task('Task of A'), 'doing')$$, 'their own moves');
select lives_ok($$select public.add_task_note(pg_temp.task('Task of A'), ' Called them ')$$, 'and takes a note');
select is((select t #>> '{notes,0,by}' || ': ' || (t #>> '{notes,0,text}') from jsonb_array_elements(public.work_tasks()) t where t ->> 'title' = 'Task of A'), 'Isha: Called them', 'with the name of who wrote it');
select is((select string_agg(concat_ws(' ', p ->> 'name', p ->> 'email', p ->> 'clientIds'), ' | ' order by p ->> 'name') from jsonb_array_elements(public.work_people()) p where p ->> 'name' in ('Isha', 'Farhan')),
  'Farhan  [] | Isha  ["00000000-0000-0000-0000-0000000000a1"]', 'the people list has no address, and no client that is not theirs');
select lives_ok($$select public.post_project_update(pg_temp.id('a1'), 'on_track', 'All fine here')$$, 'an update of their client');
select throws_ok($$select public.post_project_update(pg_temp.id('b1'), 'on_track', 'All fine here')$$, '42501', null, 'not of another');
select pg_temp.act_as('e3');
select is(public.project_updates(), '[]'::jsonb, 'and the other person does not read it');
select pg_temp.act_as('01');
select public.save_task(null, null, 'Of somebody who left', '', pg_temp.id('e4'), 'doing', 'low', null);
reset role;
update public.profiles set status = 'suspended' where id = pg_temp.id('e4');
set local role authenticated;
select lives_ok($$select public.save_task(pg_temp.task('Of somebody who left'), null, 'Of somebody who left', 'Changed', pg_temp.id('e4'), 'doing', 'low', null)$$, 'somebody who left keeps the old task');
select throws_ok($$select public.save_task(null, null, 'New one', '', pg_temp.id('e4'), 'todo', 'low', null)$$, '22023', null, 'but gets no new one');
reset role;
select lives_ok($$delete from auth.users where id = pg_temp.id('e4')$$, 'removing a person');
select is((select status || ' ' || coalesce(assignee_id::text, 'nobody') from public.work_tasks where title = 'Of somebody who left'), 'doing nobody', 'leaves the task');
set local role authenticated;

-- ── Requests ──
select pg_temp.act_as('a3');
select lives_ok($$select public.ask_request('change', 'Show the parking slot', 'One field')$$, 'the admin of A asks');
select public.ask_request('addon', 'A website in Marathi', ''), public.ask_request('problem', 'Two wrong leads', ''), public.ask_request('feature', 'Too dear for us', '');
select throws_ok($$select public.ask_request('change', 'Hi', '')$$, '23514', null, 'a request says something');
select pg_temp.act_as('b3');
select is(public.my_requests(pg_temp.id('a1')), '[]'::jsonb, 'the admin of B reads none of A, whatever it asks for');
select throws_ok($$select public.decide_request(pg_temp.req('Show the parking slot'), true)$$, 'P0001', 'Request not found', 'and answers none');
select pg_temp.act_as('01');
select throws_ok($$select public.answer_request(pg_temp.req('A website in Marathi'), 'price', 12000, '', null)$$, '22023', 'Start the package of this client first, so the price can go on a bill', 'no price without a package');
select public.renew_package(pg_temp.id('a1'), current_date, current_date + 30, 30000, current_date + 7);
select throws_ok($$select public.answer_request(pg_temp.req('A website in Marathi'), 'price', null, '', null)$$, '22023', null, 'a price has an amount');
select throws_ok($$select public.answer_request(pg_temp.req('A website in Marathi'), 'decline', null, 'no', null)$$, '22023', null, 'a no has a reason');
select throws_ok($$select public.answer_request(pg_temp.req('A website in Marathi'), 'price', 12000, '', pg_temp.id('e3'))$$, '22023', null, 'work goes to somebody who has this client');
select throws_ok($$select public.answer_request(pg_temp.req('A website in Marathi'), 'price', 12000, '', null)$$, '22023', 'Choose who does it. The work starts as soon as the client says yes', 'a price needs a person');
select lives_ok($$select public.answer_request(pg_temp.req('A website in Marathi'), 'price', 12000, 'Within a week', pg_temp.id('e2'))$$, 'a price');
select lives_ok($$select public.answer_request(pg_temp.req('Two wrong leads'), 'accept', null, '', null)$$, 'a yes');
select lives_ok($$select public.answer_request(pg_temp.req('Show the parking slot'), 'decline', null, 'It is there already', null)$$, 'a no');
select lives_ok($$select public.answer_request(pg_temp.req('Too dear for us'), 'price', 900000, '', pg_temp.id('01'))$$, 'another price');
select throws_ok($$select public.answer_request(pg_temp.req('Two wrong leads'), 'accept', null, '', null)$$, '22023', 'This request is already answered', 'one answer');
select ok(pg_temp.task('Two wrong leads') is not null and pg_temp.task('A website in Marathi') is null, 'a yes is a task; a price is not one yet');
select lives_ok($$select * from public.start_acting(pg_temp.id('a1'), 'Helping the client')$$, 'somebody at Amuwa acts for the client');
select throws_ok($$select public.decide_request(pg_temp.req('A website in Marathi'), true)$$, '42501', null, 'and cannot say yes to Amuwa''s own price');
select throws_ok($$select public.ask_request('change', 'In their name', '')$$, '42501', null, 'nor ask in the client''s name');
select ok(jsonb_array_length(public.my_requests()) = 4, 'but reads the page');
select public.stop_acting();
select pg_temp.act_as('a3');
select is((select array_agg(distinct k order by k) from jsonb_array_elements(public.my_requests()) r, jsonb_object_keys(r) k), array['businessId', 'details', 'id', 'kind', 'on', 'price', 'reply', 'stage', 'title'], 'the client reads no task and nobody''s name');
select is(pg_temp.stage('A website in Marathi') || ' ' || pg_temp.stage('Two wrong leads') || ' ' || pg_temp.stage('Show the parking slot'), 'price working declined', 'and how far each is');
select lives_ok($$select public.decide_request(pg_temp.req('A website in Marathi'), true)$$, 'yes to the price');
select throws_ok($$select public.decide_request(pg_temp.req('A website in Marathi'), true)$$, '22023', 'This request has no price to answer', 'a second press does nothing');
select lives_ok($$select public.decide_request(pg_temp.req('Too dear for us'), false)$$, 'no to the other');
select is(pg_temp.stage('A website in Marathi') || ' ' || pg_temp.stage('Too dear for us'), 'working refused', 'both are answered');
reset role;
select is((select string_agg(concat_ws(' ', e.kind, e.amount, e.due - e.on_day, e.note, p.full_name), ', ') from public.bill_entries e join public.profiles p on p.id = e.created_by where e.kind = 'other'),
  'other 12000 7 A website in Marathi ' || (select full_name from public.profiles where id = pg_temp.id('a3')), 'one bill, a week to pay, in the name of who said yes');
select is((select count(*)::int || ' ' || min(assignee_id::text) || ' ' || min(due - private.today_ist()) from public.work_tasks where title = 'A website in Marathi'), '1 ' || pg_temp.id('e2') || ' 7', 'and one task, for the person chosen before, due in a week');
select is((select due from public.work_tasks where title = 'Two wrong leads'), null, 'work without a price gets no date by itself');
set local role authenticated;
select pg_temp.act_as('e2');
select throws_ok($$select public.save_task(pg_temp.task('A website in Marathi'), null, 'Hidden', '', null, 'todo', 'low', null)$$, '22023', null, 'the task stays with the client who asked');
select public.set_task_status(pg_temp.task('A website in Marathi'), 'done');
select pg_temp.act_as('a3');
select is(pg_temp.stage('A website in Marathi'), 'done', 'the client sees when it is done');
select is((select count(*)::int from public.audit_events where action ~* 'task|request|price|look|project update'), 0, 'the client''s own log says nothing of all this');
select lives_ok($$select public.ask_request('change', 'Request number ' || i, '') from generate_series(1, 20) i$$, 'twenty may wait');
select throws_ok($$select public.ask_request('change', 'One too many', '')$$, '22023', null, 'not more');

-- ── Feature switches ──
select is(public.feature_list(), '[]'::jsonb, 'without a rule everything is open');
select pg_temp.act_as('01');
select throws_ok($$select public.set_feature('inbox', 'chosen', '{}')$$, '22023', null, 'chosen means at least one client');
select throws_ok($$select public.set_feature('leads', 'amuwa', '{}')$$, '23514', null, 'leads can never be switched off');
select public.set_feature('inbox', 'chosen', array[pg_temp.id('b1')]), public.set_feature('performance', 'amuwa', '{}'), public.set_feature('automations', 'everyone', '{}');
select is((select string_agg(concat_ws(' ', r ->> 'feature', r ->> 'rollout', r ->> 'clientIds'), ', ' order by r ->> 'feature') from jsonb_array_elements(public.feature_list()) r),
  'automations everyone [], inbox chosen ["00000000-0000-0000-0000-0000000000b1"], performance amuwa []', 'full access reads the rules');
select pg_temp.act_as('a5');
select is((select string_agg(concat_ws(' ', r ->> 'feature', r ->> 'rollout', r ->> 'clientIds'), ', ' order by r ->> 'feature') from jsonb_array_elements(public.feature_list()) r),
  'inbox chosen [], performance chosen []', 'a client learns only what it does not have, and of no other client');
select pg_temp.act_as('b5');
select is((select string_agg(r ->> 'feature', ',') from jsonb_array_elements(public.feature_list()) r), 'performance', 'the chosen client has it');
select pg_temp.act_as('e2');
select is((select r ->> 'clientIds' from jsonb_array_elements(public.feature_list()) r where r ->> 'feature' = 'inbox'), '[]', 'a projects person does not learn of a client that is not theirs');
select pg_temp.act_as('e3');
select public.start_acting(pg_temp.id('b1'), 'Helping the client');
select is((select r ->> 'clientIds' from jsonb_array_elements(public.feature_list()) r where r ->> 'feature' = 'inbox'), '["00000000-0000-0000-0000-0000000000b1"]', 'and still sees their own while acting for it');
select public.stop_acting();
select pg_temp.act_as('01');
select public.set_feature('inbox', 'everyone', '{}');
reset role;
select is((select count(*)::int from public.feature_clients), 0, 'open to everyone again');

-- ── A client's look ──
insert into public.businesses (id, name, city) values (pg_temp.id('c1'), 'Twin Homes', 'Pune'), (pg_temp.id('c2'), 'Twin Homes', 'Thane'), (pg_temp.id('c3'), 'घर', 'Pune');
select is((select count(distinct link)::int from public.client_brands where link ~ '^twin-homes-[0-9a-f]{8}$'), 2, 'a new client gets a link of its own, also with a name that exists');
select ok((select link ~ '^client-[0-9a-f]{8}$' from public.client_brands where business_id = pg_temp.id('c3')), 'also with a name in another script');
select is((select count(*) from public.client_brands), (select count(*) from public.businesses), 'every client has one');
select set_config('test.link', (select link from public.client_brands where business_id = pg_temp.id('a1')), true);
set local role authenticated;
select pg_temp.act_as('01');
select lives_ok($$select public.save_brand(pg_temp.id('a1'), '#8A3B12', 'data:image/png;base64,iVBORw0KGgo=')$$, 'a colour and a logo');
select throws_ok($$select public.save_brand(pg_temp.id('a1'), 'red', null)$$, '23514', null, 'a colour is a colour');
select throws_ok($$select public.save_brand(pg_temp.id('a1'), null, 'https://example.com/logo.png')$$, '23514', null, 'a logo is a picture, not an address');
select throws_ok($$select public.save_brand(pg_temp.id('a1'), null, 'data:text/html;base64,PHNjcmlwdD4=')$$, '23514', null, 'nor a page');
select throws_ok($$select public.save_brand(pg_temp.id('a1'), null, 'data:image/png;base64,' || repeat('A', 420000))$$, '23514', null, 'nor too big');
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select is(public.brand_by_link(current_setting('test.link')) - 'link', '{"name": "Aaranya Developers", "colour": "#8a3b12", "logo": "data:image/png;base64,iVBORw0KGgo="}'::jsonb, 'whoever has the link sees the look and nothing else');
select is(public.brand_by_link('aaranya-developers'), null, 'trying a name tells nothing');
set local role authenticated;
select pg_temp.act_as('a5');
select is(public.client_brand(pg_temp.id('b1')) ->> 'name', 'Aaranya Developers', 'everybody at a client gets its own look, whatever they ask for');
select pg_temp.act_as('e2');
select throws_ok($$select public.client_brand(pg_temp.id('b1'))$$, '42501', null, 'a projects person not that of another client');

-- ── From the onboarding form to a client with its set-up tasks ──
reset role;
insert into private.client_onboardings (id, code, answers, sent_at) values (pg_temp.id('d1'), 'form-one', '{}', now()), (pg_temp.id('d2'), 'form-two', '{}', now()), (pg_temp.id('d3'), 'form-three', '{}', now());
insert into storage.objects (bucket_id, name) values ('client-onboarding', 'form-one/a.pdf'), ('client-onboarding', 'form-two/b.pdf'), ('client-onboarding', 'form-three/c.pdf');
create function pg_temp.form(p_name text, p_more jsonb) returns jsonb language sql as $$ select jsonb_build_object('name', p_name, 'city', 'Pune', 'legalName', p_name, 'plan', 'Standard', 'ownerName', 'Owner One',
  'ownerEmail', lower(replace(p_name, ' ', '.')) || '@example.test', 'languages', '["English"]'::jsonb, 'gstin', '', 'supportPhone', '', 'officeStart', '10:00', 'officeEnd', '19:00', 'rule', 'manual', 'maxOpenLeads', 50) || p_more $$;
grant execute on function pg_temp.form(text, jsonb) to authenticated;
set local role authenticated;
select throws_ok($$select public.approve_client_onboarding(pg_temp.id('d1'), pg_temp.form('New Homes', '{}'))$$, '42501', null, 'a projects person does not approve');
select pg_temp.act_as('01');
select throws_ok($$select public.approve_client_onboarding(pg_temp.id('d1'), pg_temp.form('New Homes', jsonb_build_object('leadId', pg_temp.id('e1'))))$$, '22023', null, 'the lead is somebody with a task board');
select lives_ok($$select public.approve_client_onboarding(pg_temp.id('d1'), pg_temp.form('New Homes', jsonb_build_object('leadId', pg_temp.id('e2'), 'tasks',
  '[{"title": "Add the logins", "details": "", "day": 2, "urgent": false}, {"title": "Get the missing answers", "details": "x", "day": 1, "urgent": true}]'::jsonb)))$$, 'approved with a lead');
select lives_ok($$select public.approve_client_onboarding(pg_temp.id('d2'), pg_temp.form('Older Homes', '{}'))$$, 'the app from before still works');
select pg_temp.act_as('e2');
select is(pg_temp.titles(), 'A website in Marathi, Add the logins, Get the missing answers, Of somebody who left, Own work, Task of A, Two wrong leads', 'the lead has the client and its set-up tasks');
select is((select string_agg(code, ',') from public.client_onboardings()), 'form-one', 'and reads the form of that client only');
select is((select string_agg(name, ',') from storage.objects where bucket_id = 'client-onboarding'), 'form-one/a.pdf', 'with its files');
select throws_ok($$select public.remove_client_onboarding(pg_temp.id('d1'))$$, '42501', null, 'and does not remove the form');
select pg_temp.act_as('e3');
select is((select count(*)::int from public.client_onboardings()), 0, 'another projects person reads no form');
select pg_temp.act_as('e1');
select throws_ok('select * from public.client_onboardings()', '42501', null, 'nor does a billing person');

select * from finish();
rollback;
