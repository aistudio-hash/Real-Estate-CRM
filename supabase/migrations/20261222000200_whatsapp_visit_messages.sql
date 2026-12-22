-- A visit booked in the WhatsApp chat works like one booked on a landing page:
-- * Its customer really gets the confirmation, reminders and cancellation when "real contacts for typed-in leads" is on
--   (until now only test numbers did). Only messages about that visit: follow-ups to chatbot leads stay as they were.
-- * A chat has no e-mail address to send an invite to, so the chat's answer ends with an "add to Google Calendar" link.
-- The salesperson's calendar invite already works for every way of booking (private.journey_site_visit).
-- Rollback: recreate private.send_message from 20261222000100_visit_reminders.sql and public.whatsapp_book from
-- 20261221000200_chatbot_and_landing_booking.sql; drop functions
-- private.calendar_link(public.projects, timestamptz), private.url_text(text).

-- Percent-encoded for a web address, byte by byte, so names in any script work.
create function private.url_text(t text) returns text language sql immutable set search_path = '' as $$
  select coalesce(string_agg(case when b between 48 and 57 or b between 65 and 90 or b between 97 and 122 then chr(b)
    else '%' || upper(lpad(to_hex(b), 2, '0')) end, '' order by i), '')
  from (select i, get_byte(convert_to(t, 'UTF8'), i) b from generate_series(0, octet_length(convert_to(t, 'UTF8')) - 1) i) x $$;

create function private.calendar_link(p public.projects, p_at timestamptz) returns text language sql stable set search_path = '' as $$
  select 'https://calendar.google.com/calendar/render?action=TEMPLATE&dates=' || to_char(p_at at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"')
    || '/' || to_char((p_at + interval '1 hour') at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"')
    || '&text=' || private.url_text('Site visit: ' || p.name) || '&location=' || private.url_text(concat_ws(', ', p.name, p.locality, p.city)) $$;

-- Copied from 20261222000100_visit_reminders.sql; only who counts as live is new.
create or replace function private.send_message(p_lead uuid, p_channel text, p_template text, p_extra jsonb default '{}') returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  live boolean;
  l public.leads; b public.businesses; k public.messaging_connections; m jsonb; mid uuid; secret text; why text; req bigint;
  esc text; visit uuid := nullif(p_extra ->> 'visitId', '')::uuid;
begin
  select * into l from public.leads where id = p_lead;
  select * into b from public.businesses where id = l.business_id;
  select * into k from public.messaging_connections where business_id = l.business_id;
  live := b.live_for_typed_leads and (l.entered_by_hand
    or exists (select 1 from public.site_visits v where v.id = visit and v.booked_via = 'WhatsApp'));
  m := private.message_content(p_template, l, p_extra);
  if m is null or (p_channel = 'email' and m ->> 'subject' is null) then return; end if;
  if (p_channel = 'whatsapp' and k.wa_secret_id is null) or (p_channel = 'email' and k.email_secret_id is null) then return; end if;
  if exists (select 1 from public.messages x where x.lead_id = l.id and x.channel = p_channel and x.template = p_template and x.status <> 'skipped'
             and x.site_visit_id is not distinct from visit) then return; end if;
  why := case
    when p_channel = 'email' and l.email is null then 'The lead has no e-mail address'
    when b.sending_mode = 'simulated' then null
    when p_channel = 'whatsapp' and not live and not (l.phone_e164 = any (b.test_numbers)) then 'Test mode: not a test number'
    when p_channel = 'email' and not live and not (lower(l.email) = any (b.test_emails)) then 'Test mode: not a test e-mail address' end;
  if why is not null then
    insert into public.messages (business_id, lead_id, channel, template, status, error, site_visit_id) values (l.business_id, l.id, p_channel, p_template, 'skipped', why, visit);
    return;
  end if;
  if b.sending_mode = 'simulated' then
    insert into public.messages (business_id, lead_id, channel, template, status, site_visit_id) values (l.business_id, l.id, p_channel, p_template, 'simulated', visit);
    insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body)
    values (l.business_id, l.id, p_channel, 'Automation', case p_channel when 'whatsapp' then 'WhatsApp' else 'E-mail' end || ' (simulated): ' || (m ->> 'label'),
            m ->> 'text');
    return;
  end if;
  insert into public.messages (business_id, lead_id, channel, template, status, site_visit_id) values (l.business_id, l.id, p_channel, p_template, 'sending', visit) returning messages.id into mid;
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
        'html', '<p>' || esc || '</p>', 'text', m ->> 'text', 'reply_to', k.email_reply_to,
        'attachments', case when p_template in ('site_visit', 'visit_cancelled') then
          (select private.visit_invite(v, false, p_template = 'visit_cancelled', l.email) from public.site_visits v where v.id = visit) end)),
      timeout_milliseconds := 15000);
  end if;
  update public.messages set request_id = req where messages.id = mid;
  insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body, meta)
  values (l.business_id, l.id, p_channel, 'Automation', case p_channel when 'whatsapp' then 'WhatsApp sent: ' else 'E-mail sent: ' end || (m ->> 'label'),
          m ->> 'text', jsonb_build_object('messageId', mid));
end $$;

-- Copied from 20261221000200_chatbot_and_landing_booking.sql; only the calendar link is new.
create or replace function public.whatsapp_book(p_hook uuid, p_secret text, p_payload jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare k public.messaging_connections := private.whatsapp_hook(p_hook, p_secret); p public.projects; at timestamptz; lead uuid; r record; a jsonb;
begin
  if k.business_id is null then return jsonb_build_object('result', 'refused'); end if;
  p := private.chat_project(k.business_id, p_payload ->> 'project');
  if p.id is null then
    perform private.chat_log(k.business_id, p_payload, 'invalid', 'unknown_project');
    return private.unknown_project(k.business_id);
  end if;
  begin at := (p_payload ->> 'slot')::timestamptz; exception when others then at := null; end;
  lead := case when at is not null then private.chat_lead(k.business_id, p, p_payload ->> 'phone', p_payload ->> 'name', true) end;
  if lead is null then
    perform private.chat_log(k.business_id, p_payload, 'invalid', case when at is null then 'slot' else 'phone' end);
    return jsonb_build_object('result', 'invalid', 'text', 'Sorry, something went wrong. Please try again.');
  end if;
  select * into r from private.book_visit(lead, p.id, at, (select owner_id from public.leads where id = lead), 'WhatsApp', 'WhatsApp chatbot',
    'Site visit booked on WhatsApp for ' || private.visit_label(at), true);
  a := private.booking_answer(r.result, p, at, lead);
  if r.result = 'booked' then
    a := jsonb_set(a, '{text}', to_jsonb((a ->> 'text') || E'\nAdd it to your calendar: ' || private.calendar_link(p, at)));
  end if;
  perform private.chat_log(k.business_id, p_payload, case when r.result = 'booked' then 'booked' else 'not_booked' end,
    nullif(a ->> 'result', 'booked'));
  return a;
end $$;

revoke execute on function private.url_text(text), private.calendar_link(public.projects, timestamptz) from public, anon, authenticated;
