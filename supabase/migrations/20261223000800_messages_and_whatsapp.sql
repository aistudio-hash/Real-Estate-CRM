-- Messages that are not lost, and a WhatsApp chat that understands its customer (after the full test of 23 Dec 2026).
-- Sending:
-- * whatever goes wrong with a message, the lead or the visit it belongs to is saved, and the message is marked failed;
-- * an error inside a 200 is a failure. A busy platform (429, 5xx) is asked again after 1, 5 and 30 minutes, and so is an e-mail
--   without an answer (Resend knows a repeat by its Idempotency-Key). A WhatsApp message without an answer is not: it may have gone out;
-- * the salesperson reads one plain sentence. The platform's own words stay in messages.error, also for a failed delivery;
-- * nobody is messaged who must not be, and a template that is not set up on the platform is not sent.
-- Receiving:
-- * a message delivered twice counts once; one open task per lead with the newest message, none for a thank-you or a reaction;
-- * the salesperson reads what came: a photo's caption, a file name, a place, "Voice message. Listen to it on WhatsApp";
-- * STOP stops our automatic messages on every lead of that number, START takes it back;
-- * a new number that writes becomes a lead (the owner said yes on 23 Dec 2026), quietly: no welcome message, no AI call;
-- * the visit chat understands more words, English and Hindi ("flat dikhao", "the second one", "tomorrow 4 pm", "cancel"), and leaves
--   questions about something else, like a price or a loan, to the salesperson.
-- Rollback: drop function private.whatsapp_chat(public.messaging_connections, uuid, text, text, text, text, text, boolean); run the
-- definitions named under "Copied from" again; then drop function private.whatsapp_message(public.messaging_connections, uuid, text, jsonb, jsonb),
-- private.post_message(public.messaging_connections, text, uuid, jsonb), private.message_failed(public.messages, text, text),
-- private.message_block(public.leads, text, text, uuid), private.test_mode_block(public.leads, text, text, uuid), private.whatsapp_status(uuid, jsonb), private.plain_text(text),
-- private.stop_or_start(text), private.whatsapp_shown(jsonb), private.named_project(uuid, text, uuid[]), private.visit_words(text, date, boolean);
-- drop table private.message_tries, private.whatsapp_seen;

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
-- the connection as it is now.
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

-- Why this customer gets nothing while only test numbers and leads typed in by hand do; null when they may. A visit booked in the
-- chat, and an answer in it, need no lead typed in by hand. The salesperson's own invite always goes.
create function private.test_mode_block(l public.leads, p_channel text, p_template text, p_visit uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when b.sending_mode = 'simulated' or p_template like 'host\_%' then null
    when b.live_for_typed_leads and (l.entered_by_hand or p_template = 'chat'
      or exists (select 1 from public.site_visits v where v.id = p_visit and v.booked_via = 'WhatsApp')) then null
    when p_channel = 'whatsapp' and not (l.phone_e164 = any (b.test_numbers)) then 'Test mode: not a test number'
    when p_channel = 'email' and not (lower(l.email) = any (b.test_emails)) then 'Test mode: not a test e-mail address' end
  from public.businesses b where b.id = l.business_id $$;

-- ── Sending ──────────────────────────────────────────────────────────────

-- Copied from 20261222000100_visit_reminders.sql; new: a lead without a name is greeted as "there".
create or replace function private.message_content(p_template text, l public.leads, p_extra jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  name text := private.first_name(l.customer_name);
  -- A message about a visit names the visit's project, which may not be the lead's own.
  project text := coalesce((select p.name from public.projects p where p.id = coalesce(
    (select v.project_id from public.site_visits v where v.id = nullif(p_extra ->> 'visitId', '')::uuid),
    nullif(l.project_id::text, l.requirements ->> 'projectGuess')::uuid)), 'our project');  -- a guessed project is not named to the customer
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
  msg public.messages;
  l public.leads; b public.businesses; k public.messaging_connections; m jsonb; mid uuid; why text;
  esc text; visit uuid; panel jsonb; body jsonb;
begin
  visit := nullif(p_extra ->> 'visitId', '')::uuid;  -- not above: an error up there is not caught below
  select * into l from public.leads where id = p_lead;
  select * into b from public.businesses where id = l.business_id;
  select * into k from public.messaging_connections where business_id = l.business_id;
  m := private.message_content(p_template, l, p_extra);
  if m is null or (p_channel = 'email' and m ->> 'subject' is null) then return; end if;
  if (p_channel = 'whatsapp' and k.wa_secret_id is null) or (p_channel = 'email' and k.email_secret_id is null) then return; end if;
  if exists (select 1 from public.messages x where x.lead_id = l.id and x.channel = p_channel and x.template = p_template and x.status <> 'skipped'
             and x.site_visit_id is not distinct from visit) then return; end if;
  why := coalesce(private.message_block(l, p_channel, p_template, visit), case
    when p_channel = 'email' and l.email is null then 'The lead has no e-mail address' end,
    private.test_mode_block(l, p_channel, p_template, visit), case
    when b.sending_mode <> 'simulated' and p_channel = 'whatsapp' and k.wa_mode = 'api' and k.wa_templates <> '{}' and not k.wa_templates ? (m ->> 'wa') then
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

-- Copied from 20261223000400_whatsapp_visit_chat.sql; new: the shared way out, and there is always a lead (whatsapp_message makes one).
create or replace function private.whatsapp_text(k public.messaging_connections, p_phone text, p_lead uuid, p_text text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare mid uuid;
begin
  insert into public.messages (business_id, lead_id, channel, template, status) values (k.business_id, p_lead, 'whatsapp', 'chat', 'sending') returning id into mid;
  insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body, at)
  values (k.business_id, p_lead, 'whatsapp', 'Automation', 'WhatsApp sent: Visit chat', p_text, clock_timestamp());  -- after the customer's line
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
            when m.template not like 'host\_%' and coalesce(t.body #>> '{to,0}', t.body ->> 'to') is distinct from
              case m.channel when 'email' then l.email else ltrim(l.phone_e164, '+') end then 'The lead has another number or address now'
            when m.template = 'chat' and exists (select 1 from public.messages x where x.lead_id = m.lead_id and x.template = 'chat' and x.created_at > m.created_at) then
              'A newer answer went out' end, private.test_mode_block(l, m.channel, m.template, m.site_visit_id))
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

-- ── Reading a message ────────────────────────────────────────────────────

-- A message as the rules below read it: small letters, plain quotes and digits, one spelling for Hindi words, no emoji variants.
create function private.plain_text(p_text text) returns text language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(regexp_replace(translate(lower(normalize(coalesce(p_text, ''), NFKC)), '’‘`´०१२३४५६७८९', '''''''''0123456789'),
    '[\u093C\u200B-\u200D\u20E3\uFE0F\uFEFF\U0001F3FB-\U0001F3FF]', '', 'g'), '\s+', ' ', 'g')) $$;

-- 'stop' when the whole message asks us to stop, 'start' when it takes that back, else null ("where is the bus stop?").
create function private.stop_or_start(p_text text) returns text language sql immutable set search_path = '' as $$
  select case
    when t ~ ('^((please|pls|plz|kindly|ok|okay),? )?('
      || 'stop( (stop|it|this|now|all|the|your|these|any|more|sending|messaging|texting|calling|messages?|msgs?|texts?|calls?|sms|whatsapp|promotions?|offers?|updates?|me|us|to|on))*'
      || '|unsubscribe( me)?|opt[ -]?out'
      || '|(don''?t|do not|never) (message|msg|text|contact|disturb|whatsapp|sms)( (me|us|again|any ?more|now|here))*'
      || '|(don''?t|do not|never) call( (me|us|again|any ?more))*'
      || '|(don''?t|do not|never) send( (me|us|any|more|the|your|these|such))* (messages?|msgs?|texts?|sms|whatsapp)( (again|any ?more|now|to me|here))*'
      || '|no more (messages?|msgs?|sms|calls?)'
      || '|((messages?|msgs?|sms|whatsapp|calls?|phone|ye|yeh|ab) )*bandh? (kar ?do|karo|kara|karen?|karein|kijiye|kar dijiye)'
      || '|((messages?|msgs?|sms|whatsapp|calls?|phone) mat (karo|karna|kijiye)|((messages?|msgs?|sms|whatsapp) )?mat bhej(o|na|iye))'
      || '|((मैसेज|मेसेज|संदेश|एसएमएस|कॉल|फोन|ये|यह|अब) )*बंद (करो|कर ?दो|करा|करे|करें|कीजिए|कीजिये|कर दीजिए|कर दीजिये)'
      || '|(मैसेज|मेसेज|संदेश|कॉल|फोन) मत (करो|भेजो|भेजिए|कीजिए)|मत भेजो'
      || '),?( (please|pls|plz|sir|ji|bhai|thanks|thank you))*[ .!।🙏]*$') then 'stop'
    when t ~ '^((please|pls|plz) )?start,?( (again|now|please|pls|messages?|msgs?|sending|me))*[ .!🙏]*$' then 'start' end
  from (select private.plain_text(p_text)) x(t) $$;

-- What the salesperson reads for a message without text.
create function private.whatsapp_shown(msg jsonb) returns text language sql immutable set search_path = '' as $$
  select coalesce(case msg ->> 'type'
      when 'image' then concat('Photo', ': ' || nullif(msg #>> '{image,caption}', ''))
      when 'video' then concat('Video', ': ' || nullif(msg #>> '{video,caption}', ''))
      when 'document' then concat('Document', ': ' || coalesce(nullif(msg #>> '{document,caption}', ''), nullif(msg #>> '{document,filename}', '')))
      when 'audio' then 'Voice message. Listen to it on WhatsApp'
      when 'reaction' then coalesce('Reacted ' || nullif(msg #>> '{reaction,emoji}', ''), 'Removed a reaction')
      when 'location' then 'Location: ' || coalesce(nullif(msg #>> '{location,name}', ''), nullif(msg #>> '{location,address}', ''),
        'https://maps.google.com/?q=' || (msg #>> '{location,latitude}') || ',' || (msg #>> '{location,longitude}'))
      when 'contacts' then 'Contact card'
      when 'sticker' then 'Sticker' end, 'A message this screen cannot show. Open it on WhatsApp') $$;

-- The project a text names: in full, or by its first word ("altair") when no other project starts with it or lies in a place of that name.
-- unclear: there is such a word, but it may mean several. p_known: the projects being talked about already (the lead's own, or the ones
-- in our list), for which the first word is always enough.
create function private.named_project(p_business uuid, p_text text, p_known uuid[] default '{}', out project uuid, out unclear boolean)
language sql stable security definer set search_path = '' as $$
  with x as (select p.id, w.name, w.whole, p.id = any (p_known) as known, exists (select 1 from public.projects o where o.business_id = p_business and o.id <> p.id
      and w.first = any (regexp_split_to_array(lower(concat_ws(' ', o.locality, o.city)), '[^[:alnum:]]+'))) as place
    from public.projects p, lateral (select btrim(regexp_replace(lower(p.name), '[^[:alnum:]]+', ' ', 'g')) as name) n,
      lateral (select n.name, split_part(n.name, ' ', 1) as first, position(' ' || n.name || ' ' in t) > 0 as whole, t
        from (select ' ' || regexp_replace(lower(p_text), '[^[:alnum:]]+', ' ', 'g') || ' ') y(t)) w
    where p.business_id = p_business and (w.whole or (position(' ' || w.first || ' ' in w.t) > 0 and w.first not in ('the', 'my', 'new', 'one', 'our')))),
  hit as (select coalesce((select id from x where whole order by length(name) desc limit 1),
    (select case when count(*) = 1 then min(id::text)::uuid end from x where known),
    (select case when count(*) = 1 and not bool_or(place) then min(id::text)::uuid end from x)) as id)
  select hit.id, hit.id is null and exists (select 1 from x) from hit $$;

-- What a message says about a visit. It only reads the words; whatsapp_chat decides.
-- pick: a choice from our list in figures or words ("2", "option two", "the 2nd one please"). day, hour: a day of the coming week and
-- a clock time (99: not on the hour, so never one of ours). alone: it says nothing besides them. asks: it is a question.
-- wants: they want to come and see. other: it is about something else too (a price, the location, a loan, a call).
-- shortcut: English and Hindi words only, add Marathi and Gujarati when customers write them; until then such a message is a task.
create function private.visit_words(t text, today date, p_named boolean, out pick int, out day date, out hour int, out alone boolean, out asks boolean,
  out wants boolean, out other boolean, out negated boolean)
language plpgsql stable set search_path = '' as $$
declare
  m text[]; days text; clock text; rest text;
  polite text := '(?:ok|okay|yes|yeah|yep|ya|sure|hi|hello|please|pls|plz|sir|madam|ji|thanks|thank you)';
  place text := '(?:flats?|apartments?|house|homes?|property|properties|projects?|sites?|place|villas?|bungalows?|units?|building|\d ?bhk)';
begin
  m := regexp_match(btrim(t, ' .,!()#👍🙏👌😊🙂'), '^(?:' || polite || '[ ,.!]+)*(?:(?:i want|i would like|i''d like|i prefer|i(?: wi|'')?ll (?:take|go with)|go with|let''?s (?:do|take|go with)|take|choose|select|pick|confirm|book) )?'
    || '(?:the )?(?:(?:option|number|no|slot|choice)[ .:#]*)?(?:(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)'
    || '|((?:[1-9]|10)(?:st|nd|rd|th)|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)(?: (?:one|option|slot|choice))?)'
    || '(?: (?:is|will be) (?:fine|ok|okay|good|perfect)| works?| for (?:me|us))*(?:[ ,.!]+' || polite || ')*$');
  if t !~ '\m(want|like|book|take|do|no) one\M' then  -- "I want one", "no one": not number one
    pick := coalesce(substring(coalesce(m[1], m[2]) from '^\d+')::int, array_position(array['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'], m[1]),
      array_position(array['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'], m[2]));
  end if;

  with x(o, d, p) as (
    select 0, today, '\m(today|aaj)\M'
    union all select 1, today + 2, '\m(day after tom+or+ow|parson?)\M'
    union all select 2, today + 1, '\m(tom+or+ow|tmrw?|kal)\M'
    union all select 3 + i, today + i, '\m(' || to_char(today + i, 'dy') || '(rs?|s)?|' || to_char(today + i, 'FMday') || '|' || to_char(today + i, 'FMDD') || '(st|nd|rd|th)? ('
      || to_char(today + i, 'mon|FMmonth') || ')|(' || to_char(today + i, 'mon|FMmonth') || ') ' || to_char(today + i, 'FMDD') || '(st|nd|rd|th)?)\M' from generate_series(0, 6) i
    union all select 10, today + greatest(6 - extract(isodow from today)::int, 0), '\mweekend\M'),
  hit as (select x.d from x where t ~ x.p order by x.o limit 1)
  select x.d, string_agg(x.p, '|') into day, days from hit join x on x.d = hit.d group by x.d;

  clock := (select x.p from (values (1, '\m(?:by )?(\d{1,2})(?:[:.](\d{2}))? ?(am|pm|a\.m|p\.m|noon|o''? ?clock|baje)\M'), (2, '\m(\d{1,2})[:.](\d{2})()\M'), (3, '\mat (\d{1,2})()()\M')) x(o, p)
    where t ~ x.p order by x.o limit 1);
  m := regexp_match(t, clock);
  hour := case when coalesce(m[2], '') not in ('', '00') or m[1]::int > 23 then 99 when m[3] ~ '^a' then m[1]::int % 12 when m[3] ~ '^p' then m[1]::int % 12 + 12
    when m[1]::int < 9 then m[1]::int + 12 else m[1]::int end;  -- "at 4" is in the afternoon

  rest := regexp_replace(regexp_replace(t, coalesce(days, '^$'), ' ', 'g'), coalesce(clock, '^$'), ' ');
  rest := regexp_replace(rest, '^\s*(?:' || polite || '[ ,.!]+)*(?:confirm|fix|(?:i |i''ll |i will |let''?s )?(?:take|go with|prefer))\M', ' ');  -- "I will confirm tomorrow" is no answer
  rest := regexp_replace(rest, '\m(' || polite || '|on|this|coming|at|around|for|in|the|is|will|would|be|can|could|may|maybe|i|i''ll|ill|i''m|im|we|we''ll|am|are|us|me|come|visit|visiting|there|do|let''?s'
    || '|how|what|about|fine|good|great|perfect|best|better|possible|available|free|works?|suits?|suitable|then|(want|like|love|plan|planning|wish) to|morning|afternoon|evening|sharp|only|time|slot|book'
    || '|confirmed|final|make it|weekend|haan|kya|ko|hai|chalega|theek|thik|aana|aaunga|aayenge|aa|sakt[aei]|hu|hoon|hain|subah|sham|shaam|dopahar)\M', ' ', 'g');
  alone := (day is not null or hour is not null) and rest !~ '[[:alnum:]]|[\u0900-\u097F]';
  asks := t ~ ('\?|\m(kya|maybe|may be)\M|^(?:' || polite || '[ ,.!]+)*(?:is|are|can|could|may|what|how)\M');
  negated := t ~ '\m(not|no|never|unable|busy|dont|cant|wont|cannot|nahi|nahin|nhi|mat)\M|n''t\M|नहीं|नही|मत';

  other := t ~ ('\m(price|prices|pricing|rates?|costs?|budget|loans?|emi|pay|payments?|discounts?|offers?|brochures?|photos?|pics?|pictures?|images?|videos?|layouts?|(floor|unit|flat|house|site|master|payment|the) ?plans?'
    || '|maps?|location|address|where|directions?|reach|website|link|documents?|docs|papers?|sign|signing|agreement|registration|possession|details?|info|information|parking|cab|office|call|calls|calling|callback'
    || '|brokerage|carpet|sq ?ft|rent|resale|options|lakhs?|lacs?|crores?|how (much|many|far|long)|kitn[aei]|kahan?|kidhar|daam|keemat)\M|\mhow\M.*\m(come|go)\M|कीमत|दाम|रेट|कितन|कहाँ|कहां|फोटो|लोन|पता');
  wants := t ~ '\m(visits?|visiting(?! card)|appointments?|slots?)\M|विजिट'
    or (not other and (
      (t ~ '\m(book|schedule)\M' and t !~ '\m(flats?|apartments?|house|homes?|property|villas?|bungalows?|units?|\d ?bhk|shop|office|plot|token)\M')  -- to buy: a person's work
      or t ~ ('\m(?:see|view|look(?:ing)? at|check(?:ing)? out|show (?:me|us|the|your)|come to|coming to)(?: (?:the|your|this|that|a|an|any|some|actual|ready|sample|show|model|project|\d ?bhk))* ' || place || '\M')
      or t ~ '\mcom(?:e|ing)(?: (?:and|to|over|down|there|&))* (?:see|look|check)\M'
      or t ~ '\m(?:can|could|may|should) (?:i|we) (?:come(?! back)|(?:see|view) (?:it|this|that))\M|\mwhen can (?:i|we) see\M'
      or t ~ ('\m(?:want|like|love|plan|planning|wish) to (?:see|come)(?: it| this)?(?: in person)?(?:[ ,.!]+' || polite || ')*[ .!]*$')
      or (p_named and t ~ '\m(see|view|look at|check out|show|come to|dekhn[aei]|dikh[a-z]+)\M')
      or (t ~ '\m(dekhn[aei](?! pad)|dekh sakt[aei]|dikhao|dikha ?do|dikha dijiye|dikhaiye|dikhaye|dikhana)\M' and t ~ ('\m(?:' || place || '|ghar|makan|jagah)\M'))
      or (t ~ 'देखन[\u093E\u0940\u0947](?! पड)|देख सक|दिखाओ|दिखाइए|दिखाइये|दिखा दो|दिखा दीजिए' and t ~ 'साइट|साईट|फ्लैट|फ्लॅट|घर|मकान|प्रोजेक्ट|प्रॉपर्टी|जगह')));
end $$;

-- ── A lead for everyone who writes ───────────────────────────────────────

-- Copied from 20261221000200_chatbot_and_landing_booking.sql; new: a lead always has a project, so without one it gets the fallback
-- project, marked as a guess (requirements.projectGuess holds its id). While the two are the same nobody has chosen: the lead moves
-- to the project the customer picks, instead of getting a twin.
create or replace function private.chat_lead(p_business uuid, p_project public.projects, p_phone text, p_name text, p_create boolean) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare phone text := private.normalize_phone(p_phone); l public.leads; s public.lead_sources; r record; nm text := btrim(coalesce(p_name, ''));
begin
  if phone is null then return null; end if;
  select * into l from public.leads x where x.business_id = p_business and x.phone_e164 = phone
      and (x.project_id = p_project.id or x.requirements ->> 'projectGuess' = x.project_id::text)
    order by (x.project_id is not distinct from p_project.id) desc, x.created_at desc limit 1;
  if p_project.id is not null and l.id is not null then perform private.project_chosen(l, p_project.id, 'WhatsApp chatbot', 'The customer chose it on WhatsApp.'); end if;
  if l.id is not null or not p_create then return l.id; end if;
  select * into s from public.lead_sources src where src.business_id = p_business and src.name = 'WhatsApp' and src.active order by src.created_at limit 1;
  if s.id is null then  -- the chatbot uses the WhatsApp hook's secret; this one is never handed out
    insert into public.lead_sources (business_id, name, secret_hash)
    values (p_business, 'WhatsApp', encode(extensions.digest(gen_random_uuid()::text, 'sha256'), 'hex')) returning * into s;
  end if;
  if length(nm) not between 2 and 80 then nm := 'WhatsApp customer'; end if;
  perform set_config('fms.quiet', '1', true);
  select * into r from private.capture_row(s, jsonb_build_object('name', nm, 'phone', phone, 'project', p_project.name));
  perform set_config('fms.quiet', '', true);
  if p_project.id is null then
    perform set_config('fms.flow', '1', true);
    update public.leads set requirements = requirements || jsonb_build_object('projectGuess', project_id), next_step = 'Ask which project they want' where id = r.lead_id;
    perform set_config('fms.flow', '', true);
  end if;
  return r.lead_id;
end $$;

-- ── The chat about a visit ───────────────────────────────────────────────

-- Copied from 20261223000500_whatsapp_reschedule.sql; new: it reads more words (private.visit_words): wishes to come, a choice in words or
-- by clock time, a day alone, a cancellation. STOP is answered once and after it nothing is. A guessed project counts as unknown. A lead
-- just made for a new number (p_new) gets no answer to its greeting: the platform greets new numbers.
drop function private.whatsapp_chat(public.messaging_connections, uuid, text, text, text, text, text);
create function private.whatsapp_chat(k public.messaging_connections, p_hook uuid, p_secret text, p_phone text, p_name text, p_text text,
  p_message_id text, p_new boolean) returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  b public.businesses; c public.whatsapp_chats; l public.leads; p public.projects; own uuid; named uuid; unclear boolean; old public.site_visits; moving boolean := false;
  a jsonb; s jsonb; lead uuid; t text := private.plain_text(p_text); wish text := private.stop_or_start(p_text); w record; guess boolean; n int; active boolean; greets boolean;
  today date := (now() at time zone 'Asia/Kolkata')::date; lead_in text;
begin
  if not k.wa_chat or k.wa_mode <> 'api' or k.wa_secret_id is null or k.wa_phone_number_id is null then return false; end if;
  select * into b from public.businesses where id = k.business_id;
  if b.status <> 'active' or b.sending_mode = 'simulated' or not (b.live_for_typed_leads or p_phone = any (b.test_numbers)) then return false; end if;

  delete from public.whatsapp_chats where updated_at < now() - interval '30 days';
  insert into public.whatsapp_chats (business_id, phone_e164) values (k.business_id, p_phone) on conflict do nothing;
  select * into c from public.whatsapp_chats where business_id = k.business_id and phone_e164 = p_phone for update;  -- one message at a time
  if p_message_id is not null and c.last_message_id = p_message_id then return true; end if;  -- the platform sent it again
  if c.replies_since < now() - interval '1 day' then c.replies := 0; c.replies_since := now(); end if;
  if c.replies >= 30 then return false; end if;

  select * into l from public.leads where business_id = k.business_id and phone_e164 = p_phone order by created_at desc limit 1;
  if l.communication = 'opted_out' and wish is distinct from 'start' then return false; end if;  -- after STOP nothing is answered by itself
  active := c.asked is not null and c.offered_at > now() - interval '1 day';
  -- The project this is about: the one of our last list, else the lead's own, unless nobody has chosen that one yet.
  guess := coalesce(l.requirements ->> 'projectGuess' = l.project_id::text, false);
  own := coalesce(case when active then c.project_id end, case when not guess then l.project_id end);
  select x.project, x.unclear into named, unclear from private.named_project(k.business_id, p_text,
    case when active and c.asked = 'project' then array(select (o ->> 'id')::uuid from jsonb_array_elements(c.options) o) else array[own] end) x;
  select v.* into old from public.site_visits v join public.leads x on x.id = v.lead_id
    where x.business_id = k.business_id and x.phone_e164 = p_phone and v.status in ('scheduled', 'confirmed') and v.at >= now()
    order by (v.project_id is not distinct from named) desc, (v.id is not distinct from c.moves_visit) desc, v.at limit 1;

  select * into w from private.visit_words(t, today, named is not null or unclear);
  -- A buyer who wants to "come" or "book" means the papers, unless they say visit: that is for a person.
  if l.stage = 'booking' and t ~ '\m(come|coming|book|schedule)\M' and t !~ '\m(visit|appointment|slot)' then w.wants := false; end if;
  n := w.pick;
  greets := t ~ '^(hi+|hello|hey|hlo|namaste|good (morning|afternoon|evening)|yes|yeah|yep|ya|ok|okay|sure|interested|i am interested|i''?m interested)( (there|sir|madam|team|please|pls))?[ .!👋🙏]*$';
  -- A clock time among the times we offered: the one that fits is the choice; of several, only those are listed.
  if active and c.asked = 'slot' and n is null and w.alone and w.hour is not null then
    select jsonb_agg(o.x order by o.i), min(o.i) into s, n from jsonb_array_elements(c.options) with ordinality o(x, i),
        lateral (select (o.x ->> 'id')::timestamptz at time zone 'Asia/Kolkata' as at) z
      where extract(hour from z.at) = w.hour and (w.day is null or z.at::date = w.day);
    if jsonb_array_length(s) > 1 or w.asks then n := null; else s := null; end if;
  end if;

  -- "Reschedule", "postpone", "change the time": new times for the visit they have. At another project, a person decides.
  moving := old.id is not null and (named is null or named = old.project_id) and t !~ '\m(cancel|dont|don.t|do not)\M'
    and (t ~ '\m(re[ -]?s(c|h|ch)[a-z]*d[a-z]*l[a-z]*|postpone[a-z]*|prepone[a-z]*)\M' or t ~ '^(yes,? )?change[ .!]*$'
      or t ~ '\m(change|move(?! in)|shift)\M.*\m(visit|time|timing|date|day|slot|appointment|booking|it)\M'
      or (active and c.moves_visit = old.id and (n is not null or (not w.negated and not w.other and (w.day is not null or (w.hour is not null and w.alone))))));

  if wish = 'stop' or (wish = 'start' and l.communication = 'opted_out') then
    a := jsonb_build_object('result', 'noted', 'text', case wish when 'stop' then 'You will not get automatic messages or calls from us any more. Reply START to get them again.'
      else 'You will get messages from us again. To stop them, reply STOP.' end);
  elsif active and n is not null then
    if n not between 1 and jsonb_array_length(c.options) then
      a := jsonb_build_object('result', 'again', 'text', 'Please reply with a number from 1 to ' || jsonb_array_length(c.options) || '.');
    elsif c.asked = 'project' then
      select * into p from public.projects where id = (c.options -> (n - 1) ->> 'id')::uuid and business_id = k.business_id;
    else
      select * into p from public.projects where id = c.project_id;
      if moving then a := private.move_visit(old, p, (c.options -> (n - 1) ->> 'id')::timestamptz); else
      a := public.whatsapp_book(p_hook, p_secret, jsonb_build_object('phone', p_phone, 'name', p_name, 'project', p.id, 'slot', c.options -> (n - 1) ->> 'id'));
      end if;
    end if;
  elsif moving then
    select * into p from public.projects where id = old.project_id;
    lead_in := 'Your visit to ' || p.name || ' is on ' || private.visit_label(old.at) || '. Pick a new time:';
  elsif old.id is not null and t ~ '\mcancel(ling)?\M' and t !~ '\m(don''?t|do not|not|never|no need)( (want|need|going|to|please))* cancel|\m(did|why|if|who|charges?|fees?|policy|refund|token|loan|agreement|flat|unit|deal)\M' then
    a := jsonb_build_object('result', 'noted', 'text', 'Our team will cancel your visit on ' || private.visit_label(old.at)
      || ' and confirm it to you. To pick another time instead, reply RESCHEDULE.');
  elsif w.negated or t ~ '\m(cancel|change|reschedule)\M' then
    return false;
  elsif w.wants or (active and not w.other and (named is not null or unclear or w.day is not null or (w.hour is not null and w.alone and c.asked = 'slot')))
      -- Our own messages ask for "a day that suits you". A buyer's day is for signing.
      or (w.day is not null and w.alone and not p_new and old.id is null and l.qualification <> 'not_qualified' and l.stage <> 'booking') then
    select * into p from public.projects x where x.business_id = k.business_id and x.id = coalesce(named, case when not unclear then own end);
    if old.id is not null then
      a := jsonb_build_object('result', 'has_visit', 'text', 'You already have a visit booked for ' || private.visit_label(old.at) || '. To change it, reply RESCHEDULE.');
    end if;
  elsif greets and not p_new and l.qualification <> 'not_qualified' and l.stage not in ('site_visit', 'negotiation', 'booking')
      and old.id is null and (c.offered_at is null or c.offered_at < now() - interval '7 days') then
    select * into p from public.projects where id = own;
    lead_in := 'Hi ' || private.first_name(l.customer_name) || case when p.id is null then '! Which project would you like to visit?' else '! Would you like to visit ' || p.name || '? Free times:' end;
  else
    return false;
  end if;

  if a is null and p.id is null then
    select jsonb_agg(jsonb_build_object('id', x.id, 'label', x.name) order by x.name) into s from public.projects x where x.business_id = k.business_id;
    if s is null then return false; end if;
    a := jsonb_build_object('result', 'projects', 'text', coalesce(lead_in, 'Which project would you like to visit?') || E'\n' || private.slots_text(s) || E'\nReply with a number.');
  elsif a is null then  -- the project is known: its free times, on the day asked for if it has any
    if guess then perform private.chat_lead(k.business_id, p, p_phone, p_name, false); end if;  -- the customer has chosen: the lead moves there
    if s is null and w.day is not null then
      select jsonb_agg(jsonb_build_object('id', v.slot_at, 'label', v.label) order by v.slot_at) into s from private.visit_slots(p.id) v
        where v.free and (v.slot_at at time zone 'Asia/Kolkata')::date = w.day;
      lead_in := case when s is null then 'There are no free times left on ' || to_char(w.day, 'Dy FMDD Mon') || '. Free times at ' || p.name || ':' else lead_in end;
    end if;
    a := private.slots_answer('slots', coalesce(s, private.free_slots(p.id)), coalesce(lead_in, 'Free visit times at ' || p.name || ':'));
    if a ->> 'result' = 'slots' then a := a || jsonb_build_object('text', (a ->> 'text') || E'\nFor another day, send its name, like Saturday.'); end if;
  end if;

  if a ->> 'result' = 'projects' then c.asked := 'project'; c.options := s; c.project_id := null; c.offered_at := now();
  elsif jsonb_array_length(coalesce(a -> 'slots', '[]')) > 0 then c.asked := 'slot'; c.options := a -> 'slots'; c.project_id := p.id; c.offered_at := now();
  elsif a ->> 'result' <> 'again' then c.asked := null; c.options := '[]'; end if;
  if a ->> 'result' <> 'again' then c.moves_visit := case when moving and c.asked = 'slot' then old.id end; end if;
  update public.whatsapp_chats set moves_visit = c.moves_visit, asked = c.asked, options = c.options, project_id = c.project_id, offered_at = c.offered_at,
    last_message_id = coalesce(p_message_id, last_message_id), replies = c.replies + 1, replies_since = c.replies_since, updated_at = now()
  where business_id = k.business_id and phone_e164 = p_phone;

  if moving then lead := old.lead_id; else
  select x.id into lead from public.leads x where x.business_id = k.business_id and x.phone_e164 = p_phone
    order by (x.project_id is not distinct from p.id) desc, x.created_at desc limit 1;
  end if;
  perform private.whatsapp_text(k, p_phone, lead, a ->> 'text');
  -- What is only noted (STOP, a cancellation) still leaves the task for the salesperson.
  return wish is not distinct from 'start' or a ->> 'result' in ('slots', 'projects', 'again', 'booked', 'slot_full', 'too_soon', 'outside_hours', 'has_visit')
    and (a ->> 'result' = 'booked' or a ->> 'result' = 'has_visit' or c.asked is not null);
end $$;

-- ── Receiving ────────────────────────────────────────────────────────────

-- The platform's ids of the messages we have taken in: it may deliver one twice.
create table private.whatsapp_seen (
  business_id uuid not null references public.businesses (id) on delete cascade,
  message_id text not null,
  seen_at timestamptz not null default now(),
  primary key (business_id, message_id)
);

-- Copied from 20261216000100_messaging.sql; new: the ids too.
create or replace function private.purge_whatsapp_events() returns void language sql security definer set search_path = '' as $$
  delete from public.whatsapp_events where received_at < now() - interval '30 days';
  delete from private.whatsapp_seen where seen_at < now() - interval '30 days' $$;

-- One message of a customer: its lead (made here for a new number), its history, the chat's turn, STOP and START, and the task for
-- the salesperson. False when there was nothing to do with it.
create function private.whatsapp_message(k public.messaging_connections, p_hook uuid, p_secret text, v jsonb, msg jsonb) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  phone text := '+' || regexp_replace(coalesce(msg ->> 'from', ''), '\D', '', 'g'); kind text := coalesce(msg ->> 'type', '');
  typed text := nullif(btrim(coalesce(msg #>> '{text,body}', msg #>> '{button,text}', msg #>> '{interactive,button_reply,title}', msg #>> '{interactive,list_reply,title}')), '');
  said text := coalesce(typed, msg #>> array[kind, 'caption']); shown text := left(coalesce(typed, private.whatsapp_shown(msg)), 1000);
  t text := private.plain_text(said); wish text := private.stop_or_start(said); same text := 'Customer replied on WhatsApp: ';
  name text; l public.leads; p public.projects; named uuid; lead uuid; visitor uuid; active boolean; fresh boolean := false; chatted boolean := false;
  -- An echo of what we sent.
  ours boolean := regexp_replace(coalesce(v #>> '{metadata,display_phone_number}', ''), '\D', '', 'g') = ltrim(phone, '+');
begin
  if msg ->> 'id' <> '' then  -- an error later undoes this too, so that message is not taken for a known one
    insert into private.whatsapp_seen (business_id, message_id) values (k.business_id, msg ->> 'id') on conflict do nothing;
    if not found then return false; end if;
  end if;
  -- One message of a number at a time (the lock lead capture takes), so two at once cannot make two leads.
  perform pg_advisory_xact_lock(hashtext(k.business_id::text || phone));
  active := (select b.status = 'active' from public.businesses b where b.id = k.business_id);
  name := (select c #>> '{profile,name}' from jsonb_path_query(v, '$.contacts[*]') c
    where coalesce(regexp_replace(c ->> 'wa_id', '\D', '', 'g'), ltrim(phone, '+')) = ltrim(phone, '+') limit 1);
  -- The project they name, or the one in the ad they came from.
  named := coalesce((private.named_project(k.business_id, said)).project,
    (private.named_project(k.business_id, concat_ws(' ', msg #>> '{referral,headline}', msg #>> '{referral,body}'))).project);
  select * into p from public.projects where id = named;
  select * into l from public.leads where business_id = k.business_id and phone_e164 = phone order by created_at desc limit 1;
  lead := l.id;
  if l.id is null then
    if not active or ours or kind in ('reaction', 'system', 'request_welcome') then return false; end if;
    lead := private.chat_lead(k.business_id, p, phone, name, true); fresh := true;
  elsif p.id is not null and l.requirements ->> 'projectGuess' = l.project_id::text then
    lead := private.chat_lead(k.business_id, p, phone, name, false);
  end if;
  if lead is null then return false; end if;
  select * into l from public.leads where id = lead;

  if msg #>> '{referral,headline}' <> '' then
    insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, at)
    values (l.business_id, l.id, 'note', 'Lead capture', 'Came from the ad: ' || left(msg #>> '{referral,headline}', 150), clock_timestamp());
  end if;
  insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body, at)
  values (l.business_id, l.id, 'whatsapp', l.customer_name, 'Replied on WhatsApp', shown, clock_timestamp());
  perform set_config('fms.flow', '1', true);  -- a reply is not an edit: no "Updated lead" line
  update public.leads set flow_last_reply_at = now(), last_activity_at = now() where id = l.id;
  perform set_config('fms.flow', '', true);

  -- A chat that fails must not lose the customer's reply.
  if active and not ours and said is not null then
    begin
      chatted := private.whatsapp_chat(k, p_hook, p_secret, phone, name, said, msg ->> 'id', fresh);
    exception when others then
      raise warning 'WhatsApp chat skipped: %', sqlerrm;
    end;
  end if;

  if wish is not null then
    perform set_config('fms.flow', '1', true);
    with changed as (update public.leads set communication = case wish when 'stop' then 'opted_out' else 'none' end
      where business_id = k.business_id and phone_e164 = phone and (communication = 'opted_out') <> (wish = 'stop') returning id)
    insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, at)
    select l.business_id, changed.id, 'note', l.customer_name, case wish when 'stop' then 'Asked us to stop messages' else 'Asked to get messages again' end, clock_timestamp() from changed;
    perform set_config('fms.flow', '', true);
  end if;

  if chatted or kind = 'reaction'
    or t ~ '^((ok+|okay)[ ,.!]*)?((thank ?(you|u|s)|thanx|thn?x|tnx|tq|ty|tysm|dhan[iy]?a?[vwb]a+d|shukriya|धन्यवाद|शुक्रिया)( (so|very) much| a lot| sir| madam| ma''am| ji| team| bhai)*[ ,.!]*)+[ 🙏👍👌😊🙂]*$'
    or t ~ '^[ 🙏👍👌😊🙂]+$'
    or (t ~ '^(ok+|okay)[ .!🙏👍👌😊🙂]*$' and exists (select 1 from public.site_visits s join public.leads x on x.id = s.lead_id
      where x.business_id = k.business_id and x.phone_e164 = phone and s.status in ('scheduled', 'confirmed') and s.at >= now())) then
    return true;  -- answered, or nothing to answer
  end if;
  -- Someone with a visit coming who writes about cancelling or moving it: a task of its own, which the next message does not overwrite.
  if t ~ '\m(cancel|re-?schedul|postpone|prepone)|कैंसल|कैंसिल|रद्द' then
    select s.lead_id into visitor from public.site_visits s join public.leads x on x.id = s.lead_id
      where x.business_id = k.business_id and x.phone_e164 = phone and s.status in ('scheduled', 'confirmed') and s.at >= now() order by s.at limit 1;
    if found then same := 'Customer wrote about changing the site visit: '; end if;
  end if;
  perform private.task_once(coalesce(visitor, l.id), same || left(shown, 80), same);
  return true;
end $$;

-- Copied from 20261223000400_whatsapp_visit_chat.sql; new: a delivery report in the first minute finds its message, and a failed one
-- keeps the platform's reason; one message is private.whatsapp_message's work.
create or replace function public.receive_whatsapp_event(p_hook uuid, p_secret text, p_payload jsonb) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare k public.messaging_connections; ev uuid; v jsonb; s jsonb; msg jsonb; n int := 0; ticked boolean := false;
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
        if private.whatsapp_message(k, p_hook, p_secret, v, msg) then n := n + 1; end if;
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
  private.message_block(public.leads, text, text, uuid), private.test_mode_block(public.leads, text, text, uuid), private.whatsapp_status(uuid, jsonb), private.plain_text(text), private.stop_or_start(text),
  private.whatsapp_shown(jsonb), private.named_project(uuid, text, uuid[]), private.visit_words(text, date, boolean),
  private.whatsapp_chat(public.messaging_connections, uuid, text, text, text, text, text, boolean),
  private.whatsapp_message(public.messaging_connections, uuid, text, jsonb, jsonb) from public, anon, authenticated;
