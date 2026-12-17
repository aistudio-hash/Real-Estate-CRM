-- The landing page form: refused until the business connects a "3D website" source, then a lead of that project and
-- source, counted as typed in (so the pitch-demo switch reaches the visitor). Rolled back; nothing is sent.
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;

set local role anon;
select is((select result from public.capture_landing_lead('00000000-0000-0000-0000-0000000000a2', '{"name": "Asha Rao", "phone": "9830000021"}')),
  'refused', 'without a connected 3D website source the form is refused');
reset role;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select * from public.create_lead_source('3D website', '00000000-0000-0000-0000-0000000000a2');
reset role;

set local role anon;
select is((select result from public.capture_landing_lead('00000000-0000-0000-0000-0000000000a2',
  '{"name": "Asha Rao", "phone": "98300 00021", "email": "asha@example.com", "message": "2 BHK"}')), 'created', 'with it, the form creates a lead');
select is((select result from public.capture_landing_lead('00000000-0000-0000-0000-0000000000a2', '{"name": "A", "phone": "123"}')),
  'invalid', 'a bad name or number is refused as invalid');
reset role;
select is((select array[source, project_id::text, requirements ->> 'notes'] from public.leads where phone_e164 = '+919830000021'),
  array['3D website', '00000000-0000-0000-0000-0000000000a2', '2 BHK'], 'as a 3D website lead of that project, with the message');
select is((select entered_by_hand from public.leads where phone_e164 = '+919830000021'), true, 'counted as typed in, for the pitch-demo switch');

select * from finish();
rollback;
