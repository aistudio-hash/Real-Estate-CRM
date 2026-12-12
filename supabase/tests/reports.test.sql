-- Reports on real data: counted in the database for the caller's business (an executive: their own leads only).
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

create function pg_temp.act_as(uid uuid, aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true) $$;
create temp table r (j jsonb);
grant all on r to authenticated;

-- Start from a clean slate for business A's leads in this transaction, then add a known set.
delete from public.leads where business_id = '00000000-0000-0000-0000-0000000000a1';
insert into public.leads (business_id, project_id, customer_name, phone_e164, source, stage, qualification, owner_id, created_at) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'R One', '+919820000001', '99acres', 'acquisition', 'new', '00000000-0000-0000-0000-0000000000a5', now() - interval '2 days'),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'R Two', '+919820000002', '99acres', 'qualification', 'qualified', '00000000-0000-0000-0000-0000000000a5', now() - interval '5 days'),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'R Three', '+919820000003', 'Walk-in', 'booking', 'qualified', '00000000-0000-0000-0000-0000000000a6', now() - interval '10 days'),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'R Old', '+919820000004', 'Walk-in', 'booking', 'qualified', '00000000-0000-0000-0000-0000000000a6', now() - interval '60 days');
insert into public.site_visits (business_id, lead_id, project_id, at, owner_id, status)
  select business_id, id, project_id, now() - interval '3 days', owner_id, 'completed' from public.leads where customer_name in ('R Three', 'R Old');
insert into public.leads (business_id, project_id, customer_name, phone_e164, source, stage, owner_id) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b2', 'R Other Biz', '+919820000009', 'Walk-in', 'booking', null);

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
insert into r select public.business_report('30d', null);
select is((select (j -> 'funnel' ->> 'acquisition')::int from r), 3, 'leads added in the last 30 days, this business only');
select is((select (j -> 'funnel' ->> 'qualification')::int from r), 2, 'the funnel counts leads that reached each step');
select is((select (j -> 'funnel' ->> 'booking')::int from r), 1, 'and bookings');
select is((select j -> 'bookingValue' from r), 'null'::jsonb, 'booking value is unknown until bookings carry a price');
select is((select (s ->> 'leads')::int from r, jsonb_array_elements(j -> 'sources') s where s ->> 'name' = '99acres'), 2, 'leads per source');
select is((select (s ->> 'qualifiedPct')::int from r, jsonb_array_elements(j -> 'sources') s where s ->> 'name' = '99acres'), 50, 'with the share qualified');
select is((select (t ->> 'visits')::int from r, jsonb_array_elements(j -> 'team') t where t ->> 'ownerId' = '00000000-0000-0000-0000-0000000000a6'), 1, 'visits per person, on leads added in the period only');
select is((select (t ->> 'visits')::int from r, jsonb_array_elements(j -> 'team') t where t ->> 'ownerId' = '00000000-0000-0000-0000-0000000000a6')
  <= (select (t ->> 'leads')::int from r, jsonb_array_elements(j -> 'team') t where t ->> 'ownerId' = '00000000-0000-0000-0000-0000000000a6'), true,
  'so visit to booking compares the same leads');
select is((select t -> 'firstReplyMins' from r, jsonb_array_elements(j -> 'team') t where t ->> 'ownerId' = '00000000-0000-0000-0000-0000000000a6'), 'null'::jsonb,
  'first reply time is unknown until messages are recorded');
select is((select sum((p ->> 'leads')::int)::int from r, jsonb_array_elements(j -> 'trend') p), 3, 'the trend adds up to the period''s leads');
select is((select (public.business_report('12m', null) -> 'funnel' ->> 'booking')::int), 2, 'a longer period includes older bookings');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select is((select (public.business_report('30d', null) -> 'funnel' ->> 'acquisition')::int), 2, 'an executive sees only their own leads');
select is((select jsonb_array_length(public.business_report('30d', null) -> 'team')), 1, 'and only their own row');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select is((select (public.business_report('30d', '00000000-0000-0000-0000-0000000000b1') -> 'funnel' ->> 'acquisition')::int), 2,
  'a business user cannot ask for another business');
select pg_temp.act_as('00000000-0000-0000-0000-000000000001');
select is((select (public.business_report('30d', '00000000-0000-0000-0000-0000000000b1') -> 'funnel' ->> 'booking')::int), 1,
  'the Super Admin reads the business they are viewing');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3', 'aal1');
select throws_ok($$select public.business_report('30d', null)$$, '42501', null, 'an admin without the second step is refused');

select * from finish();
rollback;
