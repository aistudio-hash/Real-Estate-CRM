-- System health shows AI calling and messaging as they are: both said "not set up" even while calls and messages went out.
-- Rollback: recreate public.system_health from 20261214000400_calling_connection_health.sql.

-- Copied from 20261214000400_calling_connection_health.sql; only the AI calling and messaging rows are new.
create or replace function public.system_health() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  b uuid := (select private.my_business_id());
  services jsonb := '[]'; incidents jsonb := '[]'; croc public.crocodial_links; vc public.calling_connections; prov text;
  ac public.ai_calls; mc public.messaging_connections; msg public.messages;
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
  select * into ac from public.ai_calls where business_id = b and status <> 'simulated' order by created_at desc limit 1;
  services := services || jsonb_build_object('id', 'calling', 'name', 'AI calling', 'kind', 'Voice agent', 'at', coalesce(ac.created_at, vc.connected_at),
    'status', case when vc.business_id is null then 'off' when ac.status = 'failed' then 'degraded' else 'operational' end,
    'note', case when prov = '' then 'No provider picked yet' when vc.business_id is null then prov || ' picked, account not connected yet'
                 when ac.status = 'failed' then 'The last call could not be placed' when ac.id is null then 'Connected, no calls yet' else 'Last call' end);

  select count(*) filter (where status = 'queued' and created_at < now() - interval '1 hour'), count(*) filter (where status = 'failed'),
         max(created_at) filter (where status = 'failed')
    into queued, failed, failed_at from public.team_invites where business_id = b and created_at > now() - interval '30 days';
  services := services || jsonb_build_object('id', 'invites', 'name', 'Team invites', 'kind', 'E-mail', 'at', null,
    'status', case when failed > 0 then 'down' when queued > 0 then 'degraded' else 'operational' end,
    'note', case when failed > 0 then failed || ' invite(s) could not be sent in the last 30 days'
                 when queued > 0 then queued || ' invite(s) waiting more than an hour: run the invite job' else 'Nothing waiting' end);

  select * into mc from public.messaging_connections where business_id = b;
  select * into msg from public.messages where business_id = b and status not in ('simulated', 'skipped') order by created_at desc limit 1;
  services := services || jsonb_build_object('id', 'messaging', 'name', 'WhatsApp and e-mail', 'kind', 'Messaging', 'at', msg.created_at,
    'status', case when mc.wa_secret_id is null and mc.email_secret_id is null then 'off' when msg.status = 'failed' then 'degraded' else 'operational' end,
    'note', case when mc.wa_secret_id is null and mc.email_secret_id is null then 'Not connected'
                 when msg.status = 'failed' then 'The last ' || case msg.channel when 'whatsapp' then 'WhatsApp message' else 'e-mail' end || ' could not be sent'
                 when msg.id is null then 'Connected, nothing sent yet' else 'Last message' end);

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
