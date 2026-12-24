-- The visit confirmation as a WhatsApp with the project's photo, the place, day and time, and two buttons (docs/designs/whatsapp_bot_flow.md).
-- "Change time" opens the customer's visit page, which can now move the visit; "Add to calendar" opens Google Calendar through the site's /calendar/<code>. The chat's own answers lose the long calendar link.
-- The reminders and the cancellation get buttons too, and RESCHEDULE is answered with the page's link while the panel's bot is on.
-- Each new message waits until its template is in messaging_connections.wa_templates.
-- Rollback: drop function public.move_visit_link(text, timestamptz), private.move_visit(public.site_visits, public.projects, timestamptz, text);
-- run private.send_message, private.whatsapp_chat and private.whatsapp_message from 20261225000100_photo_message_and_bot.sql, public.whatsapp_book from 20261222000200_whatsapp_visit_messages.sql,
-- private.move_visit from 20261223000500_whatsapp_reschedule.sql and public.open_visit_link from 20261224000100_visit_links.sql again
-- (as create or replace).

-- Copied from 20261225000100_photo_message_and_bot.sql; new: the visit confirmation has a photo version too, and the two reminders and
-- the cancellation a version with buttons, under the same conditions.
create or replace function private.send_message(p_lead uuid, p_channel text, p_template text, p_extra jsonb default '{}') returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  msg public.messages;
  l public.leads; b public.businesses; k public.messaging_connections; m jsonb; mid uuid; why text;
  visit uuid; panel jsonb; body jsonb; proj public.projects; link text; entry jsonb; photo boolean; rich boolean; look text; place text; day text;
begin
  visit := nullif(p_extra ->> 'visitId', '')::uuid;  -- not above: an error up there is not caught below
  select * into l from public.leads where id = p_lead;
  select * into b from public.businesses where id = l.business_id;
  select * into k from public.messaging_connections where business_id = l.business_id;
  m := private.message_content(p_template, l, p_extra);
  if m is null or (p_channel = 'email' and m ->> 'subject' is null) then return; end if;
  if (p_channel = 'whatsapp' and k.wa_secret_id is null) or (p_channel = 'email' and k.email_secret_id is null) then return; end if;
  select * into proj from public.projects where id = (m ->> 'project')::uuid;
  look := case p_template when 'welcome' then 'fms_enquiry_photo' when 'site_visit' then 'fms_visit_booked_photo' when 'visit_tomorrow' then 'fms_visit_tomorrow_buttons'
    when 'visit_soon' then 'fms_visit_soon_buttons' when 'visit_cancelled' then 'fms_visit_cancelled_buttons' end;
  entry := k.wa_templates -> look;
  photo := p_template in ('welcome', 'site_visit');
  rich := p_channel = 'whatsapp' and k.wa_mode = 'api' and entry is not null and proj.id is not null and (proj.photo_url is not null or not photo) and k.site_url is not null
    and (not coalesce((entry ->> 'testOnly')::boolean, false) or l.phone_e164 = any (b.test_numbers));
  if rich and p_template = 'site_visit' then
    place := coalesce(nullif(concat_ws(', ', nullif(proj.locality, ''), nullif(proj.city, '')), ''), proj.name);  -- WhatsApp refuses an empty value
    select to_char(v.at at time zone 'Asia/Kolkata', 'Dy, DD Mon YYYY') into day from public.site_visits v where v.id = visit;
    m := m || jsonb_build_object('wa', look, 'params', jsonb_build_array(m #> '{params,0}', m #> '{params,1}', place, day, m #> '{params,3}'),
      'text', 'Hi ' || (m #>> '{params,0}') || E', your site visit is booked ✅\n\n🏡 ' || proj.name || E'\n📍 ' || place || E'\n📅 ' || day || E'\n⏰ ' || (m #>> '{params,3}')
        || E'\n\nOur team will meet you there and show you around. See you soon! 😊' || coalesce(E'\n\n' || proj.photo_note, ''));
  elsif rich and not photo then
    m := m || jsonb_build_object('wa', look, 'text', 'Hi ' || (m #>> '{params,0}') || case p_template when 'visit_tomorrow' then ', your site visit is coming up 😊'
        when 'visit_soon' then ', see you today! 👋' else ', your site visit is cancelled.' end || E'\n\n🏡 ' || proj.name
      || case when p_template = 'visit_soon' then E'\n⏰ ' || (m #>> '{params,2}') else E'\n📅 ' || (m #>> '{params,2}') || E'\n⏰ ' || (m #>> '{params,3}') end);
  elsif rich then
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
    if rich then  -- each link button gets the customer's code; the other buttons ("More details", "Running late") only send their words back
      body := jsonb_set(body, '{template,components}', case when photo then jsonb_build_array(jsonb_build_object('type', 'header', 'parameters',
          jsonb_build_array(jsonb_build_object('type', 'image', 'image', jsonb_build_object('link', proj.photo_url))))) else '[]' end
        || (body #> '{template,components}') || (select jsonb_agg(jsonb_build_object('type', 'button', 'sub_type', 'url', 'index', i, 'parameters',
          jsonb_build_array(jsonb_build_object('type', 'text', 'text', private.visit_link(l.id, proj.id)))) order by i)
          from unnest(case when p_template in ('site_visit', 'visit_tomorrow') then array['0', '1'] when p_template = 'visit_cancelled' then array['0'] else array['1'] end) i));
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

-- Copied from 20261225000100_photo_message_and_bot.sql; new: with the panel's bot on, who wants another time gets the page's link instead of a
-- numbered list; and "running late" is answered.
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
  elsif t ~ '\mrunning (a (bit|little) )?late\M' and exists (select 1 from public.site_visits v join public.leads x on x.id = v.lead_id where x.business_id = k.business_id
      and x.phone_e164 = p_phone and v.status in ('scheduled', 'confirmed') and v.at between now() - interval '2 hours' and now() + interval '6 hours') then
    a := jsonb_build_object('result', 'noted', 'text', 'Thank you for telling us 👍 We are letting our team know.');  -- and the salesperson gets the task
  elsif w.negated or t ~ '\m(cancel|change|reschedule)\M' then
    return false;
  elsif w.wants or (active and not w.other and (named is not null or unclear or w.day is not null or (w.hour is not null and w.alone and c.asked = 'slot')))
      -- Our own messages ask for "a day that suits you". A buyer's day is for signing.
      or (w.day is not null and w.alone and not p_new and old.id is null and l.qualification <> 'not_qualified' and l.stage <> 'booking') then
    select * into p from public.projects x where x.business_id = k.business_id and x.id = coalesce(named, case when not unclear then own end);
    if old.id is not null and k.wa_bot and k.site_url is not null then  -- the page shows that visit and moves it
      select * into p from public.projects where id = old.project_id; moving := true;
    elsif old.id is not null then
      a := jsonb_build_object('result', 'has_visit', 'text', 'You already have a visit booked for ' || private.visit_label(old.at) || '. To change it, reply RESCHEDULE.');
    end if;
  elsif greets and not k.wa_bot and not p_new and l.qualification <> 'not_qualified' and l.stage not in ('site_visit', 'negotiation', 'booking')
      and old.id is null and (c.offered_at is null or c.offered_at < now() - interval '7 days') then
    select * into p from public.projects where id = own;
    lead_in := 'Hi ' || private.first_name(l.customer_name) || case when p.id is null then '! Which project would you like to visit?' else '! Would you like to visit ' || p.name || '? Free times:' end;
  else
    return false;
  end if;

  if a is null and moving and p.id is not null and k.wa_bot and k.site_url is not null then  -- visits are booked and moved on the page
    a := jsonb_build_object('result', 'link', 'text', '📅 Your visit to *' || p.name || '* is on ' || private.visit_label(old.at) || E'.\n\nPick a new time here:\n'
      || k.site_url || '/visit/' || private.visit_link(old.lead_id, p.id));
  elsif a is null and p.id is not null and not moving and k.wa_bot and k.site_url is not null then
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

-- Copied from 20261225000100_photo_message_and_bot.sql; new: a tap on "Running late" is answered here, not by the panel's bot.
create or replace function private.whatsapp_message(k public.messaging_connections, p_hook uuid, p_secret text, v jsonb, msg jsonb) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  phone text := '+' || regexp_replace(coalesce(msg ->> 'from', ''), '\D', '', 'g'); kind text := coalesce(msg ->> 'type', '');
  typed text := nullif(btrim(coalesce(msg #>> '{text,body}', msg #>> '{button,text}', msg #>> '{interactive,button_reply,title}', msg #>> '{interactive,list_reply,title}')), '');
  said text := coalesce(typed, msg #>> array[kind, 'caption']); shown text := left(coalesce(typed, private.whatsapp_shown(msg)), 1000);
  t text := private.plain_text(said); wish text := private.stop_or_start(said); same text := 'Customer replied on WhatsApp: ';
  name text; l public.leads; p public.projects; named uuid; lead uuid; visitor uuid; active boolean; fresh boolean := false; chatted boolean := false;
  -- A tap on a button or a list is for the panel's bot, except "Running late" under our reminder.
  tapped boolean := k.wa_bot and kind in ('button', 'interactive') and t is distinct from 'running late';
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
