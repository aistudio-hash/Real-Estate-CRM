-- Site visits booked inside WhatsApp, run by the FMS itself (the panel's chatbot can't call the FMS). A customer who asks
-- for a visit, or answers our message with a greeting or a yes, gets the free times as a numbered list, sends a number,
-- and the visit is booked. A day name ("Saturday") lists that day; without a known project the chat asks which one.
-- Everything else ("cancel", "not now", a question) stays with the salesperson, with a task, as before.
-- Off until messaging_connections.wa_chat is set. It answers only when the FMS sends WhatsApp directly (wa_mode 'api') and
-- the sending mode allows that number; it never writes first, and answers one number at most 30 times a day.
-- Rollback: recreate public.receive_whatsapp_event from 20261217000100_whatsapp_webhook.sql; drop functions
-- private.whatsapp_chat(public.messaging_connections, uuid, text, text, text, text, text),
-- private.whatsapp_text(public.messaging_connections, text, uuid, text); drop table public.whatsapp_chats;
-- alter table public.messaging_connections drop column wa_chat; delete from public.messages where template = 'chat';
-- recreate messages_once_lead_idx from 20261221000100_visit_booking.sql.

alter table public.messaging_connections add column wa_chat boolean not null default false;

-- A chat sends many messages to one lead: the "once per lead" rule is for the automatic steps only.
drop index public.messages_once_lead_idx;
create unique index messages_once_lead_idx on public.messages (lead_id, channel, template)
  where status <> 'skipped' and site_visit_id is null and template <> 'chat';

-- What a number means in each customer's chat: the list we last sent them.
create table public.whatsapp_chats (
  business_id uuid not null references public.businesses on delete cascade,
  phone_e164 text not null,
  project_id uuid references public.projects on delete cascade,
  asked text check (asked in ('project', 'slot')),  -- null: a number answers nothing
  options jsonb not null default '[]',              -- [{id, label}], in the order they were numbered
  offered_at timestamptz,
  last_message_id text,
  replies int not null default 0,
  replies_since timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (business_id, phone_e164)
);
create index whatsapp_chats_project_id_idx on public.whatsapp_chats (project_id);
alter table public.whatsapp_chats enable row level security;
revoke all on public.whatsapp_chats from anon, authenticated;

-- A plain message, allowed because the customer wrote first (WhatsApp's 24-hour window). On the lead's history when there is one.
create function private.whatsapp_text(k public.messaging_connections, p_phone text, p_lead uuid, p_text text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare secret text; req bigint;
begin
  select decrypted_secret into secret from vault.decrypted_secrets where decrypted_secrets.id = k.wa_secret_id;
  req := net.http_post(url := k.wa_api_url || '/' || k.wa_phone_number_id || '/messages',
    headers := jsonb_build_object('Authorization', 'Bearer ' || secret, 'Content-Type', 'application/json'),
    body := jsonb_build_object('messaging_product', 'whatsapp', 'recipient_type', 'individual', 'to', ltrim(p_phone, '+'), 'type', 'text',
      'text', jsonb_build_object('body', p_text, 'preview_url', false)),
    timeout_milliseconds := 15000);
  if p_lead is null then return; end if;
  insert into public.messages (business_id, lead_id, channel, template, status, request_id) values (k.business_id, p_lead, 'whatsapp', 'chat', 'sending', req);
  insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body, at)
  values (k.business_id, p_lead, 'whatsapp', 'Automation', 'WhatsApp sent: Visit chat', p_text, clock_timestamp());  -- after the customer's line
end $$;

-- Answers one customer message. True when it needs nobody: the caller then leaves no task.
create function private.whatsapp_chat(k public.messaging_connections, p_hook uuid, p_secret text, p_phone text, p_name text, p_text text,
  p_message_id text) returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  b public.businesses; c public.whatsapp_chats; l public.leads; p public.projects; named uuid; upcoming uuid; a jsonb; s jsonb; lead uuid;
  t text := lower(btrim(coalesce(p_text, ''))); n int; active boolean; wants boolean; greets boolean;
  today date := (now() at time zone 'Asia/Kolkata')::date; day date; lead_in text;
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
  select v.lead_id into upcoming from public.site_visits v join public.leads x on x.id = v.lead_id
    where x.business_id = k.business_id and x.phone_e164 = p_phone and v.status in ('scheduled', 'confirmed') and v.at >= now() order by v.at limit 1;
  -- A project named in full, or by a first word that only one project has ("altair").
  select x.id into named from public.projects x where x.business_id = k.business_id and position(lower(x.name) in t) > 0 order by length(x.name) desc limit 1;
  if named is null then
    select case when count(*) = 1 then min(x.id::text)::uuid end into named from public.projects x
      where x.business_id = k.business_id and lower(split_part(x.name, ' ', 1)) = any (regexp_split_to_array(t, '[^[:alnum:]]+'));
  end if;
  day := case when t ~ '\mtoday\M' then today when t ~ '\mday after tomorrow\M' then today + 2 when t ~ '\mtomorrow\M' then today + 1
    else (select today + i from generate_series(0, 6) i where t ~ ('\m(' || to_char(today + i, 'dy') || '|' || to_char(today + i, 'FMday') || ')\M') order by i limit 1) end;

  active := c.asked is not null and c.offered_at > now() - interval '1 day';
  n := (regexp_match(t, '^(?:no\.?|number|option)?\s*#?\s*(\d{1,2})\s*[.)]?$'))[1]::int;
  wants := t ~ '\m(visit|visits|appointment|appointments|book|schedule|slot|slots)\M';
  greets := t ~ '^(hi+|hello|hey|hlo|namaste|good (morning|afternoon|evening)|yes|yeah|yep|ya|ok|okay|sure|interested|i am interested|i''?m interested)( (there|sir|madam|team|please|pls))?[ .!👋🙏]*$';

  if active and n is not null then
    if n not between 1 and jsonb_array_length(c.options) then
      a := jsonb_build_object('result', 'again', 'text', 'Please reply with a number from 1 to ' || jsonb_array_length(c.options) || '.');
    elsif c.asked = 'project' then
      select * into p from public.projects where id = (c.options -> (n - 1) ->> 'id')::uuid and business_id = k.business_id;
    else
      select * into p from public.projects where id = c.project_id;
      a := public.whatsapp_book(p_hook, p_secret, jsonb_build_object('phone', p_phone, 'name', p_name, 'project', p.id, 'slot', c.options -> (n - 1) ->> 'id'));
    end if;
  elsif t ~ '\m(cancel|change|reschedule|not|no|dont|don.t|cant|can.t|cannot)\M' then
    return false;
  elsif wants or (active and (named is not null or day is not null)) then
    select * into p from public.projects x where x.business_id = k.business_id and x.id = coalesce(named, case when active then c.project_id end, l.project_id);
    if upcoming is not null then
      a := private.booking_answer('has_visit', p, null, upcoming);
    elsif p.id is null then
      select jsonb_agg(jsonb_build_object('id', x.id, 'label', x.name) order by x.name) into s from public.projects x where x.business_id = k.business_id;
      if s is null then return false; end if;
      a := jsonb_build_object('result', 'projects', 'text', 'Which project would you like to visit?' || E'\n' || private.slots_text(s) || E'\nReply with a number.');
    end if;
  elsif greets and l.id is not null and l.qualification <> 'not_qualified' and l.stage not in ('site_visit', 'negotiation', 'booking')
      and upcoming is null and (c.offered_at is null or c.offered_at < now() - interval '7 days') then
    select * into p from public.projects where id = l.project_id;
    lead_in := 'Hi ' || split_part(l.customer_name, ' ', 1) || '! Would you like to visit ' || p.name || '? Free times:';
  else
    return false;
  end if;

  if a is null then  -- the project is known: its free times, on the day asked for if it has any
    if day is not null then
      select jsonb_agg(jsonb_build_object('id', v.slot_at, 'label', v.label) order by v.slot_at) into s from private.visit_slots(p.id) v
        where v.free and (v.slot_at at time zone 'Asia/Kolkata')::date = day;
      lead_in := case when s is null then 'There are no free times left on ' || to_char(day, 'Dy FMDD Mon') || '. Free times at ' || p.name || ':' end;
    end if;
    a := private.slots_answer('slots', coalesce(s, private.free_slots(p.id)), coalesce(lead_in, 'Free visit times at ' || p.name || ':'));
    if a ->> 'result' = 'slots' then a := a || jsonb_build_object('text', (a ->> 'text') || E'\nFor another day, send its name, like Saturday.'); end if;
  end if;

  if a ->> 'result' = 'projects' then c.asked := 'project'; c.options := s; c.project_id := null; c.offered_at := now();
  elsif jsonb_array_length(coalesce(a -> 'slots', '[]')) > 0 then c.asked := 'slot'; c.options := a -> 'slots'; c.project_id := p.id; c.offered_at := now();
  elsif a ->> 'result' <> 'again' then c.asked := null; c.options := '[]'; end if;
  update public.whatsapp_chats set asked = c.asked, options = c.options, project_id = c.project_id, offered_at = c.offered_at,
    last_message_id = coalesce(p_message_id, last_message_id), replies = c.replies + 1, replies_since = c.replies_since, updated_at = now()
  where business_id = k.business_id and phone_e164 = p_phone;

  -- "A salesperson will call you": a new customer becomes a lead with a task (the caller leaves the task for a known lead).
  if a ->> 'result' = 'no_slots' and l.id is null then
    lead := private.chat_lead(k.business_id, p, p_phone, p_name, true);
    insert into public.lead_tasks (business_id, lead_id, title, due) values (k.business_id, lead, 'WhatsApp chat: wants a visit, no free times. Call back', today);
  end if;
  select x.id into lead from public.leads x where x.business_id = k.business_id and x.phone_e164 = p_phone
    order by (x.project_id is not distinct from p.id) desc, x.created_at desc limit 1;
  perform private.whatsapp_text(k, p_phone, lead, a ->> 'text');
  return a ->> 'result' in ('slots', 'projects', 'again', 'booked', 'slot_full', 'too_soon', 'outside_hours', 'has_visit')
    and (a ->> 'result' = 'booked' or a ->> 'result' = 'has_visit' or c.asked is not null);
end $$;

revoke all on function private.whatsapp_text(public.messaging_connections, text, uuid, text),
  private.whatsapp_chat(public.messaging_connections, uuid, text, text, text, text, text) from public, anon, authenticated;

-- Copied from 20261217000100_whatsapp_webhook.sql; new: the chat answers first, and a tapped list row is read too.
create or replace function public.receive_whatsapp_event(p_hook uuid, p_secret text, p_payload jsonb) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare k public.messaging_connections; ev uuid; v jsonb; s jsonb; msg jsonb; phone text; l public.leads; body text; n int := 0; chatted boolean;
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
        update public.messages set status = s ->> 'status'
        where business_id = k.business_id and provider_ref = s ->> 'id' and s ->> 'status' in ('delivered', 'read', 'failed')
          and not (status = 'read' and s ->> 'status' = 'delivered');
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
