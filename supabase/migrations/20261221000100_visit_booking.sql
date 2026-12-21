-- Visit booking, phase 1 (docs/designs/visit_booking.md): one booking function that every channel goes through, with
-- at most 2 visits per project per hour, even when two people book the last place at the same moment.
-- * private.book_visit: lead lock, then the hour's lock, then the count, then the insert. Returns a result code.
-- * public.schedule_site_visit (CRM screen) and the AI call's booking now go through it. A full hour is refused with
--   hint SLOT_FULL on the screen; on the AI call it leaves a task for the owner at the end of the call.
-- * private.visit_slots: the free hours for public booking (10:00 to 17:00 India time, at least 1 hour ahead).
-- * A visit confirmation is now once per visit (was once per lead), so a second visit after a cancel gets its own.
-- * A lead inserted with fms.quiet = '1' gets no welcome message and no automatic AI call (for chatbot leads, phase 2).
-- * site_visits.booked_via gains 'WhatsApp'.
-- Rollback: mark the extra site_visit messages 'skipped' (all but the first per lead, channel), drop the two new indexes
-- and recreate messages_once_idx; drop column messages.site_visit_id; recreate private.send_message from
-- 20261217000200_live_for_typed_leads.sql, private.journey_new_lead and private.journey_site_visit from
-- 20261216000100_messaging.sql, public.schedule_site_visit from 20261212001000_site_visits.sql and
-- private.ai_call_book_visit from 20261217000700_ai_call_books_visit.sql; update booked_via 'WhatsApp' to 'Executive'
-- and restore the old check; drop private.book_visit and private.visit_slots.

alter table public.site_visits drop constraint site_visits_booked_via_check,
  add constraint site_visits_booked_via_check check (booked_via in ('Executive', 'AI call', '3D website', 'WhatsApp'));
comment on table public.site_visits is 'Insert visits only through private.book_visit: the 2-per-hour limit lives there.';

-- ── The booking core ──
-- shortcut: one rule for every project (10:00 to 17:00, 2 per hour); move to a per-project settings row when a client
-- asks for different hours.
create function private.visit_slots(p_project uuid, p_from timestamptz default now(), p_days int default 7)
returns table (slot_at timestamptz, label text, taken int, free boolean) language sql stable security definer set search_path = '' as $$
  select x.h at time zone 'Asia/Kolkata', to_char(x.h, 'Dy FMDD Mon, FMHH12 AM'), c.n,
         c.n < 2 and x.h at time zone 'Asia/Kolkata' >= now() + interval '1 hour'
  from generate_series(0, greatest(p_days, 1) - 1) d
  cross join generate_series(10, 17) hh
  cross join lateral (select date_trunc('day', p_from at time zone 'Asia/Kolkata') + d * interval '1 day' + hh * interval '1 hour' as h) x
  cross join lateral (select count(*)::int as n from public.site_visits s where s.project_id = p_project
                        and s.status in ('scheduled', 'confirmed') and date_trunc('hour', s.at at time zone 'Asia/Kolkata') = x.h) c
  order by 1 $$;

-- Books one visit, or says why not. p_public: the buyer booked it themselves (chatbot, landing page), so the visit
-- hours apply too. A repeat of a booking already made (same lead, project and hour) answers 'booked' again.
create function private.book_visit(p_lead uuid, p_project uuid, p_at timestamptz, p_host uuid, p_via text, p_actor text,
  p_title text, p_public boolean) returns table (result text, visit_id uuid)
language plpgsql volatile security definer set search_path = '' as $$
declare
  l public.leads; v public.site_visits; n int;
  hr timestamp := date_trunc('hour', p_at at time zone 'Asia/Kolkata');
  rank jsonb := '{"acquisition":0,"awareness":1,"qualification":2,"sales_conversation":3,"site_visit":4,"negotiation":5,"booking":6}';
begin
  select * into l from public.leads where id = p_lead;
  if l.qualification = 'not_qualified' then return query select 'not_a_fit', null::uuid; return; end if;
  if p_public and (p_at at time zone 'Asia/Kolkata' <> hr or extract(hour from hr) not between 10 and 17) then
    return query select 'outside_hours', null::uuid; return;
  end if;
  if p_public and p_at < now() + interval '1 hour' then return query select 'too_soon', null::uuid; return; end if;
  -- Always the lead first, then the hour, so two bookings can never wait on each other.
  perform pg_advisory_xact_lock(hashtext('visit:' || p_lead));
  select s.* into v from public.site_visits s where s.lead_id = p_lead and s.project_id = p_project
    and s.status in ('scheduled', 'confirmed') and date_trunc('hour', s.at at time zone 'Asia/Kolkata') = hr;
  if v.id is not null then return query select 'booked', v.id; return; end if;
  if exists (select 1 from public.site_visits s where s.lead_id = p_lead and s.status in ('scheduled', 'confirmed') and s.at >= now()) then
    return query select 'has_visit', null::uuid; return;
  end if;
  perform pg_advisory_xact_lock(hashtext('slot:' || p_project::text), (extract(epoch from hr) / 3600)::int);
  select count(*) into n from public.site_visits s where s.project_id = p_project
    and s.status in ('scheduled', 'confirmed') and date_trunc('hour', s.at at time zone 'Asia/Kolkata') = hr;
  if n >= 2 then return query select 'slot_full', null::uuid; return; end if;
  insert into public.site_visits (business_id, lead_id, project_id, at, owner_id, booked_via, created_by)
  values (l.business_id, p_lead, p_project, p_at, p_host, p_via, auth.uid()) returning * into v;
  insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title)
  values (l.business_id, p_lead, 'site_visit', auth.uid(),
          coalesce(p_actor, (select full_name from public.profiles where id = auth.uid()), 'System'), p_title);
  if (rank ->> l.stage)::int < 4 then update public.leads set stage = 'site_visit' where id = p_lead; end if;
  return query select 'booked', v.id;
end $$;

create or replace function public.schedule_site_visit(p_lead uuid, p_project uuid, p_date date, p_time text, p_owner uuid)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  l public.leads := private.editable_lead(p_lead);
  r record;
begin
  if l.qualification = 'not_qualified' then
    raise exception '% is marked “Not a fit”. Requalify before booking a visit.', l.customer_name using hint = 'NOT_A_FIT';
  end if;
  if p_date < (now() at time zone 'Asia/Kolkata')::date then raise exception 'Pick today or a later date' using hint = 'FIELD:date'; end if;
  if p_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Pick a time' using hint = 'FIELD:time'; end if;
  if (p_date + p_time::time) at time zone 'Asia/Kolkata' <= now() then raise exception 'Pick a later time' using hint = 'FIELD:time'; end if;
  if not exists (select 1 from public.projects p where p.id = p_project and p.business_id = l.business_id) then
    raise exception 'Pick one of your projects' using hint = 'FIELD:projectId';
  end if;
  if p_owner is not null and not exists (select 1 from public.profiles o where o.id = p_owner and o.business_id = l.business_id and o.status = 'active') then
    raise exception 'Pick an active team member' using hint = 'FIELD:ownerId';
  end if;
  select * into r from private.book_visit(p_lead, p_project, (p_date + p_time::time) at time zone 'Asia/Kolkata', coalesce(p_owner, l.owner_id),
    'Executive', null, 'Site visit booked for ' || to_char(p_date, 'YYYY-MM-DD') || ' at ' || p_time, false);
  if r.result = 'has_visit' then
    raise exception '% already has a visit booked. Change that one instead.', l.customer_name using hint = 'FIELD:leadId';
  elsif r.result = 'slot_full' then
    raise exception 'That hour already has 2 visits. Pick another time.' using hint = 'SLOT_FULL';
  end if;
  return r.visit_id;
end $$;

create or replace function private.ai_call_book_visit() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  l public.leads; want text := nullif(btrim(new.payload ->> 'site_visit_time'), ''); at timestamptz; r record; label text;
begin
  if want is null then return null; end if;
  select ld.* into l from public.ai_calls a join public.leads ld on ld.id = a.lead_id where a.id = new.call_id;
  if l.id is null then return null; end if;
  -- A lead with a visit coming books nothing and leaves no task, as before (book_visit checks again under its lock).
  if exists (select 1 from public.site_visits s where s.lead_id = l.id and s.status in ('scheduled', 'confirmed') and s.at >= now()) then
    return null;
  end if;
  at := private.ai_visit_at(want);
  if at is null then
    if new.result = 'applied' and l.qualification <> 'not_qualified' then  -- once, at the end of the call
      insert into public.lead_tasks (business_id, lead_id, title, due, owner_id)
      values (l.business_id, l.id, left('Book the site visit the customer asked for on the AI call: ' || want, 200),
              (now() at time zone 'Asia/Kolkata')::date, l.owner_id);
    end if;
    return null;
  end if;
  label := to_char(at at time zone 'Asia/Kolkata', 'DD Mon YYYY') || ' at ' || to_char(at at time zone 'Asia/Kolkata', 'HH12:MI AM');
  select * into r from private.book_visit(l.id, l.project_id, at, l.owner_id, 'AI call', 'AI call',
    'Site visit booked on the AI call for ' || label, false);
  if r.result in ('slot_full', 'not_a_fit') and new.result = 'applied' then  -- refused: tell the owner once, at the end of the call
    insert into public.lead_tasks (business_id, lead_id, title, due, owner_id)
    values (l.business_id, l.id, case r.result
              when 'slot_full' then 'AI call agreed a visit on ' || label || ', but that hour already has 2 visits. Offer another time'
              else 'AI call agreed a visit on ' || label || ', but the lead is marked Not a fit. Check before booking' end,
            (now() at time zone 'Asia/Kolkata')::date, l.owner_id);
  end if;
  return null;
exception when others then
  raise warning 'AI call visit booking skipped: %', sqlerrm;  -- the report itself still counts as applied
  return null;
end $$;

revoke all on function private.visit_slots(uuid, timestamptz, int),
  private.book_visit(uuid, uuid, timestamptz, uuid, text, text, text, boolean) from public, anon, authenticated;

-- ── A confirmation per visit ──
alter table public.messages add column site_visit_id uuid references public.site_visits on delete cascade;
create index messages_site_visit_id_idx on public.messages (site_visit_id);
drop index public.messages_once_idx;
-- The same step never sends twice (a retry, a trigger firing again); a skipped one may be tried again. Steps about a
-- visit are once per visit, everything else once per lead.
create unique index messages_once_lead_idx on public.messages (lead_id, channel, template) where status <> 'skipped' and site_visit_id is null;
create unique index messages_once_visit_idx on public.messages (site_visit_id, channel, template) where status <> 'skipped' and site_visit_id is not null;


-- Copied from 20261217000200_live_for_typed_leads.sql; only the visit id is new (extra.visitId, written on every row
-- and part of the "already sent" check).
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
        'html', '<p>' || esc || '</p>', 'text', m ->> 'text', 'reply_to', k.email_reply_to)),
      timeout_milliseconds := 15000);
  end if;
  update public.messages set request_id = req where messages.id = mid;
  insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body, meta)
  values (l.business_id, l.id, p_channel, 'Automation', case p_channel when 'whatsapp' then 'WhatsApp sent: ' else 'E-mail sent: ' end || (m ->> 'label'),
          m ->> 'text', jsonb_build_object('messageId', mid));
end $$;

create or replace function private.journey_site_visit() returns trigger language plpgsql security definer set search_path = '' as $$
declare extra jsonb := jsonb_build_object('date', to_char(new.at at time zone 'Asia/Kolkata', 'DD Mon YYYY'),
                                          'time', to_char(new.at at time zone 'Asia/Kolkata', 'HH12:MI AM'), 'visitId', new.id);
begin
  perform private.send_message(new.lead_id, 'whatsapp', 'site_visit', extra);
  perform private.send_message(new.lead_id, 'email', 'site_visit', extra);
  return null;
end $$;

-- ── Quiet leads ──
-- shortcut: every new lead gets the welcome and the AI call, imports included, except one inserted with fms.quiet = '1'
-- (a buyer already talking to the WhatsApp chatbot or booking on a landing page); harmless in Simulated and Test mode,
-- and bulk imports must be left out before a Live mode is added.
create or replace function private.journey_new_lead() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('fms.quiet', true) = '1' then return null; end if;
  perform private.send_message(new.id, 'whatsapp', 'welcome');
  perform private.send_message(new.id, 'email', 'welcome');
  perform private.place_ai_call(new, null, true);
  return null;
end $$;
