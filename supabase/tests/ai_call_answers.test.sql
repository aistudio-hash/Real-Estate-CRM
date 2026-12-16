-- What the customer said on the AI call fills the lead's requirements: cleaned, budgets from lakh to rupees, blanks and
-- "not mentioned" ignored, what the salesperson wrote kept, and no extra "Updated lead" line.
-- The API address points at bolify.invalid, and the transaction is rolled back, so pg_net never sends anything.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
create temp table hook (id uuid, secret text);
grant all on hook to authenticated;

insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, stage, owner_id, requirements) values
  ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Rohan Kulkarni',
   '+919820000001', 'Walk-in', 'acquisition', '00000000-0000-0000-0000-0000000000a5', '{"notes": "Wants east facing", "location": "Baner"}');

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select public.save_calling_provider('bolify');
select public.connect_calling('key_0123456789', '+919876543210', 'https://bolify.invalid');
insert into hook select * from public.set_bolify_agent('agent_1', 'dialer_1');
select public.set_sending_mode('test', array['+919820000001']);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select public.request_ai_call('00000000-0000-0000-0000-00000000c001');
reset role;

select is(public.receive_ai_call_report((select id from hook), (select secret from hook), '{"phone_number": "+91 98200 00001",
  "call_outcome": "Interested", "call_summary": "Wants a 3 BHK, visiting on Saturday.", "property_type": " 3 BHK ",
  "budget_min_lakh": "90", "budget_max_lakh": 75, "preferred_location": "Not mentioned", "purchase_purpose": "Self use",
  "buying_timeline": "Within 3 months", "home_loan": "N/A", "site_visit_time": "Saturday 11 am", "callback_time": "",
  "anything_else": "dropped"}'), 'applied', 'the report with answers is applied');

select is((select requirements from public.leads where id = '00000000-0000-0000-0000-00000000c001'),
  '{"notes": "Wants east facing", "location": "Baner", "propertyType": "3 BHK", "budgetMin": 7500000, "budgetMax": 9000000,
    "purpose": "Self use", "timeline": "Within 3 months", "siteVisit": "Saturday 11 am"}'::jsonb,
  'answers fill the requirements; budgets become rupees and a reversed range is swapped; blanks keep what was there');
select ok(not (select payload ? 'anything_else' from public.ai_call_reports order by received_at desc limit 1), 'unknown fields are not stored');
select is((select count(*)::int from public.timeline_events where lead_id = '00000000-0000-0000-0000-00000000c001' and title = 'Updated lead'), 0,
  'filling the requirements adds no "Updated lead" line');
select is((select stage from public.leads where id = '00000000-0000-0000-0000-00000000c001'), 'qualification', 'the outcome rules still run');

select is(private.ai_call_answers('{"budget_max_lakh": "1.5 crore", "budget_min_lakh": "0"}'), '{}'::jsonb, 'a budget that is not a lakh figure is ignored');
select is(private.ai_call_answers('{"budget_max_lakh": "120.5"}'), '{"budgetMax": 12050000}'::jsonb, 'a single figure stays on its own side');

select * from finish();
rollback;
