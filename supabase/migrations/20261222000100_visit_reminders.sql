-- Site visits reach the customer's calendar, and the customer is reminded (docs/designs/visit_booking.md):
-- * The visit confirmation e-mail carries a calendar invite; a cancelled visit sends a message and takes the entry back.
-- * Reminders on WhatsApp and e-mail the day before and 2 hours before, while the visit is still on. A visit booked too
--   late for a reminder skips it: the confirmation has just gone.
-- * The salesperson gets the same entry by e-mail, and its cancellation; a visit with no salesperson leaves a task.
--   Staff e-mail goes in Test mode too (Test mode protects customers); Simulated sends nothing.
-- * A coming visit follows its lead to a new salesperson, and the calendar entry moves with it.
-- * Removing a lead cancels its coming visit first, so nobody keeps a ghost entry.
-- * Messages about a visit name the visit's project, not the lead's.
-- Everything goes through private.send_message, so Simulated and Test mode still decide who really gets a message.
-- WhatsApp needs 3 more approved templates: fms_visit_tomorrow, fms_visit_soon, fms_visit_cancelled.
-- Rollback: select cron.unschedule('visit-reminders'); drop triggers site_visits_cancelled on public.site_visits
-- and leads_visits_follow on public.leads; recreate
-- private.message_content from 20261217000600_live_follow_up_cycle.sql, private.send_message and private.journey_site_visit
-- from 20261221000100_visit_booking.sql and public.delete_lead from 20261217000400_delete_lead.sql; then drop
-- private.visit_reminders_tick(), private.visits_follow_owner(), private.journey_visit_cancelled(), private.mail_host(public.site_visits, boolean),
-- private.visit_message(public.site_visits, text, text), private.visit_invite(public.site_visits, boolean, boolean, text),
-- private.visit_ics(public.site_visits, boolean, boolean, text), private.ics_text(text).

create function private.ics_text(t text) returns text language sql immutable set search_path = '' as $$
  select regexp_replace(regexp_replace(coalesce(t, ''), '([\\,;])', '\\\1', 'g'), '[[:cntrl:]]+', ' ', 'g') $$;

-- The visit as a calendar entry of 1 hour (RFC 5545) for the customer or the host. A cancel names the same UID with a
-- higher SEQUENCE, which removes the entry. A host may lose and regain a visit, so theirs counts by the clock.
create function private.visit_ics(v public.site_visits, p_host boolean, p_cancel boolean, p_to text) returns text
language sql stable security definer set search_path = '' as $$
  select array_to_string(array[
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
    'END:VEVENT', 'END:VCALENDAR', ''], E'\r\n')
  from public.projects p, public.leads l, public.messaging_connections k
  where p.id = v.project_id and l.id = v.lead_id and k.business_id = v.business_id $$;

-- The entry as an e-mail attachment, in Resend's format.
create function private.visit_invite(v public.site_visits, p_host boolean, p_cancel boolean, p_to text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_array(jsonb_build_object('filename', 'invite.ics',
    'content', translate(encode(convert_to(private.visit_ics(v, p_host, p_cancel, p_to), 'UTF8'), 'base64'), E'\n', ''),
    'content_type', 'text/calendar; charset=utf-8; method=' || case when p_cancel then 'CANCEL' else 'REQUEST' end)) $$;

-- Copied from 20261217000600_live_follow_up_cycle.sql; new: the visit's project, and the visit_* messages.
create or replace function private.message_content(p_template text, l public.leads, p_extra jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  name text := split_part(l.customer_name, ' ', 1);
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

-- Copied from 20261221000100_visit_booking.sql; only the e-mail's attachment is new.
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
  live := b.live_for_typed_leads and l.entered_by_hand;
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

-- One message about a visit to its customer. A failure is recorded and never stops the booking, the cancellation or the
-- other visits' reminders.
create function private.visit_message(v public.site_visits, p_channel text, p_template text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.send_message(v.lead_id, p_channel, p_template, jsonb_build_object('date', to_char(v.at at time zone 'Asia/Kolkata', 'DD Mon YYYY'),
    'time', to_char(v.at at time zone 'Asia/Kolkata', 'HH12:MI AM'), 'visitId', v.id));
exception when others then
  insert into public.messages (business_id, lead_id, channel, template, status, error, site_visit_id)
  values (v.business_id, v.lead_id, p_channel, p_template, 'failed', left(sqlerrm, 300), v.id);
  insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body)
  values (v.business_id, v.lead_id, p_channel, 'Automation', 'A message about the site visit could not be sent', left(sqlerrm, 300));
end $$;

-- The host's calendar entry, by e-mail to the address they sign in with. Kept in messages, so messages_tick notices a refusal.
create function private.mail_host(v public.site_visits, p_cancel boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  k public.messaging_connections; l public.leads; host text; mail text; mode text; mid uuid; secret text; subj text; body text; req bigint;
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
  insert into public.messages (business_id, lead_id, channel, template, status, site_visit_id)
  values (v.business_id, v.lead_id, 'email', t, case mode when 'simulated' then 'simulated' else 'sending' end, v.id) returning id into mid;
  subj := case when p_cancel then 'Cancelled: ' else '' end || 'Site visit, ' || to_char(v.at at time zone 'Asia/Kolkata', 'Dy DD Mon, HH12:MI AM') || ': ' || l.customer_name;
  body := l.customer_name || case when p_cancel then '''s site visit to ' else ' is coming to see ' end
    || (select p.name from public.projects p where p.id = v.project_id) || case when p_cancel then ' is cancelled: ' else ': ' end
    || to_char(v.at at time zone 'Asia/Kolkata', 'Dy DD Mon YYYY, HH12:MI AM') || '. The details are in the CRM, under Site visits.';
  if mode <> 'simulated' then
    select decrypted_secret into secret from vault.decrypted_secrets where decrypted_secrets.id = k.email_secret_id;
    req := net.http_post(url := 'https://api.resend.com/emails',
      headers := jsonb_build_object('Authorization', 'Bearer ' || secret, 'Content-Type', 'application/json', 'Idempotency-Key', mid::text),
      body := jsonb_build_object('from', k.email_from, 'to', jsonb_build_array(mail), 'subject', regexp_replace(subj, '[[:cntrl:]]+', ' ', 'g'), 'text', body,
        'attachments', private.visit_invite(v, true, p_cancel, mail)),
      timeout_milliseconds := 15000);
    update public.messages set request_id = req where id = mid;
  end if;
  insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, meta)
  values (v.business_id, v.lead_id, 'site_visit', 'Automation', case when p_cancel then 'Calendar cancellation' else 'Calendar invite' end || ' e-mailed to ' || host
    || case mode when 'simulated' then ' (simulated)' else '' end, jsonb_build_object('messageId', mid));
exception when others then
  insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body)
  values (v.business_id, v.lead_id, 'site_visit', 'Automation', 'The salesperson''s calendar invite could not be sent', left(sqlerrm, 300));
end $$;

create or replace function private.journey_site_visit() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.visit_message(new, 'whatsapp', 'site_visit');
  perform private.visit_message(new, 'email', 'site_visit');
  if new.at > now() then perform private.mail_host(new, false); end if;
  return null;
end $$;

create function private.journey_visit_cancelled() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.visit_message(new, 'whatsapp', 'visit_cancelled');
  perform private.visit_message(new, 'email', 'visit_cancelled');
  perform private.mail_host(new, true);
  return null;
end $$;
create trigger site_visits_cancelled after update of status on public.site_visits for each row
  when (new.status = 'cancelled' and old.status in ('scheduled', 'confirmed') and new.at > now()) execute function private.journey_visit_cancelled();

-- A lead given to someone else takes its coming visit along, unless the visit has a host of its own.
create function private.visits_follow_owner() returns trigger language plpgsql security definer set search_path = '' as $$
declare v public.site_visits;
begin
  for v in select * from public.site_visits s where s.lead_id = new.id and s.status in ('scheduled', 'confirmed') and s.at > now()
             and s.owner_id is not distinct from old.owner_id loop
    if v.owner_id is not null then perform private.mail_host(v, true); end if;
    update public.site_visits set owner_id = new.owner_id where id = v.id returning * into v;
    perform private.mail_host(v, false);
  end loop;
  return null;
end $$;
create trigger leads_visits_follow after update of owner_id on public.leads for each row
  when (new.owner_id is distinct from old.owner_id) execute function private.visits_follow_owner();

-- Every minute: the reminders that are due. If the job was down, a reminder that would now read wrong is not sent late.
create function private.visit_reminders_tick() returns void language plpgsql volatile security definer set search_path = '' as $$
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
end $$;

-- Copied from 20261217000400_delete_lead.sql; new: a coming visit is cancelled first (its messages go out, then the rows go).
create or replace function public.delete_lead(p_lead uuid) returns void language plpgsql volatile security definer set search_path = '' as $$
declare l public.leads;
begin
  if (select private.real_role()) = 'super_admin' then raise exception 'Not allowed' using errcode = '42501'; end if;
  l := private.editable_lead(p_lead);
  update public.site_visits set status = 'cancelled' where lead_id = l.id and status in ('scheduled', 'confirmed') and at > now();
  delete from public.leads where id = l.id;
  insert into public.audit_events (business_id, actor_id, action, target) values (l.business_id, auth.uid(), 'Removed lead', l.customer_name);
end $$;

revoke execute on function private.ics_text(text), private.visit_ics(public.site_visits, boolean, boolean, text),
  private.visit_invite(public.site_visits, boolean, boolean, text), private.visit_message(public.site_visits, text, text),
  private.mail_host(public.site_visits, boolean), private.journey_visit_cancelled(), private.visits_follow_owner(),
  private.visit_reminders_tick() from public, anon, authenticated;

select cron.schedule('visit-reminders', '* * * * *', 'select private.visit_reminders_tick()');
