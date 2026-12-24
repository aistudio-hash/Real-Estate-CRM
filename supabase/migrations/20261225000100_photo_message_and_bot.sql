-- The first WhatsApp with the project's photo and two buttons, and the panel's bot beside the CRM's own chat (docs/designs/whatsapp_bot_flow.md).
-- "Book a visit" opens the lead's booking page; "More details" starts the panel's bot, which asks for a project and calls whatsapp_result.
-- Off until fms_enquiry_photo is in messaging_connections.wa_templates and messaging_connections.wa_bot is set.
-- Rollback: run private.send_message from 20261224000200_email_design.sql, public.whatsapp_result from 20261221000200_chatbot_and_landing_booking.sql,
-- private.apply_contact_result from 20261223000300_visit_next_step.sql, private.whatsapp_chat and private.whatsapp_message from
-- 20261223000800_messages_and_whatsapp.sql again (as create or replace); then alter table public.messaging_connections drop column wa_bot.

-- The panel's bot is running: it has the taps, the greetings and the project cards; the CRM's chat keeps the typed words about a visit, STOP and START.
alter table public.messaging_connections add column wa_bot boolean not null default false;

-- Copied from 20261224000200_email_design.sql; new: the welcome goes out with the photo and the buttons when that template is set up, and
-- otherwise as before. testOnly keeps it to the test numbers while the projects are placeholders.
create or replace function private.send_message(p_lead uuid, p_channel text, p_template text, p_extra jsonb default '{}') returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  msg public.messages;
  l public.leads; b public.businesses; k public.messaging_connections; m jsonb; mid uuid; why text;
  visit uuid; panel jsonb; body jsonb; proj public.projects; link text; entry jsonb; photo boolean;
begin
  visit := nullif(p_extra ->> 'visitId', '')::uuid;  -- not above: an error up there is not caught below
  select * into l from public.leads where id = p_lead;
  select * into b from public.businesses where id = l.business_id;
  select * into k from public.messaging_connections where business_id = l.business_id;
  m := private.message_content(p_template, l, p_extra);
  if m is null or (p_channel = 'email' and m ->> 'subject' is null) then return; end if;
  if (p_channel = 'whatsapp' and k.wa_secret_id is null) or (p_channel = 'email' and k.email_secret_id is null) then return; end if;
  select * into proj from public.projects where id = (m ->> 'project')::uuid;
  entry := k.wa_templates -> 'fms_enquiry_photo';
  photo := p_template = 'welcome' and p_channel = 'whatsapp' and k.wa_mode = 'api' and entry is not null and proj.photo_url is not null and k.site_url is not null
    and (not coalesce((entry ->> 'testOnly')::boolean, false) or l.phone_e164 = any (b.test_numbers));
  if photo then
    m := m || jsonb_build_object('wa', 'fms_enquiry_photo', 'text', (m ->> 'text') || ' Pick a time to visit, or ask for more details, with the buttons below.' || coalesce(E'\n\n' || proj.photo_note, ''));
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
    if photo then  -- button 0 is "More details"; the platform sends its words back when it is tapped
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

-- Copied from 20261223000300_visit_next_step.sql; new: the same result twice is one open task.
create or replace function private.apply_contact_result(p_lead uuid, p_result text, p_channel text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  l public.leads; who text := case p_channel when 'ai_call' then 'AI call' else 'WhatsApp' end; task text;
  due date := (now() at time zone 'Asia/Kolkata')::date;
  reason text := case p_result when 'budget_mismatch' then 'Budget does not match' when 'location_mismatch' then 'Location does not match'
                               when 'wrong_number' then 'Wrong number' when 'bought_elsewhere' then 'Bought elsewhere' end;
begin
  select * into l from public.leads where id = p_lead for update;
  if p_result = 'interested' and exists (select 1 from public.site_visits s where s.lead_id = l.id and s.status in ('scheduled', 'confirmed') and s.at >= now()) then
    update public.leads set last_activity_at = now() where id = l.id;  -- the visit is already booked: nothing to propose
  elsif p_result = 'interested' then
    task := who || ': interested. Propose a site visit';
    if l.stage in ('acquisition', 'awareness') and l.qualification <> 'not_qualified' then
      update public.leads set stage = 'qualification', next_step = 'Propose a site visit', last_activity_at = now() where id = l.id;
    else
      update public.leads set next_step = 'Propose a site visit', last_activity_at = now() where id = l.id;
    end if;
  elsif p_result in ('wrong_number', 'bought_elsewhere') then
    update public.leads set qualification = 'not_qualified', requirements = requirements || jsonb_build_object('closeReason', reason),
      last_activity_at = now() where id = l.id;
  else
    update public.leads set
      stage = case when l.stage = 'acquisition' and p_result <> 'unknown' then 'awareness' else stage end,
      communication = case when p_result = 'call_back' and p_channel = 'whatsapp' then 'callback_requested' else communication end,
      requirements = case when reason is null then requirements else requirements || jsonb_build_object('closeReason', reason) end,
      last_activity_at = now()
    where id = l.id;
    task := case p_result when 'call_back' then who || ': asked to be called back'
                          when 'not_interested' then who || ': not interested. Confirm before closing'
                          when 'budget_mismatch' then who || ': budget doesn''t match. Keep for another project?'
                          when 'location_mismatch' then who || ': location doesn''t match. Keep for another project?'
                          else 'AI call: outcome unclear. Listen to the recording' end;
    if p_result = 'call_back' then due := due + 1; end if;
  end if;
  if task is not null then
    perform private.task_once(l.id, task, null, due);
  end if;
end $$;

-- Copied from 20261221000200_chatbot_and_landing_booking.sql; new: a customer who looks at another project keeps their lead and salesperson, a
-- short project name is understood, and the answer to "interested" is a finished message with the project's page and the booking link.
create or replace function public.whatsapp_result(p_hook uuid, p_secret text, p_payload jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  k public.messaging_connections := private.whatsapp_hook(p_hook, p_secret); p public.projects; lead uuid; l public.leads;
  phone text := private.normalize_phone(p_payload ->> 'phone');
  res text := lower(btrim(coalesce(p_payload ->> 'result', '')));
  label text := case res when 'interested' then 'interested' when 'call_back' then 'asked for a call back'
    when 'not_interested' then 'not interested' when 'budget_mismatch' then 'budget doesn''t match'
    when 'location_mismatch' then 'location doesn''t match' when 'wrong_number' then 'wrong number' when 'bought_elsewhere' then 'bought elsewhere' end;
begin
  if k.business_id is null then return jsonb_build_object('result', 'refused'); end if;
  if nullif(btrim(coalesce(p_payload ->> 'project', '')), '') is not null then
    p := private.chat_project(k.business_id, p_payload ->> 'project');
    if p.id is null then  -- "Kharghar Horizon": a list on WhatsApp has no room for the whole name
      select x.* into p from public.projects x where x.id = (private.named_project(k.business_id, p_payload ->> 'project')).project;
    end if;
    if p.id is null then
      perform private.chat_log(k.business_id, p_payload, 'invalid', 'unknown_project');
      return private.unknown_project(k.business_id);
    end if;
  end if;
  if label is not null then
    perform pg_advisory_xact_lock(hashtext(k.business_id::text || phone));  -- the lock lead capture takes: two calls at once cannot make two leads
    if p.id is null then
      select x.id into lead from public.leads x where x.business_id = k.business_id and x.phone_e164 = phone order by x.created_at desc limit 1;
    else
      lead := private.chat_lead(k.business_id, p, phone, p_payload ->> 'name', false);
      if lead is null and res = 'interested' then  -- looking at another project is still the same customer; the booking page makes a second lead
        select x.id into lead from public.leads x where x.business_id = k.business_id and x.phone_e164 = phone
          and x.qualification <> 'not_qualified' and x.stage <> 'booking' order by x.created_at desc limit 1;
      end if;
      lead := coalesce(lead, private.chat_lead(k.business_id, p, phone, p_payload ->> 'name', true));
    end if;
  end if;
  if lead is null then
    perform private.chat_log(k.business_id, p_payload, 'invalid', case when label is null then 'result' else 'lead' end);
    return jsonb_build_object('result', 'invalid', 'text', 'Sorry, something went wrong. Please try again.');
  end if;
  select * into l from public.leads where id = lead;
  insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body)
  values (l.business_id, l.id, 'whatsapp', 'WhatsApp chatbot', 'WhatsApp chat: ' || label || case when res = 'interested' and p.id is not null then ' in ' || p.name else '' end, left(nullif(btrim(p_payload ->> 'note'), ''), 500));
  perform private.apply_contact_result(l.id, res, 'whatsapp');
  perform private.chat_log(k.business_id, p_payload, 'applied');
  if res = 'interested' and p.id is not null then  -- the bot sends this as it is
    return jsonb_build_object('result', 'applied', 'text', concat_ws(E'\n\n', '🏡 *' || p.name || '*' || coalesce(E'\n📍 ' || nullif(p.locality, ''), ''),
      E'📸 Homes, photos and details:\n' || p.website_url,
      case when l.qualification <> 'not_qualified' then E'📅 Pick a time to visit:\n' || k.site_url || '/visit/' || private.visit_link(l.id, p.id) end,
      '_' || p.photo_note || '_'));
  end if;
  return jsonb_build_object('result', 'applied', 'text', 'Thanks, we''ve noted that.');
end $$;

-- Copied from 20261223000800_messages_and_whatsapp.sql; new: beside the panel's bot (wa_bot) it does not answer greetings, and a new visit gets the
-- link of the booking page instead of a list of times.
create or replace function private.whatsapp_chat(k public.messaging_connections, p_hook uuid, p_secret text, p_phone text, p_name text, p_text text,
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
  elsif greets and not k.wa_bot and not p_new and l.qualification <> 'not_qualified' and l.stage not in ('site_visit', 'negotiation', 'booking')
      and old.id is null and (c.offered_at is null or c.offered_at < now() - interval '7 days') then
    select * into p from public.projects where id = own;
    lead_in := 'Hi ' || private.first_name(l.customer_name) || case when p.id is null then '! Which project would you like to visit?' else '! Would you like to visit ' || p.name || '? Free times:' end;
  else
    return false;
  end if;

  if a is null and p.id is not null and not moving and k.wa_bot and k.site_url is not null then  -- new visits are booked on the page
    if guess then perform private.chat_lead(k.business_id, p, p_phone, p_name, false); end if;
    select x.id into lead from public.leads x where x.business_id = k.business_id and x.phone_e164 = p_phone
      order by (x.project_id is not distinct from p.id) desc, x.created_at desc limit 1;
    a := jsonb_build_object('result', 'link', 'text', '📅 Pick a time to visit *' || p.name || E'*:\n' || k.site_url || '/visit/' || private.visit_link(lead, p.id));
  elsif a is null and p.id is null then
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
  return wish is not distinct from 'start' or a ->> 'result' = 'link' or a ->> 'result' in ('slots', 'projects', 'again', 'booked', 'slot_full', 'too_soon', 'outside_hours', 'has_visit')
    and (a ->> 'result' = 'booked' or a ->> 'result' = 'has_visit' or c.asked is not null);
end $$;

-- Copied from 20261223000800_messages_and_whatsapp.sql; new: beside the panel's bot a tap stays in the history without an answer or a task, except
-- "Talk to our team", which gets its own.
create or replace function private.whatsapp_message(k public.messaging_connections, p_hook uuid, p_secret text, v jsonb, msg jsonb) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  phone text := '+' || regexp_replace(coalesce(msg ->> 'from', ''), '\D', '', 'g'); kind text := coalesce(msg ->> 'type', '');
  typed text := nullif(btrim(coalesce(msg #>> '{text,body}', msg #>> '{button,text}', msg #>> '{interactive,button_reply,title}', msg #>> '{interactive,list_reply,title}')), '');
  said text := coalesce(typed, msg #>> array[kind, 'caption']); shown text := left(coalesce(typed, private.whatsapp_shown(msg)), 1000);
  t text := private.plain_text(said); wish text := private.stop_or_start(said); same text := 'Customer replied on WhatsApp: ';
  name text; l public.leads; p public.projects; named uuid; lead uuid; visitor uuid; active boolean; fresh boolean := false; chatted boolean := false;
  -- A tap on a button or a list is for the panel's bot.
  tapped boolean := k.wa_bot and kind in ('button', 'interactive');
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
