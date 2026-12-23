-- Messages that are not lost, and a WhatsApp chat that understands its customer (after the full test of 23 Dec 2026).
-- Sending:
-- * whatever goes wrong with a message, the lead or the visit it belongs to is saved, and the message is marked failed;
-- * an error inside a 200 is a failure. A busy platform (429, 5xx) is asked again after 1, 5 and 30 minutes, and so is an e-mail
--   without an answer (Resend knows a repeat by its Idempotency-Key). A WhatsApp message without an answer is not: it may have gone out;
-- * the salesperson reads one plain sentence. The platform's own words stay in messages.error, also for a failed delivery;
-- * nobody is messaged who must not be, and a template that is not set up on the platform is not sent.
-- Rollback: run the definitions named under "Copied from" again, then
-- drop function private.post_message(public.messaging_connections, text, uuid, jsonb), private.message_failed(public.messages, text, text),
-- private.message_block(public.leads, text, text, uuid), private.whatsapp_status(uuid, jsonb); drop table private.message_tries;

-- ── The way out, and the tries ───────────────────────────────────────────

-- A message until it is accepted or given up: only its body, never the key or the address. next_at null: waiting for the answer.
create table private.message_tries (
  message_id uuid primary key references public.messages (id) on delete cascade,
  body jsonb not null,
  tries int not null default 1,
  tried_at timestamptz not null default now(),
  next_at timestamptz
);

-- The one way out for every WhatsApp message and e-mail, for the first try and the later ones. The address and the headers come from
-- the connection as it is now. No p_message: an answer in the chat to a number without a lead, which is not tried again.
create function private.post_message(k public.messaging_connections, p_channel text, p_message uuid, p_body jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare secret text; address text; req bigint;
begin
  select decrypted_secret into secret from vault.decrypted_secrets
    where decrypted_secrets.id = case p_channel when 'email' then k.email_secret_id else k.wa_secret_id end;
  address := case when p_channel = 'email' then 'https://api.resend.com/emails'
    when k.wa_mode = 'webhook' then secret  -- the company's automation: the address itself is the secret
    else k.wa_api_url || '/' || k.wa_phone_number_id || '/messages' end;
  if secret is null or address is null then raise exception 'The connection has no key or no address'; end if;
  begin
    req := net.http_post(url := address, body := p_body, timeout_milliseconds := 15000, headers := jsonb_strip_nulls(jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', case when p_channel = 'email' or k.wa_mode <> 'webhook' then 'Bearer ' || secret end,
      'Idempotency-Key', case p_channel when 'email' then p_message end)));
  exception when others then
    raise exception '%', replace(sqlerrm, address, '(the address)');  -- everyone in the business can read this reason
  end;
  if p_message is null then return; end if;
  update public.messages set request_id = req where id = p_message;
  insert into private.message_tries as t (message_id, body) values (p_message, p_body)
  on conflict (message_id) do update set tries = t.tries + 1, tried_at = now(), next_at = null;
end $$;

-- A message that did not go: the reason stays on the message, and the salesperson gets one plain line. Without an id it failed
-- before it was written down. Never raises: a lead or a visit is not lost because of a message.
create function private.message_failed(m public.messages, p_error text,
  p_why text default 'Something went wrong on our side. Ask your admin to check the connection.') returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  delete from private.message_tries where message_id = m.id;
  update public.messages set status = 'failed', error = left(p_error, 300), request_id = null where id = m.id;
  if not found then
    insert into public.messages (business_id, lead_id, channel, template, status, error, site_visit_id)
    select l.business_id, l.id, m.channel, m.template, 'failed', left(p_error, 300), m.site_visit_id from public.leads l where l.id = m.lead_id
    on conflict do nothing;
    if not found then return; end if;
  end if;
  insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body)
  select l.business_id, l.id, case when m.template like 'host\_%' then 'site_visit' else m.channel end, 'Automation',
    case when m.template like 'host\_%' then 'The salesperson''s calendar invite' when m.channel = 'whatsapp' then 'WhatsApp' else 'E-mail' end
      || ' could not be sent', p_why
  from public.leads l where l.id = m.lead_id;
exception when others then
  raise warning 'A failed message was not written down: %', sqlerrm;
end $$;

-- Why this message may not go to this customer; null when it may. The general rules, with two exceptions: a booked visit still gets
-- its e-mails after a STOP; and "your visit is cancelled" also goes to a lead marked Not a fit, or they travel for nothing, unless
-- the number is wrong. An answer in the chat and the salesperson's own invite only stop with the business.
create function private.message_block(l public.leads, p_channel text, p_template text, p_visit uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_template = 'chat' or p_template like 'host\_%' then l.qualification := 'in_progress'; l.communication := 'none'; end if;
  if p_template = 'visit_cancelled' and l.requirements ->> 'closeReason' is distinct from 'Wrong number' then l.qualification := 'in_progress'; end if;
  if p_channel = 'email' and p_visit is not null then l.communication := 'none'; end if;
  return private.contact_block(l);
end $$;

-- ── Sending ──────────────────────────────────────────────────────────────

-- Copied from 20261222000100_visit_reminders.sql; new: a lead without a name is greeted as "there".
create or replace function private.message_content(p_template text, l public.leads, p_extra jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  name text := private.first_name(l.customer_name);
  -- A message about a visit names the visit's project, which may not be the lead's own.
  project text := coalesce((select p.name from public.projects p where p.id = coalesce(
    (select v.project_id from public.site_visits v where v.id = nullif(p_extra ->> 'visitId', '')::uuid), l.project_id)), 'our project');
  company text := coalesce((select b.name from public.businesses b where b.id = l.business_id), 'our team');
  vdate text := coalesce(p_extra ->> 'date', ''); vtime text := coalesce(p_extra ->> 'time', '');
  fs text := split_part(p_template, ':', 2); fd text := split_part(p_template, ':', 3); t text;
begin
  if p_template like 'flow:%' then
    t := case fs || ':' || fd
      when 'awareness:1' then 'Hi {1}, thank you for your interest in {2}. Reply YES and we will send you the brochure and prices.'
      when 'awareness:3' then 'Hi {1}, {2} is close to schools, hospitals and the main road. Reply MAP and we will send you the location.'
      when 'awareness:7' then 'Hi {1}, take a 3D walk through the homes at {2} from your phone. Reply WALK and we will send you the link.'
      when 'awareness:15' then 'Hi {1}, prices and easy payment plans for {2} are ready. Reply PRICE and we will send them to you.'
      when 'awareness:21' then 'Hi {1}, are you still looking for a home? Reply YES if {2} is still of interest and we will call you.'
      when 'conversation:1' then 'Hi {1}, thank you for talking to us about {2}. Tell us what matters most: size, budget, floor or view.'
      when 'conversation:3' then 'Hi {1}, we have picked homes at {2} that match what you told us. Reply PLAN for the floor plans.'
      when 'conversation:7' then 'Hi {1}, come and see {2} in person. Reply with a day that suits you and we will book your site visit.'
      when 'conversation:15' then 'Hi {1}, we can help you with a home loan for {2}. Reply LOAN and our team will call you.'
      when 'conversation:21' then 'Hi {1}, is anything holding you back on {2}? Your relationship manager will call you soon.'
      when 'conversion:1' then 'Hi {1}, welcome to the {2} family. Please keep your ID, address proof, PAN and two photos ready.'
      when 'conversion:3' then 'Hi {1}, it is time to sign your agreement for {2}. Reply with a day that suits you.'
      when 'conversion:7' then 'Hi {1}, your payment schedule for {2} is ready. Reply PAY and we will send it to you.'
      when 'conversion:15' then 'Hi {1}, here is the latest construction update for {2}. Reply PHOTO for new site photos.'
      when 'conversion:21' then 'Hi {1}, we hope you love your new home at {2}. Know someone looking for a home? Reply with their name.'
    end;
    if t is null then return null; end if;
    return jsonb_build_object('label', 'Follow-up · ' || initcap(fs) || ' Day ' || fd, 'wa', 'fms_flow_' || fs || '_d' || fd,
      'params', jsonb_build_array(name, project), 'subject', project || ': a note from ' || company,
      'text', replace(replace(t, '{1}', name), '{2}', project));
  end if;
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
    when 'visit_tomorrow' then jsonb_build_object('label', 'Site visit reminder, the day before', 'wa', 'fms_visit_tomorrow', 'params', jsonb_build_array(name, project, vdate, vtime),
      'subject', 'Reminder: your site visit to ' || project || ' on ' || vdate,
      'text', 'Hi ' || name || ', a reminder that your site visit to ' || project || ' is on ' || vdate || ' at ' || vtime || '. Reply if you need to change it.')
    when 'visit_soon' then jsonb_build_object('label', 'Site visit reminder, 2 hours before', 'wa', 'fms_visit_soon', 'params', jsonb_build_array(name, project, vtime),
      'subject', 'Today at ' || vtime || ': your site visit to ' || project,
      'text', 'Hi ' || name || ', we look forward to seeing you at ' || project || ' today at ' || vtime || '. Reply if you are running late.')
    when 'visit_cancelled' then jsonb_build_object('label', 'Site visit cancelled', 'wa', 'fms_visit_cancelled', 'params', jsonb_build_array(name, project, vdate, vtime),
      'subject', 'Cancelled: your site visit to ' || project || ' on ' || vdate,
      'text', 'Hi ' || name || ', your site visit to ' || project || ' on ' || vdate || ' at ' || vtime || ' is cancelled. Reply if you would like another time.')
    when 'booking' then jsonb_build_object('label', 'Booking confirmed', 'wa', 'fms_booking_confirmed', 'params', jsonb_build_array(name, project),
      'subject', 'Your booking at ' || project,
      'text', 'Hi ' || name || ', thank you for booking your home at ' || project || '. Your relationship manager will share the next steps.')
  end;
end $$;

-- Copied from 20261223000100_whatsapp_template_names.sql; new: never raises (what fails is written down), the contact rules, no template
-- the platform does not have, and the shared way out.
create or replace function private.send_message(p_lead uuid, p_channel text, p_template text, p_extra jsonb default '{}') returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  live boolean; msg public.messages;
  l public.leads; b public.businesses; k public.messaging_connections; m jsonb; mid uuid; why text;
  esc text; visit uuid; panel jsonb; body jsonb;
begin
  visit := nullif(p_extra ->> 'visitId', '')::uuid;  -- not above: an error up there is not caught below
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
  why := coalesce(private.message_block(l, p_channel, p_template, visit), case
    when p_channel = 'email' and l.email is null then 'The lead has no e-mail address'
    when b.sending_mode = 'simulated' then null
    when p_channel = 'whatsapp' and not live and not (l.phone_e164 = any (b.test_numbers)) then 'Test mode: not a test number'
    when p_channel = 'email' and not live and not (lower(l.email) = any (b.test_emails)) then 'Test mode: not a test e-mail address'
    when p_channel = 'whatsapp' and k.wa_mode = 'api' and k.wa_templates <> '{}' and not k.wa_templates ? (m ->> 'wa') then
      'This WhatsApp template is not set up yet' end);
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
    -- The company's automation webhook sends the approved template.
    body := jsonb_build_object('event', 'send_template', 'message_id', mid, 'lead_id', l.id, 'to', ltrim(l.phone_e164, '+'),
      'template', m ->> 'wa', 'language', k.wa_language,
      'variables', (select jsonb_agg(replace(p, E'\n', ' ')) from jsonb_array_elements_text(m -> 'params') p),
      'text', m ->> 'text', 'customer_name', l.customer_name);
  elsif p_channel = 'whatsapp' then
    panel := coalesce(k.wa_templates -> (m ->> 'wa'), '{}');
    body := jsonb_build_object('messaging_product', 'whatsapp', 'to', ltrim(l.phone_e164, '+'), 'type', 'template',
      'template', jsonb_build_object('name', coalesce(panel ->> 'name', m ->> 'wa'),
        'language', jsonb_build_object('code', coalesce(panel ->> 'language', k.wa_language)),
        'components', jsonb_build_array(jsonb_build_object('type', 'body', 'parameters',
          (select jsonb_agg(jsonb_build_object('type', 'text', 'text', replace(p, E'\n', ' '))) from jsonb_array_elements_text(m -> 'params') p)))));
  else
    esc := replace(replace(replace(m ->> 'text', '&', '&amp;'), '<', '&lt;'), '>', '&gt;');
    body := jsonb_strip_nulls(jsonb_build_object('from', k.email_from, 'to', jsonb_build_array(l.email), 'subject', m ->> 'subject',
      'html', '<p>' || esc || '</p>', 'text', m ->> 'text', 'reply_to', k.email_reply_to,
      'attachments', case when p_template in ('site_visit', 'visit_cancelled') then
        (select private.visit_invite(v, false, p_template = 'visit_cancelled', l.email) from public.site_visits v where v.id = visit) end));
  end if;
  perform private.post_message(k, p_channel, mid, body);
  insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body, meta)
  values (l.business_id, l.id, p_channel, 'Automation', case p_channel when 'whatsapp' then 'WhatsApp sent: ' else 'E-mail sent: ' end || (m ->> 'label'),
          m ->> 'text', jsonb_build_object('messageId', mid));
exception when others then
  msg.lead_id := p_lead; msg.channel := p_channel; msg.template := p_template; msg.site_visit_id := visit;
  perform private.message_failed(msg, sqlerrm);
end $$;

-- Copied from 20261222000100_visit_reminders.sql; new: send_message itself writes down what fails.
create or replace function private.visit_message(v public.site_visits, p_channel text, p_template text) returns void
language sql volatile security definer set search_path = '' as $$
  select private.send_message(v.lead_id, p_channel, p_template, jsonb_build_object('date', to_char(v.at at time zone 'Asia/Kolkata', 'DD Mon YYYY'),
    'time', to_char(v.at at time zone 'Asia/Kolkata', 'HH12:MI AM'), 'visitId', v.id)) $$;

-- Copied from 20261222000100_visit_reminders.sql; new: nothing for a suspended business, the shared way out, plain words when it fails.
create or replace function private.mail_host(v public.site_visits, p_cancel boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  k public.messaging_connections; l public.leads; host text; mail text; mode text; mid uuid; subj text; body text; why text; msg public.messages;
  -- One row per change of host, so not 'once per visit' like the customer's messages.
  t text := case when p_cancel then 'host_cancelled:' else 'host_visit:' end || extract(epoch from clock_timestamp());
begin
  select * into l from public.leads where id = v.lead_id;
  select p.full_name, u.email into host, mail from public.profiles p join auth.users u on u.id = p.id where p.id = v.owner_id and p.status = 'active';
  if mail is null then
    if not p_cancel then
      insert into public.lead_tasks (business_id, lead_id, title, due, owner_id)
      values (v.business_id, v.lead_id, 'Site visit booked with no salesperson. Assign one', (now() at time zone 'Asia/Kolkata')::date, null);
    end if;
    return;
  end if;
  select * into k from public.messaging_connections where business_id = v.business_id;
  if k.email_secret_id is null then return; end if;
  select b.sending_mode into mode from public.businesses b where b.id = v.business_id;
  why := private.message_block(l, 'email', t, v.id);
  insert into public.messages (business_id, lead_id, channel, template, status, error, site_visit_id)
  values (v.business_id, v.lead_id, 'email', t, case when why is not null then 'skipped' when mode = 'simulated' then 'simulated' else 'sending' end, why, v.id) returning id into mid;
  if why is not null then return; end if;
  subj := case when p_cancel then 'Cancelled: ' else '' end || 'Site visit, ' || to_char(v.at at time zone 'Asia/Kolkata', 'Dy DD Mon, HH12:MI AM') || ': ' || l.customer_name;
  body := l.customer_name || case when p_cancel then '''s site visit to ' else ' is coming to see ' end
    || (select p.name from public.projects p where p.id = v.project_id) || case when p_cancel then ' is cancelled: ' else ': ' end
    || to_char(v.at at time zone 'Asia/Kolkata', 'Dy DD Mon YYYY, HH12:MI AM') || '. The details are in the CRM, under Site visits.';
  if mode <> 'simulated' then
    perform private.post_message(k, 'email', mid, jsonb_build_object('from', k.email_from, 'to', jsonb_build_array(mail),
      'subject', regexp_replace(subj, '[[:cntrl:]]+', ' ', 'g'), 'text', body, 'attachments', private.visit_invite(v, true, p_cancel, mail)));
  end if;
  insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, meta)
  values (v.business_id, v.lead_id, 'site_visit', 'Automation', case when p_cancel then 'Calendar cancellation' else 'Calendar invite' end || ' e-mailed to ' || host
    || case mode when 'simulated' then ' (simulated)' else '' end, jsonb_build_object('messageId', mid));
exception when others then
  msg.lead_id := v.lead_id; msg.channel := 'email'; msg.template := t; msg.site_visit_id := v.id;
  perform private.message_failed(msg, sqlerrm);
end $$;

-- Copied from 20261223000400_whatsapp_visit_chat.sql; new: the shared way out.
create or replace function private.whatsapp_text(k public.messaging_connections, p_phone text, p_lead uuid, p_text text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare mid uuid;
begin
  if p_lead is not null then
    insert into public.messages (business_id, lead_id, channel, template, status) values (k.business_id, p_lead, 'whatsapp', 'chat', 'sending') returning id into mid;
    insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body, at)
    values (k.business_id, p_lead, 'whatsapp', 'Automation', 'WhatsApp sent: Visit chat', p_text, clock_timestamp());  -- after the customer's line
  end if;
  perform private.post_message(k, 'whatsapp', mid, jsonb_build_object('messaging_product', 'whatsapp', 'recipient_type', 'individual',
    'to', ltrim(p_phone, '+'), 'type', 'text', 'text', jsonb_build_object('body', p_text, 'preview_url', false)));
end $$;

-- ── What became of it ────────────────────────────────────────────────────

-- One delivery report of the platform. False when no message of ours has that id (yet).
create function private.whatsapp_status(p_business uuid, s jsonb) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare m public.messages; new text := coalesce(s ->> 'status', ''); e jsonb := s #> '{errors,0}';
begin
  select * into m from public.messages where business_id = p_business and provider_ref = s ->> 'id' for update;
  if m.id is null then return false; end if;
  if new not in ('delivered', 'read', 'failed') or (new = 'delivered' and m.status = 'read') or (new = 'failed' and m.status in ('failed', 'delivered', 'read')) then
    return true;
  end if;
  update public.messages set status = new, error = case new when 'failed' then left(concat(coalesce(e ->> 'title', 'Not delivered'),
    ': ' || nullif(coalesce(e #>> '{error_data,details}', e ->> 'message'), e ->> 'title'), ' (' || (e ->> 'code') || ')'), 300) end where id = m.id;
  if new = 'failed' then
    insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body)
    select l.business_id, l.id, 'whatsapp', 'Automation',
      'WhatsApp could not be delivered: ' || coalesce(private.message_content(m.template, l, '{}') ->> 'label', 'Visit chat'), 'The customer did not get it. Call them instead.'
    from public.leads l where l.id = m.lead_id;
  end if;
  return true;
end $$;

-- Copied from 20261217000100_whatsapp_webhook.sql; new: an error inside a 200, more tries after an outage, plain words for the
-- salesperson, and one message that breaks does not stop the others.
create or replace function private.messages_tick() returns void language plpgsql volatile security definer set search_path = '' as $$
declare m public.messages; t private.message_tries; k public.messaging_connections; resp record; body jsonb; ok boolean; busy boolean; why text; ref text;
begin
  for m in select * from public.messages where status = 'sending' for update skip locked loop
    begin
      select * into t from private.message_tries where message_id = m.id;
      select * into k from public.messaging_connections where business_id = m.business_id;
      if t.next_at > now() then continue; end if;

      if t.next_at is not null then  -- the next try, if it is still right to send it
        select coalesce(private.message_block(l, m.channel, m.template, m.site_visit_id), case
            when (select b.sending_mode from public.businesses b where b.id = m.business_id) = 'simulated' then 'Sending was switched off'
            when m.template ~ '^(site_visit|visit_|host_)' and not exists (select 1 from public.site_visits v where v.id = m.site_visit_id
              and case when m.template ~ 'cancelled' then v.status = 'cancelled' else v.status in ('scheduled', 'confirmed') and v.at > now() end) then
              'The visit has changed since'
            when m.template = 'chat' and exists (select 1 from public.messages x where x.lead_id = m.lead_id and x.template = 'chat' and x.created_at > m.created_at) then
              'A newer answer went out' end)
          into why from public.leads l where l.id = m.lead_id;
        if why is null then
          perform private.post_message(k, m.channel, m.id, t.body);
        else
          update public.messages set status = 'skipped', error = why, request_id = null where id = m.id;
          delete from private.message_tries where message_id = m.id;
        end if;
        continue;
      end if;

      select r.status_code, r.content, r.error_msg into resp from net._http_response r where r.id = m.request_id;
      if not found and coalesce(t.tried_at, m.created_at) > now() - interval '5 minutes' then continue; end if;
      begin body := resp.content::jsonb; exception when others then body := null; end;
      ok := resp.status_code between 200 and 299;
      -- The platform and Resend also say "error" inside a 200, or answer with a maintenance page. The company's own automation may answer anything.
      if ok and not (m.channel = 'whatsapp' and k.wa_mode = 'webhook') then
        ok := coalesce(jsonb_typeof(body) = 'object' and coalesce(body ->> 'success', '') <> 'false'
          and coalesce(body ->> 'error', '') in ('', 'false', '{}', '[]') and coalesce(body ->> 'errors', '') in ('', '{}', '[]'), false);
      end if;
      if ok then
        ref := left(coalesce(body #>> '{messages,0,id}', body ->> 'id', body ->> 'queue_id', body ->> 'queueId', body #>> '{data,id}', body ->> 'message_id', m.id::text), 200);
        update public.messages set status = 'sent', request_id = null, provider_ref = ref where id = m.id;
        delete from private.message_tries where message_id = m.id;
        -- A delivery report can be here before the platform's answer was written down.
        perform private.whatsapp_status(m.business_id, s) from public.whatsapp_events e, jsonb_path_query(e.payload, '$.entry[*].changes[*].value.statuses[*]') s
          where e.business_id = m.business_id and e.received_at >= m.created_at and s ->> 'id' = ref;
        continue;
      end if;

      busy := resp.status_code = 429 or resp.status_code >= 500;
      if t.tries < 4 and (busy or (resp.status_code is null and m.channel = 'email')) then
        update private.message_tries set next_at = now() + (array[1, 5, 30])[t.tries] * interval '1 minute' where message_id = m.id;
        continue;
      end if;
      perform private.message_failed(m, 'Answered ' || coalesce(resp.status_code::text, left(resp.error_msg, 100), 'nothing') || coalesce(': ' || left(resp.content, 200), ''),
        case m.channel when 'whatsapp' then 'The WhatsApp platform' else 'The e-mail service' end
          || case when busy then ' was busy' when resp.status_code is null then ' did not answer' else ' did not accept it' end
          || case when t.tries > 1 and (busy or resp.status_code is null) then ', tried ' || t.tries || ' times' else '' end);
    exception when others then
      perform private.message_failed(m, sqlerrm);
    end;
  end loop;
end $$;

-- ── Receiving ────────────────────────────────────────────────────────────

-- Copied from 20261223000400_whatsapp_visit_chat.sql; new: a delivery report in the first minute finds its message, and a failed one
-- keeps the platform's reason.
create or replace function public.receive_whatsapp_event(p_hook uuid, p_secret text, p_payload jsonb) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare k public.messaging_connections; ev uuid; v jsonb; s jsonb; msg jsonb; phone text; l public.leads; body text; n int := 0; chatted boolean; ticked boolean := false;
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
        -- Our record gets the platform's id with the minute's check. Not there yet: read the answers now, once per event.
        if not private.whatsapp_status(k.business_id, s) and not ticked then
          perform private.messages_tick(); ticked := true;
          perform private.whatsapp_status(k.business_id, s);
        end if;
        n := n + 1;
      end loop;
      for msg in select * from jsonb_array_elements(coalesce(v -> 'messages', '[]')) loop
        phone := '+' || regexp_replace(coalesce(msg ->> 'from', ''), '\D', '', 'g');
        select * into l from public.leads where business_id = k.business_id and phone_e164 = phone order by created_at desc limit 1;
        body := left(coalesce(msg #>> '{text,body}', msg #>> '{button,text}', msg #>> '{interactive,button_reply,title}', msg #>> '{interactive,list_reply,title}', '(' || coalesce(msg ->> 'type', 'message') || ')'), 1000);
        if l.id is not null then
          insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body)
          values (l.business_id, l.id, 'whatsapp', l.customer_name, 'Replied on WhatsApp', body);
          perform set_config('fms.flow', '1', true);  -- a reply is not an edit: no "Updated lead" line
          update public.leads set flow_last_reply_at = now(), last_activity_at = now() where id = l.id;
          perform set_config('fms.flow', '', true);
        end if;
        chatted := false;
        -- Never our own number (an echo of what we sent). A chat that fails must not lose the customer's reply.
        if regexp_replace(coalesce(v #>> '{metadata,display_phone_number}', ''), '\D', '', 'g') <> ltrim(phone, '+') and phone ~ '^\+[1-9]\d{7,14}$' then
          begin
            chatted := private.whatsapp_chat(k, p_hook, p_secret, phone, v #>> '{contacts,0,profile,name}', body, msg ->> 'id');
          exception when others then
            raise warning 'WhatsApp chat skipped: %', sqlerrm;
          end;
        end if;
        if chatted then n := n + 1; continue; end if;
        if l.id is null then continue; end if;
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

revoke all on function private.post_message(public.messaging_connections, text, uuid, jsonb), private.message_failed(public.messages, text, text),
  private.message_block(public.leads, text, text, uuid), private.whatsapp_status(uuid, jsonb) from public, anon, authenticated;
