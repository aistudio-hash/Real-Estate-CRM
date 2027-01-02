-- Amuwa connects a client's WhatsApp and e-mail on a screen, and sends a test first (owner's request, 2 Jan 2027).
-- Before, only the client's own admin could do it (or somebody acting for them), and there was no screen. Now it is Amuwa's work only: full access, and
-- "projects" people for their own clients. What is connected already stays connected. The old functions still work in the SQL editor.
-- Needs 20261231000600_control.sql. Works with the app from before it, which has no such screen. Safe to run twice.
-- Rollback: grant execute on the four functions named under "Closed" to authenticated again, then drop the functions and the table below.

-- The last test of each channel, so that one does not fill the lead history or the package count as a real message would.
create table if not exists private.connection_tests (
  business_id uuid not null references public.businesses (id) on delete cascade, channel text not null check (channel in ('whatsapp', 'email')),
  id uuid not null default gen_random_uuid(), sent_to text not null, sent_at timestamptz not null default now(),
  status text not null default 'sending' check (status in ('sending', 'accepted', 'failed')), error text, request_id bigint, provider_ref text,
  primary key (business_id, channel));
alter table private.connection_tests enable row level security;
revoke all on private.connection_tests from public, anon, authenticated;

/* Everything below starts with this. Without a client it refuses: require_amuwa() alone lets a "projects" person through then. */
create or replace function private.messaging_client(p_business uuid) returns public.businesses language plpgsql volatile security definer set search_path = '' as $$
declare b public.businesses;
begin
  if p_business is null then raise exception 'Business not found' using hint = 'NOT_FOUND'; end if;
  perform private.require_amuwa(array['full', 'projects'], p_business);
  select * into b from public.businesses x where x.id = p_business;
  if b.id is null then raise exception 'Business not found' using hint = 'NOT_FOUND'; end if;
  return b;
end $$;
create or replace function private.channel_key(k public.messaging_connections, p_channel text) returns text language sql stable security definer set search_path = '' as $$
  select s.decrypted_secret from vault.decrypted_secrets s where s.id = case p_channel when 'email' then k.email_secret_id else k.wa_secret_id end $$;

/* Reads the answer to a test once; the answers themselves are gone after some hours. No text of the provider is kept with the key in it. */
create or replace function private.settle_tests(p_business uuid) returns void language plpgsql volatile security definer set search_path = '' as $$
declare t private.connection_tests; k public.messaging_connections; r record; body jsonb; ok boolean; why text; said text; key text;
begin
  select * into k from public.messaging_connections x where x.business_id = p_business;
  for t in select * from private.connection_tests x where x.business_id = p_business and x.status = 'sending' for update skip locked loop
    select h.status_code, h.content, h.error_msg into r from net._http_response h where h.id = t.request_id;
    if not found then
      if t.sent_at < now() - interval '2 minutes' then
        update private.connection_tests x set status = 'failed', error = 'No answer came back. Try again' where x.business_id = t.business_id and x.channel = t.channel;
      end if;
      continue;
    end if;
    begin body := r.content::jsonb; exception when others then body := null; end;
    ok := coalesce(r.status_code between 200 and 299, false);
    if ok and not (t.channel = 'whatsapp' and k.wa_mode = 'webhook') then  -- both also say "error" inside a 200
      ok := coalesce(jsonb_typeof(body) = 'object' and coalesce(body ->> 'success', '') <> 'false'
        and coalesce(body ->> 'error', '') in ('', 'false', '{}', '[]') and coalesce(body ->> 'errors', '') in ('', '{}', '[]'), false);
    end if;
    if not ok then
      -- The automation's own words are never shown: its address is the key, and an error page may name a part of it.
      said := case when k.wa_mode = 'webhook' and t.channel = 'whatsapp' then '' else coalesce(case when jsonb_typeof(body -> 'error') = 'object' then body #>> '{error,message}' end, body ->> 'message', body ->> 'error', r.content, '') end;
      -- The key goes first, from the whole text: cut before that, a part of a long one would stay. Then anything else as long as a key.
      key := private.channel_key(k, t.channel);
      if key is not null then said := replace(said, key, '(the key)'); end if;
      said := regexp_replace(said, '[A-Za-z0-9_.|/+=-]{32,}', '(…)', 'g');
      said := left(btrim(regexp_replace(regexp_replace(said, '<[^>]*>', ' ', 'g'), '\s+', ' ', 'g')), 200);
      why := case
        when r.status_code is null then case t.channel when 'email' then 'The e-mail service did not answer. Try again' else 'No answer from this address. Check the panel address' end
        when t.channel = 'whatsapp' and k.wa_mode = 'webhook' then 'Our automation answered with an error (' || r.status_code || '). Check it there'
        when r.status_code in (401, 403) then 'The key was refused. Copy it again' || coalesce(': ' || nullif(said, ''), '')
        when t.channel = 'whatsapp' and said ~* 'template' then 'The key works, but the ready-made message is not approved yet or has another name: ' || said
        else 'Refused (' || r.status_code || ')' || coalesce(': ' || nullif(said, ''), '') end;
    end if;
    update private.connection_tests x set status = case when ok then 'accepted' else 'failed' end, error = case when not ok then left(why, 300) end,
      provider_ref = left(coalesce(body #>> '{messages,0,id}', body ->> 'id', body ->> 'queue_id', body ->> 'queueId', body #>> '{data,id}', body ->> 'message_id', t.id::text), 200)
      where x.business_id = t.business_id and x.channel = t.channel;
  end loop;
end $$;

/* A test as the screen shows it. WhatsApp's own report says whether it arrived; for e-mail nobody tells us. */
create or replace function private.test_json(p_business uuid, p_channel text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('to', t.sent_to, 'at', t.sent_at, 'status', coalesce(w.status, t.status),
    'error', case when coalesce(w.status, t.status) = 'failed' then coalesce(w.why, t.error) end)
  from private.connection_tests t left join lateral (
    select s ->> 'status' as status, left(coalesce(s #>> '{errors,0,error_data,details}', s #>> '{errors,0,title}', 'WhatsApp could not deliver it'), 300) as why
    from public.whatsapp_events e, lateral (select jsonb_path_query(e.payload, '$.entry[*].changes[*].value.statuses[*]') union all
      select jsonb_build_object('id', coalesce(e.payload ->> 'message_id', e.payload ->> 'id'), 'status', lower(e.payload ->> 'status')) where not e.payload ? 'entry') x(s)
    where t.channel = 'whatsapp' and t.status = 'accepted' and e.business_id = t.business_id and e.received_at >= t.sent_at and e.result <> 'refused'
      and s ->> 'id' = t.provider_ref and s ->> 'status' in ('delivered', 'read', 'failed')
    order by array_position(array['read', 'delivered', 'failed'], s ->> 'status') limit 1) w on true
  where t.business_id = p_business and t.channel = p_channel $$;

/* What is connected, never a key: of a token the last 4 characters, of the automation's address nothing at all (the address is the key). */
create or replace function public.client_messaging(p_business uuid) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare b public.businesses := private.messaging_client(p_business); k public.messaging_connections;
begin
  perform private.settle_tests(b.id);
  select * into k from public.messaging_connections x where x.business_id = b.id;
  return jsonb_build_object('mode', b.sending_mode, 'testNumbers', to_jsonb(b.test_numbers), 'testEmails', to_jsonb(b.test_emails),
    'whatsapp', case when k.wa_secret_id is not null then jsonb_build_object('via', case k.wa_mode when 'webhook' then 'automation' else 'panel' end,
      'apiUrl', k.wa_api_url, 'phoneNumberId', k.wa_phone_number_id, 'language', k.wa_language,
      'keyEnd', case when k.wa_mode <> 'webhook' then right(private.channel_key(k, 'whatsapp'), 4) end,
      'lastNews', (select max(e.received_at) from public.whatsapp_events e where e.business_id = b.id and e.result <> 'refused')) end,
    'email', case when k.email_secret_id is not null then jsonb_build_object('from', k.email_from, 'replyTo', k.email_reply_to, 'keyEnd', right(private.channel_key(k, 'email'), 4)) end,
    -- All clients are on one panel: its address is filled in for the next one.
    'panelUrl', (select x.wa_api_url from public.messaging_connections x where x.wa_api_url is not null order by x.updated_at desc limit 1),
    'tests', jsonb_build_object('whatsapp', private.test_json(b.id, 'whatsapp'), 'email', private.test_json(b.id, 'email')));
end $$;

/* The address for replies and delivery reports. Only its hash is kept, so it is shown this once. */
create or replace function private.make_reply_address(p_business uuid) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare raw text := encode(extensions.gen_random_bytes(32), 'hex'); h uuid := gen_random_uuid();
begin
  update public.messaging_connections x set wa_hook_id = h, wa_hook_secret_hash = encode(extensions.digest(raw, 'sha256'), 'hex'), updated_at = now() where x.business_id = p_business;
  return jsonb_build_object('hookId', h, 'secret', raw);
end $$;

/* Connects, or replaces, the token. It is asked for every time: with the old one kept, a changed address would be sent it.
   The address for replies, the template names and the chat switches stay. Answers a new address for replies only when there was none. */
create or replace function public.connect_client_whatsapp(p_business uuid, p_token text, p_api_url text, p_phone_number_id text, p_language text default 'en') returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare b public.businesses := private.messaging_client(p_business); k public.messaging_connections;
begin
  if p_token is null or length(p_token) not between 8 and 2048 or p_token ~ '\s' then raise exception 'Paste the access token from the WhatsApp panel' using errcode = '22023', hint = 'FIELD:token'; end if;
  if p_api_url is null or length(p_api_url) > 300 or p_api_url !~ '^https://[^\s<>"]{4,}$' then raise exception 'The panel address must start with https://' using errcode = '22023', hint = 'FIELD:apiUrl'; end if;
  if p_phone_number_id is null or p_phone_number_id !~ '^[A-Za-z0-9_-]{1,64}$' then raise exception 'Paste the phone number id' using errcode = '22023', hint = 'FIELD:phoneNumberId'; end if;
  if p_language is null or p_language !~ '^[a-z]{2}(_[A-Z]{2})?$' then raise exception 'Use a language code like en or en_US' using errcode = '22023', hint = 'FIELD:language'; end if;
  insert into public.messaging_connections (business_id) values (b.id) on conflict (business_id) do nothing;
  select * into k from public.messaging_connections x where x.business_id = b.id for update;
  if k.wa_secret_id is null then k.wa_secret_id := vault.create_secret(p_token, 'whatsapp:' || b.id, 'WhatsApp platform token');
  else perform vault.update_secret(k.wa_secret_id, p_token); end if;
  update public.messaging_connections x set wa_mode = 'api', wa_secret_id = k.wa_secret_id, wa_api_url = rtrim(p_api_url, '/'), wa_phone_number_id = p_phone_number_id,
    wa_language = p_language, updated_at = now() where x.business_id = b.id;
  delete from private.connection_tests t where t.business_id = b.id and t.channel = 'whatsapp';  -- it was about the old token
  perform private.control_log('Connected WhatsApp, number id ' || p_phone_number_id, b.id, 'warning');
  return case when k.wa_hook_id is null then private.make_reply_address(b.id) end;
end $$;

create or replace function public.new_reply_address(p_business uuid) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare b public.businesses := private.messaging_client(p_business);
begin
  perform 1 from public.messaging_connections x where x.business_id = b.id and x.wa_secret_id is not null for update;
  if not found then raise exception 'Connect WhatsApp first' using errcode = '22023'; end if;
  perform private.control_log('Made a new WhatsApp reply address', b.id, 'warning');
  return private.make_reply_address(b.id);
end $$;

create or replace function public.connect_client_email(p_business uuid, p_key text, p_from text, p_reply_to text) returns void language plpgsql volatile security definer set search_path = '' as $$
declare b public.businesses := private.messaging_client(p_business); k public.messaging_connections; mail constant text := '[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+';
begin
  if p_key is null or p_key !~ '^re_[A-Za-z0-9_]{8,200}$' then raise exception 'Paste the Resend API key (it starts with re_)' using errcode = '22023', hint = 'FIELD:key'; end if;
  if p_from is null or length(p_from) > 200 or p_from !~ ('^(([^<>@]{1,80}) <' || mail || '>|' || mail || ')$') then
    raise exception 'Enter the sender like Aaranya Homes <hello@yourdomain.com>' using errcode = '22023', hint = 'FIELD:from';
  end if;
  if coalesce(p_reply_to, '') <> '' and p_reply_to !~ ('^' || mail || '$') then raise exception 'Enter a full e-mail address for replies' using errcode = '22023', hint = 'FIELD:replyTo'; end if;
  insert into public.messaging_connections (business_id) values (b.id) on conflict (business_id) do nothing;
  select * into k from public.messaging_connections x where x.business_id = b.id for update;
  if k.email_secret_id is null then k.email_secret_id := vault.create_secret(p_key, 'email:' || b.id, 'Resend API key');
  else perform vault.update_secret(k.email_secret_id, p_key); end if;
  update public.messaging_connections x set email_secret_id = k.email_secret_id, email_from = p_from, email_reply_to = nullif(p_reply_to, ''), updated_at = now() where x.business_id = b.id;
  delete from private.connection_tests t where t.business_id = b.id and t.channel = 'email';
  perform private.control_log('Connected e-mail, from ' || p_from, b.id, 'warning');
end $$;

/* Deletes the key at once. */
create or replace function public.disconnect_client_channel(p_business uuid, p_channel text) returns void language plpgsql volatile security definer set search_path = '' as $$
declare b public.businesses := private.messaging_client(p_business); k public.messaging_connections; old uuid;
begin
  if p_channel is null or p_channel not in ('whatsapp', 'email') then raise exception 'Pick WhatsApp or e-mail' using errcode = '22023'; end if;
  select * into k from public.messaging_connections x where x.business_id = b.id for update;
  old := case p_channel when 'email' then k.email_secret_id else k.wa_secret_id end;
  if old is null then raise exception 'Not connected' using errcode = '22023'; end if;
  delete from vault.secrets s where s.id = old;
  if p_channel = 'email' then update public.messaging_connections x set email_secret_id = null, updated_at = now() where x.business_id = b.id;
  else update public.messaging_connections x set wa_secret_id = null, wa_hook_id = null, wa_hook_secret_hash = null, updated_at = now() where x.business_id = b.id; end if;
  delete from private.connection_tests t where t.business_id = b.id and t.channel = p_channel;
  perform private.control_log('Disconnected ' || case p_channel when 'email' then 'e-mail' else 'WhatsApp' end, b.id, 'warning');
end $$;

/* Our own numbers and addresses for tests. They are also who is reached while the client is in Test mode, so that list is never empty then. */
create or replace function public.save_test_contacts(p_business uuid, p_numbers text[], p_emails text[]) returns void language plpgsql volatile security definer set search_path = '' as $$
declare b public.businesses := private.messaging_client(p_business); x text;
begin
  foreach x in array coalesce(p_numbers, '{}') loop
    if x is null or x !~ '^\+91[6-9]\d{9}$' then raise exception 'Enter each test number like +919876543210' using errcode = '22023', hint = 'FIELD:numbers'; end if;
  end loop;
  foreach x in array coalesce(p_emails, '{}') loop
    if x is null or x !~ '^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$' then raise exception 'Enter each test e-mail address in full' using errcode = '22023', hint = 'FIELD:emails'; end if;
  end loop;
  if cardinality(coalesce(p_numbers, '{}')) > 10 then raise exception 'At most 10 test numbers' using errcode = '22023', hint = 'FIELD:numbers'; end if;
  if cardinality(coalesce(p_emails, '{}')) > 10 then raise exception 'At most 10 test e-mail addresses' using errcode = '22023', hint = 'FIELD:emails'; end if;
  if b.sending_mode = 'test' and cardinality(coalesce(p_numbers, '{}')) = 0 then
    raise exception 'This client is in Test mode, so keep at least one test number' using errcode = '22023', hint = 'FIELD:numbers';
  end if;
  update public.businesses y set test_numbers = (select coalesce(array_agg(distinct n), '{}') from unnest(p_numbers) n),
    test_emails = (select coalesce(array_agg(distinct lower(e)), '{}') from unnest(p_emails) e) where y.id = b.id;
  perform private.control_log('Changed the test numbers and addresses', b.id);
end $$;

/* One real message to one of our own test contacts, also while the client's messages are off. WhatsApp takes only approved ready-made messages from us,
   so it is the client's own welcome message. */
create or replace function public.send_connection_test(p_business uuid, p_channel text, p_to text) returns void language plpgsql volatile security definer set search_path = '' as $$
declare b public.businesses := private.messaging_client(p_business); k public.messaging_connections; key text; url text; body jsonb; t uuid := gen_random_uuid(); req bigint;
  tpl constant text := 'fms_enquiry_received'; words text[] := array['there', 'our project', b.name];
begin
  if p_channel is null or p_channel not in ('whatsapp', 'email') then raise exception 'Pick WhatsApp or e-mail' using errcode = '22023'; end if;
  if p_to is null or not (p_to = any (case p_channel when 'email' then b.test_emails else b.test_numbers end)) then
    raise exception 'Pick one of the saved test contacts' using errcode = '22023', hint = 'FIELD:to';
  end if;
  select * into k from public.messaging_connections x where x.business_id = b.id for update;  -- one test at a time
  key := private.channel_key(k, p_channel);
  if key is null then raise exception 'Connect it first' using errcode = '22023'; end if;
  if exists (select 1 from private.connection_tests x where x.business_id = b.id and x.channel = p_channel and x.sent_at > now() - interval '20 seconds') then
    raise exception 'A test went out a moment ago. Wait a little' using errcode = '22023';
  end if;
  if p_channel = 'email' then
    url := 'https://api.resend.com/emails';
    body := jsonb_strip_nulls(jsonb_build_object('from', k.email_from, 'to', jsonb_build_array(p_to), 'subject', 'Test e-mail for ' || b.name,
      'text', 'This is a test from Amuwa. E-mails of ' || b.name || ' work.', 'reply_to', k.email_reply_to));
  elsif k.wa_mode = 'webhook' then
    url := key;
    body := jsonb_build_object('event', 'send_template', 'message_id', t, 'to', ltrim(p_to, '+'), 'template', tpl, 'language', k.wa_language, 'variables', to_jsonb(words),
      'text', 'Hi there, thank you for your enquiry about our project. Our team at ' || b.name || ' will call you shortly to understand what you are looking for.', 'customer_name', 'Test');
  else
    url := k.wa_api_url || '/' || k.wa_phone_number_id || '/messages';
    body := jsonb_build_object('messaging_product', 'whatsapp', 'to', ltrim(p_to, '+'), 'type', 'template', 'template', jsonb_build_object(
      'name', coalesce(k.wa_templates #>> array[tpl, 'name'], tpl), 'language', jsonb_build_object('code', coalesce(k.wa_templates #>> array[tpl, 'language'], k.wa_language)),
      'components', jsonb_build_array(jsonb_build_object('type', 'body', 'parameters', (select jsonb_agg(jsonb_build_object('type', 'text', 'text', w)) from unnest(words) w)))));
  end if;
  begin
    req := net.http_post(url := url, body := body, timeout_milliseconds := 15000, headers := jsonb_strip_nulls(jsonb_build_object('Content-Type', 'application/json',
      'Authorization', case when p_channel = 'email' or k.wa_mode <> 'webhook' then 'Bearer ' || key end)));
  exception when others then
    raise exception 'The test could not be sent. Check the panel address' using errcode = '22023';  -- not the reason itself: it can name the address
  end;
  insert into private.connection_tests as x (business_id, channel, id, sent_to, request_id) values (b.id, p_channel, t, p_to, req)
  on conflict (business_id, channel) do update set id = t, sent_to = p_to, sent_at = now(), status = 'sending', error = null, request_id = req, provider_ref = null;
  perform private.control_log('Sent a test ' || case p_channel when 'email' then 'e-mail' else 'WhatsApp' end, b.id);
end $$;

-- ── Closed: a client's people do not hold or change these keys ──
revoke execute on function public.connect_whatsapp(text, text, text, text), public.connect_whatsapp_webhook(text, text), public.connect_email(text, text, text),
  public.disconnect_messaging(text) from public, anon, authenticated;

revoke execute on function private.messaging_client(uuid), private.channel_key(public.messaging_connections, text), private.settle_tests(uuid), private.test_json(uuid, text),
  private.make_reply_address(uuid) from public, anon, authenticated;
do $$ declare f text; begin
  foreach f in array array['client_messaging(uuid)', 'connect_client_whatsapp(uuid, text, text, text, text)', 'new_reply_address(uuid)', 'connect_client_email(uuid, text, text, text)',
    'disconnect_client_channel(uuid, text)', 'save_test_contacts(uuid, text[], text[])', 'send_connection_test(uuid, text, text)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
