-- Real contacts for leads typed in by hand (pitch demo): the client watching the demo types their own name, phone and
-- e-mail into the FMS and gets the real AI call, WhatsApp and e-mails. Leads that arrive by themselves (website and ad
-- capture, imports: both run with fms.capture set) and leads written by background jobs (no signed-in person) never
-- qualify, so they still reach only the test numbers and addresses. Simulated mode still sends nothing.
-- Off by default; the business admin turns it on and off.
-- Rollback: recreate private.send_message from 20261217000100_whatsapp_webhook.sql and private.place_ai_call from
-- 20261216000100_messaging.sql; drop trigger leads_entered_by_hand, functions private.lead_entered_by_hand() and
-- public.set_live_for_typed_leads(boolean); drop columns leads.entered_by_hand and businesses.live_for_typed_leads.

alter table public.businesses add column live_for_typed_leads boolean not null default false;
alter table public.leads add column entered_by_hand boolean not null default false;

-- Decided once, when the lead is created: a signed-in person typed it in, outside capture and import.
create function private.lead_entered_by_hand() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.entered_by_hand := auth.uid() is not null and coalesce(current_setting('fms.capture', true), '') <> '1';
  return new;
end $$;
create trigger leads_entered_by_hand before insert on public.leads for each row execute function private.lead_entered_by_hand();

create function public.set_live_for_typed_leads(p_on boolean) returns void language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := private.require_calling_admin();
begin
  update public.businesses set live_for_typed_leads = coalesce(p_on, false) where id = b;
  insert into public.audit_events (business_id, actor_id, action, target, severity)
  values (b, auth.uid(), 'Real contacts for leads typed in by hand', case when coalesce(p_on, false) then 'on' else 'off' end, 'warning');
end $$;

create or replace function private.send_message(p_lead uuid, p_channel text, p_template text, p_extra jsonb default '{}') returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  live boolean;
  l public.leads; b public.businesses; k public.messaging_connections; m jsonb; mid uuid; secret text; why text; req bigint;
  esc text;
begin
  select * into l from public.leads where id = p_lead;
  select * into b from public.businesses where id = l.business_id;
  select * into k from public.messaging_connections where business_id = l.business_id;
  live := b.live_for_typed_leads and l.entered_by_hand;
  m := private.message_content(p_template, l, p_extra);
  if m is null or (p_channel = 'email' and m ->> 'subject' is null) then return; end if;
  if (p_channel = 'whatsapp' and k.wa_secret_id is null) or (p_channel = 'email' and k.email_secret_id is null) then return; end if;
  if exists (select 1 from public.messages x where x.lead_id = l.id and x.channel = p_channel and x.template = p_template and x.status <> 'skipped') then return; end if;
  why := case
    when p_channel = 'email' and l.email is null then 'The lead has no e-mail address'
    when b.sending_mode = 'simulated' then null
    when p_channel = 'whatsapp' and not live and not (l.phone_e164 = any (b.test_numbers)) then 'Test mode: not a test number'
    when p_channel = 'email' and not live and not (lower(l.email) = any (b.test_emails)) then 'Test mode: not a test e-mail address' end;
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

create or replace function private.place_ai_call(l public.leads, p_by uuid, p_auto boolean) returns uuid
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
  if not (l.phone_e164 = any (b.test_numbers)) and not (b.live_for_typed_leads and l.entered_by_hand) then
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

revoke execute on function private.lead_entered_by_hand() from public, anon, authenticated;
revoke execute on function public.set_live_for_typed_leads(boolean) from public;
grant execute on function public.set_live_for_typed_leads(boolean) to authenticated;
