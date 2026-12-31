-- Amuwa's people: the second code, the three levels, and managing the team. Rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(59);

-- Fixtures: Leena (billing), Isha (projects: business A only) and a lead in each business.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000e1', 'leena@amuwa.test'), ('00000000-0000-0000-0000-0000000000e2', 'isha@amuwa.test');
insert into public.profiles (id, full_name, role, amuwa_access) values ('00000000-0000-0000-0000-0000000000e1', 'Leena', 'super_admin', 'billing'), ('00000000-0000-0000-0000-0000000000e2', 'Isha', 'super_admin', 'projects');
insert into public.amuwa_clients values ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000a1');
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source) values
  ('00000000-0000-0000-0000-00000000da01', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Lead of A', '+919811100001', 'Walk-in'),
  ('00000000-0000-0000-0000-00000000da02', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b2', 'Lead of B', '+919811100002', 'Walk-in');
insert into public.website_requests (project_id, kind, status) values ('00000000-0000-0000-0000-0000000000a2', 'new', 'sent'), ('00000000-0000-0000-0000-0000000000b2', 'new', 'sent');
insert into storage.objects (bucket_id, name) values ('project-media', '00000000-0000-0000-0000-0000000000a1/00000000-0000-0000-0000-0000000000a2/a.jpg'), ('project-media', '00000000-0000-0000-0000-0000000000b1/00000000-0000-0000-0000-0000000000b2/b.jpg'), ('client-onboarding', 'x/passport.pdf');

create function pg_temp.act_as(uid text, aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000' || uid, 'role', 'authenticated', 'aal', aal)::text, true) $$;
/* What the signed-in person reads directly, as A and B: businesses, people, projects, leads, lead sources, files. */
create function pg_temp.sees() returns text language sql as $$
  select concat_ws(' | ',
    'clients ' || coalesce((select string_agg(case id when '00000000-0000-0000-0000-0000000000a1' then 'A' else 'B' end, '' order by id) from public.businesses), '-'),
    'people ' || coalesce((select string_agg(distinct case business_id when '00000000-0000-0000-0000-0000000000a1' then 'A' when '00000000-0000-0000-0000-0000000000b1' then 'B' end, '') from public.profiles), '-'),
    'projects ' || coalesce((select string_agg(distinct case business_id when '00000000-0000-0000-0000-0000000000a1' then 'A' else 'B' end, '') from public.projects), '-'),
    'leads ' || coalesce((select string_agg(distinct right(customer_name, 1), '') from public.leads where customer_name like 'Lead of _'), '-'),
    'files ' || coalesce((select string_agg(distinct upper(left(split_part(name, '/', 3), 1)), '') from storage.objects where bucket_id = 'project-media' and name like '%/_.jpg'), '-'),
    'forms ' || (select count(*) from storage.objects where bucket_id = 'client-onboarding')) $$;
grant execute on all functions in schema pg_temp to authenticated;
set local role authenticated;

-- ── The second code ──
select pg_temp.act_as('01', 'aal1');
select is(pg_temp.sees(), 'clients - | people - | projects - | leads - | files - | forms 0', 'a Super Admin with only a password sees nothing');
select throws_ok('select * from public.platform_businesses()', '42501', null, 'and may do nothing');
select results_eq('select mfa_required, mfa_satisfied from public.api_session()', $$values (true, false)$$, 'the app is told to ask for the code');
select pg_temp.act_as('a3', 'aal1');
select ok((select count(*) from public.leads) > 0, 'a client''s admin still works with a password');
select results_eq('select mfa_required, mfa_satisfied, access from public.api_session()', $$values (false, true, null::text)$$, 'and is not asked for a code');

-- ── What each level reads ──
select pg_temp.act_as('01');
select is(pg_temp.sees(), 'clients AB | people AB | projects AB | leads AB | files AB | forms 1', 'full access reads every client');
select is((select access from public.api_session()), 'full', 'somebody without a level written down has full access');
select pg_temp.act_as('e1');
select is(pg_temp.sees(), 'clients AB | people - | projects - | leads - | files - | forms 0', 'billing reads the clients'' names and nothing of theirs');
select is((select count(*)::int from public.platform_businesses()), 2, 'and the list of clients');
select pg_temp.act_as('e2');
select is(pg_temp.sees(), 'clients A | people A | projects A | leads A | files A | forms 0', 'projects reads its own client only');
select results_eq('select name from public.platform_businesses()', $$values ('Aaranya Developers')$$, 'and only that one in the list');
select results_eq('select access, client_ids from public.api_session()', $$values ('projects', array['00000000-0000-0000-0000-0000000000a1'::uuid])$$, 'the app is told the level and the clients');

-- ── What each level may do ──
create function pg_temp.may(call text) returns boolean language plpgsql as $$
begin execute call; return true; exception when insufficient_privilege then return false; when others then return sqlstate <> '42501' and sqlerrm !~ 'Only the Super Admin'; end $$;
grant execute on function pg_temp.may(text) to authenticated;
create temp table calls (n int, what text, call text, billing boolean, projects boolean);
insert into calls values
  (1, 'add a client', $$select public.create_business('New Co', 'Pune', null, 'Standard', null, null, array['English'])$$, false, false),
  (2, 'stop a client''s access', $$select public.set_business_status('00000000-0000-0000-0000-0000000000a1', 'suspended', 'Not paid')$$, false, false),
  (3, 'see everybody on the platform', $$select * from public.platform_users(null)$$, false, false),
  (4, 'see the people of client A', $$select * from public.platform_users('00000000-0000-0000-0000-0000000000a1')$$, false, true),
  (5, 'see the people of client B', $$select * from public.platform_users('00000000-0000-0000-0000-0000000000b1')$$, false, false),
  (6, 'see invites', $$select * from public.platform_invites('00000000-0000-0000-0000-0000000000a1')$$, false, false),
  (7, 'invite a client''s admin', $$select public.platform_invite_admin('00000000-0000-0000-0000-0000000000a1', 'Some One', 'x@y.test')$$, false, false),
  (8, 'approve onboarding forms', $$select public.approve_client_onboarding(gen_random_uuid(), '{}')$$, false, false),
  (9, 'see website requests', $$select public.platform_website_requests()$$, false, true),
  (10, 'act for client B', $$select public.start_acting('00000000-0000-0000-0000-0000000000b1', 'Help with setup')$$, false, false),
  (11, 'see the Amuwa team', $$select * from public.amuwa_team()$$, false, false),
  (12, 'invite to the Amuwa team', $$select public.invite_amuwa_member('Sneaky', 'sneaky@amuwa.test', 'full', '{}')$$, false, false),
  (13, 'give themselves full access', $$select public.set_amuwa_member(auth.uid(), 'full', '{}', true)$$, false, false),
  (14, 'read who works for whom', $$select * from public.amuwa_clients$$, false, false),
  (15, 'change their own level directly', $$update public.profiles set amuwa_access = 'full' where id = auth.uid()$$, false, false);
grant select on calls to authenticated;
select pg_temp.act_as('e1');
select is(pg_temp.may(call), billing, 'billing: ' || what || case when billing then '' else ' (refused)' end) from calls order by n;
select pg_temp.act_as('e2');
select is(pg_temp.may(call), projects, 'projects: ' || what || case when projects then '' else ' (refused)' end) from calls order by n;
select is(jsonb_array_length(public.platform_website_requests()), 1, 'projects: only the requests of its own client');

-- ── Acting on behalf ends with the assignment ──
select lives_ok($$select public.start_acting('00000000-0000-0000-0000-0000000000a1', 'Help with setup')$$, 'projects acts for its own client');
select is((select role from public.api_session()), 'business_admin', 'and works there as its admin');
select throws_ok($$select public.set_sending_mode('live', '{}')$$, '22023', 'Only Amuwa can turn on real messages', 'but turning on real messages needs full access');
reset role;
delete from public.amuwa_clients where user_id = '00000000-0000-0000-0000-0000000000e2';
set local role authenticated;
select is(pg_temp.sees(), 'clients - | people - | projects - | leads - | files - | forms 0', 'taken off the client, it is over at once');

-- ── Managing the team ──
select pg_temp.act_as('01');
select throws_ok($$select public.set_amuwa_member('00000000-0000-0000-0000-000000000001', 'billing', '{}', true)$$, '22023', 'At least one active person needs full access', 'the last person with full access keeps it');
select throws_ok($$select public.set_amuwa_member('00000000-0000-0000-0000-0000000000a3', 'full', '{}', true)$$, 'P0001', 'Person not found', 'somebody at a client cannot be made an Amuwa person here');
select lives_ok($$select public.set_amuwa_member('00000000-0000-0000-0000-0000000000e2', 'projects', array['00000000-0000-0000-0000-0000000000b1']::uuid[], true)$$, 'Isha gets client B');
select lives_ok($$select public.set_amuwa_member('00000000-0000-0000-0000-0000000000e1', 'billing', '{}', false)$$, 'Leena is turned off');
select lives_ok($$select public.invite_amuwa_member('Farhan Q', 'Farhan@amuwa.test', 'projects', array['00000000-0000-0000-0000-0000000000a1']::uuid[])$$, 'Farhan is invited');
select results_eq('select name, access, status from public.amuwa_team()', $$values ('Farhan Q', 'projects', 'invited'), ('Isha', 'projects', 'active'), ('Leena', 'billing', 'disabled'), ('Platform Owner', 'full', 'active')$$, 'the list shows all of it');
select is((select count(*)::int from public.audit_events where action in ('Changed Amuwa access', 'Removed Amuwa access', 'Invited to the Amuwa team') and severity = 'critical' and at >= now()), 3, 'and every change is in the audit log');
select pg_temp.act_as('e1');
select is(pg_temp.sees(), 'clients - | people - | projects - | leads - | files - | forms 0', 'Leena sees nothing any more');
select pg_temp.act_as('e2');
select is(pg_temp.sees(), 'clients B | people B | projects B | leads B | files B | forms 0', 'Isha sees client B instead');

-- ── The invite job makes the account with exactly that level ──
reset role;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000e3', 'farhan@amuwa.test');
select is((select email from public.claim_invites(5) where email = 'farhan@amuwa.test'), 'farhan@amuwa.test', 'the job picks up the invite');
select public.finish_invite((select id from public.team_invites where email = 'farhan@amuwa.test'), '00000000-0000-0000-0000-0000000000e3', null);
select results_eq($$select p.role, p.amuwa_access, c.business_id from public.profiles p join public.amuwa_clients c on c.user_id = p.id where p.id = '00000000-0000-0000-0000-0000000000e3'$$,
  $$values ('super_admin', 'projects', '00000000-0000-0000-0000-0000000000a1'::uuid)$$, 'Farhan is there with his level and client');
select throws_ok($$insert into public.team_invites (business_id, email, full_name, role) values ('00000000-0000-0000-0000-0000000000a1', 'z@z.test', 'Zed', 'super_admin')$$, '23514', null, 'an invite of a client can never make an Amuwa person');

select * from finish();
rollback;
