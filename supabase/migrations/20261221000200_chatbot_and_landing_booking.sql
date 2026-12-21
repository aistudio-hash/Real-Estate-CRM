-- Visit booking, phase 2 (docs/designs/visit_booking.md): the database side of the WhatsApp chatbot and of booking on the
-- project landing pages. Everything books through private.book_visit (phase 1), so the 2-per-hour limit holds.
-- * Chat results: private.apply_contact_result holds the stage, fit, communication and task rules, shared by the AI call
--   (unchanged behaviour) and the panel chatbot (adds budget/location mismatch, wrong number, bought elsewhere).
-- * The panel chatbot's three calls, checked with the existing WhatsApp hook id and secret: whatsapp_slots (free times,
--   never makes a lead), whatsapp_book and whatsapp_result. Each answers JSON with a result code and a ready-to-send
--   sentence, and leaves one row in whatsapp_events.
-- * Landing pages: landing_slots (free times plus the project's public facts for the chat) and book_landing_visit.
-- * A lead made by these calls is quiet (no welcome message, no automatic AI call). WhatsApp leads come in through a
--   per-business "WhatsApp" lead source, made the first time it is needed.
-- Rollback: drop the functions created below; recreate private.apply_ai_call from 20261215000100_ai_calls.sql; restore
-- whatsapp_events_result_check from 20261216000100_messaging.sql and lead_sources_name_check from
-- 20261214000100_crocodial.sql (after deleting the 'WhatsApp' sources and the new event rows).

alter table public.whatsapp_events drop constraint whatsapp_events_result_check,
  add constraint whatsapp_events_result_check check (result in ('applied', 'ignored', 'refused', 'failed', 'slots', 'booked', 'not_booked', 'invalid'));
alter table public.lead_sources drop constraint lead_sources_name_check,
  add constraint lead_sources_name_check
  check (name in ('3D website', 'Meta Ads', '99acres', 'Google Ads', 'MagicBricks', 'Housing.com', 'Website chat', 'Crocodial', 'WhatsApp'));

-- ── Chat results ──
-- What a conversation's result does to the lead. p_channel 'ai_call' keeps exactly what AI calls did before.
create function private.apply_contact_result(p_lead uuid, p_result text, p_channel text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  l public.leads; who text := case p_channel when 'ai_call' then 'AI call' else 'WhatsApp' end; task text;
  due date := (now() at time zone 'Asia/Kolkata')::date;
  reason text := case p_result when 'budget_mismatch' then 'Budget does not match' when 'location_mismatch' then 'Location does not match'
                               when 'wrong_number' then 'Wrong number' when 'bought_elsewhere' then 'Bought elsewhere' end;
begin
  select * into l from public.leads where id = p_lead for update;
  if p_result = 'interested' then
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
    insert into public.lead_tasks (business_id, lead_id, title, due, owner_id) values (l.business_id, l.id, task, due, l.owner_id);
  end if;
end $$;

-- Copied from 20261215000100_ai_calls.sql; the stage and task part now lives in private.apply_contact_result.
create or replace function private.apply_ai_call(p_call uuid, p_outcome text, p_summary text, p_sentiment text, p_recording text, p_duration int)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare c public.ai_calls; l public.leads; label text;
begin
  select * into c from public.ai_calls where id = p_call for update;
  select * into l from public.leads where id = c.lead_id for update;
  label := case p_outcome when 'interested' then 'Interested' when 'call_back' then 'Call back later'
                          when 'not_interested' then 'Not interested' else 'Outcome unclear' end;
  update public.ai_calls set status = 'completed', outcome = p_outcome, summary = left(p_summary, 2000), sentiment = left(p_sentiment, 40),
    recording_url = left(p_recording, 500), duration_sec = p_duration, finished_at = now(), request_id = null where id = c.id;
  insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body, meta)
  values (l.business_id, l.id, 'ai_call', 'AI calling', 'AI call: ' || label, left(p_summary, 2000),
          jsonb_strip_nulls(jsonb_build_object('callId', c.id, 'outcome', p_outcome, 'sentiment', left(p_sentiment, 40),
            'recordingUrl', left(p_recording, 500), 'durationSec', p_duration)));
  perform private.apply_contact_result(l.id, p_outcome, 'ai_call');
end $$;

-- ── Shared pieces ──
-- A visit time as the buyer reads it: "Sat 26 Dec, 11 AM" (or "11:30 AM").
create function private.visit_label(p_at timestamptz) returns text language sql stable set search_path = '' as $$
  select to_char(p_at at time zone 'Asia/Kolkata', case when extract(minute from p_at at time zone 'Asia/Kolkata') = 0
    then 'Dy FMDD Mon, FMHH12 AM' else 'Dy FMDD Mon, FMHH12:MI AM' end) $$;

-- The next 10 free public slots of a project, in time order: [{id, label}], id being the start time.
create function private.free_slots(p_project uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.slot_at, 'label', x.label) order by x.slot_at), '[]')
  from (select * from private.visit_slots(p_project) where free order by slot_at limit 10) x $$;

-- The slots as one message: "1. Sat 26 Dec, 11 AM" per line.
create function private.slots_text(p_slots jsonb) returns text language sql immutable set search_path = '' as $$
  select string_agg(n || '. ' || (s ->> 'label'), E'\n' order by n) from jsonb_array_elements(p_slots) with ordinality as t(s, n) $$;

-- The chatbot's answer when there is no time to book, or the free times to pick from.
create function private.slots_answer(p_result text, p_slots jsonb, p_lead_in text) returns jsonb language sql immutable set search_path = '' as $$
  select case when jsonb_array_length(p_slots) = 0
    then jsonb_build_object('result', case when p_result = 'slots' then 'no_slots' else p_result end, 'slots', p_slots,
           'text', 'There are no free visit times in the next 7 days. A salesperson will call you to fix a time.')
    else jsonb_build_object('result', p_result, 'slots', p_slots,
           'text', p_lead_in || E'\n' || private.slots_text(p_slots) || E'\nReply with a number.') end $$;

-- A project of the business, by id or by name (any case).
create function private.chat_project(p_business uuid, p_project text) returns public.projects
language sql stable security definer set search_path = '' as $$
  select p.* from public.projects p where p.business_id = p_business
    and (p.id::text = lower(btrim(coalesce(p_project, ''))) or lower(p.name) = lower(btrim(coalesce(p_project, ''))))
  limit 1 $$;

-- The answer for a project name the CRM doesn't know: the business's project names.
create function private.unknown_project(p_business uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('result', 'unknown_project', 'projects', coalesce(jsonb_agg(p.name order by p.name), '[]'),
    'text', 'Which project would you like to visit? ' || coalesce(string_agg(p.name, ', ' order by p.name), ''))
  from public.projects p where p.business_id = p_business $$;

-- The WhatsApp connection, if the hook id and secret are right (a wrong secret is recorded, as receive_whatsapp_event does).
create function private.whatsapp_hook(p_hook uuid, p_secret text) returns public.messaging_connections
language plpgsql volatile security definer set search_path = '' as $$
declare k public.messaging_connections;
begin
  select * into k from public.messaging_connections where wa_hook_id = p_hook;
  if k.business_id is null then return null; end if;
  if k.wa_hook_secret_hash is distinct from encode(extensions.digest(coalesce(p_secret, ''), 'sha256'), 'hex') then
    insert into public.whatsapp_events (business_id, payload, result) values (k.business_id, '{}', 'refused');
    return null;
  end if;
  return k;
end $$;

create function private.chat_log(p_business uuid, p_payload jsonb, p_result text, p_detail text default null) returns void
language sql volatile security definer set search_path = '' as $$
  insert into public.whatsapp_events (business_id, payload, result, error)
  values (p_business, case when length(p_payload::text) <= 50000 then p_payload else '{"tooLarge": true}' end, p_result, p_detail) $$;

-- The lead for this phone and project. With p_create, a new one comes in quietly through the business's WhatsApp source
-- (made the first time), with "WhatsApp customer" as the name when the chat gave none. Null for a phone that can't be read.
create function private.chat_lead(p_business uuid, p_project public.projects, p_phone text, p_name text, p_create boolean) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare phone text := private.normalize_phone(p_phone); hit uuid; s public.lead_sources; r record; nm text := btrim(coalesce(p_name, ''));
begin
  if phone is null then return null; end if;
  select l.id into hit from public.leads l where l.business_id = p_business and l.phone_e164 = phone and l.project_id = p_project.id
    order by l.created_at desc limit 1;
  if hit is not null or not p_create then return hit; end if;
  select * into s from public.lead_sources src where src.business_id = p_business and src.name = 'WhatsApp' and src.active order by src.created_at limit 1;
  if s.id is null then  -- the chatbot uses the WhatsApp hook's secret; this one is never handed out
    insert into public.lead_sources (business_id, name, secret_hash)
    values (p_business, 'WhatsApp', encode(extensions.digest(gen_random_uuid()::text, 'sha256'), 'hex')) returning * into s;
  end if;
  if length(nm) not between 2 and 80 then nm := 'WhatsApp customer'; end if;
  perform set_config('fms.quiet', '1', true);
  select * into r from private.capture_row(s, jsonb_build_object('name', nm, 'phone', phone, 'project', p_project.name));
  perform set_config('fms.quiet', '', true);
  return r.lead_id;
end $$;

-- What the buyer reads after a booking attempt (chatbot and landing page alike).
create function private.booking_answer(p_result text, p_project public.projects, p_at timestamptz, p_lead uuid) returns jsonb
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
  elsif p_result = 'slot_full' then
    return private.slots_answer('slot_full', private.free_slots(p_project.id), 'Sorry, ' || private.visit_label(p_at) || ' was just taken. Free times:');
  end if;
  return private.slots_answer(p_result, private.free_slots(p_project.id), 'That time isn''t available. Free times:');
end $$;

-- ── The panel chatbot's three calls ──
create function public.whatsapp_slots(p_hook uuid, p_secret text, p_payload jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare k public.messaging_connections := private.whatsapp_hook(p_hook, p_secret); p public.projects; a jsonb;
begin
  if k.business_id is null then return jsonb_build_object('result', 'refused'); end if;
  p := private.chat_project(k.business_id, p_payload ->> 'project');
  if p.id is null then
    perform private.chat_log(k.business_id, p_payload, 'invalid', 'unknown_project');
    return private.unknown_project(k.business_id);
  end if;
  a := private.slots_answer('slots', private.free_slots(p.id), 'Free visit times at ' || p.name || ':') || jsonb_build_object('project', p.name);
  perform private.chat_log(k.business_id, p_payload, 'slots', nullif(a ->> 'result', 'slots'));
  return a;
end $$;

create function public.whatsapp_book(p_hook uuid, p_secret text, p_payload jsonb) returns jsonb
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
  perform private.chat_log(k.business_id, p_payload, case when r.result = 'booked' then 'booked' else 'not_booked' end,
    nullif(a ->> 'result', 'booked'));
  return a;
end $$;

create function public.whatsapp_result(p_hook uuid, p_secret text, p_payload jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  k public.messaging_connections := private.whatsapp_hook(p_hook, p_secret); p public.projects; lead uuid; l public.leads;
  res text := lower(btrim(coalesce(p_payload ->> 'result', '')));
  label text := case res when 'interested' then 'interested' when 'call_back' then 'asked for a call back'
    when 'not_interested' then 'not interested' when 'budget_mismatch' then 'budget doesn''t match'
    when 'location_mismatch' then 'location doesn''t match' when 'wrong_number' then 'wrong number' when 'bought_elsewhere' then 'bought elsewhere' end;
begin
  if k.business_id is null then return jsonb_build_object('result', 'refused'); end if;
  if nullif(btrim(coalesce(p_payload ->> 'project', '')), '') is not null then
    p := private.chat_project(k.business_id, p_payload ->> 'project');
    if p.id is null then
      perform private.chat_log(k.business_id, p_payload, 'invalid', 'unknown_project');
      return private.unknown_project(k.business_id);
    end if;
  end if;
  if label is not null then
    lead := case when p.id is not null then private.chat_lead(k.business_id, p, p_payload ->> 'phone', p_payload ->> 'name', true)
      else (select l2.id from public.leads l2 where l2.business_id = k.business_id and l2.phone_e164 = private.normalize_phone(p_payload ->> 'phone')
            order by l2.created_at desc limit 1) end;
  end if;
  if lead is null then
    perform private.chat_log(k.business_id, p_payload, 'invalid', case when label is null then 'result' else 'lead' end);
    return jsonb_build_object('result', 'invalid', 'text', 'Sorry, something went wrong. Please try again.');
  end if;
  select * into l from public.leads where id = lead;
  insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body)
  values (l.business_id, l.id, 'whatsapp', 'WhatsApp chatbot', 'WhatsApp chat: ' || label, left(nullif(btrim(p_payload ->> 'note'), ''), 500));
  perform private.apply_contact_result(l.id, res, 'whatsapp');
  perform private.chat_log(k.business_id, p_payload, 'applied');
  return jsonb_build_object('result', 'applied', 'text', 'Thanks, we''ve noted that.');
end $$;

-- ── Landing pages ──
-- The project's "3D website" source, as the landing page form uses (none: the page can't book).
create function private.landing_source(p_project uuid) returns public.lead_sources language sql stable security definer set search_path = '' as $$
  select src.* from public.lead_sources src join public.projects p on p.id = p_project and p.business_id = src.business_id
    join public.businesses b on b.id = src.business_id and b.status = 'active'
  where src.active and src.name = '3D website' and (src.project_id = p_project or src.project_id is null)
  order by (src.project_id is not null) desc, src.created_at desc limit 1 $$;

-- Free times and the project's public facts (what the landing page already shows), for the visit form and the chat.
create function public.landing_slots(p_project uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare p public.projects;
begin
  if (private.landing_source(p_project)).id is null then return jsonb_build_object('result', 'refused'); end if;
  select * into p from public.projects where id = p_project;
  return private.slots_answer('slots', private.free_slots(p.id), 'Free visit times:') || jsonb_build_object('project', p.name,
    'facts', jsonb_build_object('name', p.name, 'locality', p.locality, 'city', p.city, 'possession', p.possession, 'reraId', p.rera_id,
      'amenities', to_jsonb(p.amenities),
      'configurations', coalesce((select jsonb_agg(distinct u.configuration) from public.unit_types u where u.project_id = p.id), '[]'),
      'unitTypes', coalesce((select jsonb_agg(jsonb_build_object('configuration', u.configuration, 'carpetSqft', u.carpet_sqft, 'price', u.price,
        'available', u.available) order by u.price) from public.unit_types u where u.project_id = p.id), '[]')));
end $$;

-- Books a visit from the landing page form or chat: makes or finds the lead like the enquiry form, but quietly (the visit
-- confirmation goes out instead of the welcome and the AI call). A new lead whose booking was refused leaves a task, so a
-- buyer who leaves the page is still called.
create function public.book_landing_visit(p_project uuid, p_payload jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare s public.lead_sources := private.landing_source(p_project); p public.projects; at timestamptz; c record; r record; l public.leads;
begin
  if s.id is null then return jsonb_build_object('result', 'refused'); end if;
  select * into p from public.projects where id = p_project;
  begin at := (p_payload ->> 'slot')::timestamptz; exception when others then at := null; end;
  if at is null then return jsonb_build_object('result', 'invalid', 'text', 'Pick a time.'); end if;
  p_payload := jsonb_set(coalesce(p_payload, '{}'), '{project}', to_jsonb(p.name));
  perform set_config('fms.landing', '1', true);
  perform set_config('fms.quiet', '1', true);
  select * into c from private.capture_row(s, p_payload);
  perform set_config('fms.quiet', '', true);
  perform set_config('fms.landing', '', true);
  if c.lead_id is null then return jsonb_build_object('result', 'invalid', 'text', 'Check your name and phone number.'); end if;
  select * into l from public.leads where id = c.lead_id;
  select * into r from private.book_visit(l.id, p.id, at, l.owner_id, '3D website', 'Landing page',
    'Site visit booked on the landing page for ' || private.visit_label(at), true);
  if r.result <> 'booked' and c.result = 'created' then
    insert into public.lead_tasks (business_id, lead_id, title, due, owner_id)
    values (l.business_id, l.id, 'Landing page: wanted a visit, none booked yet. Call back', (now() at time zone 'Asia/Kolkata')::date, l.owner_id);
  end if;
  return private.booking_answer(r.result, p, at, l.id);
end $$;

revoke all on function private.apply_contact_result(uuid, text, text), private.visit_label(timestamptz), private.free_slots(uuid),
  private.slots_text(jsonb), private.slots_answer(text, jsonb, text), private.chat_project(uuid, text), private.unknown_project(uuid),
  private.whatsapp_hook(uuid, text), private.chat_log(uuid, jsonb, text, text), private.chat_lead(uuid, public.projects, text, text, boolean),
  private.booking_answer(text, public.projects, timestamptz, uuid), private.landing_source(uuid) from public, anon, authenticated;
revoke all on function public.whatsapp_slots(uuid, text, jsonb), public.whatsapp_book(uuid, text, jsonb), public.whatsapp_result(uuid, text, jsonb),
  public.landing_slots(uuid), public.book_landing_visit(uuid, jsonb) from public, authenticated;
grant execute on function public.whatsapp_slots(uuid, text, jsonb), public.whatsapp_book(uuid, text, jsonb), public.whatsapp_result(uuid, text, jsonb),
  public.landing_slots(uuid), public.book_landing_visit(uuid, jsonb) to anon;
