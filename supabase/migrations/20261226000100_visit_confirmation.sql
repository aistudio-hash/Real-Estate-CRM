-- The visit confirmation as a WhatsApp with the project's photo, the place, day and time, and two buttons (docs/designs/whatsapp_bot_flow.md).
-- "Change time" opens the customer's visit page, which can now move the visit; "Add to calendar" opens Google Calendar through the site's /calendar/<code>. The chat's own answers lose the long calendar link.
-- The photo version waits until fms_visit_booked_photo is in messaging_connections.wa_templates.
-- Rollback: drop function public.move_visit_link(text, timestamptz), private.move_visit(public.site_visits, public.projects, timestamptz, text);
-- run private.send_message from 20261225000100_photo_message_and_bot.sql, public.whatsapp_book from 20261222000200_whatsapp_visit_messages.sql,
-- private.move_visit from 20261223000500_whatsapp_reschedule.sql and public.open_visit_link from 20261224000100_visit_links.sql again
-- (as create or replace).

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
    if photo then  -- the welcome's button 0 is "More details", which only sends its words back; both of the confirmation's buttons are links
      body := jsonb_set(body, '{template,components}', jsonb_build_array(jsonb_build_object('type', 'header', 'parameters',
          jsonb_build_array(jsonb_build_object('type', 'image', 'image', jsonb_build_object('link', proj.photo_url)))))
        || (body #> '{template,components}') || (select jsonb_agg(jsonb_build_object('type', 'button', 'sub_type', 'url', 'index', i, 'parameters',
          jsonb_build_array(jsonb_build_object('type', 'text', 'text', private.visit_link(l.id, proj.id)))) order by i)
          from unnest(case p_template when 'site_visit' then array['0', '1'] else array['1'] end) i));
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

-- Copied from 20261223000500_whatsapp_reschedule.sql; new: the same short answer, and where the customer moved it (the chat or the visit page).
drop function if exists private.move_visit(public.site_visits, public.projects, timestamptz);
create or replace function private.move_visit(old public.site_visits, p public.projects, p_at timestamptz, p_where text default 'WhatsApp chatbot') returns jsonb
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
    select * into r from private.book_visit(old.lead_id, p.id, p_at, old.owner_id, 'WhatsApp', p_where,
      'Site visit moved on ' || case p_where when 'WhatsApp chatbot' then 'WhatsApp' else 'the visit page' end || ' from ' || private.visit_label(old.at) || ' to ' || private.visit_label(p_at), true);
    if r.result <> 'booked' then raise exception using errcode = 'FMS01'; end if;
  exception when sqlstate 'FMS01' then null;  -- undoes the cancel and its messages
  end;
  a := private.booking_answer(r.result, p, p_at, old.lead_id);
  if r.result <> 'booked' then return a; end if;
  return a || jsonb_build_object('text', '✅ Done! Your visit to *' || p.name || '* is moved to ' || private.visit_label(p_at) || '.');
end $$;

-- Copied from 20261224000100_visit_links.sql; new: the visit they have comes with a link that adds it to their Google Calendar,
-- and canMove when it is at this link's project: the free times are then the ones to move it to.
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

  v := private.coming_visit(l.business_id, l.phone_e164);
  select coalesce(jsonb_agg(jsonb_build_object('id', s.slot_at, 'label', s.label) order by s.slot_at), '[]') into free from private.visit_slots(p.id) s
    where s.free and (v.id is null or v.project_id <> p.id or s.slot_at <> v.at);
  update private.visit_links set opened_at = now() where code = k.code and opened_at is null;
  if found then
    insert into public.timeline_events (business_id, lead_id, kind, actor_name, title)
    values (l.business_id, l.id, 'note', 'Visit page', 'Opened the visit page for ' || p.name);
  end if;
  if free = '[]' and v.id is null and l.qualification <> 'not_qualified' then
    perform private.task_once(l.id, 'Wants to visit ' || p.name || ', but no time is free this week. Call to fix one');
  end if;
  return facts || jsonb_build_object('result', 'ok', 'firstName', private.first_name(l.customer_name), 'phoneEnd', right(l.phone_e164, 2), 'slots', free,
    'visit', case when v.id is not null then (select jsonb_build_object('project', x.name, 'label', private.visit_label(v.at), 'calendar', private.calendar_link(x, v.at), 'canMove', v.project_id = p.id) from public.projects x where x.id = v.project_id) end);
end $$;

-- Moves the visit of the person the link was sent to, at the link's own project. A refusal (time taken) comes with the week's other times.
create or replace function public.move_visit_link(p_code text, p_slot timestamptz) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare k private.visit_links; l public.leads; p public.projects; v public.site_visits; a jsonb;
begin
  select * into k from private.visit_links where code = p_code and expires_at >= now();
  select * into l from public.leads where id = k.lead_id;
  if l.id is null or p_slot is null or not exists (select 1 from public.businesses b where b.id = l.business_id and b.status = 'active') then
    return jsonb_build_object('result', 'refused');
  end if;
  select * into p from public.projects where id = k.project_id;
  perform pg_advisory_xact_lock(hashtext(l.business_id::text || l.phone_e164));  -- as booking does: one change of a number at a time
  v := private.coming_visit(l.business_id, l.phone_e164);
  if v.id is null or v.project_id <> p.id then return jsonb_build_object('result', 'refused'); end if;
  a := private.move_visit(v, p, p_slot, 'Visit page');
  if a ->> 'result' = 'booked' then
    return a || jsonb_build_object('slot', jsonb_build_object('id', p_slot, 'label', private.visit_label(p_slot)),
      'messaged', exists (select 1 from public.messages m join public.site_visits s on s.id = m.site_visit_id
        where s.lead_id = v.lead_id and s.at = p_slot and s.status in ('scheduled', 'confirmed') and m.channel = 'whatsapp'
          and m.template = 'site_visit' and m.status in ('sending', 'sent', 'delivered', 'read')));
  end if;
  return a || jsonb_build_object('slots', (select coalesce(jsonb_agg(jsonb_build_object('id', s.slot_at, 'label', s.label) order by s.slot_at), '[]')
    from private.visit_slots(p.id) s where s.free and s.slot_at <> v.at));
end $$;

revoke all on function private.move_visit(public.site_visits, public.projects, timestamptz, text) from public, anon, authenticated;
revoke all on function public.move_visit_link(text, timestamptz) from public, authenticated;
grant execute on function public.move_visit_link(text, timestamptz) to anon;
