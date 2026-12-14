-- Staff calling report: counted per Crocodial staff member for the period; an executive sees only themself; business B sees nothing of A.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

create function pg_temp.act_as(uid uuid, aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true) $$;
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, owner_id) values
  ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Called Lead', '+919812300001', 'Walk-in', '00000000-0000-0000-0000-0000000000a5'),
  ('00000000-0000-0000-0000-00000000c002', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Never Called', '+919812300002', 'Walk-in', '00000000-0000-0000-0000-0000000000a5');
insert into public.crocodial_staff (business_id, employee_id, name, profile_id) values
  ('00000000-0000-0000-0000-0000000000a1', 1, 'Arjun (Crocodial)', '00000000-0000-0000-0000-0000000000a5'),
  ('00000000-0000-0000-0000-0000000000a1', 2, 'Temp Caller', null);
insert into public.crocodial_calls (business_id, call_id, phone_e164, call_type, call_at, duration_seconds, connected, employee_id, lead_id) values
  ('00000000-0000-0000-0000-0000000000a1', 1, '+919812300001', 'outgoing', now(), 120, true, 1, '00000000-0000-0000-0000-00000000c001'),
  ('00000000-0000-0000-0000-0000000000a1', 2, '+919812300001', 'outgoing', now(), 0, false, 1, '00000000-0000-0000-0000-00000000c001'),
  ('00000000-0000-0000-0000-0000000000a1', 3, '+919800000000', 'outgoing', now() - interval '10 days', 60, true, 1, null),
  ('00000000-0000-0000-0000-0000000000a1', 4, '+919800000001', 'outgoing', now(), 30, true, 2, null);

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4', 'aal1');  -- manager of A
select is((select r from jsonb_array_elements(public.crocodial_call_report(1, null)) r where r ->> 'employeeId' = '1'),
  '{"employeeId":1,"name":"Arjun Mehta","matched":true,"calls":2,"connected":1,"talkSeconds":120,"leadsCalled":1,"notCalled":1}'::jsonb,
  'today: two calls, one connected, two minutes, one lead called and one open lead never called, under the FMS name');
select is((select (r ->> 'calls')::int from jsonb_array_elements(public.crocodial_call_report(30, null)) r where r ->> 'employeeId' = '1'), 3,
  '30 days counts the older call too');
select is((select r -> 'notCalled' from jsonb_array_elements(public.crocodial_call_report(1, null)) r where r ->> 'employeeId' = '2'), 'null'::jsonb,
  'someone not matched has calls but no "not called" count');
select throws_ok($$select public.crocodial_call_report(3, null)$$, '22023', null, 'only today, 7 or 30 days');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6', 'aal1');  -- another executive of A
select is(jsonb_array_length(public.crocodial_call_report(30, null)), 0, 'an executive sees only their own row');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5', 'aal1');
select is(jsonb_array_length(public.crocodial_call_report(30, null)), 1, 'and Arjun sees his');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000b5', 'aal1');
select is(jsonb_array_length(public.crocodial_call_report(30, null)), 0, 'business B sees nothing of A');

select * from finish();
rollback;
