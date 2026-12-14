-- Crocodial: only the business admin connects it, the token stays in Vault, and what the sync reads lands once on the right lead.
begin;
create extension if not exists pgtap with schema extensions;
select plan(25);

create function pg_temp.act_as(uid uuid, aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true) $$;
-- A lead the team already has; Crocodial calls to its number land on it.
insert into public.leads (business_id, project_id, customer_name, phone_e164, source)
values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Ravi Kumar', '+919812345678', 'Walk-in');

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5', 'aal1');
select throws_ok($$select public.connect_crocodial('tok_0123456789abcdef')$$, '42501', null, 'an executive cannot connect Crocodial');
select throws_ok($$select * from public.crocodial_status()$$, '42501', null, 'nor see its status');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select is((select connected from public.crocodial_status()), false, 'not connected at first');
select throws_ok($$select public.connect_crocodial('not a token')$$, '22023', null, 'something that is not a token is refused');
select lives_ok($$select public.connect_crocodial('tok_0123456789abcdef')$$, 'the admin connects it');
select is((select connected from public.crocodial_status()), true, 'and it shows as connected');
select throws_ok($$select * from public.crocodial_links$$, '42501', null, 'nobody signed in can read the connection table');
select ok(exists (select 1 from public.lead_source_stats() where name = 'Crocodial' and status = 'connected'), 'Crocodial is listed as a lead source');

reset role;
select is((select decrypted_secret::jsonb ->> 'token' from vault.decrypted_secrets where name = 'crocodial:00000000-0000-0000-0000-0000000000a1'),
  'tok_0123456789abcdef', 'the token is kept in Vault');

-- One sync round, page by page, with recorded sample answers instead of the network.
select private.crocodial_tick();
select ok((select step = 1 and pending_request is not null and request_url = 'https://app.crocodial.app/api/datalake/outbound/employees?per_page=500'
  from public.crocodial_links), 'the first minute asks Crocodial for its staff');
insert into net._http_response (id, status_code, content, created)
select pending_request, 200, '{"success":true,"data":[{"id":4068,"name":"Arjun M","email":"EXEC1.A@demo.local"},{"id":4069,"name":"Temp Caller","email":null}],
  "meta":{"next_page_url":"https://evil.example.com/employees?page=2"}}', now() from public.crocodial_links;
select private.crocodial_tick();
select is((select profile_id from public.crocodial_staff where employee_id = 4068), '00000000-0000-0000-0000-0000000000a5'::uuid,
  'a Crocodial employee is matched to the FMS person with the same e-mail');
select ok((select step = 2 and request_url like 'https://app.crocodial.app/api/datalake/outbound/leads?per_page=500&updated_since=%' from public.crocodial_links),
  'a next page on another address is not followed, and the round moves on to leads');

insert into net._http_response (id, status_code, content, created)
select pending_request, 200, '{"success":true,"data":[
  {"id":1,"name":"Ravi K","phone_number":"+919812345678","assigned_to":{"id":4068}},
  {"id":2,"name":"Meera Joshi","phone_number":"+919811100022","email":"meera@example.com","latest_remark":"Wants 3 BHK","assigned_to":{"id":4068}}],
  "meta":{"next_page_url":null}}', now() from public.crocodial_links;
select private.crocodial_tick();
select results_eq($$select source, owner_id from public.leads where phone_e164 = '+919811100022'$$,
  $$values ('Crocodial', '00000000-0000-0000-0000-0000000000a5'::uuid)$$, 'a lead made in Crocodial arrives, with the person holding it there');
select is((select count(*)::int from public.leads where phone_e164 = '+919812345678'), 1, 'a number the FMS already has is not copied');
select ok(not exists (select 1 from public.timeline_events where title like 'Enquired again%'), 'nor noted as a new enquiry');

insert into net._http_response (id, status_code, content, created)
select pending_request, 200, '{"success":true,"data":[
  {"id":918273,"phone_number":"+919812345678","call_type":"outgoing","call_at":"2026-12-14T11:42:05+05:30","duration_seconds":184,"connected":true,"called_by":{"id":4068,"name":"Arjun M"}},
  {"id":918274,"phone_number":"+919800000000","call_type":"missed","call_at":"2026-12-14T11:50:00+05:30","duration_seconds":0,"connected":false,"called_by":{"id":4069,"name":"Temp Caller"}}],
  "meta":{"next_page_url":null}}', now() from public.crocodial_links;
select private.crocodial_tick();
select results_eq($$select t.title, t.actor_id, t.meta ->> 'outcome' from public.timeline_events t join public.leads l on l.id = t.lead_id
  where l.phone_e164 = '+919812345678' and t.kind = 'call'$$,
  $$values ('Outgoing call · 3 min 4 s', '00000000-0000-0000-0000-0000000000a5'::uuid, 'Connected')$$, 'the call is on the lead''s history, by the person who made it');
select is((select count(*)::int from public.crocodial_calls), 2, 'every call is kept for the staff report, also to numbers that are not leads');
select lives_ok($$select private.crocodial_apply('00000000-0000-0000-0000-0000000000a1', 'call-logs',
  '[{"id":918273,"phone_number":"+919812345678","call_type":"outgoing","call_at":"2026-12-14T11:42:05+05:30","duration_seconds":184,"connected":true}]')$$,
  'reading the same call again');
select is((select count(*)::int from public.timeline_events where meta ->> 'crocodial' = 'call:918273'), 1, 'does not add it twice');

insert into net._http_response (id, status_code, content, created)
select pending_request, 200, '{"success":true,"data":[
  {"id":553,"phone_number":"+919812345678","recording_url":"https://cdn.example.com/rec/3f1c9a.mp3","call_id":"918273","recorded_at":"2026-12-14T11:42:05+05:30"},
  {"id":554,"phone_number":"+919812345678","recording_url":"javascript:alert(1)","call_id":"918273"}],
  "meta":{"next_page_url":null}}', now() from public.crocodial_links;
select private.crocodial_tick();
select is((select meta ->> 'recordingUrl' from public.timeline_events where meta ->> 'crocodial' = 'call:918273'), 'https://cdn.example.com/rec/3f1c9a.mp3',
  'the recording is linked from the call, and a link that is not https is ignored');

insert into net._http_response (id, status_code, content, created)
select pending_request, 200, '{"success":true,"data":[{"id":34306,"phone_number":"+919812345678","remark":"Wants a demo on Friday","written_by":{"id":4068,"name":"Arjun M"},"created_at":"2026-12-14T11:47:00+05:30"}],
  "meta":{"next_page_url":null}}', now() from public.crocodial_links;
select private.crocodial_tick();
select ok(exists (select 1 from public.timeline_events where title = 'Remark in Crocodial' and body = 'Wants a demo on Friday'), 'remarks land as notes');

insert into net._http_response (id, status_code, content, created)
select pending_request, 401, '{"success":false,"message":"Invalid token"}', now() from public.crocodial_links;
select private.crocodial_tick();
select ok((select last_error like 'Crocodial refused the token%' and step is null from public.crocodial_links), 'a refused token stops the round and says what to do');

-- Business B sees nothing of it
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b5', 'aal1');
select throws_ok($$select * from public.crocodial_status()$$, '42501', null, 'business B has no access');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select lives_ok($$select public.disconnect_crocodial()$$, 'the admin disconnects');
reset role;
select ok(not exists (select 1 from vault.secrets where name like 'crocodial:%'), 'the token is deleted');

select * from finish();
rollback;
