-- Who may move, assign, claim, reveal and note leads.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into public.leads (id, business_id, project_id, customer_name, phone_e164, language, source, owner_id, qualification) values
  ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Owned by exec1', '+919800000001', 'Hindi', 'Walk-in', '00000000-0000-0000-0000-0000000000a5', 'new'),
  ('00000000-0000-0000-0000-00000000c002', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Not a fit', '+919800000002', 'Hindi', 'Walk-in', '00000000-0000-0000-0000-0000000000a5', 'not_qualified'),
  ('00000000-0000-0000-0000-00000000c003', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Unassigned', '+919800000003', 'Hindi', 'Walk-in', null, 'new');

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
set local role authenticated;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select throws_ok($$update public.leads set owner_id = '00000000-0000-0000-0000-0000000000a6' where id = '00000000-0000-0000-0000-00000000c001'$$,
  '42501', null, 'an executive cannot give their lead to a colleague');
select throws_ok($$update public.leads set stage = 'site_visit' where id = '00000000-0000-0000-0000-00000000c002'$$,
  'P0001', 'Not a fit is marked “Not a fit”. Requalify before moving past Qualifying.', 'a Not a fit lead cannot pass Qualifying');
select lives_ok($$update public.leads set stage = 'awareness' where id = '00000000-0000-0000-0000-00000000c001'$$, 'an executive moves their own lead');
select throws_ok($$select public.reveal_lead_phone('00000000-0000-0000-0000-00000000c003')$$, 'P0001', null, 'an executive cannot reveal an unassigned lead''s number');
select is(public.reveal_lead_phone('00000000-0000-0000-0000-00000000c001'), '+919800000001', 'the owner reveals their own number');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
select lives_ok($$update public.leads set owner_id = '00000000-0000-0000-0000-0000000000a6' where id = '00000000-0000-0000-0000-00000000c001'$$, 'a manager reassigns a lead');
select throws_ok($$update public.leads set owner_id = '00000000-0000-0000-0000-0000000000b5' where id = '00000000-0000-0000-0000-00000000c001'$$,
  '42501', null, 'nobody can assign a lead to another business''s user');
select is(public.reveal_lead_phone('00000000-0000-0000-0000-00000000c003'), '+919800000003', 'a manager reveals any number of the business');

reset role;
select is((select count(*)::int from public.audit_events where action = 'Viewed phone number' and target in ('Owned by exec1', 'Unassigned')), 1, 'only the manager''s reveal is audited');
select is((select count(*)::int from public.timeline_events where lead_id = '00000000-0000-0000-0000-00000000c001' and kind = 'stage'
           and meta = '{"from":"acquisition","to":"awareness"}'), 1, 'a stage move writes its timeline event');

select * from finish();
rollback;
