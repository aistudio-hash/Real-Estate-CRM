-- api_session(): the one database call that signs an API request in. PostgREST has already checked the token;
-- this returns who the caller is and whether they and their business are active. Read on every request: no cache,
-- so a suspension takes effect on the next request.
-- Rollback: drop function public.api_session();

create function public.api_session()
returns table (user_id uuid, business_id uuid, role text, full_name text, user_status text, business_status text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.business_id, p.role, p.full_name, p.status, b.status
  from public.profiles p left join public.businesses b on b.id = p.business_id
  where p.id = auth.uid()
$$;
revoke execute on function public.api_session() from public, anon;
grant execute on function public.api_session() to authenticated;
