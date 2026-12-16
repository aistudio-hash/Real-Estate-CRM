-- WhatsApp (the company's own WhatsApp platform) and e-mail (Resend), sent automatically at each step of the journey
-- (pitch demo plan, /mnt/project-files/pitch-demo/concepts_brief.md). Same safety as AI calls: Simulated records only;
-- Test sends only to the business's test numbers (WhatsApp) and test e-mail addresses (e-mail).
-- The journey:
--   new lead          -> welcome WhatsApp + e-mail, then an AI call (when Bolify is set up)
--   AI call interested -> project details WhatsApp + e-mail
--   AI call no result  -> "sorry we missed you" WhatsApp
--   site visit booked  -> visit confirmation WhatsApp + e-mail
--   moved to Booked    -> booking confirmation WhatsApp + e-mail
-- Customer replies and delivery updates come back through a private WhatsApp address and land on the lead's history.
-- Rollback: select cron.unschedule('messages'); drop the triggers leads_journey, ai_calls_journey, site_visits_journey; drop the
-- functions below; drop table public.whatsapp_events, public.messages, public.messaging_connections; restore public.request_ai_call
-- from 20261215000100_ai_calls.sql; restore timeline_events_kind_check; alter table public.businesses drop column test_emails.

alter table public.businesses add column test_emails text[] not null default '{}' check (cardinality(test_emails) <= 10);

alter table public.timeline_events drop constraint timeline_events_kind_check;
alter table public.timeline_events add constraint timeline_events_kind_check
  check (kind in ('created', 'stage', 'ai_call', 'call', 'whatsapp', 'email', 'note', 'assignment', 'site_visit', 'edit'));

create table public.messaging_connections (
  business_id uuid primary key references public.businesses on delete cascade,
  wa_secret_id uuid,                                -- Vault: the WhatsApp platform's access token
  wa_api_url text check (length(wa_api_url) <= 300 and wa_api_url ~ '^https://[^\s<>"]{4,}$'),
  wa_phone_number_id text check (wa_phone_number_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  wa_language text not null default 'en' check (wa_language ~ '^[a-z]{2}(_[A-Z]{2})?$'),
  wa_hook_id uuid unique,
  wa_hook_secret_hash text,
  email_secret_id uuid,                             -- Vault: the Resend API key
  email_from text check (length(email_from) <= 200),
  email_reply_to text check (email_reply_to ~ '^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$'),
  updated_at timestamptz not null default now()
);
alter table public.messaging_connections enable row level security;
revoke all on public.messaging_connections from anon, authenticated;  -- read only through messaging_connection()

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  lead_id uuid not null references public.leads on delete cascade,
  channel text not null check (channel in ('whatsapp', 'email')),
  template text not null,
  status text not null check (status in ('simulated', 'skipped', 'sending', 'sent', 'delivered', 'read', 'failed')),
  request_id bigint,
  provider_ref text,
  error text,
  created_at timestamptz not null default now()
);
-- The same step never sends twice to the same lead (a retry, a trigger firing again); a skipped one may be tried again.
create unique index messages_once_idx on public.messages (lead_id, channel, template) where status <> 'skipped';
create index messages_lead_id_idx on public.messages (lead_id);
create index messages_business_id_idx on public.messages (business_id);
create index messages_sending_idx on public.messages (status) where status = 'sending';
create index messages_provider_ref_idx on public.messages (business_id, provider_ref);
alter table public.messages enable row level security;
revoke all on public.messages from anon, authenticated;
grant select (id, business_id, lead_id, channel, template, status, error, created_at) on public.messages to authenticated;
create policy messages_read on public.messages for select to authenticated using (exists (select 1 from public.leads l where l.id = lead_id));

-- Everything the WhatsApp platform posts to us, kept 30 days (service role only).
create table public.whatsapp_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  received_at timestamptz not null default now(),
  payload jsonb not null,
  result text not null check (result in ('applied', 'ignored', 'refused', 'failed')),
  error text
);
create index whatsapp_events_business_received_idx on public.whatsapp_events (business_id, received_at desc);
alter table public.whatsapp_events enable row level security;
revoke all on public.whatsapp_events from anon, authenticated;

-- ── Settings (business admin) ──
create function public.messaging_connection()
returns table (whatsapp boolean, wa_api_url text, wa_phone_number_id text, wa_language text, email boolean, email_from text, email_reply_to text,
               test_emails text[])
language plpgsql stable security definer set search_path = '' as $$
declare b uuid := private.require_calling_admin();
begin
  return query select k.wa_secret_id is not null, k.wa_api_url, k.wa_phone_number_id, coalesce(k.wa_language, 'en'), k.email_secret_id is not null,
    k.email_from, k.email_reply_to, s.test_emails
  from public.businesses s left join public.messaging_connections k on k.business_id = s.id where s.id = b;
end $$;

-- Saves the WhatsApp platform's token (Vault) and returns a new private address secret for replies (shown once).
create function public.connect_whatsapp(p_token text, p_api_url text, p_phone_number_id text, p_language text default 'en')
returns table (hook_id uuid, secret text) language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := private.require_calling_admin(); k public.messaging_connections; raw text := encode(extensions.gen_random_bytes(32), 'hex'); h uuid := gen_random_uuid();
begin
  if p_token is null or length(p_token) not between 8 and 2048 or p_token ~ '\s' then
    raise exception 'Paste the access token from the WhatsApp platform (Channels, then Access Token)' using errcode = '22023';
  end if;
  if p_api_url is null or length(p_api_url) > 300 or p_api_url !~ '^https://[^\s<>"]{4,}$' then raise exception 'The API address must start with https://' using errcode = '22023'; end if;
  if p_phone_number_id is null or p_phone_number_id !~ '^[A-Za-z0-9_-]{1,64}$' then raise exception 'Paste the phone number id' using errcode = '22023'; end if;
  if coalesce(p_language, 'en') !~ '^[a-z]{2}(_[A-Z]{2})?$' then raise exception 'Use a language code like en or en_US' using errcode = '22023'; end if;
  insert into public.messaging_connections (business_id) values (b) on conflict (business_id) do nothing;
  select * into k from public.messaging_connections where business_id = b;
  if k.wa_secret_id is null then
    k.wa_secret_id := vault.create_secret(p_token, 'whatsapp:' || b, 'WhatsApp platform token');
  else
    perform vault.update_secret(k.wa_secret_id, p_token);
  end if;
  update public.messaging_connections set wa_secret_id = k.wa_secret_id, wa_api_url = rtrim(p_api_url, '/'), wa_phone_number_id = p_phone_number_id,
    wa_language = coalesce(p_language, 'en'), wa_hook_id = h, wa_hook_secret_hash = encode(extensions.digest(raw, 'sha256'), 'hex'), updated_at = now()
  where business_id = b;
  insert into public.audit_events (business_id, actor_id, action, target, severity) values (b, auth.uid(), 'Connected WhatsApp', p_phone_number_id, 'warning');
  return query select h, raw;
end $$;

create function public.connect_email(p_key text, p_from text, p_reply_to text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := private.require_calling_admin(); k public.messaging_connections;
begin
  if p_key is null or p_key !~ '^re_[A-Za-z0-9_]{8,200}$' then raise exception 'Paste the Resend API key (it starts with re_)' using errcode = '22023'; end if;
  -- "Name <address>" or a bare address, as Resend accepts.
  if p_from is null or length(p_from) > 200 or p_from !~ '^([^<>@]{1,80} <)?[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+>?$' then
    raise exception 'Enter the sender like Aaranya Homes <hello@yourdomain.com>' using errcode = '22023';
  end if;
  if coalesce(p_reply_to, '') <> '' and p_reply_to !~ '^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$' then
    raise exception 'Enter a reply-to e-mail address' using errcode = '22023';
  end if;
  insert into public.messaging_connections (business_id) values (b) on conflict (business_id) do nothing;
  select * into k from public.messaging_connections where business_id = b;
  if k.email_secret_id is null then
    k.email_secret_id := vault.create_secret(p_key, 'email:' || b, 'Resend API key');
  else
    perform vault.update_secret(k.email_secret_id, p_key);
  end if;
  update public.messaging_connections set email_secret_id = k.email_secret_id, email_from = p_from, email_reply_to = nullif(p_reply_to, ''), updated_at = now()
  where business_id = b;
  insert into public.audit_events (business_id, actor_id, action, target, severity) values (b, auth.uid(), 'Connected e-mail (Resend)', p_from, 'warning');
end $$;

-- Deletes the stored token or key at once (for a leaked one: disconnect, make a new one, connect again).
create function public.disconnect_messaging(p_channel text) returns void language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := private.require_calling_admin(); k public.messaging_connections;
begin
  select * into k from public.messaging_connections where business_id = b;
  if p_channel = 'whatsapp' and k.wa_secret_id is not null then
    delete from vault.secrets where id = k.wa_secret_id;
    update public.messaging_connections set wa_secret_id = null, wa_hook_id = null, wa_hook_secret_hash = null where business_id = b;
  elsif p_channel = 'email' and k.email_secret_id is not null then
    delete from vault.secrets where id = k.email_secret_id;
    update public.messaging_connections set email_secret_id = null where business_id = b;
  else
    raise exception 'Not connected' using errcode = '22023';
  end if;
  insert into public.audit_events (business_id, actor_id, action, target, severity) values (b, auth.uid(), 'Disconnected messaging', p_channel, 'warning');
end $$;

create function public.set_test_emails(p_emails text[]) returns void language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := private.require_calling_admin(); e text;
begin
  foreach e in array coalesce(p_emails, '{}') loop
    if e !~ '^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$' then raise exception 'Enter each test e-mail address in full' using errcode = '22023'; end if;
  end loop;
  if cardinality(coalesce(p_emails, '{}')) > 10 then raise exception 'At most 10 test e-mail addresses' using errcode = '22023'; end if;
  update public.businesses set test_emails = (select coalesce(array_agg(distinct lower(x)), '{}') from unnest(p_emails) x) where id = b;
end $$;

-- ── The messages (one place). The WhatsApp names and variables must match the templates approved by Meta exactly
-- (/mnt/project-files/pitch-demo/whatsapp-templates.md). ──
create function private.message_content(p_template text, l public.leads, p_extra jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  name text := split_part(l.customer_name, ' ', 1);
  project text := coalesce((select p.name from public.projects p where p.id = l.project_id), 'our project');
  company text := coalesce((select b.name from public.businesses b where b.id = l.business_id), 'our team');
  vdate text := coalesce(p_extra ->> 'date', ''); vtime text := coalesce(p_extra ->> 'time', '');
begin
  return case p_template
    when 'welcome' then jsonb_build_object('label', 'Welcome', 'wa', 'fms_enquiry_received', 'params', jsonb_build_array(name, project, company),
      'subject', 'Thank you for your interest in ' || project,
      'text', 'Hi ' || name || ', thank you for your enquiry about ' || project || '. Our team at ' || company
        || ' will call you shortly to understand what you are looking for.')
    when 'details' then jsonb_build_object('label', 'Project details', 'wa', 'fms_project_details', 'params', jsonb_build_array(name, project),
      'subject', project || ': the details you asked for',
      'text', 'Hi ' || name || ', as discussed on the call, here are the details of ' || project
        || '. Reply to this message with a day that suits you and we will book your site visit.')
    when 'missed_call' then jsonb_build_object('label', 'Missed call', 'wa', 'fms_missed_call', 'params', jsonb_build_array(name, project),
      'subject', null,
      'text', 'Hi ' || name || ', we tried to call you about your enquiry for ' || project || '. Reply with a good time to call back.')
    when 'site_visit' then jsonb_build_object('label', 'Site visit confirmed', 'wa', 'fms_site_visit_confirmed', 'params', jsonb_build_array(name, project, vdate, vtime),
      'subject', 'Your site visit to ' || project || ' on ' || vdate,
      'text', 'Hi ' || name || ', your site visit to ' || project || ' is booked for ' || vdate || ' at ' || vtime || '. Reply if you need to change it.')
    when 'booking' then jsonb_build_object('label', 'Booking confirmed', 'wa', 'fms_booking_confirmed', 'params', jsonb_build_array(name, project),
      'subject', 'Your booking at ' || project,
      'text', 'Hi ' || name || ', thank you for booking your home at ' || project || '. Your relationship manager will share the next steps.')
  end;
end $$;

-- Records one message and, in test mode, posts it (pg_net sends after the transaction commits). Never raises: a message
-- that can't go out is recorded as skipped or failed and the step that caused it carries on.
create function private.send_message(p_lead uuid, p_channel text, p_template text, p_extra jsonb default '{}') returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  l public.leads; b public.businesses; k public.messaging_connections; m jsonb; mid uuid; secret text; why text; req bigint;
  esc text;
begin
  select * into l from public.leads where id = p_lead;
  select * into b from public.businesses where id = l.business_id;
  select * into k from public.messaging_connections where business_id = l.business_id;
  m := private.message_content(p_template, l, p_extra);
  if m is null or (p_channel = 'email' and m ->> 'subject' is null) then return; end if;
  if (p_channel = 'whatsapp' and k.wa_secret_id is null) or (p_channel = 'email' and k.email_secret_id is null) then return; end if;
  if exists (select 1 from public.messages x where x.lead_id = l.id and x.channel = p_channel and x.template = p_template and x.status <> 'skipped') then return; end if;
  why := case
    when p_channel = 'email' and l.email is null then 'The lead has no e-mail address'
    when b.sending_mode = 'simulated' then null
    when p_channel = 'whatsapp' and not (l.phone_e164 = any (b.test_numbers)) then 'Test mode: not a test number'
    when p_channel = 'email' and not (lower(l.email) = any (b.test_emails)) then 'Test mode: not a test e-mail address' end;
  if why is not null then
    insert into public.messages (business_id, lead_id, channel, template, status, error) values (l.business_id, l.id, p_channel, p_template, 'skipped', why);
    return;
  end if;
  if b.sending_mode = 'simulated' then
    insert into public.messages (business_id, lead_id, channel, template, status) values (l.business_id, l.id, p_channel, p_template, 'simulated');
    insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body)
    values (l.business_id, l.id, p_channel, 'Automation', case p_channel when 'whatsapp' then 'WhatsApp' else 'E-mail' end || ' (simulated): ' || (m ->> 'label'),
            m ->> 'text');
    return;
  end if;
  insert into public.messages (business_id, lead_id, channel, template, status) values (l.business_id, l.id, p_channel, p_template, 'sending') returning messages.id into mid;
  if p_channel = 'whatsapp' then
    select decrypted_secret into secret from vault.decrypted_secrets where decrypted_secrets.id = k.wa_secret_id;
    req := net.http_post(url := k.wa_api_url || '/' || k.wa_phone_number_id || '/messages',
      headers := jsonb_build_object('Authorization', 'Bearer ' || secret, 'Content-Type', 'application/json'),
      body := jsonb_build_object('messaging_product', 'whatsapp', 'to', ltrim(l.phone_e164, '+'), 'type', 'template',
        'template', jsonb_build_object('name', m ->> 'wa', 'language', jsonb_build_object('code', k.wa_language),
          'components', jsonb_build_array(jsonb_build_object('type', 'body', 'parameters',
            (select jsonb_agg(jsonb_build_object('type', 'text', 'text', replace(p, E'\n', ' '))) from jsonb_array_elements_text(m -> 'params') p))))),
      timeout_milliseconds := 15000);
  else
    select decrypted_secret into secret from vault.decrypted_secrets where decrypted_secrets.id = k.email_secret_id;
    esc := replace(replace(replace(m ->> 'text', '&', '&amp;'), '<', '&lt;'), '>', '&gt;');
    req := net.http_post(url := 'https://api.resend.com/emails',
      headers := jsonb_build_object('Authorization', 'Bearer ' || secret, 'Content-Type', 'application/json', 'Idempotency-Key', mid::text),
      body := jsonb_strip_nulls(jsonb_build_object('from', k.email_from, 'to', jsonb_build_array(l.email), 'subject', m ->> 'subject',
        'html', '<p>' || esc || '</p>', 'text', m ->> 'text', 'reply_to', k.email_reply_to)),
      timeout_milliseconds := 15000);
  end if;
  update public.messages set request_id = req where messages.id = mid;
  insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body, meta)
  values (l.business_id, l.id, p_channel, 'Automation', case p_channel when 'whatsapp' then 'WhatsApp sent: ' else 'E-mail sent: ' end || (m ->> 'label'),
          m ->> 'text', jsonb_build_object('messageId', mid));
end $$;

-- ── AI calls: one shared path for a person's request and the automatic call on a new lead ──
create function private.place_ai_call(l public.leads, p_by uuid, p_auto boolean) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare b public.businesses; k public.calling_connections; c uuid; key text; first_name text; last_name text; project text; actor text;
begin
  select * into b from public.businesses where id = l.business_id;
  select * into k from public.calling_connections where business_id = l.business_id;
  actor := coalesce((select full_name from public.profiles where id = p_by), 'Automation');
  if k.business_id is null or lower(k.provider) <> 'bolify' or k.agent_id is null then
    if p_auto then return null; end if;
    raise exception 'Connect Bolify and pick its agent first' using errcode = '22023';
  end if;
  if exists (select 1 from public.ai_calls a where a.lead_id = l.id and a.status in ('placing', 'placed')) then
    if p_auto then return null; end if;
    raise exception 'An AI call to this lead is already under way' using errcode = '22023';
  end if;
  if b.sending_mode = 'simulated' then
    insert into public.ai_calls (business_id, lead_id, status, requested_by, finished_at) values (l.business_id, l.id, 'simulated', p_by, now()) returning id into c;
    insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title, body)
    values (l.business_id, l.id, 'ai_call', p_by, actor, 'AI call (simulated)', 'Sending mode is Simulated: no call was placed.');
    return c;
  end if;
  if not (l.phone_e164 = any (b.test_numbers)) then
    if p_auto then return null; end if;
    raise exception 'In test mode, AI calls only go to the business''s test numbers' using errcode = '22023';
  end if;
  first_name := split_part(l.customer_name, ' ', 1);
  last_name := coalesce(nullif(trim(substr(l.customer_name, length(first_name) + 1)), ''), '-');
  select p.name into project from public.projects p where p.id = l.project_id;
  select decrypted_secret into key from vault.decrypted_secrets where id = k.secret_id;
  insert into public.ai_calls (business_id, lead_id, status, requested_by) values (l.business_id, l.id, 'placing', p_by) returning id into c;
  update public.ai_calls set request_id = net.http_post(
    url := coalesce(nullif(k.api_url, ''), 'https://api.bolifyai.com/api/v1') || '/playground/call',
    headers := jsonb_build_object('x-api-key', key, 'Content-Type', 'application/json'),
    body := jsonb_build_object('first_name', first_name, 'last_name', last_name, 'email', coalesce(l.email, ''),
      'phone_number', jsonb_build_array(l.phone_e164), 'assistant_id', k.agent_id, 'dialer_id', k.dialer_id,
      -- Bolify reads these as script variables ({{project_name}}); every one has a value so the agent never invents one.
      'description', jsonb_build_object('project_name', coalesce(project, 'our project'), 'customer_name', l.customer_name)::text),
    timeout_milliseconds := 15000) where id = c;
  insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title, meta)
  values (l.business_id, l.id, 'ai_call', p_by, actor, case when p_auto then 'AI call started automatically' else 'AI call requested' end,
          jsonb_build_object('callId', c));
  return c;
end $$;

create or replace function public.request_ai_call(p_lead uuid) returns uuid language plpgsql volatile security definer set search_path = '' as $$
begin
  return private.place_ai_call(private.editable_lead(p_lead), auth.uid(), false);
end $$;

-- ── The journey (triggers) ──
-- shortcut: every new lead gets the welcome and the AI call, imports included; that is harmless in Simulated and Test
-- mode, and bulk imports must be left out before a Live mode is added.
create function private.journey_new_lead() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.send_message(new.id, 'whatsapp', 'welcome');
  perform private.send_message(new.id, 'email', 'welcome');
  perform private.place_ai_call(new, null, true);
  return null;
end $$;
create trigger leads_journey after insert on public.leads for each row execute function private.journey_new_lead();

create function private.journey_booked() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.send_message(new.id, 'whatsapp', 'booking');
  perform private.send_message(new.id, 'email', 'booking');
  return null;
end $$;
create trigger leads_journey_booked after update of stage on public.leads for each row
  when (new.stage = 'booking' and old.stage is distinct from 'booking') execute function private.journey_booked();

create function private.journey_ai_call() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'completed' and new.outcome = 'interested' then
    perform private.send_message(new.lead_id, 'whatsapp', 'details');
    perform private.send_message(new.lead_id, 'email', 'details');
  elsif new.status = 'no_result' then
    perform private.send_message(new.lead_id, 'whatsapp', 'missed_call');
  end if;
  return null;
end $$;
create trigger ai_calls_journey after update of status on public.ai_calls for each row
  when (new.status is distinct from old.status) execute function private.journey_ai_call();

create function private.journey_site_visit() returns trigger language plpgsql security definer set search_path = '' as $$
declare extra jsonb := jsonb_build_object('date', to_char(new.at at time zone 'Asia/Kolkata', 'DD Mon YYYY'),
                                          'time', to_char(new.at at time zone 'Asia/Kolkata', 'HH12:MI AM'));
begin
  perform private.send_message(new.lead_id, 'whatsapp', 'site_visit', extra);
  perform private.send_message(new.lead_id, 'email', 'site_visit', extra);
  return null;
end $$;
create trigger site_visits_journey after insert on public.site_visits for each row execute function private.journey_site_visit();

-- ── WhatsApp platform → us: replies and delivery updates (Meta's webhook format, which the platform passes on) ──
create function public.receive_whatsapp_event(p_hook uuid, p_secret text, p_payload jsonb) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare k public.messaging_connections; ev uuid; v jsonb; s jsonb; msg jsonb; phone text; l public.leads; body text; n int := 0;
begin
  select * into k from public.messaging_connections where wa_hook_id = p_hook;
  if k.business_id is null then return 'refused'; end if;
  if k.wa_hook_secret_hash is distinct from encode(extensions.digest(coalesce(p_secret, ''), 'sha256'), 'hex') then
    insert into public.whatsapp_events (business_id, payload, result) values (k.business_id, '{}', 'refused');
    return 'refused';
  end if;
  -- Stored first (the format is not documented by the platform), then read.
  insert into public.whatsapp_events (business_id, payload, result)
  values (k.business_id, case when length(p_payload::text) <= 50000 then p_payload else '{"tooLarge": true}' end, 'ignored') returning id into ev;
  begin
    for v in select c -> 'value' from jsonb_array_elements(coalesce(p_payload -> 'entry', '[]')) e, jsonb_array_elements(coalesce(e -> 'changes', '[]')) c loop
      for s in select * from jsonb_array_elements(coalesce(v -> 'statuses', '[]')) loop
        update public.messages set status = s ->> 'status'
        where business_id = k.business_id and provider_ref = s ->> 'id' and s ->> 'status' in ('delivered', 'read', 'failed')
          and not (status = 'read' and s ->> 'status' = 'delivered');
        n := n + 1;
      end loop;
      for msg in select * from jsonb_array_elements(coalesce(v -> 'messages', '[]')) loop
        phone := '+' || regexp_replace(coalesce(msg ->> 'from', ''), '\D', '', 'g');
        select * into l from public.leads where business_id = k.business_id and phone_e164 = phone order by created_at desc limit 1;
        if l.id is null then continue; end if;
        body := left(coalesce(msg #>> '{text,body}', msg #>> '{button,text}', msg #>> '{interactive,button_reply,title}', '(' || coalesce(msg ->> 'type', 'message') || ')'), 1000);
        insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body)
        values (l.business_id, l.id, 'whatsapp', l.customer_name, 'Replied on WhatsApp', body);
        perform set_config('fms.flow', '1', true);  -- a reply is not an edit: no "Updated lead" line
        update public.leads set flow_last_reply_at = now(), last_activity_at = now() where id = l.id;
        perform set_config('fms.flow', '', true);
        insert into public.lead_tasks (business_id, lead_id, title, due, owner_id)
        values (l.business_id, l.id, 'Customer replied on WhatsApp: ' || left(body, 80), (now() at time zone 'Asia/Kolkata')::date, l.owner_id);
        n := n + 1;
      end loop;
    end loop;
    update public.whatsapp_events set result = case when n > 0 then 'applied' else 'ignored' end where id = ev;
    return case when n > 0 then 'applied' else 'ignored' end;
  exception when others then
    update public.whatsapp_events set result = 'failed', error = left(sqlerrm, 300) where id = ev;
    return 'failed';
  end;
end $$;

-- ── Every minute: did the platform and Resend accept each message? ──
create function private.messages_tick() returns void language plpgsql volatile security definer set search_path = '' as $$
declare m public.messages; resp record; body jsonb; msg text;
begin
  for m in select * from public.messages where status = 'sending' for update skip locked loop
    select r.status_code, r.content, r.error_msg into resp from net._http_response r where r.id = m.request_id;
    if not found then
      if m.created_at > now() - interval '5 minutes' then continue; end if;
      msg := case m.channel when 'whatsapp' then 'The WhatsApp platform did not answer' else 'Resend did not answer' end;
    elsif resp.status_code between 200 and 299 then
      begin body := resp.content::jsonb; exception when others then body := '{}'; end;
      update public.messages set status = 'sent', request_id = null,
        provider_ref = left(coalesce(body #>> '{messages,0,id}', body ->> 'id', body ->> 'queue_id', body ->> 'queueId', body #>> '{data,id}'), 200)
      where id = m.id;
      continue;
    else
      msg := case when resp.status_code in (401, 403) then 'The ' || case m.channel when 'whatsapp' then 'WhatsApp platform' else 'Resend' end || ' refused the key'
                  else 'Answered ' || coalesce(resp.status_code::text, left(resp.error_msg, 100), 'nothing') end
             || coalesce(': ' || left(resp.content, 200), '');
    end if;
    update public.messages set status = 'failed', error = msg, request_id = null where id = m.id;
    insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body)
    values (m.business_id, m.lead_id, m.channel, 'Automation', case m.channel when 'whatsapp' then 'WhatsApp' else 'E-mail' end || ' could not be sent', msg);
  end loop;
end $$;

create function private.purge_whatsapp_events() returns void language sql security definer set search_path = '' as $$
  delete from public.whatsapp_events where received_at < now() - interval '30 days' $$;

revoke execute on function private.message_content(text, public.leads, jsonb), private.send_message(uuid, text, text, jsonb),
  private.place_ai_call(public.leads, uuid, boolean), private.journey_new_lead(), private.journey_booked(), private.journey_ai_call(),
  private.journey_site_visit(), private.messages_tick(), private.purge_whatsapp_events() from public, anon, authenticated;
revoke execute on function public.messaging_connection(), public.connect_whatsapp(text, text, text, text), public.connect_email(text, text, text),
  public.disconnect_messaging(text), public.set_test_emails(text[]), public.receive_whatsapp_event(uuid, text, jsonb) from public;
grant execute on function public.messaging_connection(), public.connect_whatsapp(text, text, text, text), public.connect_email(text, text, text),
  public.disconnect_messaging(text), public.set_test_emails(text[]) to authenticated;
grant execute on function public.receive_whatsapp_event(uuid, text, jsonb) to anon;

select cron.schedule('messages', '* * * * *', 'select private.messages_tick()');
select cron.schedule('whatsapp-events-purge', '23 3 * * *', 'select private.purge_whatsapp_events()');
