-- What a new client needs on the first day: the admin's invite and its sending, six places, someone leaving, real messages, and the website requests of all
-- businesses. Rolled back, so pg_net never sends anything.
begin;
create extension if not exists pgtap with schema extensions;
select plan(50);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
create function pg_temp.account(uid uuid, mail text) returns void language sql as $$
  insert into auth.users (id, email, instance_id, aud, role) values (uid, mail, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated') $$;
\set boss '''00000000-0000-0000-0000-000000000001'''
\set admin '''00000000-0000-0000-0000-0000000000a3'''
\set manager '''00000000-0000-0000-0000-0000000000a4'''
\set exec '''00000000-0000-0000-0000-0000000000a5'''

-- ── A new business invites its admin ──
set local role authenticated;
select pg_temp.act_as(:boss);
select lives_ok($$select public.create_business('Test Realty', 'Pune', '', 'Growth', 'Owner One', ' Owner@Test.local', array['English'])$$, 'the Super Admin adds a business');
select results_eq($$select i.email, i.name, i.role, i.status from public.platform_invites((select id from public.businesses where name = 'Test Realty')) i$$,
  $$values ('owner@test.local', 'Owner One', 'business_admin', 'queued')$$, 'and its owner is invited as Business admin');
select throws_like($$select public.create_business('Second', 'Pune', '', 'Growth', 'Anita', 'admin.a@demo.local', array['English'])$$, '%can''t be invited%', 'not with the address of someone who is on the platform');
select is((select count(*)::int from public.businesses where name = 'Second'), 0, 'and then no half-made business stays behind');
select lives_ok($$select public.create_business('No Owner', 'Pune', '', 'Growth', '', '', array['English'])$$, 'a business can start without an owner');
select lives_ok($$select public.platform_invite_admin((select id from public.businesses where name = 'No Owner'), 'Late Owner', 'late@test.local')$$, 'and get its admin later');
select pg_temp.act_as(:admin);
select throws_ok($$select * from public.platform_invites('00000000-0000-0000-0000-0000000000a1')$$, '42501', null, 'a business admin cannot use the platform list');
select throws_ok($$select public.platform_invite_admin('00000000-0000-0000-0000-0000000000b1', 'Spy', 'spy@test.local')$$, '42501', null, 'nor invite an admin into another business');
select throws_ok($$select private.queue_invite('00000000-0000-0000-0000-0000000000b1', 'Spy', 'spy@test.local', 'business_admin')$$, '42501', null, 'nor go around the check');
select throws_ok($$select private.connect_invites('https://x.invalid', repeat('k', 40), 'https://y.invalid')$$, '42501', null, 'nor connect the sender');

-- ── Sending ──
reset role;
delete from vault.secrets where name = 'fms:invites';
select private.invites_tick();
select is((select count(*)::int from public.team_invites where status = 'queued'), 2, 'without a connection they wait in the queue');
select private.connect_invites('https://auth.invalid', repeat('k', 40), 'https://app.invalid');
select private.invites_tick();
select results_eq($$select q.url, convert_from(q.body, 'utf8')::jsonb ->> 'email' from net.http_request_queue q join public.team_invites i on i.request_id = q.id where i.email = 'owner@test.local'$$,
  $$values ('https://auth.invalid/auth/v1/invite?redirect_to=https://app.invalid/auth/callback?next=/reset-password', 'owner@test.local')$$, 'connected, each goes to Supabase Auth');
select private.invites_tick();
select is((select count(*)::int from net.http_request_queue where url like 'https://auth.invalid%'), 2, 'once');
select pg_temp.account('00000000-0000-0000-0000-00000000c001', 'owner@test.local');
insert into net._http_response (id, status_code, content) select request_id, 200, '{}' from public.team_invites where email = 'owner@test.local';
insert into net._http_response (id, status_code, content) select request_id, 429, '{"msg":"email rate limit exceeded"}' from public.team_invites where email = 'late@test.local';
select private.invites_tick();
select results_eq($$select p.role, b.name from public.profiles p join public.businesses b on b.id = p.business_id where p.id = '00000000-0000-0000-0000-00000000c001'$$,
  $$values ('business_admin', 'Test Realty')$$, 'the owner is the admin of the new business');
select results_eq($$select status, last_error from public.team_invites where email = 'late@test.local'$$, $$values ('queued', 'email rate limit exceeded')$$, 'a refused one keeps the reason');
select private.invites_tick();
select is((select status from public.team_invites where email = 'late@test.local'), 'queued', 'and waits before the next try');
update public.team_invites set claimed_at = now() - interval '11 minutes' where email = 'late@test.local';
select private.invites_tick();
select is((select status from public.team_invites where email = 'late@test.local'), 'sending', 'then it is tried again');

-- ── Six places ── (Aaranya has 4 people)
set local role authenticated;
select pg_temp.act_as(:admin);
select lives_ok($$select public.invite_team_member('Fifth', 'five@test.local', 'sales_manager'), public.invite_team_member('Sixth', 'six@test.local', 'business_admin')$$, 'a fifth and a sixth person, any role');
select throws_like($$select public.invite_team_member('Seventh', 'seven@test.local', 'sales_executive')$$, 'All 6 places are in use%', 'not a seventh: open invites count');
select throws_ok($$select public.cancel_invite(i.id) from public.team_invites i where i.email = 'none'; select public.cancel_invite(gen_random_uuid())$$, '22023', null, 'an unknown invite cannot be cancelled');
select lives_ok($$select public.cancel_invite((select id from public.team_invites where email = 'six@test.local'))$$, 'taking one back');
select lives_ok($$select public.invite_team_member('Seventh', 'seven@test.local', 'sales_executive')$$, 'frees the place');
select throws_ok($$update public.businesses set user_limit = 50$$, '42501', null, 'nobody raises their own limit');

-- ── Someone leaves ──
reset role;
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, owner_id) values
  ('00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Meera Joshi', '+919830000001', 'Walk-in', :exec);
insert into public.lead_tasks (business_id, lead_id, title, due, owner_id) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000d001', 'Call back', current_date, :exec);
create temp table had as select count(*)::int as n from public.leads where owner_id = :exec;
grant select on had to authenticated;
set local role authenticated;
select pg_temp.act_as(:manager);
select throws_ok($$select public.set_member_active('00000000-0000-0000-0000-0000000000a5', false)$$, '42501', null, 'a manager cannot turn people off');
select pg_temp.act_as(:admin);
select throws_ok($$select public.set_member_active('00000000-0000-0000-0000-0000000000b5', false)$$, 'P0001', 'Person not found', 'nor an admin someone in another business');
select throws_like($$select public.set_member_active('00000000-0000-0000-0000-0000000000a3', false)$$, '%yourself%', 'nor themselves');
select throws_like($$select public.set_member_active('00000000-0000-0000-0000-0000000000a5', false, '00000000-0000-0000-0000-0000000000b5')$$, '%on the team%', 'the leads cannot go to another business');
select is(public.set_member_active(:exec, false, :manager), (select n from had), 'turned off, and every lead moved');
select is((select count(*)::int from public.leads where owner_id = :exec), 0, 'none stays behind');
select results_eq($$select owner_id from public.lead_tasks where lead_id = '00000000-0000-0000-0000-00000000d001' and title = 'Call back'$$, $$values ('00000000-0000-0000-0000-0000000000a4'::uuid)$$, 'open tasks go along');
select is(public.set_member_active(:exec, false), 0, 'a second click does nothing');
select pg_temp.act_as(:exec);
select is((select count(*)::int from public.leads), 0, 'the person sees nothing any more');
select pg_temp.act_as(:admin);
select lives_ok($$select public.invite_team_member('Eighth', 'eight@test.local', 'sales_executive')$$, 'the place is free');
select throws_like($$select public.set_member_active('00000000-0000-0000-0000-0000000000a5', true)$$, 'All 6 places are in use%', 'and coming back needs one');
reset role;
select pg_temp.act_as(:boss);
set local role authenticated;
select public.start_acting('00000000-0000-0000-0000-0000000000a1', 'Testing the last admin');
select throws_like($$select public.set_member_active('00000000-0000-0000-0000-0000000000a3', false)$$, '%only admin%', 'the only admin stays, also for the Super Admin');

-- ── Real messages ──
select throws_like($$select public.set_sending_mode('live', '{}')$$, 'Connect WhatsApp or e-mail%', 'nothing to turn on before WhatsApp or e-mail is connected');
reset role;
select public.connect_email('re_0123456789', 'Aaranya Homes <hello@example.com>', '');
set local role authenticated;
select public.stop_acting();
select pg_temp.act_as(:admin);
select throws_ok($$select public.set_sending_mode('live', '{}')$$, '22023', 'Only Amuwa can turn on real messages', 'a business cannot turn it on');
select pg_temp.act_as(:boss);
select public.start_acting('00000000-0000-0000-0000-0000000000a1', 'Turning on real messages');
select lives_ok($$select public.set_sending_mode('live', '{}')$$, 'the Super Admin can');
select public.stop_acting();
reset role;
select set_config('request.jwt.claims', '', true);
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, email, source, created_at) values
  ('00000000-0000-0000-0000-00000000d002', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'New Buyer', '+919830000002', 'new@example.com', '99acres', now()),
  ('00000000-0000-0000-0000-00000000d003', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Old Buyer', '+919830000003', 'old@example.com', '99acres', now() - interval '1 day');
select set_config('fms.no_task', '1', true);
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, email, source) values
  ('00000000-0000-0000-0000-00000000d004', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'File Buyer', '+919830000004', 'file@example.com', '99acres');
select set_config('fms.no_task', '', true);
select results_eq($$select l.customer_name, m.status from public.messages m join public.leads l on l.id = m.lead_id where m.template = 'welcome' and l.id::text like '%d00_' order by 1$$,
  $$values ('File Buyer', 'skipped'), ('New Buyer', 'sending'), ('Old Buyer', 'skipped')$$, 'a new lead gets the real welcome; an old or imported one does not');
select is((select private.test_mode_block(l, 'email', 'flow:1:2:3', null) from public.leads l where l.id = '00000000-0000-0000-0000-00000000d004'), 'Not a new lead: write to them yourself first', 'nor the follow-ups');
select is((select private.test_mode_block(l, 'email', 'site_visit', null) from public.leads l where l.id = '00000000-0000-0000-0000-00000000d004'), null, 'once they book a visit, they get its messages');
set local role authenticated;
select pg_temp.act_as(:admin);
select lives_ok($$select public.set_sending_mode('simulated', '{}')$$, 'the business can turn it off at any time');

-- ── Website requests ──
reset role;
insert into public.website_requests (id, project_id, kind, status) values
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-0000000000a2', 'new', 'queued'), ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-0000000000b2', 'change', 'done');
set local role authenticated;
select throws_ok($$select public.platform_website_requests()$$, '42501', null, 'a business admin does not see everyone''s requests');
select throws_ok($$select public.set_website_request('00000000-0000-0000-0000-00000000e001', 'working')$$, '42501', null, 'nor moves them');
select pg_temp.act_as(:boss);
select is((select jsonb_agg(r ->> 'business') from jsonb_array_elements(public.platform_website_requests()) r where r ->> 'id' like '%e00_'), '["Aaranya Developers", "Sabarmati Homes"]', 'the Super Admin sees all, open ones first');
select lives_ok($$select public.set_website_request('00000000-0000-0000-0000-00000000e001', 'working')$$, 'takes one up');
select throws_like($$select public.set_website_request('00000000-0000-0000-0000-00000000e001', 'done', 'javascript:alert(1)')$$, '%https://%', 'a new website needs a real address');
select lives_ok($$select public.set_website_request('00000000-0000-0000-0000-00000000e001', 'done', 'https://homes.example.com/aaranya')$$, 'and is finished with one');
select is((select website_url from public.projects where id = '00000000-0000-0000-0000-0000000000a2'), 'https://homes.example.com/aaranya', 'which the client''s project now shows');
select throws_ok($$select public.set_website_request('00000000-0000-0000-0000-00000000e001', 'gone')$$, '22023', null, 'no other states');

select * from finish();
rollback;
