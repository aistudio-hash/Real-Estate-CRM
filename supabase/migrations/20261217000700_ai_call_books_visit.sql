-- The AI call books the site visit: when Bolify's report carries site_visit_time as a date and time (2026-12-20 11:00,
-- 20-12-2026 11:00 or 20/12/2026 11:00 am, India time) in the future, the lead gets a visit "Booked via AI call" with its
-- owner as host, moves to Site visit, and the usual confirmation WhatsApp and e-mail go out (site_visits_journey).
-- A time that can't be read (e.g. "Saturday morning") or a lead that already has a visit coming books nothing; on the
-- end-of-call report it leaves a task for the owner instead. Booking never makes the report fail.
-- Rollback: drop trigger ai_call_reports_visit on public.ai_call_reports; drop function private.ai_call_book_visit();
-- drop function private.ai_visit_at(text).

-- The visit time as an instant, or null when it isn't a clear future date and time.
create function private.ai_visit_at(t text) returns timestamptz language plpgsql stable set search_path = '' as $$
declare m text[]; d date; h int; at timestamptz;
begin
  t := lower(btrim(coalesce(t, '')));
  m := regexp_match(t, '^(\d{4})-(\d{1,2})-(\d{1,2})[ t,]+(\d{1,2})[:.](\d{2})(?::\d{2})?\s*(am|pm)?$');
  if m is not null then d := make_date(m[1]::int, m[2]::int, m[3]::int);
  else
    m := regexp_match(t, '^(\d{1,2})[-/](\d{1,2})[-/](\d{4})[ ,]+(\d{1,2})[:.](\d{2})\s*(am|pm)?$');
    if m is null then return null; end if;
    d := make_date(m[3]::int, m[2]::int, m[1]::int);
    m := array[null, null, null, m[4], m[5], m[6]];
  end if;
  h := m[4]::int;
  if m[6] is not null then
    if h < 1 or h > 12 then return null; end if;
    h := h % 12 + case when m[6] = 'pm' then 12 else 0 end;
  end if;
  if h > 23 or m[5]::int > 59 then return null; end if;
  at := (d + make_time(h, m[5]::int, 0)) at time zone 'Asia/Kolkata';
  return case when at > now() then at end;
exception when others then return null;  -- 31-02-2026 and the like
end $$;

create function private.ai_call_book_visit() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  l public.leads; want text := nullif(btrim(new.payload ->> 'site_visit_time'), ''); at timestamptz; v public.site_visits;
  rank jsonb := '{"acquisition":0,"awareness":1,"qualification":2,"sales_conversation":3,"site_visit":4,"negotiation":5,"booking":6}';
begin
  if want is null then return null; end if;
  select ld.* into l from public.ai_calls a join public.leads ld on ld.id = a.lead_id where a.id = new.call_id;
  if l.id is null or l.qualification = 'not_qualified' then return null; end if;
  perform pg_advisory_xact_lock(hashtext('visit:' || l.id));
  if exists (select 1 from public.site_visits s where s.lead_id = l.id and s.status in ('scheduled', 'confirmed') and s.at >= now()) then
    return null;
  end if;
  at := private.ai_visit_at(want);
  if at is null then
    if new.result = 'applied' then  -- once, at the end of the call
      insert into public.lead_tasks (business_id, lead_id, title, due, owner_id)
      values (l.business_id, l.id, left('Book the site visit the customer asked for on the AI call: ' || want, 200),
              (now() at time zone 'Asia/Kolkata')::date, l.owner_id);
    end if;
    return null;
  end if;
  insert into public.site_visits (business_id, lead_id, project_id, at, owner_id, booked_via)
  values (l.business_id, l.id, l.project_id, at, l.owner_id, 'AI call') returning * into v;
  insert into public.timeline_events (business_id, lead_id, kind, actor_name, title)
  values (l.business_id, l.id, 'site_visit', 'AI call', 'Site visit booked on the AI call for '
          || to_char(at at time zone 'Asia/Kolkata', 'DD Mon YYYY') || ' at ' || to_char(at at time zone 'Asia/Kolkata', 'HH12:MI AM'));
  if (rank ->> l.stage)::int < 4 then update public.leads set stage = 'site_visit' where id = l.id; end if;
  return null;
exception when others then
  raise warning 'AI call visit booking skipped: %', sqlerrm;  -- the report itself still counts as applied
  return null;
end $$;

create trigger ai_call_reports_visit after update of result on public.ai_call_reports for each row
  when (new.result in ('live', 'applied') and new.call_id is not null) execute function private.ai_call_book_visit();

revoke all on function private.ai_visit_at(text), private.ai_call_book_visit() from public, anon, authenticated;
