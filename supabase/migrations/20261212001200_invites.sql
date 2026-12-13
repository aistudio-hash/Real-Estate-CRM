-- Team invites (owner's choice: a queued job sends them). The business admin queues an invite; a background job running
-- with the service role (never a person's request) sends it through Supabase Auth and adds the person to the team.
-- Undo: drop the functions below and public.team_invites.

create table public.team_invites (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  email text not null check (email = lower(trim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  full_name text not null check (length(full_name) between 2 and 60),
  role text not null check (role in ('business_admin', 'sales_manager', 'sales_executive')),
  status text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed')),
  attempts int not null default 0,
  last_error text,
  user_id uuid references public.profiles on delete set null,
  invited_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create unique index team_invites_one_open_idx on public.team_invites (email) where status in ('queued', 'sending');
create index team_invites_business_id_idx on public.team_invites (business_id);
create index team_invites_user_id_idx on public.team_invites (user_id);
create index team_invites_invited_by_idx on public.team_invites (invited_by);
create index team_invites_queue_idx on public.team_invites (created_at) where status = 'queued';

alter table public.team_invites enable row level security;
revoke all on public.team_invites from anon, authenticated;
grant select (id, business_id, email, full_name, role, status, created_at, sent_at) on public.team_invites to authenticated;
create policy team_invites_read on public.team_invites for select to authenticated using (
  (select private.is_active()) and business_id = (select private.my_business_id()) and (select private.my_role()) in ('business_admin', 'sales_manager'));

create function public.invite_team_member(p_name text, p_email text, p_role text) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := (select private.my_business_id()); e text := lower(trim(p_email)); new_id uuid;
begin
  if not (select private.is_active()) or (select private.my_role()) is distinct from 'business_admin' or b is null then
    raise exception 'Only a business admin can invite people' using errcode = '42501';
  end if;
  if p_role not in ('business_admin', 'sales_manager', 'sales_executive') then raise exception 'Pick a role' using hint = 'FIELD:role'; end if;
  if exists (select 1 from auth.users u where lower(u.email) = e) then
    raise exception 'This address already has an account' using hint = 'FIELD:email';
  end if;
  if exists (select 1 from public.team_invites i where i.email = e and i.status in ('queued', 'sending')) then
    raise exception 'This address is already invited' using hint = 'FIELD:email';
  end if;
  insert into public.team_invites (business_id, email, full_name, role, invited_by) values (b, e, trim(p_name), p_role, auth.uid()) returning id into new_id;
  insert into public.audit_events (business_id, actor_id, action, target) values (b, auth.uid(), 'Invited team member', e);
  return new_id;
end $$;

-- The job: take up to n queued invites (each once, even with two jobs running), then report each one's result.
create function public.claim_invites(p_limit int) returns table (id uuid, email text, full_name text)
language sql volatile security definer set search_path = '' as $$
  update public.team_invites t set status = 'sending', attempts = t.attempts + 1
  where t.id in (select q.id from public.team_invites q where q.status = 'queued' order by q.created_at limit p_limit for update skip locked)
  returning t.id, t.email, t.full_name $$;

create function public.finish_invite(p_invite uuid, p_user uuid, p_error text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare i public.team_invites;
begin
  select * into i from public.team_invites t where t.id = p_invite for update;
  if i.id is null then return; end if;
  if p_error is not null then  -- try again later; give up after 5 tries
    update public.team_invites set status = case when i.attempts >= 5 then 'failed' else 'queued' end, last_error = left(p_error, 300) where id = p_invite;
    return;
  end if;
  insert into public.profiles (id, business_id, full_name, role) values (p_user, i.business_id, i.full_name, i.role)
  on conflict (id) do nothing;
  update public.team_invites set status = 'sent', user_id = p_user, sent_at = now(), last_error = null where id = p_invite;
end $$;

revoke all on function public.invite_team_member(text, text, text), public.claim_invites(int), public.finish_invite(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.invite_team_member(text, text, text) to authenticated;
grant execute on function public.claim_invites(int), public.finish_invite(uuid, uuid, text) to service_role;
