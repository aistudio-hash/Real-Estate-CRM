-- Password-only sign-in (owner's decision, 17 Dec 2026): nobody, admins included, needs the authenticator code any more.
-- Anyone signed in with their password may read and change their business's data, as RLS and roles already allow.
-- Authenticators that were set up are left in place but no longer asked for; recovery codes still need aal2 and are unused.
-- Rollback: recreate private.mfa_satisfied() from 20261212000400_mfa.sql.

create or replace function private.mfa_satisfied() returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null $$;
