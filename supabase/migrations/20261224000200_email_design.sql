-- One look for every customer e-mail: the company's name, the project's photo, the message and a button. The words stay the same, and so do
-- the plain-text version and the calendar attachment.
-- Rollback: run private.message_content and private.send_message from 20261223000800_messages_and_whatsapp.sql again; then
-- drop function private.email_html(text, text, text, text, text, text, text), private.html_text(text).

create function private.html_text(p_text text) returns text language sql immutable set search_path = '' as $$
  select replace(replace(replace(replace(replace(coalesce(p_text, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;'), '''', '&#39;') $$;

-- Tables and styles on each element: Outlook and Gmail ignore most of the rest. What is missing (photo, note, link) is left out.
create function private.email_html(p_company text, p_heading text, p_text text, p_photo text, p_note text, p_button text, p_link text) returns text
language sql immutable set search_path = '' as $$
  select '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"></head>'
    || '<body style="margin:0;padding:0;background:#f3f8fc"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f8fc"><tr><td align="center" style="padding:24px 12px">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid #dbe5ec;border-radius:14px;overflow:hidden;font-family:''Segoe UI'',Roboto,Helvetica,Arial,sans-serif;color:#0d2740">'
    || '<tr><td style="padding:18px 28px;font-size:16px;font-weight:700;color:#001d55">' || private.html_text(p_company) || '</td></tr>'
    || case when p_photo ~ '^https://' then '<tr><td><img src="' || private.html_text(p_photo) || '" width="600" alt="" style="display:block;width:100%;height:auto;border:0"></td></tr>' else '' end
    || '<tr><td style="padding:28px"><h1 style="margin:0 0 12px;font-size:24px;line-height:1.25;font-weight:700;color:#001d55">' || private.html_text(p_heading) || '</h1>'
    || '<p style="margin:0;font-size:16px;line-height:1.55">' || replace(private.html_text(p_text), E'\n', '<br>') || '</p>'
    || case when p_button <> '' and p_link ~ '^https://' then '<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:24px"><tr><td style="background:#024873;border-radius:10px"><a href="'
         || private.html_text(p_link) || '" style="display:inline-block;padding:14px 26px;font-size:16px;font-weight:700;color:#ffffff;text-decoration:none">' || private.html_text(p_button) || '</a></td></tr></table>' else '' end
    || case when p_note <> '' then '<p style="margin:24px 0 0;font-size:13px;line-height:1.5;color:#5d6d78">' || private.html_text(p_note) || '</p>' else '' end
    || '</td></tr></table></td></tr></table></body></html>' $$;

-- Copied from 20261223000800_messages_and_whatsapp.sql; new: which project the message is about, and the button of its e-mail.
create or replace function private.message_content(p_template text, l public.leads, p_extra jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  name text := private.first_name(l.customer_name);
  -- A message about a visit names the visit's project, which may not be the lead's own. A guessed project is not named to the customer.
  pid uuid := coalesce((select v.project_id from public.site_visits v where v.id = nullif(p_extra ->> 'visitId', '')::uuid),
    nullif(l.project_id::text, l.requirements ->> 'projectGuess')::uuid);
  project text := coalesce((select p.name from public.projects p where p.id = pid), 'our project');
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
      'text', replace(replace(t, '{1}', name), '{2}', project), 'project', pid, 'button', case when fs <> 'conversion' then 'Book a visit' end);
  end if;
  return jsonb_build_object('project', pid, 'button', case
      when p_template in ('welcome', 'details') then 'Book a visit'
      when p_template = 'visit_cancelled' then 'Pick another time'
      when p_template in ('site_visit', 'visit_tomorrow', 'visit_soon') then 'See the project' end) || case p_template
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

-- Copied from 20261223000800_messages_and_whatsapp.sql; new: the e-mail's design, with the link behind its button.
create or replace function private.send_message(p_lead uuid, p_channel text, p_template text, p_extra jsonb default '{}') returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  msg public.messages;
  l public.leads; b public.businesses; k public.messaging_connections; m jsonb; mid uuid; why text;
  visit uuid; panel jsonb; body jsonb; proj public.projects; link text;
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
    select * into proj from public.projects where id = (m ->> 'project')::uuid;
    link := case when proj.id is null then null when m ->> 'button' = 'See the project' then proj.website_url
      when m ->> 'button' is not null then k.site_url || '/visit/' || private.visit_link(l.id, proj.id) end;
    body := jsonb_strip_nulls(jsonb_build_object('from', k.email_from, 'to', jsonb_build_array(l.email), 'subject', m ->> 'subject',
      'html', private.email_html(b.name, m ->> 'subject', m ->> 'text', proj.photo_url, proj.photo_note, m ->> 'button', link), 'text', m ->> 'text', 'reply_to', k.email_reply_to,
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

revoke all on function private.html_text(text), private.email_html(text, text, text, text, text, text, text) from public, anon, authenticated;
