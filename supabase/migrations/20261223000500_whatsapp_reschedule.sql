-- A customer moves their own visit inside WhatsApp: "reschedule", "postpone" or "change the time" lists the free times,
-- and a number moves the visit. The old visit is cancelled and the new one booked in one step, so a time that was just
-- taken leaves the old visit as it was, and reminders and calendar entries follow the new time.
-- "Cancel", another project and questions still go to the salesperson.
-- Rollback: recreate private.whatsapp_chat from 20261223000400_whatsapp_visit_chat.sql and private.journey_visit_cancelled
-- from 20261222000100_visit_reminders.sql; drop function private.move_visit(public.site_visits, public.projects, timestamptz);
-- alter table public.whatsapp_chats drop column moves_visit.

-- The visit the listed times are for, when the customer is moving one; null: a new visit.
alter table public.whatsapp_chats add column moves_visit uuid references public.site_visits on delete set null;
create index whatsapp_chats_moves_visit_idx on public.whatsapp_chats (moves_visit);

-- Copied from 20261222000100_visit_reminders.sql; new: no "cancelled" WhatsApp for a visit that is only moved.
create or replace function private.journey_visit_cancelled() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('fms.moving', true), '') <> '1' then perform private.visit_message(new, 'whatsapp', 'visit_cancelled'); end if;
  perform private.visit_message(new, 'email', 'visit_cancelled');
  perform private.mail_host(new, true);
  return null;
end $$;

-- Moves a visit to a free hour with the same lead and salesperson, or says why not and leaves it as it was.
create function private.move_visit(old public.site_visits, p public.projects, p_at timestamptz) returns jsonb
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
  return a || jsonb_build_object('text', replace(a ->> 'text', ' is booked for ', ' is moved to ') || E'\nAdd it to your calendar: ' || private.calendar_link(p, p_at));
end $$;

-- Copied from 20261223000400_whatsapp_visit_chat.sql; new: moving a visit, and "reply RESCHEDULE" to who has one.
-- Answers one customer message. True when it needs nobody: the caller then leaves no task.
create or replace function private.whatsapp_chat(k public.messaging_connections, p_hook uuid, p_secret text, p_phone text, p_name text, p_text text,
  p_message_id text) returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  b public.businesses; c public.whatsapp_chats; l public.leads; p public.projects; named uuid; old public.site_visits; moving boolean := false; a jsonb; s jsonb; lead uuid;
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
  -- A project named in full, or by a first word that only one project has ("altair").
  select x.id into named from public.projects x where x.business_id = k.business_id and position(lower(x.name) in t) > 0 order by length(x.name) desc limit 1;
  if named is null then
    select case when count(*) = 1 then min(x.id::text)::uuid end into named from public.projects x
      where x.business_id = k.business_id and lower(split_part(x.name, ' ', 1)) = any (regexp_split_to_array(t, '[^[:alnum:]]+'));
  end if;
  select v.* into old from public.site_visits v join public.leads x on x.id = v.lead_id
    where x.business_id = k.business_id and x.phone_e164 = p_phone and v.status in ('scheduled', 'confirmed') and v.at >= now()
    order by (v.project_id is not distinct from named) desc, (v.id is not distinct from c.moves_visit) desc, v.at limit 1;
  day := case when t ~ '\mtoday\M' then today when t ~ '\mday after tomorrow\M' then today + 2 when t ~ '\mtomorrow\M' then today + 1
    else (select today + i from generate_series(0, 6) i where t ~ ('\m(' || to_char(today + i, 'dy') || '|' || to_char(today + i, 'FMday') || ')\M') order by i limit 1) end;

  active := c.asked is not null and c.offered_at > now() - interval '1 day';
  n := (regexp_match(t, '^(?:no\.?|number|option)?\s*#?\s*(\d{1,2})\s*[.)]?$'))[1]::int;
  wants := t ~ '\m(visit|visits|appointment|appointments|book|schedule|slot|slots)\M';
  greets := t ~ '^(hi+|hello|hey|hlo|namaste|good (morning|afternoon|evening)|yes|yeah|yep|ya|ok|okay|sure|interested|i am interested|i''?m interested)( (there|sir|madam|team|please|pls))?[ .!👋🙏]*$';

  -- "Reschedule", "postpone", "change the time": new times for the visit they have. At another project, a person decides.
  moving := old.id is not null and (named is null or named = old.project_id) and t !~ '\m(cancel|dont|don.t|do not)\M'
    and (t ~ '\m(re[ -]?s(c|h|ch)[a-z]*d[a-z]*l[a-z]*|postpone[a-z]*|prepone[a-z]*)\M' or t ~ '^(yes,? )?change[ .!]*$'
      or t ~ '\m(change|move(?! in)|shift)\M.*\m(visit|time|timing|date|day|slot|appointment|booking|it)\M'
      or (active and c.moves_visit = old.id and (n is not null or (day is not null and t !~ '\m(not|cant|can.t|cannot)\M'))));

  if active and n is not null then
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
  elsif t ~ '\m(cancel|change|reschedule|not|no|dont|don.t|cant|can.t|cannot)\M' then
    return false;
  elsif wants or (active and (named is not null or day is not null)) then
    select * into p from public.projects x where x.business_id = k.business_id and x.id = coalesce(named, case when active then c.project_id end, l.project_id);
    if old.id is not null then
      a := jsonb_build_object('result', 'has_visit', 'text', 'You already have a visit booked for ' || private.visit_label(old.at) || '. To change it, reply RESCHEDULE.');
    elsif p.id is null then
      select jsonb_agg(jsonb_build_object('id', x.id, 'label', x.name) order by x.name) into s from public.projects x where x.business_id = k.business_id;
      if s is null then return false; end if;
      a := jsonb_build_object('result', 'projects', 'text', 'Which project would you like to visit?' || E'\n' || private.slots_text(s) || E'\nReply with a number.');
    end if;
  elsif greets and l.id is not null and l.qualification <> 'not_qualified' and l.stage not in ('site_visit', 'negotiation', 'booking')
      and old.id is null and (c.offered_at is null or c.offered_at < now() - interval '7 days') then
    select * into p from public.projects where id = l.project_id;
    lead_in := 'Hi ' || split_part(l.customer_name, ' ', 1) || '! Would you like to visit ' || p.name || '? Free times:';
  else
    return false;
  end if;

  if a is null then  -- the project is known: its free times, on the day asked for if it has any
    if day is not null then
      select jsonb_agg(jsonb_build_object('id', v.slot_at, 'label', v.label) order by v.slot_at) into s from private.visit_slots(p.id) v
        where v.free and (v.slot_at at time zone 'Asia/Kolkata')::date = day;
      lead_in := case when s is null then 'There are no free times left on ' || to_char(day, 'Dy FMDD Mon') || '. Free times at ' || p.name || ':' else lead_in end;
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

  -- "A salesperson will call you": a new customer becomes a lead with a task (the caller leaves the task for a known lead).
  if a ->> 'result' = 'no_slots' and l.id is null then
    lead := private.chat_lead(k.business_id, p, p_phone, p_name, true);
    insert into public.lead_tasks (business_id, lead_id, title, due) values (k.business_id, lead, 'WhatsApp chat: wants a visit, no free times. Call back', today);
  end if;
  if moving then lead := old.lead_id; else
  select x.id into lead from public.leads x where x.business_id = k.business_id and x.phone_e164 = p_phone
    order by (x.project_id is not distinct from p.id) desc, x.created_at desc limit 1;
  end if;
  perform private.whatsapp_text(k, p_phone, lead, a ->> 'text');
  return a ->> 'result' in ('slots', 'projects', 'again', 'booked', 'slot_full', 'too_soon', 'outside_hours', 'has_visit')
    and (a ->> 'result' = 'booked' or a ->> 'result' = 'has_visit' or c.asked is not null);
end $$;

revoke all on function private.move_visit(public.site_visits, public.projects, timestamptz) from public, anon, authenticated;
