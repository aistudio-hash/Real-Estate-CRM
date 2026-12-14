-- Lead import: admins and managers import rows into a connected source through the capture checks; nothing is copied twice.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

create function pg_temp.act_as(uid uuid, aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true) $$;
create temp table src (id uuid);
grant all on src to authenticated;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
insert into src select id from public.create_lead_source('Meta Ads', null);

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5', 'aal1');
select throws_ok($$select public.import_leads((select id from src), '[{"name":"Ravi Kumar","phone":"9876500101"}]')$$, '42501', null,
  'an executive cannot import');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4', 'aal1');  -- sales manager
select is(public.import_leads((select id from src), '[
  {"name":"Import One","phone":"p:+919876500101","email":"one@example.com"},
  {"name":"Import Two","phone":"98765 00102","project":"Aaranya Residences","message":"3 BHK"},
  {"name":"Import One again","phone":"+91 98765 00101"},
  {"name":"No Phone","phone":"12345"},
  "not a row"]'),
  '{"created":2,"duplicate":1,"invalid":2,"invalidRows":[4,5]}'::jsonb,
  'a Meta export row (p:+91…) is read, a repeat is not copied and bad rows are reported by number');
select is((select source from public.leads where customer_name = 'Import One'), 'Meta Ads', 'imported leads carry the source picked');
select is(public.import_leads((select id from src), '[{"name":"Import One","phone":"9876500101"}]') ->> 'duplicate', '1',
  'importing the same file again creates nothing new');
select throws_ok($$select public.import_leads((select id from src), '[]')$$, '22023', null, 'an empty file is refused');
reset role;  -- the audit log is for admins; check it directly
select ok(exists (select 1 from public.audit_events where action = 'Imported leads'), 'each import is in the audit log');
set local role authenticated;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000b5', 'aal1');
select throws_ok($$select public.import_leads((select id from src), '[{"name":"Sneaky","phone":"9876500199"}]')$$, '42501', null,
  'business B cannot import into A''s source');

-- The capture address still works the same after the move.
reset role;
select is((select result from public.capture_lead((select id from src), 'wrong', '{"name":"X Y","phone":"9876500111"}')), 'refused',
  'the capture address still refuses a wrong secret');

select * from finish();
rollback;
