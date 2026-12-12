-- Super Admin: governs businesses and people, reads every business, and changes data inside one only while acting on its
-- behalf, under their own name, for a limited time.
begin;
create extension if not exists pgtap with schema extensions;
select plan(28);

create function pg_temp.act_as(uid uuid, aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true) $$;
set local role authenticated;

-- ── Businesses ──
select pg_temp.act_as('00000000-0000-0000-0000-000000000001');
select lives_ok($$select public.create_business('Test Realty', 'Pune', 'Test Realty Pvt Ltd', 'Growth', 'Owner One', 'owner@test.local', array['English','Marathi'])$$,
  'the Super Admin adds a business');
select results_eq($$select name, plan, owner_email, status from public.businesses where name = 'Test Realty'$$,
  $$values ('Test Realty', 'Growth', 'owner@test.local', 'active')$$, 'with its details');
select ok(exists (select 1 from public.audit_events where action = 'Added business' and target = 'Test Realty'), 'and it is in the audit log');
select throws_ok($$select public.set_business_status((select id from public.businesses where name = 'Test Realty'), 'suspended', '')$$,
  '22023', null, 'suspending needs a reason');
select lives_ok($$select public.set_business_status((select id from public.businesses where name = 'Test Realty'), 'suspended', 'Unpaid invoice')$$,
  'suspending with a reason works');
select results_eq($$select status, suspended_reason from public.businesses where name = 'Test Realty'$$,
  $$values ('suspended', 'Unpaid invoice')$$, 'the business is suspended with its reason');
select ok(exists (select 1 from public.audit_events where action = 'Suspended business' and severity = 'critical'), 'suspension is audited as critical');
select lives_ok($$select public.set_business_status((select id from public.businesses where name = 'Test Realty'), 'active', null)$$, 'and reactivated');

-- ── Platform lists ──
select ok((select count(*) from public.platform_businesses()) >= 3, 'the Super Admin lists every business with its numbers');
select ok((select people from public.platform_businesses() where name = 'Aaranya Developers') = 4, 'people are counted per business');
select ok((select count(*) from public.platform_users(null)) = 6, 'and every person on the platform');
select is((select email from public.platform_users(null) where name = 'Anita Desai'), 'admin.a@demo.local', 'with their e-mail');

-- ── Nobody else ──
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$select public.create_business('Sneaky', 'Pune', null, 'Standard', null, null, array['English'])$$, '42501', null, 'a business admin cannot add businesses');
select throws_ok('select * from public.platform_businesses()', '42501', null, 'or list the platform');
select throws_ok('select * from public.platform_users(null)', '42501', null, 'or list everyone');
select throws_ok($$select public.start_acting('00000000-0000-0000-0000-0000000000b1', 'Help with setup')$$, '42501', null, 'or act for another business');

-- ── Acting on behalf ──
select pg_temp.act_as('00000000-0000-0000-0000-000000000001');
select throws_ok($$insert into public.leads (business_id, project_id, customer_name, phone_e164, source)
  values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Not yet', '+919833300001', 'Walk-in')$$,
  '42501', null, 'without acting, the Super Admin cannot change a business''s data');
select pg_temp.act_as('00000000-0000-0000-0000-000000000001', 'aal1');
select throws_ok($$select public.start_acting('00000000-0000-0000-0000-0000000000a1', 'Help with setup')$$, '42501', null, 'acting needs two-step verification');
select pg_temp.act_as('00000000-0000-0000-0000-000000000001');
select throws_ok($$select public.start_acting('00000000-0000-0000-0000-0000000000a1', '')$$, '22023', null, 'acting needs a reason');
select lives_ok($$select public.start_acting('00000000-0000-0000-0000-0000000000a1', 'Help with setup')$$, 'acting starts with a reason');
select lives_ok($$insert into public.leads (business_id, project_id, customer_name, phone_e164, source)
  values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Added for them', '+919833300002', 'Walk-in')$$,
  'while acting, changes inside that business work');
select is((select actor_id from public.audit_events where target = 'Added for them'), '00000000-0000-0000-0000-000000000001'::uuid,
  'and are audited under the Super Admin''s own name');
select throws_ok($$insert into public.leads (business_id, project_id, customer_name, phone_e164, source)
  values ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b2', 'Wrong business', '+919833300003', 'Walk-in')$$,
  '42501', null, 'but only inside the business being acted for');
select throws_ok($$select public.claim_lead((select id from public.leads where customer_name = 'Added for them'))$$, '42501', null,
  'an acting Super Admin cannot take leads as their own');
select is((select owner_id from public.add_lead_task((select id from public.leads where customer_name = 'Added for them'), 'Call back', current_date)), null::uuid,
  'and tasks they add are left unassigned, not given to them');
select throws_ok('select * from public.platform_businesses()', '42501', null, 'platform lists wait until acting stops');
reset role;
update public.businesses set status = 'suspended' where id = '00000000-0000-0000-0000-0000000000a1';
set local role authenticated;
select results_eq('select role, business_id, acting_business_id from public.api_session()', $$values ('super_admin', null::uuid, null::uuid)$$,
  'if the business is suspended meanwhile, the Super Admin is simply back on the platform, not locked out');
reset role;
update public.businesses set status = 'active' where id = '00000000-0000-0000-0000-0000000000a1';
set local role authenticated;
select lives_ok('select public.stop_acting()', 'acting stops');

select * from finish();
rollback;
