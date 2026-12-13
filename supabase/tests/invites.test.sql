-- Team invites: the business admin queues an invite; a background job (service role) sends it and creates the profile.
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

create function pg_temp.act_as(uid uuid, aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true) $$;
create temp table inv (id uuid);
grant all on inv to authenticated, service_role;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
select throws_ok($$select public.invite_team_member('Neha Joshi', 'neha@example.com', 'sales_executive')$$, '42501', null, 'a manager cannot invite');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3', 'aal1');
select throws_ok($$select public.invite_team_member('Neha Joshi', 'neha@example.com', 'sales_executive')$$, '42501', null, 'nor an admin without the second step');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
insert into inv select public.invite_team_member('Neha Joshi', ' Neha@Example.com ', 'sales_executive');
select is((select status from public.team_invites where id = (select id from inv)), 'queued', 'the admin queues an invite');
select is((select email from public.team_invites where id = (select id from inv)), 'neha@example.com', 'with a clean address');
select throws_like($$select public.invite_team_member('Neha J', 'neha@example.com', 'sales_manager')$$, '%can''t be invited%', 'the same address twice is refused');
select throws_like($$select public.invite_team_member('Arjun', 'exec1.a@demo.local', 'sales_executive')$$, '%can''t be invited%', 'so is someone who already has an account, with the same words (no telling which)');
select throws_like($$select public.invite_team_member('Boss', 'boss@example.com', 'super_admin')$$, '%Pick a role%', 'and the platform role');
select throws_ok($$insert into public.team_invites (business_id, email, full_name, role) values ('00000000-0000-0000-0000-0000000000a1', 'x@example.com', 'X', 'sales_executive')$$,
  '42501', null, 'nobody writes invites directly');
select throws_ok($$select * from public.claim_invites(10)$$, '42501', null, 'people cannot run the sending job');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000b5');
select is((select count(*)::int from public.team_invites), 0, 'another business sees none of these invites');
reset role;

-- The job (service role)
set local role service_role;
select is((select count(*)::int from public.claim_invites(10) where id = (select id from inv)), 1, 'the job picks up the queued invite');
select is((select count(*)::int from public.claim_invites(10) where id = (select id from inv)), 0, 'and does not pick it up twice');
reset role;  -- Supabase Auth creates the account; stand in for it here
insert into auth.users (id, email, instance_id, aud, role) values ('00000000-0000-0000-0000-00000000c001', 'neha@example.com', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
set local role service_role;
select public.finish_invite((select id from inv), '00000000-0000-0000-0000-00000000c001', null);
reset role;
select results_eq($$select p.business_id, p.role, p.full_name, i.status from public.profiles p join public.team_invites i on i.user_id = p.id where i.id = (select id from inv)$$,
  $$values ('00000000-0000-0000-0000-0000000000a1'::uuid, 'sales_executive', 'Neha Joshi', 'sent')$$, 'once sent, the person is on the team with the invited role');
insert into public.team_invites (business_id, email, full_name, role, attempts, invited_by) values ('00000000-0000-0000-0000-0000000000a1', 'fail@example.com', 'Fail Case', 'sales_executive', 1, '00000000-0000-0000-0000-0000000000a3');
set local role service_role;
select public.finish_invite((select id from public.team_invites where email = 'fail@example.com'), null, 'smtp down');
reset role;
select results_eq($$select status, last_error from public.team_invites where email = 'fail@example.com'$$, $$values ('queued', 'smtp down')$$,
  'a failed send goes back to the queue to try again, with the reason');

-- A job that died mid-send: the invite is picked up again after 15 minutes
reset role;
update public.team_invites set status = 'sending', claimed_at = now() - interval '20 minutes' where email = 'fail@example.com';
set local role service_role;
select is((select count(*)::int from public.claim_invites(10) where email = 'fail@example.com'), 1, 'a stuck invite is picked up again');
reset role;
-- Sent only while the business and the inviter are still active
insert into public.team_invites (business_id, email, full_name, role, invited_by) values
  ('00000000-0000-0000-0000-0000000000a1', 'late@example.com', 'Late Case', 'sales_executive', '00000000-0000-0000-0000-0000000000a4');
set local role service_role;
select is((select count(*)::int from public.claim_invites(10) where email = 'late@example.com'), 0, 'an invite from someone who is no longer an admin is not sent');
reset role;
select is((select status from public.team_invites where email = 'late@example.com'), 'failed', 'and is marked failed');

select * from finish();
rollback;
