-- The visit confirmation as a WhatsApp with the project's photo, the place, day and time, and two buttons (docs/designs/whatsapp_bot_flow.md).
-- "Change time" lists new times in the chat; "Add to calendar" opens Google Calendar through the site's /calendar/<code>. The chat's own answers lose the long calendar link.
-- The photo version waits until fms_visit_booked_photo is in messaging_connections.wa_templates.
-- Rollback: run private.send_message and private.whatsapp_message from 20261225000100_photo_message_and_bot.sql, public.whatsapp_book from
-- 20261222000200_whatsapp_visit_messages.sql, private.move_visit from 20261223000500_whatsapp_reschedule.sql and public.open_visit_link from
-- 20261224000100_visit_links.sql again (as create or replace).

-- Copied from 20261225000100_photo_message_and_bot.sql; new: the visit confirmation has a photo version too, under the same conditions.
create or replace function private.send_message(p_lead uuid, p_channel text, p_template text, p_extra jsonb default '{}') returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  msg public.messages;
  l public.leads; b public.businesses; k public.messaging_connections; m jsonb; mid uuid; why text;
  visit uuid; panel jsonb; body jsonb; proj public.projects; link text; entry jsonb; photo boolean; look text; place text; day text;
begin
  visit := nullif(p_extra ->> 'visitId', '')::uuid;  -- not above: an error up there is not caught below
  select * into l from public.leads where id = p_lead;
  select * into b from public.businesses where id = l.business_id;
  select * into k from public.messaging_connections where business_id = l.business_id;
  m := private.message_content(p_template, l, p_extra);
  if m is null or (p_channel = 'email' and m ->> 'subject' is null) then return; end if;
  if (p_channel = 'whatsapp' and k.wa_secret_id is null) or (p_channel = 'email' and k.email_secret_id is null) then return; end if;
  select * into proj from public.projects where id = (m ->> 'project')::uuid;
  look := case p_template when 'welcome' then 'fms_enquiry_photo' when 'site_visit' then 'fms_visit_booked_photo' end;
  entry := k.wa_templates -> look;
  photo := p_channel = 'whatsapp' and k.wa_mode = 'api' and entry is not null and proj.photo_url is not null and k.site_url is not null
    and (not coalesce((entry ->> 'testOnly')::boolean, false) or l.phone_e164 = any (b.test_numbers));
  if photo and p_template = 'site_visit' then
    place := coalesce(nullif(concat_ws(', ', nullif(proj.locality, ''), nullif(proj.city, '')), ''), proj.name);  -- WhatsApp refuses an empty value
    select to_char(v.at at time zone 'Asia/Kolkata', 'Dy, DD Mon YYYY') into day from public.site_visits v where v.id = visit;
    m := m || jsonb_build_object('wa', look, 'params', jsonb_build_array(m #> '{params,0}', m #> '{params,1}', place, day, m #> '{params,3}'),
      'text', 'Hi ' || (m #>> '{params,0}') || E', your site visit is booked ✅\n\n🏡 ' || proj.name || E'\n📍 ' || place || E'\n📅 ' || day || E'\n⏰ ' || (m #>> '{params,3}')
        || E'\n\nOur team will meet you there and show you around. See you soon! 😊' || coalesce(E'\n\n' || proj.photo_note, ''));
  elsif photo then
    m := m || jsonb_build_object('wa', look, 'text', (m ->> 'text') || ' Pick a time to visit, or ask for more details, with the buttons below.' || coalesce(E'\n\n' || proj.photo_note, ''));
  end if;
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
    if photo then  -- button 0 is "More details" or "Change time"; the platform sends its words back when it is tapped
      body := jsonb_set(body, '{template,components}', jsonb_build_array(jsonb_build_object('type', 'header', 'parameters',
          jsonb_build_array(jsonb_build_object('type', 'image', 'image', jsonb_build_object('link', proj.photo_url)))))
        || (body #> '{template,components}') || jsonb_build_array(jsonb_build_object('type', 'button', 'sub_type', 'url', 'index', '1', 'parameters',
          jsonb_build_array(jsonb_build_object('type', 'text', 'text', private.visit_link(l.id, proj.id))))));
    end if;
  else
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

-- Copied from 20261225000100_photo_message_and_bot.sql; new: a tap on "Change time" is answered here, not by the panel's bot.
create or replace function private.whatsapp_message(k public.messaging_connections, p_hook uuid, p_secret text, v jsonb, msg jsonb) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  phone text := '+' || regexp_replace(coalesce(msg ->> 'from', ''), '\D', '', 'g'); kind text := coalesce(msg ->> 'type', '');
  typed text := nullif(btrim(coalesce(msg #>> '{text,body}', msg #>> '{button,text}', msg #>> '{interactive,button_reply,title}', msg #>> '{interactive,list_reply,title}')), '');
  said text := coalesce(typed, msg #>> array[kind, 'caption']); shown text := left(coalesce(typed, private.whatsapp_shown(msg)), 1000);
  t text := private.plain_text(said); wish text := private.stop_or_start(said); same text := 'Customer replied on WhatsApp: ';
  name text; l public.leads; p public.projects; named uuid; lead uuid; visitor uuid; active boolean; fresh boolean := false; chatted boolean := false;
  -- A tap on a button or a list is for the panel's bot, except "Change time" under our visit confirmation.
  tapped boolean := k.wa_bot and kind in ('button', 'interactive') and t is distinct from 'change time';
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
  if active and not ours and said is not null and (not tapped or wish is not null) then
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

  if tapped and wish is null then
    if t = 'talk to our team' then perform private.task_once(l.id, 'WhatsApp: wants to talk to our team'); end if;
    return true;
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

-- Copied from 20261222000200_whatsapp_visit_messages.sql; new: a short answer without the calendar link. The confirmation follows by itself.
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
    a := jsonb_set(a, '{text}', to_jsonb('✅ Done! Your visit to *' || p.name || '* is booked for ' || private.visit_label(at) || '.'));
  end if;
  perform private.chat_log(k.business_id, p_payload, case when r.result = 'booked' then 'booked' else 'not_booked' end,
    nullif(a ->> 'result', 'booked'));
  return a;
end $$;

-- Copied from 20261223000500_whatsapp_reschedule.sql; new: the same short answer.
create or replace function private.move_visit(old public.site_visits, p public.projects, p_at timestamptz) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r record; a jsonb;
begin
  if p_at = old.at then return jsonb_build_object('result', 'booked', 'text', 'Your visit to ' || p.name || ' stays on ' || private.visit_label(old.at) || '. See you there!'); end if;
  begin
    perform set_config('fms.moving', '1', true);
    update public.site_visits set status = 'cancelled' where id = old.id and status in ('scheduled', 'confirmed');
    perform set_config('fms.moving', '', true);
    -- The new visit leaves its own "assign one" task: not two.
    update public.lead_tasks set done = true where lead_id = old.lead_id and not done and title = 'Site visit booked with no salesperson. Assign one';
    select * into r from private.book_visit(old.lead_id, p.id, p_at, old.owner_id, 'WhatsApp', 'WhatsApp chatbot',
      'Site visit moved on WhatsApp from ' || private.visit_label(old.at) || ' to ' || private.visit_label(p_at), true);
    if r.result <> 'booked' then raise exception using errcode = 'FMS01'; end if;
  exception when sqlstate 'FMS01' then null;  -- undoes the cancel and its messages
  end;
  a := private.booking_answer(r.result, p, p_at, old.lead_id);
  if r.result <> 'booked' then return a; end if;
  return a || jsonb_build_object('text', '✅ Done! Your visit to *' || p.name || '* is moved to ' || private.visit_label(p_at) || '.');
end $$;

-- Copied from 20261224000100_visit_links.sql; new: the visit they have comes with a link that adds it to their Google Calendar.
create or replace function public.open_visit_link(p_code text) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare k private.visit_links; l public.leads; p public.projects; v public.site_visits; free jsonb; facts jsonb;
begin
  select * into k from private.visit_links where code = p_code;
  select * into l from public.leads where id = k.lead_id;
  select * into p from public.projects where id = k.project_id;
  if l.id is null or not exists (select 1 from public.businesses b where b.id = l.business_id and b.status = 'active') then
    return jsonb_build_object('result', 'unknown');
  end if;
  facts := jsonb_build_object('project', jsonb_build_object('id', p.id, 'name', p.name, 'locality', p.locality, 'city', p.city, 'photoUrl', p.photo_url,
    'photoNote', p.photo_note, 'homes', coalesce((select jsonb_agg(distinct u.configuration) from public.unit_types u where u.project_id = p.id), '[]')));
  if k.expires_at < now() then return facts || jsonb_build_object('result', 'expired'); end if;

  select coalesce(jsonb_agg(jsonb_build_object('id', s.slot_at, 'label', s.label) order by s.slot_at), '[]') into free from private.visit_slots(p.id) s where s.free;
  v := private.coming_visit(l.business_id, l.phone_e164);
  update private.visit_links set opened_at = now() where code = k.code and opened_at is null;
  if found then
    insert into public.timeline_events (business_id, lead_id, kind, actor_name, title)
    values (l.business_id, l.id, 'note', 'Visit page', 'Opened the visit page for ' || p.name);
  end if;
  if free = '[]' and v.id is null and l.qualification <> 'not_qualified' then
    perform private.task_once(l.id, 'Wants to visit ' || p.name || ', but no time is free this week. Call to fix one');
  end if;
  return facts || jsonb_build_object('result', 'ok', 'firstName', private.first_name(l.customer_name), 'phoneEnd', right(l.phone_e164, 2), 'slots', free,
    'visit', case when v.id is not null then (select jsonb_build_object('project', x.name, 'label', private.visit_label(v.at), 'calendar', private.calendar_link(x, v.at)) from public.projects x where x.id = v.project_id) end);
end $$;
