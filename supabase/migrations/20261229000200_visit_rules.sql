-- Who can be where: one salesperson is not booked at two projects at once (owner decision, 29 Dec 2026: "Block for customers, warn the team"), and a
-- resale property that is sold or on hold takes no visits.
-- * private.visit_clash says why nobody can host a visit then; null when somebody can. A visit lasts an hour. Visits at the same project do not
--   clash (one person shows both around); the limit of 2 an hour there stays.
-- * Customers are not offered such an hour and cannot book it. The AI call leaves a task. The CRM screen is told who is busy, and may book anyway.
-- * public.schedule_site_visit has a new last argument. Without it (the API before this change) it books as before.
-- Rollback: drop function public.schedule_site_visit(uuid, uuid, date, text, uuid, boolean), private.book_visit(uuid, uuid, timestamptz, uuid, text, text, text,
-- boolean, boolean), private.visit_slots(uuid, timestamptz, int, uuid), private.free_slots(uuid, uuid), private.visit_clash(uuid, uuid, timestamptz, uuid),
-- private.lead_host(uuid); then recreate private.visit_slots and private.book_visit from 20261221000100_visit_booking.sql, private.free_slots, private.booking_answer,
-- public.whatsapp_slots and public.landing_slots from 20261221000200_chatbot_and_landing_booking.sql, private.visits_follow_owner from 20261222000100_visit_reminders.sql,
-- public.schedule_site_visit and private.ai_call_visit from 20261223000900_calls_visits_follow_ups.sql, public.book_visit_link from 20261224000100_visit_links.sql, and
-- private.whatsapp_chat, public.open_visit_link and public.move_visit_link from 20261226000100_visit_confirmation.sql.

-- Why nobody can host a visit at this project then, as a sentence for the team; null when somebody can. Busy: an open visit at another project
-- that starts less than an hour before or after. A visit without a host still needs somebody, so it takes one of those who are free. Who
-- can host: the sales executives (everybody, in a business without any) and the person asked for.
create function private.visit_clash(p_business uuid, p_project uuid, p_at timestamptz, p_host uuid) returns text
language sql stable security definer set search_path = '' as $$
  with others as (select s.owner_id, s.project_id, s.at from public.site_visits s where s.business_id = p_business and s.project_id <> p_project
      and s.status in ('scheduled', 'confirmed') and s.at > p_at - interval '1 hour' and s.at < p_at + interval '1 hour'),
    team as (select o.id, o.role from public.profiles o where o.business_id = p_business and o.status = 'active'),
    hosts as (select t.id from team t where t.role = 'sales_executive' or t.id = p_host or not exists (select 1 from team x where x.role = 'sales_executive'))
  select case
    when not exists (select 1 from others) then null
    when p_host is not null and exists (select 1 from others o where o.owner_id = p_host) then
      (select h.full_name || ' already has a visit at ' || p.name || ' on ' || private.visit_label(o.at) from others o join public.projects p on p.id = o.project_id
        join public.profiles h on h.id = o.owner_id where o.owner_id = p_host order by o.at limit 1)
    when exists (select 1 from hosts) and (select count(*) from hosts h where not exists (select 1 from others o where o.owner_id = h.id))
      <= (select count(distinct o.project_id) from others o where o.owner_id is null) then 'Everyone on the team is needed at another visit then' end $$;

-- Who would host a visit of this lead.
create function private.lead_host(p_lead uuid) returns uuid language sql stable security definer set search_path = '' as $$
  select l.owner_id from public.leads l where l.id = p_lead $$;

-- Copied from 20261221000100_visit_booking.sql; new: p_host (null: not known yet), and an hour is free only when somebody can host and the property is for sale.
drop function private.visit_slots(uuid, timestamptz, int);
create function private.visit_slots(p_project uuid, p_from timestamptz default now(), p_days int default 7, p_host uuid default null)
returns table (slot_at timestamptz, label text, taken int, free boolean) language sql stable security definer set search_path = '' as $$
  select x.h at time zone 'Asia/Kolkata', to_char(x.h, 'Dy FMDD Mon, FMHH12 AM'), c.n,
         c.n < 2 and x.h at time zone 'Asia/Kolkata' >= now() + interval '1 hour' and private.can_offer(p_project)
           and private.visit_clash((select p.business_id from public.projects p where p.id = p_project), p_project, x.h at time zone 'Asia/Kolkata', p_host) is null
  from generate_series(0, greatest(p_days, 1) - 1) d
  cross join generate_series(10, 17) hh
  cross join lateral (select date_trunc('day', p_from at time zone 'Asia/Kolkata') + d * interval '1 day' + hh * interval '1 hour' as h) x
  cross join lateral (select count(*)::int as n from public.site_visits s where s.project_id = p_project
                        and s.status in ('scheduled', 'confirmed') and date_trunc('hour', s.at at time zone 'Asia/Kolkata') = x.h) c
  order by 1 $$;

drop function private.free_slots(uuid);
create function private.free_slots(p_project uuid, p_host uuid default null) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.slot_at, 'label', x.label) order by x.slot_at), '[]')
  from (select * from private.visit_slots(p_project, p_host => p_host) where free order by slot_at limit 10) x $$;

-- Copied from 20261221000100_visit_booking.sql; new results: 'not_available' (a resale property that is sold or on hold) and, for the screen and the AI call,
-- 'host_busy' (a customer reads that the time was taken). p_anyway: the team books although the person is busy.
drop function private.book_visit(uuid, uuid, timestamptz, uuid, text, text, text, boolean);
create or replace function private.book_visit(p_lead uuid, p_project uuid, p_at timestamptz, p_host uuid, p_via text, p_actor text,
  p_title text, p_public boolean, p_anyway boolean default false) returns table (result text, visit_id uuid)
language plpgsql volatile security definer set search_path = '' as $$
declare
  l public.leads; v public.site_visits; n int; via_screen boolean := p_via = 'Executive';
  hr timestamp := date_trunc('hour', p_at at time zone 'Asia/Kolkata');
  rank jsonb := '{"acquisition":0,"awareness":1,"qualification":2,"sales_conversation":3,"site_visit":4,"negotiation":5,"booking":6}';
begin
  select * into l from public.leads where id = p_lead;
  if l.qualification = 'not_qualified' then return query select 'not_a_fit', null::uuid; return; end if;
  if not private.can_offer(p_project) then return query select 'not_available', null::uuid; return; end if;
  if p_public and (p_at at time zone 'Asia/Kolkata' <> hr or extract(hour from hr) not between 10 and 17) then
    return query select 'outside_hours', null::uuid; return;
  end if;
  if p_public and p_at < now() + interval '1 hour' then return query select 'too_soon', null::uuid; return; end if;
  -- Always the lead first, then the business, so two bookings can never wait on each other.
  perform pg_advisory_xact_lock(hashtext('visit:' || p_lead));
  select s.* into v from public.site_visits s where s.lead_id = p_lead and s.project_id = p_project
    and s.status in ('scheduled', 'confirmed') and date_trunc('hour', s.at at time zone 'Asia/Kolkata') = hr;
  if v.id is not null then return query select 'booked', v.id; return; end if;
  if exists (select 1 from public.site_visits s where s.lead_id = p_lead and s.status in ('scheduled', 'confirmed') and s.at >= now()) then
    return query select 'has_visit', null::uuid; return;
  end if;
  -- One booking of a business at a time: the same person may be asked for at two projects at the same moment.
  perform pg_advisory_xact_lock(hashtext('visits:' || l.business_id));
  select count(*) into n from public.site_visits s where s.project_id = p_project
    and s.status in ('scheduled', 'confirmed') and date_trunc('hour', s.at at time zone 'Asia/Kolkata') = hr;
  if n >= 2 then return query select 'slot_full', null::uuid; return; end if;
  if not (via_screen and p_anyway) and private.visit_clash(l.business_id, p_project, p_at, p_host) is not null then
    return query select case when p_public then 'slot_full' else 'host_busy' end, null::uuid; return;
  end if;
  insert into public.site_visits (business_id, lead_id, project_id, at, owner_id, booked_via, created_by)
  values (l.business_id, p_lead, p_project, p_at, p_host, p_via, auth.uid()) returning * into v;
  insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title)
  values (l.business_id, p_lead, 'site_visit', auth.uid(),
          coalesce(p_actor, (select full_name from public.profiles where id = auth.uid()), 'System'), p_title);
  if (rank ->> l.stage)::int < 4 then update public.leads set stage = 'site_visit' where id = p_lead; end if;
  return query select 'booked', v.id;
end $$;

-- What a customer reads about a resale property that is sold or on hold.
create function private.gone_text(p public.projects) returns text language sql immutable set search_path = '' as $$
  select p.name || ' is no longer available. Our team will contact you about similar properties.' $$;

-- Copied from 20261221000200_chatbot_and_landing_booking.sql; new: the times when the lead's salesperson is free, and a property that is gone.
create or replace function private.booking_answer(p_result text, p_project public.projects, p_at timestamptz, p_lead uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare upcoming timestamptz;
begin
  if p_result = 'booked' then
    return jsonb_build_object('result', 'booked', 'slot', jsonb_build_object('id', p_at, 'label', private.visit_label(p_at)),
      'text', 'Your visit to ' || p_project.name || ' is booked for ' || private.visit_label(p_at) || '. See you there!');
  elsif p_result = 'has_visit' then
    select s.at into upcoming from public.site_visits s where s.lead_id = p_lead and s.status in ('scheduled', 'confirmed') and s.at >= now()
      order by s.at limit 1;
    return jsonb_build_object('result', 'has_visit', 'text', 'You already have a visit booked for ' || private.visit_label(upcoming)
      || '. To change it, ask to talk to our team.');
  elsif p_result = 'not_a_fit' then
    return jsonb_build_object('result', 'not_a_fit', 'text', 'Thank you. Our team will get in touch with you.');
  elsif p_result = 'not_available' then
    return jsonb_build_object('result', 'not_available', 'slots', '[]'::jsonb, 'text', private.gone_text(p_project));
  elsif p_result = 'slot_full' then
    return private.slots_answer('slot_full', private.free_slots(p_project.id, private.lead_host(p_lead)), 'Sorry, ' || private.visit_label(p_at) || ' was just taken. Free times:');
  end if;
  return private.slots_answer(p_result, private.free_slots(p_project.id, private.lead_host(p_lead)), 'That time isn''t available. Free times:');
end $$;

-- Copied from the same file; new: the same two things.
create or replace function public.whatsapp_slots(p_hook uuid, p_secret text, p_payload jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare k public.messaging_connections := private.whatsapp_hook(p_hook, p_secret); p public.projects; a jsonb;
begin
  if k.business_id is null then return jsonb_build_object('result', 'refused'); end if;
  p := private.chat_project(k.business_id, p_payload ->> 'project');
  if p.id is null then
    perform private.chat_log(k.business_id, p_payload, 'invalid', 'unknown_project');
    return private.unknown_project(k.business_id);
  end if;
  a := case when not private.can_offer(p.id) then private.booking_answer('not_available', p, null, null) else private.slots_answer('slots', private.free_slots(p.id,
    (select l.owner_id from public.leads l where l.business_id = k.business_id and l.phone_e164 = private.normalize_phone(p_payload ->> 'phone')
      order by l.project_id = p.id desc, l.created_at desc limit 1)), 'Free visit times at ' || p.name || ':') end || jsonb_build_object('project', p.name);
  perform private.chat_log(k.business_id, p_payload, 'slots', nullif(a ->> 'result', 'slots'));
  return a;
end $$;

create or replace function public.landing_slots(p_project uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare p public.projects;
begin
  if (private.landing_source(p_project)).id is null then return jsonb_build_object('result', 'refused'); end if;
  select * into p from public.projects where id = p_project;
  return case when private.can_offer(p.id) then private.slots_answer('slots', private.free_slots(p.id), 'Free visit times:') else private.booking_answer('not_available', p, null, null) end || jsonb_build_object('project', p.name,
    'facts', jsonb_build_object('name', p.name, 'locality', p.locality, 'city', p.city, 'possession', p.possession, 'reraId', p.rera_id,
      'amenities', to_jsonb(p.amenities),
      'configurations', coalesce((select jsonb_agg(distinct u.configuration) from public.unit_types u where u.project_id = p.id), '[]'),
      'unitTypes', coalesce((select jsonb_agg(jsonb_build_object('configuration', u.configuration, 'carpetSqft', u.carpet_sqft, 'price', u.price,
        'available', u.available) order by u.price) from public.unit_types u where u.project_id = p.id), '[]')));
end $$;

-- Copied from 20261223000900_calls_visits_follow_ups.sql; new: p_anyway false says who is busy (HOST_BUSY) instead of booking.
drop function public.schedule_site_visit(uuid, uuid, date, text, uuid);
create or replace function public.schedule_site_visit(p_lead uuid, p_project uuid, p_date date, p_time text, p_owner uuid, p_anyway boolean default true)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  l public.leads := private.editable_lead(p_lead);
  r record;
begin
  if l.qualification = 'not_qualified' then
    raise exception '% is marked “Not a fit”. Requalify before booking a visit.', l.customer_name using hint = 'NOT_A_FIT';
  end if;
  if p_date < (now() at time zone 'Asia/Kolkata')::date then raise exception 'Pick today or a later date' using hint = 'FIELD:date'; end if;
  if p_date > (now() at time zone 'Asia/Kolkata')::date + interval '1 year' then raise exception 'Pick a date within the next year' using hint = 'FIELD:date'; end if;
  if p_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Pick a time' using hint = 'FIELD:time'; end if;
  if (p_date + p_time::time) at time zone 'Asia/Kolkata' <= now() then raise exception 'Pick a later time' using hint = 'FIELD:time'; end if;
  if not exists (select 1 from public.projects p where p.id = p_project and p.business_id = l.business_id) then
    raise exception 'Pick one of your projects' using hint = 'FIELD:projectId';
  end if;
  if p_owner is not null and not exists (select 1 from public.profiles o where o.id = p_owner and o.business_id = l.business_id and o.status = 'active') then
    raise exception 'Pick an active team member' using hint = 'FIELD:ownerId';
  end if;
  select * into r from private.book_visit(p_lead, p_project, (p_date + p_time::time) at time zone 'Asia/Kolkata', coalesce(p_owner, l.owner_id),
    'Executive', null, 'Site visit booked for ' || to_char(p_date, 'YYYY-MM-DD') || ' at ' || p_time, false, p_anyway);
  if r.result = 'has_visit' then
    raise exception '% already has a visit booked. Change that one instead.', l.customer_name using hint = 'FIELD:leadId';
  elsif r.result = 'slot_full' then
    raise exception 'That hour already has 2 visits. Pick another time.' using hint = 'SLOT_FULL';
  elsif r.result = 'not_available' then
    raise exception 'This property is sold or on hold. Pick another one.' using hint = 'FIELD:projectId';
  elsif r.result = 'host_busy' then
    raise exception '%', private.visit_clash(l.business_id, p_project, (p_date + p_time::time) at time zone 'Asia/Kolkata', coalesce(p_owner, l.owner_id)) using hint = 'HOST_BUSY';
  end if;
  return r.visit_id;
end $$;

-- Copied from the same file; new: a task when nobody is free then, or the property is gone.
create or replace function private.ai_call_visit(p_call uuid, p_want text, p_ending boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  c public.ai_calls; l public.leads; v public.site_visits; want text := private.ai_call_text(p_want); at timestamptz; label text; old_label text; r record;
begin
  if want is null and p_ending then  -- the final report may leave out what the customer said during the call
    select private.ai_call_text(x.payload ->> 'site_visit_time') into want from public.ai_call_reports x
    where x.call_id = p_call and x.result = 'live' and private.ai_call_text(x.payload ->> 'site_visit_time') is not null order by x.received_at desc limit 1;
  end if;
  if want is null then return; end if;
  select * into c from public.ai_calls where id = p_call;
  select * into l from public.leads where id = c.lead_id;
  select * into v from public.site_visits s where s.lead_id = l.id and s.status in ('scheduled', 'confirmed') and s.at >= now() order by s.at limit 1;
  at := private.ai_visit_at(want);
  if at is null then
    if p_ending and v.id is null and l.qualification <> 'not_qualified' then
      perform private.task_once(l.id, 'Book the site visit the customer asked for on the AI call: ' || want, 'Book the site visit the customer asked for on the AI call');
    end if;
    return;
  end if;
  if v.at = at then return; end if;
  label := to_char(at at time zone 'Asia/Kolkata', 'DD Mon YYYY "at" HH12:MI AM');
  old_label := to_char(v.at at time zone 'Asia/Kolkata', 'DD Mon YYYY "at" HH12:MI AM');
  if v.id is not null and (v.booked_via <> 'AI call' or v.created_at < c.created_at) then  -- not booked on this call
    if p_ending then
      perform private.task_once(l.id, 'AI call: the customer asked for a visit on ' || label || ', but one is booked for ' || old_label || '. Check with them',
        'AI call: the customer asked for a visit on');
    end if;
    return;
  end if;
  if (at at time zone 'Asia/Kolkata')::time not between '09:00' and '19:00' or at > now() + interval '60 days' then
    if p_ending then
      perform private.task_once(l.id, 'AI call agreed a visit on ' || label || '. Check this time with the customer', 'AI call agreed a visit on');
    end if;
    return;
  end if;
  begin
    if v.id is not null then  -- another time on the same call: move the visit, as private.move_visit does it
      perform set_config('fms.moving', '1', true);
      update public.site_visits set status = 'cancelled' where id = v.id and status in ('scheduled', 'confirmed');
      perform set_config('fms.moving', '', true);
      -- The new visit leaves its own "assign one" task: not two.
      update public.lead_tasks set done = true where lead_id = l.id and not done and title = 'Site visit booked with no salesperson. Assign one';
    end if;
    select * into r from private.book_visit(l.id, l.project_id, at, coalesce(v.owner_id, l.owner_id), 'AI call', 'AI call',
      case when v.id is null then 'Site visit booked on the AI call for ' else 'Site visit moved on the AI call from ' || old_label || ' to ' end || label, false);
    if v.id is not null and r.result <> 'booked' then raise exception using errcode = 'FMS01'; end if;
  exception when sqlstate 'FMS01' then null;  -- undoes the cancel and its messages
  end;
  if p_ending and r.result in ('slot_full', 'not_a_fit', 'host_busy', 'not_available') then
    perform private.task_once(l.id, case r.result
      when 'slot_full' then 'AI call agreed a visit on ' || label || ', but that hour already has 2 visits. Offer another time'
      when 'host_busy' then 'AI call agreed a visit on ' || label || ', but nobody is free then. Offer another time'
      when 'not_available' then 'AI call agreed a visit on ' || label || ', but the property is sold or on hold. Suggest another one'
      else 'AI call agreed a visit on ' || label || ', but the lead is marked Not a fit. Check before booking' end, 'AI call agreed a visit on');
  end if;
exception when others then
  raise warning 'AI call visit booking skipped: %', sqlerrm;  -- the report itself still counts as applied
end $$;

-- Copied from 20261226000100_visit_confirmation.sql; new: resale properties are not in the list of projects, a property that is gone is said to be, and the
-- free times are those of the salesperson.
create or replace function private.whatsapp_chat(k public.messaging_connections, p_hook uuid, p_secret text, p_phone text, p_name text, p_text text,
  p_message_id text, p_new boolean) returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  b public.businesses; c public.whatsapp_chats; l public.leads; p public.projects; own uuid; named uuid; unclear boolean; old public.site_visits; moving boolean := false;
  a jsonb; s jsonb; lead uuid; t text := private.plain_text(p_text); wish text := private.stop_or_start(p_text); w record; guess boolean; n int; active boolean; greets boolean;
  today date := (now() at time zone 'Asia/Kolkata')::date; lead_in text; host uuid;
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

  if a is null and p.id is not null and not private.can_offer(p.id) then  -- a resale property that is sold or on hold: said once, and a person goes on
    a := jsonb_build_object('result', 'noted', 'text', private.gone_text(p)); moving := false;
  elsif a is null and moving and p.id is not null and k.wa_bot and k.site_url is not null then  -- visits are booked and moved on the page
    a := jsonb_build_object('result', 'link', 'text', '📅 Your visit to *' || p.name || '* is on ' || private.visit_label(old.at) || E'.\n\nPick a new time here:\n'
      || k.site_url || '/visit/' || private.visit_link(old.lead_id, p.id));
  elsif a is null and p.id is not null and not moving and k.wa_bot and k.site_url is not null then
    if guess then perform private.chat_lead(k.business_id, p, p_phone, p_name, false); end if;
    select x.id into lead from public.leads x where x.business_id = k.business_id and x.phone_e164 = p_phone
      order by (x.project_id is not distinct from p.id) desc, x.created_at desc limit 1;
    a := jsonb_build_object('result', 'link', 'text', '📅 Pick a time to visit *' || p.name || E'*:\n' || k.site_url || '/visit/' || private.visit_link(lead, p.id));
  elsif a is null and p.id is null then
    select jsonb_agg(jsonb_build_object('id', x.id, 'label', x.name) order by x.name) into s from public.projects x
      where x.business_id = k.business_id and x.kind = 'builder';  -- a resale property only comes up when they ask about it
    if s is null then return false; end if;
    a := jsonb_build_object('result', 'projects', 'text', coalesce(lead_in, 'Which project would you like to visit?') || E'\n' || private.slots_text(s) || E'\nReply with a number.');
  elsif a is null then  -- the project is known: its free times, on the day asked for if it has any
    if guess then perform private.chat_lead(k.business_id, p, p_phone, p_name, false); end if;  -- the customer has chosen: the lead moves there
    host := case when moving then old.owner_id else coalesce((select x.owner_id from public.leads x where x.business_id = k.business_id and x.phone_e164 = p_phone
      and x.project_id = p.id order by x.created_at desc limit 1), l.owner_id) end;
    if s is null and w.day is not null then
      select jsonb_agg(jsonb_build_object('id', v.slot_at, 'label', v.label) order by v.slot_at) into s from private.visit_slots(p.id, p_host => host) v
        where v.free and (v.slot_at at time zone 'Asia/Kolkata')::date = w.day;
      lead_in := case when s is null then 'There are no free times left on ' || to_char(w.day, 'Dy FMDD Mon') || '. Free times at ' || p.name || ':' else lead_in end;
    end if;
    a := private.slots_answer('slots', coalesce(s, private.free_slots(p.id, host)), coalesce(lead_in, 'Free visit times at ' || p.name || ':'));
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

-- Copied from the same file; new: the salesperson's free times, and gone: the text about a property that is sold or on hold.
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
  select coalesce(jsonb_agg(jsonb_build_object('id', s.slot_at, 'label', s.label) order by s.slot_at), '[]') into free from private.visit_slots(p.id,
    p_host => case when v.project_id = p.id then v.owner_id else l.owner_id end) s
    where s.free and (v.id is null or v.project_id <> p.id or s.slot_at <> v.at);
  update private.visit_links set opened_at = now() where code = k.code and opened_at is null;
  if found then
    insert into public.timeline_events (business_id, lead_id, kind, actor_name, title)
    values (l.business_id, l.id, 'note', 'Visit page', 'Opened the visit page for ' || p.name);
  end if;
  if free = '[]' and v.id is null and l.qualification <> 'not_qualified' then
    perform private.task_once(l.id, 'Wants to visit ' || p.name || case when private.can_offer(p.id) then ', but no time is free this week. Call to fix one'
      else ', which is not for sale now. Suggest another property' end, 'Wants to visit ' || p.name);
  end if;
  return facts || jsonb_build_object('result', 'ok', 'firstName', private.first_name(l.customer_name), 'phoneEnd', right(l.phone_e164, 2), 'slots', free, 'gone', case when not private.can_offer(p.id) then private.gone_text(p) end,
    'visit', case when v.id is not null then (select jsonb_build_object('project', x.name, 'label', private.visit_label(v.at), 'calendar', private.calendar_link(x, v.at), 'canMove', v.project_id = p.id) from public.projects x where x.id = v.project_id) end);
end $$;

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
    from private.visit_slots(p.id, p_host => v.owner_id) s where s.free and s.slot_at <> v.at));
end $$;

-- Copied from 20261224000100_visit_links.sql; new: the salesperson's free times.
create or replace function public.book_visit_link(p_code text, p_slot timestamptz) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare k private.visit_links; l public.leads; p public.projects; v public.site_visits; own uuid; r record; a jsonb;
begin
  select * into k from private.visit_links where code = p_code and expires_at >= now();
  select * into l from public.leads where id = k.lead_id;
  if l.id is null or p_slot is null or not exists (select 1 from public.businesses b where b.id = l.business_id and b.status = 'active') then
    return jsonb_build_object('result', 'refused');
  end if;
  select * into p from public.projects where id = k.project_id;
  -- One booking of a number at a time (the lock lead capture takes), so two cards tapped at once cannot book twice.
  perform pg_advisory_xact_lock(hashtext(l.business_id::text || l.phone_e164));
  v := private.coming_visit(l.business_id, l.phone_e164);
  if v.id is not null and (v.project_id <> p.id or v.at <> p_slot) then
    return jsonb_build_object('result', 'has_visit', 'visit', jsonb_build_object('project', (select x.name from public.projects x where x.id = v.project_id),
      'label', private.visit_label(v.at)));
  end if;
  if l.qualification = 'not_qualified' then return private.booking_answer('not_a_fit', p, p_slot, l.id); end if;

  own := case when v.id is not null then v.lead_id when l.project_id = p.id then l.id else private.chat_lead(l.business_id, p, l.phone_e164, null, false) end;
  if own is null then
    own := private.chat_lead(l.business_id, p, l.phone_e164, l.customer_name, true);
    if l.owner_id is not null then
      perform set_config('fms.flow', '1', true);  -- made by us, not an edit: no "Updated lead" line
      update public.leads set owner_id = l.owner_id where id = own and owner_id is distinct from l.owner_id;
      perform set_config('fms.flow', '', true);
    end if;
  end if;
  select * into r from private.book_visit(own, p.id, p_slot, (select x.owner_id from public.leads x where x.id = own), 'WhatsApp', 'Visit page',
    'Site visit booked on the visit page for ' || private.visit_label(p_slot), true);
  a := private.booking_answer(r.result, p, p_slot, own);
  if r.result = 'booked' then
    return a || jsonb_build_object('messaged', exists (select 1 from public.messages m where m.site_visit_id = r.visit_id and m.channel = 'whatsapp'
      and m.template = 'site_visit' and m.status in ('sending', 'sent', 'delivered', 'read')));
  end if;
  return a || jsonb_build_object('slots', (select coalesce(jsonb_agg(jsonb_build_object('id', s.slot_at, 'label', s.label) order by s.slot_at), '[]')
    from private.visit_slots(p.id, p_host => private.lead_host(own)) s where s.free));
end $$;

-- Copied from 20261222000100_visit_reminders.sql; new: a task when the new salesperson is already at another project then.
create or replace function private.visits_follow_owner() returns trigger language plpgsql security definer set search_path = '' as $$
declare v public.site_visits;
begin
  for v in select * from public.site_visits s where s.lead_id = new.id and s.status in ('scheduled', 'confirmed') and s.at > now()
             and s.owner_id is not distinct from old.owner_id loop
    if v.owner_id is not null then perform private.mail_host(v, true); end if;
    update public.site_visits set owner_id = new.owner_id where id = v.id returning * into v;
    perform private.mail_host(v, false);
    if v.owner_id is not null and exists (select 1 from public.site_visits o where o.owner_id = v.owner_id and o.project_id <> v.project_id
        and o.status in ('scheduled', 'confirmed') and o.at > v.at - interval '1 hour' and o.at < v.at + interval '1 hour') then
      perform private.visit_task(v, 'Two site visits at the same time on ' || private.visit_label(v.at) || '. Move one, or ask a colleague');
    end if;
  end loop;
  return null;
end $$;

revoke all on function private.visit_clash(uuid, uuid, timestamptz, uuid), private.lead_host(uuid), private.visit_slots(uuid, timestamptz, int, uuid), private.free_slots(uuid, uuid),
  private.book_visit(uuid, uuid, timestamptz, uuid, text, text, text, boolean, boolean), private.gone_text(public.projects) from public, anon, authenticated;
revoke all on function public.schedule_site_visit(uuid, uuid, date, text, uuid, boolean) from public, anon;
grant execute on function public.schedule_site_visit(uuid, uuid, date, text, uuid, boolean) to authenticated;
