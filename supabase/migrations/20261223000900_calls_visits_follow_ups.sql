-- AI calls, site visits and follow-ups: what broke when an engineer tried to break the product (list C1 to C17).
-- * AI calls: one that cannot start leaves a task and never stops a lead from being saved; at night an automatic call waits for
--   the end of quiet hours (new status 'waiting'); nobody who asked us to stop is called; the end of a call is not missed, not
--   put on another customer and also taken when it comes late; the AI's words, budgets and visit times are read the way people say them.
-- * Site visits: a passed visit asks for its outcome, a customer who did not come gets a call, no visit ten years away.
-- * Follow-ups: they wait while "not interested" is not confirmed, and go out in small groups instead of all in one second.
-- Rollback: update public.ai_calls set status = 'failed' where status = 'waiting'; then restore each function from the file its
-- comment names ("Copied from ..."), the check and both indexes on public.ai_calls from 20261215000100_ai_calls.sql, the trigger
-- ai_calls_journey from 20261216000100_messaging.sql, and drop the new functions private.visit_task and private.ics_fold.

-- ---------- AI calls: starting one ----------
alter table public.ai_calls drop constraint ai_calls_status_check;
alter table public.ai_calls add constraint ai_calls_status_check
  check (status in ('simulated', 'waiting', 'placing', 'placed', 'completed', 'no_result', 'failed'));
drop index public.ai_calls_open_idx;
drop index public.ai_calls_one_open_idx;
create index ai_calls_open_idx on public.ai_calls (status) where status in ('waiting', 'placing', 'placed');
create unique index ai_calls_one_open_idx on public.ai_calls (lead_id) where status in ('waiting', 'placing', 'placed');

-- Copied from 20261218000200_international_phones.sql; new: an automatic call never raises (it leaves a task), it waits while it is
-- quiet hours, nobody who may not be contacted is called, and a lead without a name is greeted as "there".
create or replace function private.place_ai_call(l public.leads, p_by uuid, p_auto boolean) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  b public.businesses; k public.calling_connections; c uuid; key text; first_name text; last_name text; project text; actor text; opens text;
  test_number boolean;
begin
  select * into b from public.businesses where id = l.business_id;
  select * into k from public.calling_connections where business_id = l.business_id;
  actor := coalesce((select full_name from public.profiles where id = p_by), 'Automation');
  if k.business_id is null or lower(k.provider) <> 'bolify' or k.agent_id is null then
    if p_auto then return null; end if;
    raise exception 'Connect Bolify and pick its agent first' using errcode = '22023';
  end if;
  if p_auto and private.contact_block(l) is not null then return null; end if;
  -- By hand a lead marked Not a fit may still be called; these two never.
  if l.communication = 'opted_out' then raise exception 'This customer asked us to stop. Do not call them' using errcode = '22023'; end if;
  if b.status <> 'active' then raise exception 'This business is suspended. It cannot make AI calls' using errcode = '22023'; end if;
  -- AI calls stay India-only: an international call may cost more or be blocked by the dialer.
  if l.phone_e164 not like '+91%' then
    if p_auto then
      insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body)
      values (l.business_id, l.id, 'ai_call', actor, 'AI call skipped', 'The number is outside India. Call or WhatsApp this customer yourself.');
      return null;
    end if;
    raise exception 'AI calls only go to Indian (+91) numbers. Call or WhatsApp this customer yourself.' using errcode = '22023';
  end if;
  if exists (select 1 from public.ai_calls a where a.lead_id = l.id and a.status in ('placing', 'placed')) then
    if p_auto then return null; end if;
    raise exception 'An AI call to this lead is already under way' using errcode = '22023';
  end if;
  if b.sending_mode = 'simulated' then
    delete from public.ai_calls where lead_id = l.id and status = 'waiting';
    insert into public.ai_calls (business_id, lead_id, status, requested_by, finished_at) values (l.business_id, l.id, 'simulated', p_by, now()) returning id into c;
    insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title, body)
    values (l.business_id, l.id, 'ai_call', p_by, actor, 'AI call (simulated)', 'Sending mode is Simulated: no call was placed.');
    return c;
  end if;
  test_number := l.phone_e164 = any (b.test_numbers);
  if not test_number and not (b.live_for_typed_leads and l.entered_by_hand) then
    if p_auto then return null; end if;
    raise exception 'In test mode, AI calls only go to the business''s test numbers' using errcode = '22023';
  end if;
  if not test_number and private.quiet_now(l.business_id) then
    opens := to_char(b.quiet_end::time, 'FMHH12:MI AM');
    if not p_auto then
      raise exception 'It is quiet hours now. Call after %, or add this number to your test numbers.', opens using errcode = '22023';
    end if;
    insert into public.ai_calls (business_id, lead_id, status) values (l.business_id, l.id, 'waiting') on conflict do nothing returning id into c;
    if c is not null then  -- not when it waits already
      insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body)
      values (l.business_id, l.id, 'ai_call', actor, 'AI call will start after quiet hours', 'The AI calls from ' || opens || '.');
    end if;
    return c;
  end if;
  first_name := private.first_name(l.customer_name);
  last_name := case when first_name <> 'there' then nullif(btrim(substr(btrim(l.customer_name), length(first_name) + 1)), '') end;
  select p.name into project from public.projects p where p.id = l.project_id;
  select decrypted_secret into key from vault.decrypted_secrets where id = k.secret_id;
  delete from public.ai_calls where lead_id = l.id and status = 'waiting';  -- this is the call it waited for
  insert into public.ai_calls (business_id, lead_id, status, requested_by) values (l.business_id, l.id, 'placing', p_by) on conflict do nothing returning id into c;
  if c is null then  -- started by someone else in the same moment
    if p_auto then return null; end if;
    raise exception 'An AI call to this lead is already under way' using errcode = '22023';
  end if;
  update public.ai_calls set request_id = net.http_post(
    url := coalesce(nullif(k.api_url, ''), 'https://api.bolifyai.com/api/v1') || '/playground/call',
    headers := jsonb_build_object('x-api-key', key, 'Content-Type', 'application/json'),
    body := jsonb_build_object('first_name', first_name, 'last_name', coalesce(last_name, '-'), 'email', coalesce(l.email, ''),
      'phone_number', jsonb_build_array(l.phone_e164), 'assistant_id', k.agent_id, 'dialer_id', k.dialer_id,
      -- Bolify reads these as script variables ({{project_name}}); every one has a value so the agent never invents one.
      'description', jsonb_build_object('project_name', coalesce(project, 'our project'),
        'customer_name', case when first_name = 'there' then first_name else l.customer_name end)::text),
    timeout_milliseconds := 15000) where id = c;
  insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title, meta)
  values (l.business_id, l.id, 'ai_call', p_by, actor, case when p_auto then 'AI call started automatically' else 'AI call requested' end,
          jsonb_build_object('callId', c));
  return c;
exception when others then
  if not p_auto then raise; end if;
  -- Saving the lead, and the calls after this one, must go on: a person takes over.
  raise warning 'AI call to lead % not started: %', l.id, sqlerrm;
  update public.ai_calls set status = 'failed', error = left(sqlerrm, 300), finished_at = now() where lead_id = l.id and status = 'waiting';
  insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body)
  values (l.business_id, l.id, 'ai_call', 'Automation', 'AI call could not start', 'Something went wrong on our side.');
  perform private.task_once(l.id, 'AI call could not start. Call the customer yourself');
  return null;
end $$;

-- Copied from 20261215000100_ai_calls.sql; new: a call that could not start leaves a task, and calls that waited for the end of
-- quiet hours start here.
create or replace function private.ai_calls_tick() returns void language plpgsql volatile security definer set search_path = '' as $$
declare c public.ai_calls; resp record; msg text; biz uuid; w record;
begin
  for c in select * from public.ai_calls where status = 'placing' for update skip locked loop
    select r.status_code, r.timed_out, r.error_msg into resp from net._http_response r where r.id = c.request_id;
    if not found then
      if c.created_at > now() - interval '5 minutes' then continue; end if;
      msg := 'Bolify did not answer';
    elsif resp.status_code between 200 and 299 then
      update public.ai_calls set status = 'placed' where id = c.id;
      continue;
    else
      msg := case when resp.status_code in (401, 403) then 'Bolify refused the API key'
                  else 'Bolify answered ' || coalesce(resp.status_code::text, left(resp.error_msg, 100), 'nothing') end;
    end if;
    update public.ai_calls set status = 'failed', error = msg, finished_at = now(), request_id = null where id = c.id;
    insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body)
    values (c.business_id, c.lead_id, 'ai_call', 'AI calling', 'AI call could not start', case when resp.status_code in (401, 403) then 'Bolify refused the API key.'
      when resp.status_code = 402 then 'There is no credit left at Bolify.' when resp.status_code is null then 'Bolify did not answer.' else 'Bolify could not take the call.' end);
    perform private.task_once(c.lead_id, 'AI call could not start. Call the customer yourself');
  end loop;
  for c in select * from public.ai_calls where status = 'placed' and created_at < now() - interval '15 minutes' for update skip locked loop
    update public.ai_calls set status = 'no_result', finished_at = now() where id = c.id;
    insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body)
    values (c.business_id, c.lead_id, 'ai_call', 'AI calling', 'AI call: no result received', 'Bolify did not report back within 15 minutes.');
    insert into public.lead_tasks (business_id, lead_id, title, due, owner_id)
    select c.business_id, c.lead_id, 'AI call: no result. Check it in Bolify and record what happened', (now() at time zone 'Asia/Kolkata')::date, l.owner_id
    from public.leads l where l.id = c.lead_id;
  end loop;
  -- Calls that waited for the end of quiet hours: longest waiting first, at most 5 a minute per business.
  for biz in select distinct a.business_id from public.ai_calls a where a.status = 'waiting' loop
    if private.quiet_now(biz) then continue; end if;
    for w in select a.id, l as lead from public.ai_calls a join public.leads l on l.id = a.lead_id
             where a.business_id = biz and a.status = 'waiting' order by a.created_at limit 5 for update of a, l skip locked loop
      -- Overnight the customer may have started to talk to us or booked a visit; place_ai_call checks the rest again.
      if (w.lead).stage in ('acquisition', 'awareness') and not exists (select 1 from public.site_visits s
           where s.lead_id = (w.lead).id and s.status in ('scheduled', 'confirmed') and s.at >= now()) then
        perform private.place_ai_call(w.lead, null, true);
      end if;
      delete from public.ai_calls where id = w.id and status = 'waiting';
      if found then
        insert into public.timeline_events (business_id, lead_id, kind, actor_name, title)
        values (biz, (w.lead).id, 'ai_call', 'Automation', 'AI call not needed any more');
      end if;
    end loop;
  end loop;
end $$;

-- Copied from 20261223000200_health_calls_and_messages.sql; new: a call that waits for the morning is not the last call.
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
  select * into ac from public.ai_calls where business_id = b and status not in ('simulated', 'waiting') order by created_at desc limit 1;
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
