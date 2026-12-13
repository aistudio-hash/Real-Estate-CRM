-- AI calling, step 1: the business admin picks the voice agent provider for phase 5. Nothing calls out yet; no key is stored.
-- Rollback: drop function public.calling_provider(), public.save_calling_provider(text);
-- alter table public.businesses drop column calling_provider.

alter table public.businesses
  add column calling_provider text not null default '' check (calling_provider in ('', 'bolna', 'retell', 'vapi'));

-- Everyone in the business can see which provider was picked ('' = none yet).
create function public.calling_provider() returns text
language plpgsql stable security definer set search_path = '' as $$
declare p text;
begin
  if not (select private.is_active()) then raise exception 'Not signed in' using errcode = '42501'; end if;
  select calling_provider into p from public.businesses where id = (select private.my_business_id());
  if p is null then raise exception 'No business' using errcode = '42501'; end if;
  return p;
end $$;

-- Only the business admin picks it; the check constraint refuses an unknown provider.
create function public.save_calling_provider(p text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := (select private.my_business_id());
begin
  if not (select private.is_active()) or (select private.my_role()) is distinct from 'business_admin' or b is null then
    raise exception 'Only a business admin can pick the calling provider' using errcode = '42501';
  end if;
  update public.businesses set calling_provider = p where id = b;
  insert into public.audit_events (business_id, actor_id, action, target) values (b, auth.uid(), 'Picked the AI calling provider', coalesce(nullif(p, ''), 'none'));
  return p;
end $$;

revoke execute on function public.calling_provider(), public.save_calling_provider(text) from public, anon;
grant execute on function public.calling_provider(), public.save_calling_provider(text) to authenticated;
