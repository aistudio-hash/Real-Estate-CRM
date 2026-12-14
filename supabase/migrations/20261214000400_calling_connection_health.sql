-- AI calling step 2 and system health.
-- 1. Any voice agent provider can be picked, not only Bolna, Retell AI and Vapi (the owner's choice: stay flexible).
-- 2. The business admin connects the picked provider: its API key (kept in Supabase Vault, never readable back) and the phone
--    number the agent will call from. Nothing calls out: live calls are backend phase 5.
-- 3. System health: one read of the checks the FMS can make today (lead sources, Crocodial, invites, AI calling, messaging).
-- Rollback: drop function public.system_health(), public.calling_connection(), public.connect_calling(text, text, text),
-- public.disconnect_calling(), private.require_calling_admin(); delete from vault.secrets where name like 'calling:%';
-- drop table public.calling_connections; restore businesses_calling_provider_check and public.save_calling_provider(text)
-- from 20261213000100_calling_provider.sql.

alter table public.businesses drop constraint businesses_calling_provider_check;
alter table public.businesses add constraint businesses_calling_provider_check
  check (calling_provider = '' or (length(calling_provider) between 2 and 60 and calling_provider = btrim(calling_provider)
    and calling_provider !~ '[[:cntrl:]<>]'));

-- One connection per business, for the provider picked on businesses.calling_provider.
create table public.calling_connections (
  business_id uuid primary key references public.businesses on delete cascade,
  provider text not null,
  secret_id uuid not null,                          -- Vault secret: the provider's API key
  key_hint text not null,                           -- last 4 characters, to tell keys apart on screen
  phone_e164 text not null check (phone_e164 ~ '^\+[1-9]\d{7,14}$'),
  api_url text not null default '' check (api_url = '' or (length(api_url) <= 300 and api_url ~ '^https://[^\s<>"]{4,}$')),
  connected_at timestamptz not null default now(),
  connected_by uuid references public.profiles on delete set null
);
create index calling_connections_connected_by_idx on public.calling_connections (connected_by);
alter table public.calling_connections enable row level security;
revoke all on public.calling_connections from anon, authenticated;  -- read only through the functions below

create function private.require_calling_admin() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare b uuid := (select private.my_business_id());
begin
  if not (select private.is_active()) or (select private.my_role()) is distinct from 'business_admin' or b is null then
    raise exception 'Only a business admin can set up AI calling' using errcode = '42501';
  end if;
  return b;
end $$;

-- Picking another provider drops the saved key and number: they belong to the old one.
create or replace function public.save_calling_provider(p text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := private.require_calling_admin(); k public.calling_connections;
begin
  update public.businesses set calling_provider = p where id = b;
  delete from public.calling_connections where business_id = b and provider is distinct from p returning * into k;
  if k.business_id is not null then delete from vault.secrets where id = k.secret_id; end if;
  insert into public.audit_events (business_id, actor_id, action, target) values (b, auth.uid(), 'Picked the AI calling provider', coalesce(nullif(p, ''), 'none'));
  return p;
end $$;

-- Everyone in the business sees whether calling is connected, the number and the key's last 4 characters; never the key.
create function public.calling_connection()
returns table (connected boolean, phone text, key_hint text, api_url text, connected_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare b uuid := (select private.my_business_id());
begin
  if not (select private.is_active()) or b is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  return query select k.business_id is not null, k.phone_e164, k.key_hint, k.api_url, k.connected_at
  from (select 1) one left join public.calling_connections k on k.business_id = b;
end $$;

-- Saves (or replaces) the key and number for the picked provider. The key is not checked with the provider yet (phase 5).
create function public.connect_calling(p_key text, p_phone text, p_api_url text default '') returns void
language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := private.require_calling_admin(); prov text; k public.calling_connections;
begin
  select calling_provider into prov from public.businesses where id = b;
  if coalesce(prov, '') = '' then raise exception 'Pick a provider first' using errcode = '22023'; end if;
  if p_key is null or length(p_key) not between 8 and 512 or p_key ~ '\s' then
    raise exception 'Paste the API key from your provider''s dashboard' using errcode = '22023';
  end if;
  if p_phone is null or p_phone !~ '^\+[1-9]\d{7,14}$' then
    raise exception 'Enter the number with its country code, like +919876543210' using errcode = '22023';
  end if;
  if coalesce(p_api_url, '') <> '' and (length(p_api_url) > 300 or p_api_url !~ '^https://[^\s<>"]{4,}$') then
    raise exception 'The API address must start with https://' using errcode = '22023';
  end if;
  select * into k from public.calling_connections where business_id = b;
  if k.business_id is null then
    insert into public.calling_connections (business_id, provider, secret_id, key_hint, phone_e164, api_url, connected_by)
    values (b, prov, vault.create_secret(p_key, 'calling:' || b, 'AI calling API key'), right(p_key, 4), p_phone, coalesce(p_api_url, ''), auth.uid());
  else
    perform vault.update_secret(k.secret_id, p_key);
    update public.calling_connections set provider = prov, key_hint = right(p_key, 4), phone_e164 = p_phone, api_url = coalesce(p_api_url, ''),
      connected_at = now(), connected_by = auth.uid() where business_id = b;
  end if;
  insert into public.audit_events (business_id, actor_id, action, target, severity) values (b, auth.uid(), 'Connected the AI calling account', prov, 'warning');
end $$;

create function public.disconnect_calling() returns void language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := private.require_calling_admin(); k public.calling_connections;
begin
  delete from public.calling_connections where business_id = b returning * into k;
  if k.business_id is null then raise exception 'AI calling is not connected' using errcode = '22023'; end if;
  delete from vault.secrets where id = k.secret_id;
  insert into public.audit_events (business_id, actor_id, action, target, severity) values (b, auth.uid(), 'Disconnected the AI calling account', k.provider, 'warning');
end $$;

-- System health for admins and managers: what the FMS can check today. Status: operational, degraded, down or off (not set up).
create function public.system_health() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  b uuid := (select private.my_business_id());
  services jsonb := '[]'; incidents jsonb := '[]'; croc public.crocodial_links; vc public.calling_connections; prov text;
  queued int; failed int; failed_at timestamptz;
begin
  if not (select private.is_active()) or b is null or (select private.my_role()) not in ('business_admin', 'sales_manager') then
    raise exception 'Only admins and managers can see system health' using errcode = '42501';
  end if;

  -- Each active lead source: a source that once sent leads and then went quiet for 3 days needs a look.
  services := services || coalesce((select jsonb_agg(jsonb_build_object('id', 'source:' || s.id, 'name', s.name, 'kind', 'Lead source',
      'status', case when s.last_lead_at is null or s.last_lead_at > now() - interval '3 days' then 'operational' else 'degraded' end,
      'at', s.last_lead_at, 'note', case when s.last_lead_at is null then 'No leads yet' else 'Last lead' end) order by s.name)
    from public.lead_sources s where s.business_id = b and s.active and s.name <> 'Crocodial'), '[]');

  select * into croc from public.crocodial_links where business_id = b;
  services := services || jsonb_build_object('id', 'crocodial', 'name', 'Crocodial', 'kind', 'Staff calling', 'at', croc.last_synced_at,
    'status', case when croc.business_id is null then 'off' when croc.last_error is not null then 'down'
                   when coalesce(croc.last_synced_at, croc.connected_at) < now() - interval '30 minutes' then 'degraded' else 'operational' end,
    'note', case when croc.business_id is null then 'Not connected' when croc.last_error is not null then croc.last_error
                 when croc.last_synced_at is null then 'Waiting for the first sync' else 'Last synced' end);

  select case calling_provider when 'bolna' then 'Bolna' when 'retell' then 'Retell AI' when 'vapi' then 'Vapi' else calling_provider end
    into prov from public.businesses where id = b;
  select * into vc from public.calling_connections where business_id = b;
  services := services || jsonb_build_object('id', 'calling', 'name', 'AI calling', 'kind', 'Voice agent', 'status', 'off', 'at', vc.connected_at,
    'note', case when prov = '' then 'No provider picked yet' when vc.business_id is null then prov || ' picked, account not connected yet'
                 else prov || ' account saved; live calls start in backend phase 5' end);

  select count(*) filter (where status = 'queued' and created_at < now() - interval '1 hour'), count(*) filter (where status = 'failed'),
         max(created_at) filter (where status = 'failed')
    into queued, failed, failed_at from public.team_invites where business_id = b and created_at > now() - interval '30 days';
  services := services || jsonb_build_object('id', 'invites', 'name', 'Team invites', 'kind', 'E-mail', 'at', null,
    'status', case when failed > 0 then 'down' when queued > 0 then 'degraded' else 'operational' end,
    'note', case when failed > 0 then failed || ' invite(s) could not be sent in the last 30 days'
                 when queued > 0 then queued || ' invite(s) waiting more than an hour: run the invite job' else 'Nothing waiting' end);

  services := services || jsonb_build_object('id', 'messaging', 'name', 'WhatsApp, SMS and e-mail', 'kind', 'Messaging', 'status', 'off', 'at', null,
    'note', 'Arrives with messaging (backend phase 3)');

  -- Incidents: enquiries a source sent that could not become leads (last 7 days, per source and day), failed invites, Crocodial errors.
  incidents := coalesce((select jsonb_agg(i order by i ->> 'at' desc) from (
    select jsonb_build_object('id', 'capture:' || s.id || ':' || d, 'at', max(e.received_at), 'severity', 'warning', 'resolved', false,
      'title', s.name || ': ' || count(*) || ' enquir' || case when count(*) = 1 then 'y' else 'ies' end || ' could not become leads') as i
    from public.capture_events e join public.lead_sources s on s.id = e.source_id, lateral (select (e.received_at at time zone 'Asia/Kolkata')::date as d) dd
    where e.business_id = b and e.result in ('refused', 'invalid') and e.received_at > now() - interval '7 days'
    group by s.id, s.name, d
  ) x), '[]');
  if failed > 0 then
    incidents := incidents || jsonb_build_object('id', 'invites', 'at', failed_at, 'severity', 'warning', 'resolved', false, 'title', 'Team invites could not be sent');
  end if;
  if croc.last_error is not null then
    incidents := incidents || jsonb_build_object('id', 'crocodial', 'at', coalesce(croc.last_synced_at, croc.connected_at), 'severity', 'critical', 'resolved', false,
      'title', 'Crocodial sync stopped');
  end if;

  return jsonb_build_object('services', services, 'incidents', incidents, 'captures', (
    select jsonb_build_object('created24h', count(*) filter (where result = 'created'), 'duplicates24h', count(*) filter (where result = 'duplicate'),
      'problems24h', count(*) filter (where result in ('refused', 'invalid')))
    from public.capture_events where business_id = b and received_at > now() - interval '24 hours'));
end $$;

revoke execute on function public.calling_connection(), public.connect_calling(text, text, text), public.disconnect_calling(),
  public.system_health(), private.require_calling_admin() from public, anon;
grant execute on function public.calling_connection(), public.connect_calling(text, text, text), public.disconnect_calling(),
  public.system_health(), private.require_calling_admin() to authenticated;
