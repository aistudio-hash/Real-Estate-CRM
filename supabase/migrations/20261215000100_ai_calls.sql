-- Live AI calls with Bolify (pitch demo plan, /mnt/project-files/pitch-demo/concepts_brief.md).
-- 1. Sending mode per business: simulated (default: nothing leaves the FMS), test (only to the business's test numbers).
--    "live" is not offered yet: it needs the owner's yes and consent records first.
-- 2. The admin saves the Bolify agent and dialer ids and gets a private report address and secret (shown once).
-- 3. Anyone who can work a lead asks for an AI call. In test mode the database posts it to Bolify with pg_net (after the
--    transaction commits, so a rolled-back test never calls); the API key stays in Vault.
-- 4. Bolify reports the result once, with no retry: receive_ai_call_report() stores the raw report first, then applies
--    the rules below. A call with no report after 15 minutes becomes a task for a person.
-- 5. The rules (one place, here): every answered call marks a new lead Contacted. interested -> Qualifying and a task to
--    propose a site visit; call_back -> task for tomorrow; not_interested -> task to confirm (never closed by itself);
--    anything else -> task to listen to the recording.
-- Rollback: select cron.unschedule('ai-calls'); select cron.unschedule('ai-call-reports-purge'); drop function public.request_ai_call(uuid), public.receive_ai_call_report(uuid, text, jsonb),
-- public.record_ai_call_outcome(uuid, text, text), public.set_bolify_agent(text, text), public.sending_settings(),
-- public.set_sending_mode(text, text[]), private.ai_call_outcome(text), private.apply_ai_call(uuid, text, text, text, text, int),
-- private.ai_calls_tick(), private.purge_ai_call_reports(); drop table public.ai_call_reports, public.ai_calls;
-- alter table public.calling_connections drop column agent_id, drop column dialer_id, drop column hook_id, drop column hook_secret_hash;
-- alter table public.businesses drop column sending_mode, drop column test_numbers.

alter table public.businesses
  add column sending_mode text not null default 'simulated' check (sending_mode in ('simulated', 'test')),
  add column test_numbers text[] not null default '{}' check (cardinality(test_numbers) <= 10);

alter table public.calling_connections
  add column agent_id text check (agent_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  add column dialer_id text check (dialer_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  add column hook_id uuid unique,
  add column hook_secret_hash text;

create table public.ai_calls (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  lead_id uuid not null references public.leads on delete cascade,
  status text not null check (status in ('simulated', 'placing', 'placed', 'completed', 'no_result', 'failed')),
  requested_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  request_id bigint,                                 -- pg_net request id while placing
  outcome text check (outcome in ('interested', 'call_back', 'not_interested', 'unknown')),
  summary text,
  sentiment text,
  recording_url text,
  duration_sec int,
  error text,
  finished_at timestamptz
);
create index ai_calls_lead_idx on public.ai_calls (lead_id, created_at desc);
create index ai_calls_business_id_idx on public.ai_calls (business_id);
create index ai_calls_requested_by_idx on public.ai_calls (requested_by);
create index ai_calls_open_idx on public.ai_calls (status) where status in ('placing', 'placed');
-- One call at a time per lead.
create unique index ai_calls_one_open_idx on public.ai_calls (lead_id) where status in ('placing', 'placed');
alter table public.ai_calls enable row level security;
revoke all on public.ai_calls from anon, authenticated;
grant select (id, business_id, lead_id, status, requested_by, created_at, outcome, summary, sentiment, recording_url, duration_sec, error, finished_at)
  on public.ai_calls to authenticated;
create policy ai_calls_read on public.ai_calls for select to authenticated using (exists (select 1 from public.leads l where l.id = lead_id));

-- Every report Bolify sends, kept 30 days (support reads it with the service role only).
create table public.ai_call_reports (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  received_at timestamptz not null default now(),
  payload jsonb not null,
  result text not null check (result in ('applied', 'unmatched', 'refused', 'failed')),
  call_id uuid references public.ai_calls on delete set null,
  error text
);
create index ai_call_reports_business_received_idx on public.ai_call_reports (business_id, received_at desc);
create index ai_call_reports_call_id_idx on public.ai_call_reports (call_id);
alter table public.ai_call_reports enable row level security;
revoke all on public.ai_call_reports from anon, authenticated;

-- ── Settings ──
create function public.sending_settings() returns table (mode text, test_numbers text[])
language plpgsql stable security definer set search_path = '' as $$
declare b uuid := private.require_calling_admin();
begin
  return query select s.sending_mode, s.test_numbers from public.businesses s where s.id = b;
end $$;

create function public.set_sending_mode(p_mode text, p_numbers text[]) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := private.require_calling_admin(); n text;
begin
  if p_mode is null or p_mode not in ('simulated', 'test') then
    raise exception 'Pick Simulated or Test' using errcode = '22023';
  end if;
  foreach n in array coalesce(p_numbers, '{}') loop
    if n !~ '^\+91[6-9]\d{9}$' then raise exception 'Enter each test number like +919876543210' using errcode = '22023'; end if;
  end loop;
  if cardinality(coalesce(p_numbers, '{}')) > 10 then raise exception 'At most 10 test numbers' using errcode = '22023'; end if;
  if p_mode = 'test' and cardinality(coalesce(p_numbers, '{}')) = 0 then
    raise exception 'Test mode needs at least one test number' using errcode = '22023';
  end if;
  update public.businesses set sending_mode = p_mode, test_numbers = (select coalesce(array_agg(distinct x), '{}') from unnest(p_numbers) x) where id = b;
  insert into public.audit_events (business_id, actor_id, action, target, severity) values (b, auth.uid(), 'Changed the sending mode', p_mode, 'warning');
end $$;

-- The Bolify agent and dialer to call with, and a new report address secret (any old one stops working). Shown once.
create function public.set_bolify_agent(p_agent text, p_dialer text) returns table (hook_id uuid, secret text)
language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := private.require_calling_admin(); raw text := encode(extensions.gen_random_bytes(32), 'hex'); h uuid := gen_random_uuid();
begin
  if not exists (select 1 from public.calling_connections k where k.business_id = b and lower(k.provider) = 'bolify') then
    raise exception 'Pick Bolify and save its API key first' using errcode = '22023';
  end if;
  if p_agent is null or p_agent !~ '^[A-Za-z0-9_-]{1,64}$' or p_dialer is null or p_dialer !~ '^[A-Za-z0-9_-]{1,64}$' then
    raise exception 'Paste the agent id and the dialer id from Bolify' using errcode = '22023';
  end if;
  update public.calling_connections set agent_id = p_agent, dialer_id = p_dialer, hook_id = h,
    hook_secret_hash = encode(extensions.digest(raw, 'sha256'), 'hex') where business_id = b;
  insert into public.audit_events (business_id, actor_id, action, target, severity) values (b, auth.uid(), 'Set the Bolify agent', p_agent, 'warning');
  return query select h, raw;
end $$;

-- ── Rules ──
-- Bolify's AI fills call_outcome in its own words; this maps them to the four outcomes the rules know.
create function private.ai_call_outcome(p text) returns text language sql immutable set search_path = '' as $$
  select case
    when t ~ 'not.?interest|no.?interest' then 'not_interested'
    when t ~ 'interest|site.?visit|visit' then 'interested'
    when t ~ 'call.{0,8}back|later|busy|tomorrow' then 'call_back'
    else 'unknown' end
  from (select lower(coalesce(p, '')) as t) x $$;

-- Applies one call's outcome to its lead: history line, stage, next step and a task for the lead's owner.
create function private.apply_ai_call(p_call uuid, p_outcome text, p_summary text, p_sentiment text, p_recording text, p_duration int)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  c public.ai_calls; l public.leads; label text; task text; due date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select * into c from public.ai_calls where id = p_call for update;
  select * into l from public.leads where id = c.lead_id for update;
  label := case p_outcome when 'interested' then 'Interested' when 'call_back' then 'Call back later'
                          when 'not_interested' then 'Not interested' else 'Outcome unclear' end;
  update public.ai_calls set status = 'completed', outcome = p_outcome, summary = left(p_summary, 2000), sentiment = left(p_sentiment, 40),
    recording_url = left(p_recording, 500), duration_sec = p_duration, finished_at = now(), request_id = null where id = c.id;
  insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body, meta)
  values (l.business_id, l.id, 'ai_call', 'AI calling', 'AI call: ' || label, left(p_summary, 2000),
          jsonb_strip_nulls(jsonb_build_object('callId', c.id, 'outcome', p_outcome, 'sentiment', left(p_sentiment, 40),
            'recordingUrl', left(p_recording, 500), 'durationSec', p_duration)));
  if p_outcome = 'interested' then
    task := 'AI call: interested. Propose a site visit';
    if l.stage in ('acquisition', 'awareness') and l.qualification <> 'not_qualified' then
      update public.leads set stage = 'qualification', next_step = 'Propose a site visit', last_activity_at = now() where id = l.id;
    else
      update public.leads set next_step = 'Propose a site visit', last_activity_at = now() where id = l.id;
    end if;
  else
    if l.stage = 'acquisition' and p_outcome <> 'unknown' then
      update public.leads set stage = 'awareness', last_activity_at = now() where id = l.id;
    else
      update public.leads set last_activity_at = now() where id = l.id;
    end if;
    task := case p_outcome when 'call_back' then 'AI call: asked to be called back'
                           when 'not_interested' then 'AI call: not interested. Confirm before closing'
                           else 'AI call: outcome unclear. Listen to the recording' end;
    if p_outcome = 'call_back' then due := due + 1; end if;
  end if;
  insert into public.lead_tasks (business_id, lead_id, title, due, owner_id) values (l.business_id, l.id, task, due, l.owner_id);
end $$;

-- ── Placing a call ──
create function public.request_ai_call(p_lead uuid) returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  l public.leads := private.editable_lead(p_lead); b public.businesses; k public.calling_connections; c uuid; key text;
  first_name text; last_name text; project text;
begin
  select * into b from public.businesses where id = l.business_id;
  select * into k from public.calling_connections where business_id = l.business_id;
  if k.business_id is null or lower(k.provider) <> 'bolify' or k.agent_id is null then
    raise exception 'Connect Bolify and pick its agent first' using errcode = '22023';
  end if;
  if exists (select 1 from public.ai_calls a where a.lead_id = l.id and a.status in ('placing', 'placed')) then
    raise exception 'An AI call to this lead is already under way' using errcode = '22023';
  end if;
  if b.sending_mode = 'simulated' then
    insert into public.ai_calls (business_id, lead_id, status, requested_by, finished_at) values (l.business_id, l.id, 'simulated', auth.uid(), now()) returning id into c;
    insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title, body)
    values (l.business_id, l.id, 'ai_call', auth.uid(), coalesce((select full_name from public.profiles where id = auth.uid()), 'System'),
            'AI call (simulated)', 'Sending mode is Simulated: no call was placed.');
    return c;
  end if;
  if not (l.phone_e164 = any (b.test_numbers)) then
    raise exception 'In test mode, AI calls only go to the business''s test numbers' using errcode = '22023';
  end if;
  first_name := split_part(l.customer_name, ' ', 1);
  last_name := coalesce(nullif(trim(substr(l.customer_name, length(first_name) + 1)), ''), '-');
  select p.name into project from public.projects p where p.id = l.project_id;
  select decrypted_secret into key from vault.decrypted_secrets where id = k.secret_id;
  insert into public.ai_calls (business_id, lead_id, status, requested_by) values (l.business_id, l.id, 'placing', auth.uid()) returning id into c;
  update public.ai_calls set request_id = net.http_post(
    url := coalesce(nullif(k.api_url, ''), 'https://api.bolifyai.com/api/v1') || '/playground/call',
    headers := jsonb_build_object('x-api-key', key, 'Content-Type', 'application/json'),
    body := jsonb_build_object('first_name', first_name, 'last_name', last_name, 'email', coalesce(l.email, ''),
      'phone_number', jsonb_build_array(l.phone_e164), 'assistant_id', k.agent_id, 'dialer_id', k.dialer_id,
      -- Bolify reads these as script variables ({{project_name}}); every one has a value so the agent never invents one.
      'description', jsonb_build_object('project_name', coalesce(project, 'our project'), 'customer_name', l.customer_name)::text),
    timeout_milliseconds := 15000) where id = c;
  insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title, meta)
  values (l.business_id, l.id, 'ai_call', auth.uid(), coalesce((select full_name from public.profiles where id = auth.uid()), 'System'),
          'AI call requested', jsonb_build_object('callId', c));
  return c;
end $$;

-- ── Bolify's report (public address, own secret) ──
create function public.receive_ai_call_report(p_hook uuid, p_secret text, p_payload jsonb) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare k public.calling_connections; digits text; phone text; c public.ai_calls; rep uuid; dur int;
begin
  select * into k from public.calling_connections where hook_id = p_hook;
  if k.business_id is null then return 'refused'; end if;
  if k.hook_secret_hash is distinct from encode(extensions.digest(coalesce(p_secret, ''), 'sha256'), 'hex') then
    insert into public.ai_call_reports (business_id, payload, result) values (k.business_id, '{}', 'refused');
    return 'refused';
  end if;
  -- Keep only the known fields, trimmed (this function is reachable without the API in front).
  p_payload := jsonb_strip_nulls(jsonb_build_object('phone_number', left(p_payload ->> 'phone_number', 40),
    'call_outcome', left(p_payload ->> 'call_outcome', 120), 'call_summary', left(p_payload ->> 'call_summary', 2000),
    'sentiment_analysis', left(p_payload ->> 'sentiment_analysis', 40), 'recording_url', left(p_payload ->> 'recording_url', 500),
    'call_duration', left(p_payload ->> 'call_duration', 12)));
  -- 1. Stored before anything else, so a report that fails below is still there to replay.
  insert into public.ai_call_reports (business_id, payload, result) values (k.business_id, p_payload, 'unmatched') returning id into rep;
  digits := regexp_replace(coalesce(p_payload ->> 'phone_number', ''), '\D', '', 'g');
  phone := case when digits ~ '^[6-9]\d{9}$' then '+91' || digits when digits ~ '^91[6-9]\d{9}$' then '+' || digits end;
  -- 2. The newest open call to that number in this business.
  select a.* into c from public.ai_calls a join public.leads l on l.id = a.lead_id
  where a.business_id = k.business_id and a.status in ('placing', 'placed') and l.phone_e164 = phone
  order by a.created_at desc limit 1 for update of a;
  if c.id is null then return 'unmatched'; end if;
  begin
    dur := case when p_payload ->> 'call_duration' ~ '^\d{1,6}(\.\d+)?$' then round((p_payload ->> 'call_duration')::numeric)::int end;
    perform private.apply_ai_call(c.id, private.ai_call_outcome(p_payload ->> 'call_outcome'), nullif(p_payload ->> 'call_summary', ''),
      nullif(p_payload ->> 'sentiment_analysis', ''),
      case when p_payload ->> 'recording_url' ~ '^https://[^\s<>"]+$' then p_payload ->> 'recording_url' end, dur);
    update public.ai_call_reports set result = 'applied', call_id = c.id where id = rep;
    return 'applied';
  exception when others then
    update public.ai_call_reports set result = 'failed', call_id = c.id, error = left(sqlerrm, 300) where id = rep;
    return 'failed';
  end;
end $$;

-- The backup when Bolify's report never came: the lead's owner (or a manager) records what happened.
create function public.record_ai_call_outcome(p_call uuid, p_outcome text, p_note text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare c public.ai_calls;
begin
  select * into c from public.ai_calls where id = p_call;
  if c.id is null then raise exception 'Call not found' using hint = 'NOT_FOUND'; end if;
  perform private.editable_lead(c.lead_id);
  if c.status not in ('placing', 'placed', 'no_result') then raise exception 'This call already has its result' using errcode = '22023'; end if;
  if p_outcome is null or p_outcome not in ('interested', 'call_back', 'not_interested', 'unknown') then
    raise exception 'Pick what happened on the call' using errcode = '22023';
  end if;
  perform private.apply_ai_call(c.id, p_outcome, nullif(left(trim(coalesce(p_note, '')), 2000), ''), null, null, null);
end $$;

-- ── Every minute: did Bolify accept each call, and did each placed call report back? ──
create function private.ai_calls_tick() returns void language plpgsql volatile security definer set search_path = '' as $$
declare c public.ai_calls; resp record; msg text;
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
    values (c.business_id, c.lead_id, 'ai_call', 'AI calling', 'AI call could not start', msg);
  end loop;
  for c in select * from public.ai_calls where status = 'placed' and created_at < now() - interval '15 minutes' for update skip locked loop
    update public.ai_calls set status = 'no_result', finished_at = now() where id = c.id;
    insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body)
    values (c.business_id, c.lead_id, 'ai_call', 'AI calling', 'AI call: no result received', 'Bolify did not report back within 15 minutes.');
    insert into public.lead_tasks (business_id, lead_id, title, due, owner_id)
    select c.business_id, c.lead_id, 'AI call: no result. Check it in Bolify and record what happened', (now() at time zone 'Asia/Kolkata')::date, l.owner_id
    from public.leads l where l.id = c.lead_id;
  end loop;
end $$;

create function private.purge_ai_call_reports() returns void language sql security definer set search_path = '' as $$
  delete from public.ai_call_reports where received_at < now() - interval '30 days' $$;

revoke execute on function private.ai_call_outcome(text), private.apply_ai_call(uuid, text, text, text, text, int), private.ai_calls_tick(),
  private.purge_ai_call_reports() from public, anon, authenticated;
revoke execute on function public.sending_settings(), public.set_sending_mode(text, text[]), public.set_bolify_agent(text, text),
  public.request_ai_call(uuid), public.record_ai_call_outcome(uuid, text, text), public.receive_ai_call_report(uuid, text, jsonb) from public;
grant execute on function public.sending_settings(), public.set_sending_mode(text, text[]), public.set_bolify_agent(text, text),
  public.request_ai_call(uuid), public.record_ai_call_outcome(uuid, text, text) to authenticated;
-- Only Bolify uses the report address; signed-in people record outcomes through the app.
grant execute on function public.receive_ai_call_report(uuid, text, jsonb) to anon;

select cron.schedule('ai-calls', '* * * * *', 'select private.ai_calls_tick()');
select cron.schedule('ai-call-reports-purge', '17 3 * * *', 'select private.purge_ai_call_reports()');
