-- A project's website link, shown on its Website tab. A business admin can type it in, and a page builder (an n8n
-- workflow) can set it with the secret of a lead source connected to that project, the same secret its form posts with.
-- Rollback: drop function public.set_project_website(uuid, text, text); alter table public.projects drop column website_url;

alter table public.projects add column website_url text
  constraint projects_website_url_check check (website_url is null or (website_url ~ '^https?://[^\s]+$' and length(website_url) <= 500));

create function public.set_project_website(p_source uuid, p_secret text, p_url text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare s public.lead_sources; u text := nullif(btrim(coalesce(p_url, '')), '');
begin
  select * into s from public.lead_sources where id = p_source and active;
  if s.id is null or s.project_id is null
     or s.secret_hash is distinct from encode(extensions.digest(coalesce(p_secret, ''), 'sha256'), 'hex')
     or exists (select 1 from public.businesses b where b.id = s.business_id and b.status <> 'active') then
    return 'refused';
  end if;
  if u is not null and (u !~ '^https?://[^\s]+$' or length(u) > 500) then return 'invalid'; end if;
  update public.projects set website_url = u where id = s.project_id;
  insert into public.audit_events (business_id, actor_id, action, target)
  values (s.business_id, null, 'Set the project website', s.name || ': ' || coalesce(u, 'removed'));
  return 'saved';
end $$;
revoke all on function public.set_project_website(uuid, text, text) from public;
grant execute on function public.set_project_website(uuid, text, text) to anon;
