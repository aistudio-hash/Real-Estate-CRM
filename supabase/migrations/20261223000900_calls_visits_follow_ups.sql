-- AI calls, site visits and follow-ups: what broke when an engineer tried to break the product.
-- * AI calls: one that cannot start leaves a task and never stops a lead from being saved; at night an automatic call waits for
--   the end of quiet hours (new status 'waiting'); nobody who asked us to stop is called; the end of a call is not missed, not
--   put on another customer and also taken when it comes late; the AI's words, budgets and visit times are read the way people say them.
-- * Site visits: a passed visit asks for its outcome, a customer who did not come gets a call, no visit ten years away.
-- * Follow-ups: they wait while "not interested" is not confirmed, and go out in small groups instead of all in one second.
-- Rollback: update public.ai_calls set status = 'failed' where status = 'waiting'; then restore each function from the file its
-- comment names ("Copied from ..."), the check and both indexes on public.ai_calls from 20261215000100_ai_calls.sql, the trigger
-- ai_calls_journey from 20261216000100_messaging.sql, and drop the new functions private.ai_call_has_answers,
-- private.ai_call_visit, private.visit_task and private.ics_fold.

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
  select p.name into project from public.projects p where p.id = nullif(l.project_id::text, l.requirements ->> 'projectGuess')::uuid;  -- a guess is not named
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

-- Copied from 20261215000100_ai_calls.sql; new: a call that could not start leaves a task, a call whose customer gave answers does not
-- end as "no result", and calls that waited for the end of quiet hours start here.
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
    if private.ai_call_has_answers(c.id) then
      perform private.apply_ai_call(c.id, 'unknown', 'The customer talked to the AI, but the final report did not arrive. Listen to the recording in Bolify.', null, null, null);
      -- The note tells receive_ai_call_report that no person typed this outcome: a late report still counts in full.
      update public.ai_calls set error = 'No final report within 15 minutes' where id = c.id;
      perform private.ai_call_visit(c.id, null, true);
      continue;
    end if;
    update public.ai_calls set status = 'no_result', finished_at = now() where id = c.id;
    insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body)
    values (c.business_id, c.lead_id, 'ai_call', 'AI calling', 'AI call: no result received', 'Bolify did not report back within 15 minutes.');
    perform private.task_once(c.lead_id, 'AI call: no result. Check it in Bolify and record what happened', 'AI call: no ');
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

-- ---------- AI calls: reading what the AI says ----------
-- Copied from 20261215000100_ai_calls.sql; new: "not" and "no" in front of the interest, refused visits, and 'no_answer' when nobody
-- picked up. The text is cut at its commas and full stops, so "Interested, no site visit yet" stays interested.
create or replace function private.ai_call_outcome(p text) returns text language sql immutable set search_path = '' as $$
  select case
    -- "Not sure if interested", "interest not clear": a person listens.
    when t ~ '\m(not|un|isnt) ?(sure|clear|certain|known|confirmed)( \w+){0,4} inte?rest|\minte?rest( level)? (is )?(not |un)(clear|certain|known|confirmed)' then 'unknown'
    when t ~ ('\m(no|non|not|never|neither|nor|without|zero|lost|lacks?|hardly|(is|was|are|do|does|did|has|had|wo|ca)nt)(?! only| just)( (?!and\M|still\M)\w+){0,5} inte?rest(?! rate)'
      || '|\m(un|dis|not) ?inte?rest|\minte?rest(ed)?( \|)? (no|none|nil|false|zero)( \||$)') then 'not_interested'
    when t ~ '\minte?rest(?! rate)' then 'interested'
    -- Nobody picked up; "gave no answer about the budget" is not that.
    when t ~ ('\m(no|not|un|never|didnt|isnt|wasnt|nobody|no one) ?(answer(ed|ing)?|respon(se|d|ded|ding)|reply|replied)\M(?![^|]*\m(questions?|about|budget|visit|properly|clearly)\M)'
      || '|\m(not|never|didnt|isnt|wasnt|nobody|no one) pick(ed|ing|s)?( up\M| (the |my |our )?(call|phone)\M| by\M| \||$)'
      || '|\m(not|cannot|couldnt|cant|didnt|unable to|failed to)( be| get| getting)? (reach(ed)?(?! an?\M)|connect(ed|ing)?|contacted)\M'
      || '|\m(not|un|non|isnt|wasnt)( currently)? ?(reach|contact)able|\mvoice ?mail|\manswering machine|\m(switch(ed)?|turned) off|\mout of (coverage|network|reach)|\mringing|\mmissed call')
      then 'no_answer'
    when exists (select 1 from regexp_split_to_table(t, '\|') part where part ~ 'visit'
      and part !~ '\m(no|not|never|without|cannot|unable|unwilling|(is|was|are|do|does|did|has|had|wo|ca)nt|(declin|refus|reject|cancel)\w*)\M') then 'interested'
    when t ~ 'call.{0,8}back|later|busy|tomorrow' then 'call_back'
    else 'unknown' end
  from (select btrim(regexp_replace(regexp_replace(regexp_replace(lower(coalesce(p, '')), '[''’`]', '', 'g'),
    '[.,;!?()/"–—\n]|\s-+\s|\m(but|though|although|however)\M', ' | ', 'g'), '[^a-z0-9|]+', ' ', 'g')) as t) x $$;

-- Copied from 20261216000200_ai_call_answers.sql; new: "80 lakh", "1.2 cr" and "1 crore 20 lakh", and a full amount in rupees.
create or replace function private.ai_call_lakh(p text) returns bigint language sql immutable set search_path = '' as $$
  select case when v between 100000 and 10000000000 then round(v)::bigint end
  from (select regexp_match(regexp_replace(lower(coalesce(p, '')), '\s', '', 'g'),
      '^(?:₹|rs\.?|inr|rupees?)?(\d+|\d{1,3}(?:,\d{2,3})*,\d{3})(\.\d+)?(?:(crores?|crs?)(?:(\d{1,2})(?:lakhs?|lacs?|la?))?|(lakhs?|lacs?|l))?(?:rupees?|rs|/-)?\.?$') as m) a,
    lateral (select (replace(m[1], ',', '') || coalesce(m[2], ''))::numeric as n) b,
    lateral (select case when m[3] is not null then n * 10000000 + coalesce(m[4]::int, 0) * 100000 when m[5] is not null then n * 100000
                         when m[1] like '%,%' or n >= 100000 then n else n * 100000 end as v) c $$;

-- Copied from 20261217000700_ai_call_books_visit.sql; new: a time that names its own time zone, as computers write it.
create or replace function private.ai_visit_at(t text) returns timestamptz language plpgsql stable set search_path = '' as $$
declare m text[]; d date; h int; at timestamptz;
begin
  t := lower(btrim(coalesce(t, '')));
  if t ~ '^\d{4}-\d{2}-\d{2}[ t]\d{2}:\d{2}(:\d{2}(\.\d+)?)?\s?(z|[+-]\d{2}(:?\d{2})?)$' then
    at := t::timestamptz;
    return case when at > now() then at end;
  end if;
  m := regexp_match(t, '^(\d{4})-(\d{1,2})-(\d{1,2})[ t,]+(\d{1,2})[:.](\d{2})(?::\d{2}(?:\.\d+)?)?\s*(am|pm)?$');
  if m is not null then d := make_date(m[1]::int, m[2]::int, m[3]::int);
  else
    m := regexp_match(t, '^(\d{1,2})[-/](\d{1,2})[-/](\d{4})[ ,]+(\d{1,2})[:.](\d{2})\s*(am|pm)?$');
    if m is null then return null; end if;
    d := make_date(m[3]::int, m[2]::int, m[1]::int);
    m := array[null, null, null, m[4], m[5], m[6]];
  end if;
  h := m[4]::int;
  if m[6] is not null then
    if h < 1 or h > 12 then return null; end if;
    h := h % 12 + case when m[6] = 'pm' then 12 else 0 end;
  end if;
  if h > 23 or m[5]::int > 59 then return null; end if;
  at := (d + make_time(h, m[5]::int, 0)) at time zone 'Asia/Kolkata';
  return case when at > now() then at end;
exception when others then return null;  -- 31-02-2026 and the like
end $$;

-- ---------- AI calls: the report ----------
-- The customer gave the AI an answer during this call.
create function private.ai_call_has_answers(p_call uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.ai_call_reports r where r.call_id = p_call and r.result = 'live' and private.ai_call_answers(r.payload) <> '{}') $$;

-- Copied from 20261221000200_chatbot_and_landing_booking.sql; new: 'no_answer' (nobody picked up), and a result ticks the tasks that asked for it.
create or replace function private.apply_ai_call(p_call uuid, p_outcome text, p_summary text, p_sentiment text, p_recording text, p_duration int)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare c public.ai_calls; l public.leads; label text; said text := nullif(p_outcome, 'no_answer');
begin
  select * into c from public.ai_calls where id = p_call for update;
  select * into l from public.leads where id = c.lead_id for update;
  label := case p_outcome when 'interested' then 'Interested' when 'call_back' then 'Call back later' when 'not_interested' then 'Not interested'
                          when 'no_answer' then 'no answer' else 'Outcome unclear' end;
  update public.ai_calls set status = case when said is null then 'no_result' else 'completed' end, outcome = said, summary = left(p_summary, 2000), sentiment = left(p_sentiment, 40),
    recording_url = left(p_recording, 500), duration_sec = p_duration, error = null, finished_at = now(), request_id = null where id = c.id;
  insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body, meta)
  values (l.business_id, l.id, 'ai_call', 'AI calling', 'AI call: ' || label, left(p_summary, 2000),
          jsonb_strip_nulls(jsonb_build_object('callId', c.id, 'outcome', said, 'sentiment', left(p_sentiment, 40),
            'recordingUrl', left(p_recording, 500), 'durationSec', p_duration)));
  update public.lead_tasks set done = true where lead_id = l.id and not done and (starts_with(title, 'AI call could not start')
    or (said is not null and starts_with(title, 'AI call: no ')) or (c.status = 'completed' and starts_with(title, 'AI call: outcome unclear')));
  if said is null then
    perform private.task_once(l.id, 'AI call: no answer. Call the customer yourself', 'AI call: no ');
  else
    perform private.apply_contact_result(l.id, said, 'ai_call');
  end if;
end $$;

-- Copied from 20261215000100_ai_calls.sql; new: also for a call that ended without its final report (it carries the note of ai_calls_tick).
create or replace function public.record_ai_call_outcome(p_call uuid, p_outcome text, p_note text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare c public.ai_calls;
begin
  select * into c from public.ai_calls where id = p_call;
  if c.id is null then raise exception 'Call not found' using hint = 'NOT_FOUND'; end if;
  perform private.editable_lead(c.lead_id);
  if c.status not in ('placing', 'placed', 'no_result') and not (c.status = 'completed' and c.error is not null) then raise exception 'This call already has its result' using errcode = '22023'; end if;
  if p_outcome is null or p_outcome not in ('interested', 'call_back', 'not_interested', 'unknown') then
    raise exception 'Pick what happened on the call' using errcode = '22023';
  end if;
  perform private.apply_ai_call(c.id, p_outcome, nullif(left(trim(coalesce(p_note, '')), 2000), ''), null, null, null);
end $$;

-- The outcome of a call that is already completed can still change (a late report, or a person): the details then still go out.
drop trigger ai_calls_journey on public.ai_calls;
create trigger ai_calls_journey after update of status, outcome on public.ai_calls for each row
  when ((new.status, new.outcome) is distinct from (old.status, old.outcome)) execute function private.journey_ai_call();

-- Copied from 20261217000500_ai_call_live_answers.sql; new: which report ends a call, a call without an answer, late reports, and a
-- report about another number is never put on the only open call.
create or replace function public.receive_ai_call_report(p_hook uuid, p_secret text, p_payload jsonb) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  k public.calling_connections; phone text; c public.ai_calls; rep uuid; dur int; rec text; ended boolean; words boolean; typed boolean; talked boolean; answers jsonb; said text;
begin
  select * into k from public.calling_connections where hook_id = p_hook;
  if k.business_id is null then return 'refused'; end if;
  if k.hook_secret_hash is distinct from encode(extensions.digest(coalesce(p_secret, ''), 'sha256'), 'hex') then
    insert into public.ai_call_reports (business_id, payload, result) values (k.business_id, '{}', 'refused');
    return 'refused';
  end if;
  -- The "save one answer" tool never sends these fields, so a report that has one of them, even empty, is the end of the call.
  ended := coalesce(p_payload ?| array['call_outcome', 'call_summary', 'sentiment_analysis', 'recording_url', 'call_duration'], false);
  -- Keep only the known fields, trimmed (this function is reachable without the API in front).
  p_payload := jsonb_strip_nulls(jsonb_build_object('phone_number', left(p_payload ->> 'phone_number', 40),
    'call_outcome', left(p_payload ->> 'call_outcome', 120), 'call_summary', left(p_payload ->> 'call_summary', 2000),
    'sentiment_analysis', left(p_payload ->> 'sentiment_analysis', 40), 'recording_url', left(p_payload ->> 'recording_url', 500),
    'call_duration', left(p_payload ->> 'call_duration', 12),
    'property_type', left(p_payload ->> 'property_type', 80), 'budget_min_lakh', left(p_payload ->> 'budget_min_lakh', 40),
    'budget_max_lakh', left(p_payload ->> 'budget_max_lakh', 40), 'preferred_location', left(p_payload ->> 'preferred_location', 80),
    'purchase_purpose', left(p_payload ->> 'purchase_purpose', 80), 'buying_timeline', left(p_payload ->> 'buying_timeline', 80),
    'home_loan', left(p_payload ->> 'home_loan', 80), 'site_visit_time', left(p_payload ->> 'site_visit_time', 80),
    'callback_time', left(p_payload ->> 'callback_time', 80)));
  -- 1. Stored before anything else, so a report that fails below is still there to replay.
  insert into public.ai_call_reports (business_id, received_at, payload, result) values (k.business_id, clock_timestamp(), p_payload, 'unmatched') returning id into rep;
  phone := private.normalize_phone(p_payload ->> 'phone_number');
  rec := case when p_payload ->> 'recording_url' ~ '^https://[^\s<>"]+$' then p_payload ->> 'recording_url' end;
  words := coalesce(private.ai_call_text(p_payload ->> 'call_outcome'), private.ai_call_text(p_payload ->> 'call_summary')) is not null;
  -- 2. The newest open call to that number in this business; without a readable number the only open call, if there is just one.
  select a.* into c from public.ai_calls a join public.leads l on l.id = a.lead_id
  where a.business_id = k.business_id and a.status in ('placing', 'placed') and l.phone_e164 = phone
  order by a.created_at desc limit 1 for update of a;
  if c.id is null and phone is null and (select count(*) from public.ai_calls a where a.business_id = k.business_id and a.status in ('placing', 'placed')) = 1 then
    select a.* into c from public.ai_calls a where a.business_id = k.business_id and a.status in ('placing', 'placed') for update;
  end if;
  -- 3. A late report: the newest call to that number of the last 24 hours that has no report yet (or only one without any words),
  --    unless this report, or its recording, already belongs to another call.
  if c.id is null and phone is not null then
    select a.* into c from public.ai_calls a join public.leads l on l.id = a.lead_id
    where a.business_id = k.business_id and a.status in ('completed', 'no_result', 'failed') and a.created_at > now() - interval '24 hours' and l.phone_e164 = phone
      and not exists (select 1 from public.ai_call_reports r where r.call_id = a.id and r.result = 'applied'
        and (not words or coalesce(private.ai_call_text(r.payload ->> 'call_outcome'), private.ai_call_text(r.payload ->> 'call_summary')) is not null))
      and not exists (select 1 from public.ai_call_reports r join public.ai_calls o on o.id = r.call_id
        where o.lead_id = a.lead_id and o.id <> a.id and r.result = 'applied' and (r.payload = p_payload or r.payload ->> 'recording_url' = rec))
    order by a.created_at desc limit 1 for update of a;
  end if;
  if c.id is null then return 'unmatched'; end if;
  typed := c.status = 'completed' and c.error is null and not exists (select 1 from public.ai_call_reports r where r.call_id = c.id and r.result = 'applied');
  begin
    answers := private.ai_call_answers(p_payload);
    if ended then
      dur := case when p_payload ->> 'call_duration' ~ '^\d{1,6}(\.\d+)?$' then round((p_payload ->> 'call_duration')::numeric)::int end;
    end if;
    if ended and typed then
      -- 4a. A person already typed how the call went: that stays, only what is missing is added.
      update public.ai_calls set recording_url = coalesce(recording_url, rec), duration_sec = coalesce(duration_sec, dur),
        summary = coalesce(summary, nullif(p_payload ->> 'call_summary', '')) where id = c.id returning * into c;
      update public.timeline_events e set body = coalesce(e.body, c.summary),
        meta = e.meta || jsonb_strip_nulls(jsonb_build_object('recordingUrl', c.recording_url, 'durationSec', c.duration_sec))
      where e.lead_id = c.lead_id and e.kind = 'ai_call' and e.meta ->> 'callId' = c.id::text and e.meta ? 'outcome';
    elsif ended then
      -- 4b. The end of the call. Without an outcome, or with "no answer" although the customer gave answers, it is unclear how it went.
      talked := answers <> '{}' or private.ai_call_has_answers(c.id);
      said := case when private.ai_call_text(p_payload ->> 'call_outcome') is not null then private.ai_call_outcome(p_payload ->> 'call_outcome')
                   when words or rec is not null or p_payload ->> 'call_duration' ~ '^[^-]*[1-9]' then 'unknown' else 'no_answer' end;
      if said = 'no_answer' and talked then said := 'unknown'; end if;
      perform private.apply_ai_call(c.id, said, nullif(p_payload ->> 'call_summary', ''), nullif(p_payload ->> 'sentiment_analysis', ''), rec, dur);
    end if;
    -- 5. The customer's answers fill the lead's requirements (after a typed outcome only the empty ones).
    if answers <> '{}' then
      perform set_config('fms.flow', '1', true);
      update public.leads set requirements = case when typed then answers || requirements else requirements || answers end where id = c.lead_id;
      perform set_config('fms.flow', '', true);
    end if;
    update public.ai_call_reports set result = case when ended then 'applied' else 'live' end, call_id = c.id,
      error = case when typed then 'A person had typed the outcome: only what was missing was added' end where id = rep;
    return case when ended then 'applied' else 'live' end;
  exception when others then
    update public.ai_call_reports set result = 'failed', call_id = c.id, error = left(sqlerrm, 300) where id = rep;
    return 'failed';
  end;
end $$;

-- ---------- AI calls: the visit the customer agreed on ----------
-- Copied from 20261221000100_visit_booking.sql (private.ai_call_book_visit); new: only visiting hours in the next 60 days, the last time
-- of the call counts, and a visit booked elsewhere is never moved. Runs with every answer (p_ending false) and once when the call ends.
create function private.ai_call_visit(p_call uuid, p_want text, p_ending boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  c public.ai_calls; l public.leads; v public.site_visits; want text := private.ai_call_text(p_want); at timestamptz; label text; old_label text; r record;
begin
  if want is null and p_ending then  -- the final report may leave out what the customer said during the call
    select private.ai_call_text(x.payload ->> 'site_visit_time') into want from public.ai_call_reports x
    where x.call_id = p_call and x.result = 'live' and private.ai_call_text(x.payload ->> 'site_visit_time') is not null order by x.received_at desc limit 1;
  end if;
  if want is null then return; end if;
  select * into c from public.ai_calls where id = p_call;
  select * into l from public.leads where id = c.lead_id;
  select * into v from public.site_visits s where s.lead_id = l.id and s.status in ('scheduled', 'confirmed') and s.at >= now() order by s.at limit 1;
  at := private.ai_visit_at(want);
  if at is null then
    if p_ending and v.id is null and l.qualification <> 'not_qualified' then
      perform private.task_once(l.id, 'Book the site visit the customer asked for on the AI call: ' || want, 'Book the site visit the customer asked for on the AI call');
    end if;
    return;
  end if;
  if v.at = at then return; end if;
  label := to_char(at at time zone 'Asia/Kolkata', 'DD Mon YYYY "at" HH12:MI AM');
  old_label := to_char(v.at at time zone 'Asia/Kolkata', 'DD Mon YYYY "at" HH12:MI AM');
  if v.id is not null and (v.booked_via <> 'AI call' or v.created_at < c.created_at) then  -- not booked on this call
    if p_ending then
      perform private.task_once(l.id, 'AI call: the customer asked for a visit on ' || label || ', but one is booked for ' || old_label || '. Check with them',
        'AI call: the customer asked for a visit on');
    end if;
    return;
  end if;
  if (at at time zone 'Asia/Kolkata')::time not between '09:00' and '19:00' or at > now() + interval '60 days' then
    if p_ending then
      perform private.task_once(l.id, 'AI call agreed a visit on ' || label || '. Check this time with the customer', 'AI call agreed a visit on');
    end if;
    return;
  end if;
  begin
    if v.id is not null then  -- another time on the same call: move the visit, as private.move_visit does it
      perform set_config('fms.moving', '1', true);
      update public.site_visits set status = 'cancelled' where id = v.id and status in ('scheduled', 'confirmed');
      perform set_config('fms.moving', '', true);
      -- The new visit leaves its own "assign one" task: not two.
      update public.lead_tasks set done = true where lead_id = l.id and not done and title = 'Site visit booked with no salesperson. Assign one';
    end if;
    select * into r from private.book_visit(l.id, l.project_id, at, coalesce(v.owner_id, l.owner_id), 'AI call', 'AI call',
      case when v.id is null then 'Site visit booked on the AI call for ' else 'Site visit moved on the AI call from ' || old_label || ' to ' end || label, false);
    if v.id is not null and r.result <> 'booked' then raise exception using errcode = 'FMS01'; end if;
  exception when sqlstate 'FMS01' then null;  -- undoes the cancel and its messages
  end;
  if p_ending and r.result in ('slot_full', 'not_a_fit') then
    perform private.task_once(l.id, case r.result
      when 'slot_full' then 'AI call agreed a visit on ' || label || ', but that hour already has 2 visits. Offer another time'
      else 'AI call agreed a visit on ' || label || ', but the lead is marked Not a fit. Check before booking' end, 'AI call agreed a visit on');
  end if;
exception when others then
  raise warning 'AI call visit booking skipped: %', sqlerrm;  -- the report itself still counts as applied
end $$;

create or replace function private.ai_call_book_visit() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- A note on the report means that a person had typed the outcome: then only the answers are added.
  if new.error is null then perform private.ai_call_visit(new.call_id, new.payload ->> 'site_visit_time', new.result = 'applied'); end if;
  return null;
end $$;

-- ---------- Site visits ----------
-- A task about a visit for the visit's salesperson, else the lead's. Once per visit: not again after it was ticked.
create function private.visit_task(v public.site_visits, p_title text) returns void language sql volatile security definer set search_path = '' as $$
  insert into public.lead_tasks (business_id, lead_id, title, due, owner_id)
  select l.business_id, l.id, p_title, (now() at time zone 'Asia/Kolkata')::date, coalesce(v.owner_id, l.owner_id) from public.leads l
  where l.id = v.lead_id and not exists (select 1 from public.lead_tasks t where t.lead_id = l.id and t.title = p_title) $$;

-- Copied from 20261222000100_visit_reminders.sql; new: a task for a passed visit whose outcome nobody wrote down.
create or replace function private.visit_reminders_tick() returns void language plpgsql volatile security definer set search_path = '' as $$
declare v public.site_visits; t text; ch text;
begin
  for v in select * from public.site_visits s where s.status in ('scheduled', 'confirmed') and s.at > now() and s.at <= now() + interval '24 hours' loop
    t := case when v.at > now() + interval '20 hours' and v.created_at < v.at - interval '26 hours' then 'visit_tomorrow'
              when v.at between now() + interval '30 minutes' and now() + interval '2 hours' and v.created_at < v.at - interval '3 hours' then 'visit_soon' end;
    if t is null then continue; end if;
    foreach ch in array array['whatsapp', 'email'] loop
      -- Once per channel, skipped included (send_message's own check lets a skipped one try again).
      if not exists (select 1 from public.messages m where m.site_visit_id = v.id and m.channel = ch and m.template = t) then
        perform private.visit_message(v, ch, t);
      end if;
    end loop;
  end loop;
  -- A visit that passed without an outcome: ask how it went, from 2 hours after its start. After 3 days nobody remembers.
  for v in select * from public.site_visits s where s.status in ('scheduled', 'confirmed') and s.at between now() - interval '3 days' and now() - interval '2 hours' loop
    perform private.visit_task(v, 'Site visit on ' || private.visit_label(v.at) || ': write down how it went');
  end loop;
end $$;

-- Copied from 20261223000300_visit_next_step.sql; new: the tasks around a visit (how it went, the customer did not come) are made and
-- ticked here, and a booked lead keeps its own next step.
create or replace function private.visit_next_step() returns trigger language plpgsql security definer set search_path = '' as $$
declare went text := 'Site visit on ' || private.visit_label(new.at) || ': write down how it went';
  missed text := 'Did not come to the site visit on ' || private.visit_label(new.at) || '. Call to agree a new time';
begin
  if new.status in ('cancelled', 'no_show') then
    update public.leads set next_step = 'Agree a new visit time' where id = new.lead_id and stage <> 'booking';
  elsif tg_op = 'INSERT' and new.status in ('scheduled', 'confirmed') then
    update public.leads set next_step = 'Site visit on ' || private.visit_label(new.at) where id = new.lead_id;
    -- Every task that asked for a visit is answered.
    update public.lead_tasks set done = true where lead_id = new.lead_id and not done and (title like '%: interested. Propose a site visit'
      or title like 'Did not come to the site visit on %' or title like 'Book the site visit the customer asked for on the AI call%'
      or title like 'AI call agreed a visit on %' or title like 'AI call: the customer asked for a visit on %');
  end if;
  if new.status in ('completed', 'cancelled', 'no_show') then
    update public.lead_tasks set done = true where lead_id = new.lead_id and not done and (title = went or (title = missed and new.status <> 'no_show')
      or title like 'Customer wrote about changing the site visit: %');
  end if;
  if new.status = 'no_show' then perform private.visit_task(new, missed); end if;
  return null;
end $$;

-- Copied from 20261216000100_messaging.sql; new: the next step of a booked lead.
create or replace function private.journey_booked() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.leads set next_step = 'Share the booking steps: documents and payment' where id = new.id;
  perform private.send_message(new.id, 'whatsapp', 'booking');
  perform private.send_message(new.id, 'email', 'booking');
  return null;
end $$;

-- One line of a calendar file, cut after at most 75 bytes; the next part starts with a space (RFC 5545, 3.1). It counts letters, so
-- a Hindi letter of 3 bytes is never cut in two.
create function private.ics_fold(p text) returns text language plpgsql immutable set search_path = '' as $$
declare folded text := ''; n int;
begin
  while octet_length(p) > 75 loop
    n := 75;
    while octet_length(left(p, n)) > 75 loop n := n - 1; end loop;
    folded := folded || left(p, n) || E'\r\n';
    p := ' ' || substr(p, n + 1);
  end loop;
  return folded || p;
end $$;

-- Copied from 20261222000100_visit_reminders.sql; new: long lines are folded.
create or replace function private.visit_ics(v public.site_visits, p_host boolean, p_cancel boolean, p_to text) returns text
language sql stable security definer set search_path = '' as $$
  select (select string_agg(private.ics_fold(line), E'\r\n' order by n) from unnest(array[
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Real Estate FMS//Site visits//EN', 'METHOD:' || case when p_cancel then 'CANCEL' else 'REQUEST' end,
    'BEGIN:VEVENT', 'UID:' || v.id || case when p_host then '-' || v.owner_id else '' end || '@site-visits.fms', 'SEQUENCE:' || case when p_host then extract(epoch from clock_timestamp())::int when p_cancel then 1 else 0 end,
    'DTSTAMP:' || to_char(now() at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"'),
    'DTSTART:' || to_char(v.at at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"'),
    'DTEND:' || to_char((v.at + interval '1 hour') at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"'),
    'SUMMARY:' || private.ics_text('Site visit: ' || case when p_host then l.customer_name || ', ' else '' end || p.name),
    'LOCATION:' || private.ics_text(concat_ws(', ', p.name, p.locality, p.city)),
    'STATUS:' || case when p_cancel then 'CANCELLED' else 'CONFIRMED' end,
    'ORGANIZER:mailto:' || coalesce(substring(k.email_from from '<([^<>]+)>'), btrim(k.email_from)),
    'ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:' || regexp_replace(p_to, '[[:cntrl:][:space:]]', '', 'g'),
    'END:VEVENT', 'END:VCALENDAR', '']) with ordinality x(line, n))
  from public.projects p, public.leads l, public.messaging_connections k
  where p.id = v.project_id and l.id = v.lead_id and k.business_id = v.business_id $$;

-- Copied from 20261221000100_visit_booking.sql; new: not more than a year ahead.
create or replace function public.schedule_site_visit(p_lead uuid, p_project uuid, p_date date, p_time text, p_owner uuid)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  l public.leads := private.editable_lead(p_lead);
  r record;
begin
  if l.qualification = 'not_qualified' then
    raise exception '% is marked “Not a fit”. Requalify before booking a visit.', l.customer_name using hint = 'NOT_A_FIT';
  end if;
  if p_date < (now() at time zone 'Asia/Kolkata')::date then raise exception 'Pick today or a later date' using hint = 'FIELD:date'; end if;
  if p_date > (now() at time zone 'Asia/Kolkata')::date + interval '1 year' then raise exception 'Pick a date within the next year' using hint = 'FIELD:date'; end if;
  if p_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Pick a time' using hint = 'FIELD:time'; end if;
  if (p_date + p_time::time) at time zone 'Asia/Kolkata' <= now() then raise exception 'Pick a later time' using hint = 'FIELD:time'; end if;
  if not exists (select 1 from public.projects p where p.id = p_project and p.business_id = l.business_id) then
    raise exception 'Pick one of your projects' using hint = 'FIELD:projectId';
  end if;
  if p_owner is not null and not exists (select 1 from public.profiles o where o.id = p_owner and o.business_id = l.business_id and o.status = 'active') then
    raise exception 'Pick an active team member' using hint = 'FIELD:ownerId';
  end if;
  select * into r from private.book_visit(p_lead, p_project, (p_date + p_time::time) at time zone 'Asia/Kolkata', coalesce(p_owner, l.owner_id),
    'Executive', null, 'Site visit booked for ' || to_char(p_date, 'YYYY-MM-DD') || ' at ' || p_time, false);
  if r.result = 'has_visit' then
    raise exception '% already has a visit booked. Change that one instead.', l.customer_name using hint = 'FIELD:leadId';
  elsif r.result = 'slot_full' then
    raise exception 'That hour already has 2 visits. Pick another time.' using hint = 'SLOT_FULL';
  end if;
  return r.visit_id;
end $$;

-- ---------- Follow-ups ----------
-- Copied from 20261217000600_live_follow_up_cycle.sql. Every minute: move and close, then send each open lead's latest due day once.
-- New: messages for at most 10 leads per business in one run, longest waiting first, because an e-mail service takes only so many at
-- once; up to 500 more that only get a "skipped" line (test mode) do not count. A day therefore stays due for 8 hours (2 minutes at
-- demo speed), so that a list of thousands gets through; after that it is skipped, and a lead never gets a backlog of old days at once.
-- shortcut: 4,800 leads with real messages on one day, raise the 10 when a business gets there. Nobody is written to who may not be contacted, or whose "not interested" a person
-- still has to confirm.
create or replace function private.flow_tick() returns void language plpgsql volatile security definer set search_path = '' as $$
declare b record; r record; ch text; n int;
begin
  for b in select s.id, private.flow_day(s.id) as day, case when s.flow_demo_speed then interval '2 minutes' else interval '8 hours' end as fresh,
             -- Only what is connected counts as still to send, else the same 10 leads would come back every minute.
             array_remove(array[case when k.wa_secret_id is not null then 'whatsapp' end, case when k.email_secret_id is not null then 'email' end], null) as channels
           from public.businesses s left join public.messaging_connections k on k.business_id = s.id
           where exists (select 1 from public.leads l where l.business_id = s.id and l.flow_closed_at is null) loop
    perform private.flow_check(b.id, null);
    n := 0;
    for r in select l.id, x.key from public.leads l, lateral (
                 select l.flow_started_at + (d - 1) * b.day as due, 'flow:' || l.flow_stage || ':' || d || ':' || extract(epoch from l.flow_started_at)::bigint as key
                 from unnest(array[1, 3, 7, 15, 21]) d where l.flow_started_at + (d - 1) * b.day <= now() order by d desc limit 1) x
             where l.business_id = b.id and l.flow_closed_at is null and x.due > now() - b.fresh
               and exists (select 1 from unnest(b.channels) c where not exists (select 1 from public.messages m where m.lead_id = l.id and m.channel = c and m.template = x.key))
               and not exists (select 1 from public.lead_tasks t where t.lead_id = l.id and not t.done and t.title like '%not interested. Confirm before closing')
               and private.contact_block(l) is null
             order by x.due, l.id limit 500 loop
      foreach ch in array b.channels loop
        -- Once per channel, skipped included (send_message's own check lets a skipped one try again).
        if not exists (select 1 from public.messages m where m.lead_id = r.id and m.channel = ch and m.template = r.key) then
          perform private.send_message(r.id, ch, r.key);
        end if;
      end loop;
      if exists (select 1 from public.messages m where m.lead_id = r.id and m.template = r.key and m.status <> 'skipped') then n := n + 1; end if;
      exit when n >= 10;
    end loop;
  end loop;
end $$;

revoke all on function private.ai_call_has_answers(uuid), private.ai_call_visit(uuid, text, boolean), private.visit_task(public.site_visits, text),
  private.ics_fold(text) from public, anon, authenticated;
