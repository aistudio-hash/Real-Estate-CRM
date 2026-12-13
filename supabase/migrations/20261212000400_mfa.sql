-- Two-step verification (TOTP) enforced in the database, and one-time recovery codes.
--
-- Rule: a session may read or change business data only when its token is at assurance level aal2 (password + authenticator),
-- or when the person's role does not require two-step (sales manager, sales executive) and they have not set up an authenticator.
-- Super Admin and Business admin always need aal2. This holds for the API and for anyone calling the database directly with
-- the public key, so the screens cannot be bypassed.
--
-- Recovery codes never raise a session to aal2: redeeming one only removes the person's lost authenticator, after which
-- they must set up a new one (enrolment is allowed at aal1) before any data is readable.
--
-- Rollback: drop function public.redeem_recovery_code(text), public.generate_recovery_codes(); drop table public.recovery_codes;
--   drop the *_mfa policies; restore private.is_active() and public.api_session() from 20261212000100 / 20261212000200.

-- ── The rule ──
create function private.mfa_satisfied() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
    or (
      (select role from public.profiles where id = auth.uid()) not in ('super_admin', 'business_admin')
      and not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')
    ) $$;
revoke all on function private.mfa_satisfied() from public;
grant execute on function private.mfa_satisfied() to authenticated;

-- Every policy and every security-definer function already checks is_active(); adding the rule here covers all of them,
-- including the functions that skip row level security (claim, reveal, notes, tasks, duplicate check).
create or replace function private.is_active() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p left join public.businesses b on b.id = p.business_id
    where p.id = auth.uid() and p.status = 'active' and (p.business_id is null or b.status = 'active'))
  and (select private.mfa_satisfied()) $$;

-- Belt and braces: a restrictive policy on every table, so a future permissive policy that forgets is_active() still can't
-- open data to a session without two-step.
create policy businesses_mfa on public.businesses as restrictive for all to authenticated
  using ((select private.mfa_satisfied())) with check ((select private.mfa_satisfied()));
create policy profiles_mfa on public.profiles as restrictive for all to authenticated
  using ((select private.mfa_satisfied())) with check ((select private.mfa_satisfied()));
create policy projects_mfa on public.projects as restrictive for all to authenticated
  using ((select private.mfa_satisfied())) with check ((select private.mfa_satisfied()));
create policy leads_mfa on public.leads as restrictive for all to authenticated
  using ((select private.mfa_satisfied())) with check ((select private.mfa_satisfied()));
create policy timeline_mfa on public.timeline_events as restrictive for all to authenticated
  using ((select private.mfa_satisfied())) with check ((select private.mfa_satisfied()));
create policy tasks_mfa on public.lead_tasks as restrictive for all to authenticated
  using ((select private.mfa_satisfied())) with check ((select private.mfa_satisfied()));
create policy audit_mfa on public.audit_events as restrictive for all to authenticated
  using ((select private.mfa_satisfied())) with check ((select private.mfa_satisfied()));

-- ── api_session: also says where the person stands on two-step, so the API can answer MFA_REQUIRED clearly ──
drop function public.api_session();
create function public.api_session()
returns table (user_id uuid, business_id uuid, role text, full_name text, email text, user_status text, business_status text,
               aal text, mfa_required boolean, has_factor boolean, mfa_satisfied boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, p.business_id, p.role, p.full_name, u.email::text, p.status, b.status,
         coalesce(auth.jwt() ->> 'aal', 'aal1'),
         p.role in ('super_admin', 'business_admin'),
         exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified'),
         private.mfa_satisfied()
  from public.profiles p
  left join public.businesses b on b.id = p.business_id
  left join auth.users u on u.id = p.id
  where p.id = auth.uid()
$$;
revoke execute on function public.api_session() from public, anon;
grant execute on function public.api_session() to authenticated;

-- ── Recovery codes ──
create table public.recovery_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  code_hash text not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index recovery_codes_user_id_idx on public.recovery_codes (user_id);
alter table public.recovery_codes enable row level security;
-- No policies and no grants: only the two functions below touch this table. Codes are stored as SHA-256 hashes.
revoke all on public.recovery_codes from anon, authenticated;

-- 10 fresh codes (80 random bits each, shown as xxxxx-xxxxx-xxxxx-xxxxx), replacing any earlier set. Only at aal2,
-- so a stolen password alone can't mint codes. The plain codes are returned once and never stored.
create function public.generate_recovery_codes() returns setof text language plpgsql volatile security definer set search_path = '' as $$
declare code text; raw text; i int; biz uuid;
begin
  if auth.uid() is null or coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'Finish two-step verification first' using errcode = '42501', hint = 'MFA_REQUIRED';
  end if;
  delete from public.recovery_codes where user_id = auth.uid();
  for i in 1..10 loop
    raw := encode(extensions.gen_random_bytes(10), 'hex');
    code := substr(raw, 1, 5) || '-' || substr(raw, 6, 5) || '-' || substr(raw, 11, 5) || '-' || substr(raw, 16, 5);
    insert into public.recovery_codes (user_id, code_hash) values (auth.uid(), encode(extensions.digest(raw, 'sha256'), 'hex'));
    return next code;
  end loop;
  select business_id into biz from public.profiles where id = auth.uid();
  insert into public.audit_events (business_id, actor_id, action, target) values (biz, auth.uid(), 'Created recovery codes', 'Two-step verification');
end $$;

-- Uses one code: marks it used and removes the person's authenticators, so they must set up a new one. Never grants aal2.
-- Returns false for a wrong, used or someone else's code (no detail, so codes can't be probed).
create function public.redeem_recovery_code(p_code text) returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare raw text := lower(regexp_replace(coalesce(p_code, ''), '[^0-9a-fA-F]', '', 'g')); used uuid; biz uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  select business_id into biz from public.profiles where id = auth.uid();
  update public.recovery_codes set used_at = now()
  where id = (select id from public.recovery_codes
              where user_id = auth.uid() and used_at is null and code_hash = encode(extensions.digest(raw, 'sha256'), 'hex')
              limit 1 for update)
  returning id into used;
  if used is null then
    insert into public.audit_events (business_id, actor_id, action, target) values (biz, auth.uid(), 'Wrong recovery code', 'Two-step verification');
    return false;
  end if;
  -- shortcut: deletes from Supabase Auth's own table to avoid giving the API the service key; if Supabase changes this table,
  -- switch to auth.admin.mfa.deleteFactor from a server-only function (guarded by supabase/tests/mfa.test.sql).
  delete from auth.mfa_factors where user_id = auth.uid();
  insert into public.audit_events (business_id, actor_id, action, target) values (biz, auth.uid(), 'Used a recovery code', 'Two-step verification');
  return true;
end $$;

revoke execute on function public.generate_recovery_codes(), public.redeem_recovery_code(text) from public, anon;
grant execute on function public.generate_recovery_codes(), public.redeem_recovery_code(text) to authenticated;
