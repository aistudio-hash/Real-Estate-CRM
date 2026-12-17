-- WhatsApp through the company's automation webhook (pitch demo). The company sends WhatsApp from its own automation
-- platform, which gives one private address: the FMS posts each message there as simple JSON (template name, variables,
-- the number) and the automation sends the approved template. Replies and delivery updates come back to the same private
-- FMS address as before, either in Meta's format (passed on as is) or in a simple one: {"from", "text"} or
-- {"message_id", "status"}. The Meta-style API connection (connect_whatsapp) keeps working; the last one connected wins.
-- Rollback: recreate the four functions from 20261216000100_messaging.sql, drop public.connect_whatsapp_webhook(text, text),
-- alter table public.messaging_connections drop column wa_mode.

alter table public.messaging_connections add column wa_mode text not null default 'api' check (wa_mode in ('api', 'webhook'));

-- Saves the automation's address (Vault: anyone holding it can send) and returns a new private address secret for replies.
create function public.connect_whatsapp_webhook(p_url text, p_language text default 'en')
returns table (hook_id uuid, secret text) language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := private.require_calling_admin(); k public.messaging_connections; raw text := encode(extensions.gen_random_bytes(32), 'hex'); h uuid := gen_random_uuid();
begin
  if p_url is null or length(p_url) > 500 or p_url !~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?/[^\s<>"]*$' then
    raise exception 'Paste the WhatsApp automation webhook address (it starts with https://)' using errcode = '22023';
  end if;
  if coalesce(p_language, 'en') !~ '^[a-z]{2}(_[A-Z]{2})?$' then raise exception 'Use a language code like en or en_US' using errcode = '22023'; end if;
  insert into public.messaging_connections (business_id) values (b) on conflict (business_id) do nothing;
  select * into k from public.messaging_connections where business_id = b;
  if k.wa_secret_id is null then
    k.wa_secret_id := vault.create_secret(p_url, 'whatsapp:' || b, 'WhatsApp automation webhook');
  else
    perform vault.update_secret(k.wa_secret_id, p_url);
  end if;
  update public.messaging_connections set wa_mode = 'webhook', wa_secret_id = k.wa_secret_id, wa_api_url = null, wa_phone_number_id = null,
    wa_language = coalesce(p_language, 'en'), wa_hook_id = h, wa_hook_secret_hash = encode(extensions.digest(raw, 'sha256'), 'hex'), updated_at = now()
  where business_id = b;
  -- Only the host goes in the audit trail: the path is the secret.
  insert into public.audit_events (business_id, actor_id, action, target, severity)
  values (b, auth.uid(), 'Connected WhatsApp automation', substring(p_url from '^https://([^/]+)'), 'warning');
  return query select h, raw;
end $$;

create or replace function public.connect_whatsapp(p_token text, p_api_url text, p_phone_number_id text, p_language text default 'en')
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
  update public.messaging_connections set wa_mode = 'api', wa_secret_id = k.wa_secret_id, wa_api_url = rtrim(p_api_url, '/'), wa_phone_number_id = p_phone_number_id,
    wa_language = coalesce(p_language, 'en'), wa_hook_id = h, wa_hook_secret_hash = encode(extensions.digest(raw, 'sha256'), 'hex'), updated_at = now()
  where business_id = b;
  insert into public.audit_events (business_id, actor_id, action, target, severity) values (b, auth.uid(), 'Connected WhatsApp', p_phone_number_id, 'warning');
  return query select h, raw;
end $$;

create or replace function private.send_message(p_lead uuid, p_channel text, p_template text, p_extra jsonb default '{}') returns void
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
  if p_channel = 'whatsapp' and k.wa_mode = 'webhook' then
    -- The company's automation webhook: the address itself is the secret (Vault). It sends the approved template.
    select decrypted_secret into secret from vault.decrypted_secrets where decrypted_secrets.id = k.wa_secret_id;
    req := net.http_post(url := secret, headers := jsonb_build_object('Content-Type', 'application/json'),
      body := jsonb_build_object('event', 'send_template', 'message_id', mid, 'lead_id', l.id, 'to', ltrim(l.phone_e164, '+'),
        'template', m ->> 'wa', 'language', k.wa_language,
        'variables', (select jsonb_agg(replace(p, E'\n', ' ')) from jsonb_array_elements_text(m -> 'params') p),
        'text', m ->> 'text', 'customer_name', l.customer_name),
      timeout_milliseconds := 15000);
  elsif p_channel = 'whatsapp' then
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

create or replace function private.messages_tick() returns void language plpgsql volatile security definer set search_path = '' as $$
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
        provider_ref = left(coalesce(body #>> '{messages,0,id}', body ->> 'id', body ->> 'queue_id', body ->> 'queueId', body #>> '{data,id}', body ->> 'message_id', m.id::text), 200)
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

create or replace function public.receive_whatsapp_event(p_hook uuid, p_secret text, p_payload jsonb) returns text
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
    -- The automation's simple shape: one reply {"from", "text"} or one update {"message_id", "status"}.
    if p_payload ? 'entry' is false then
      if coalesce(p_payload ->> 'from', p_payload ->> 'phone', p_payload ->> 'sender') is not null then
        msg := jsonb_build_object('from', coalesce(p_payload ->> 'from', p_payload ->> 'phone', p_payload ->> 'sender'), 'type', 'text',
          'text', jsonb_build_object('body', coalesce(p_payload #>> '{text,body}',
            case when jsonb_typeof(p_payload -> 'text') = 'string' then p_payload ->> 'text' end, p_payload ->> 'message', p_payload ->> 'body')));
        p_payload := jsonb_build_object('entry', jsonb_build_array(jsonb_build_object('changes', jsonb_build_array(
          jsonb_build_object('value', jsonb_build_object('messages', jsonb_build_array(msg)))))));
      elsif p_payload ? 'status' then
        s := jsonb_build_object('id', coalesce(p_payload ->> 'message_id', p_payload ->> 'id'), 'status', lower(p_payload ->> 'status'));
        p_payload := jsonb_build_object('entry', jsonb_build_array(jsonb_build_object('changes', jsonb_build_array(
          jsonb_build_object('value', jsonb_build_object('statuses', jsonb_build_array(s)))))));
      end if;
    end if;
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

revoke execute on function public.connect_whatsapp_webhook(text, text) from public;
grant execute on function public.connect_whatsapp_webhook(text, text) to authenticated;
