-- Fixes after the full test of 23 Dec 2026, part "leads": no enquiry is lost, nobody is missed, and the lists open with many leads.
-- 1. With 20,000 leads every list, Home and the bell took more than 8 seconds and were stopped: who may see a lead is now worked out once per
--    page, not once per lead. Who sees what stays the same.
-- 2. A salesperson could change or delete a lead that nobody owns: an empty owner compared with the caller gives "unknown", not "no".
-- 3. Nobody could mark a lead Qualified or Not a fit: set_lead_qualification.
-- 4. An enquiry without a proper name or with an untidy phone field was lost; a project name written differently landed on the first project; nobody
--    was told when a known customer enquired again.
-- 5. A bot on the website could start any number of AI calls and messages.
-- 6. Leads marked Not a fit used up a salesperson's places, and the rule "By project" gave leads to nobody.
-- 7. One unreadable row stopped the whole import, and the Crocodial sync for ever.
-- 8. Leads from WhatsApp were counted as "Offline".
-- 9. Strangers could call 15 functions meant for signed-in people (they refused inside).
-- 10. The same new lead saved twice in one moment (two clicks, two people) was two leads and two AI calls.
-- Rollback: run again, from the files named below, the functions marked "Copied from", the policy leads_read (20261212000300_leads.sql) and the view
-- lead_list (20261212000900_followups.sql); then drop function public.set_lead_qualification(uuid, text, text), private.one_phone(text),
-- private.match_project(uuid, text), private.capture_website(public.lead_sources, jsonb, boolean), private.lead_twice() with its trigger.
-- Number 9 and the indexes can stay.

-- 1. The lists. The same rule as private.can_see_lead, written so that the caller's role and business are read once per query.
drop policy leads_read on public.leads;
create policy leads_read on public.leads for select to authenticated using (
  (select private.is_active()) and ((select private.my_role()) = 'super_admin'
    or (business_id = (select private.my_business_id())
        and ((select private.my_role()) in ('business_admin', 'sales_manager') or owner_id = (select auth.uid()) or owner_id is null))));

-- Copied from 20261212000900_followups.sql; new: the condition and the caller's id are worked out once.
create or replace view public.lead_list with (security_barrier = on) as
  select l.id, l.business_id, l.project_id, l.customer_name, l.email, l.language, l.source, l.stage, l.qualification,
         l.automation, l.communication, l.owner_id, l.score, l.requirements, l.next_step, l.last_activity_at, l.created_at,
         case when l.owner_id = (select auth.uid()) then l.phone_e164 else private.mask_phone(l.phone_e164) end as phone,
         l.flow_stage, l.flow_started_at, l.flow_last_reply_at, l.flow_closed_at, l.flow_closed_reason
  from public.leads l
  where (select private.is_active()) and ((select private.my_role()) = 'super_admin'
    or (l.business_id = (select private.my_business_id())
        and ((select private.my_role()) in ('business_admin', 'sales_manager') or l.owner_id = (select auth.uid()) or l.owner_id is null)));

-- Copied from 20261212000700_settings_dashboard.sql; new: the same rule on values worked out once.
create or replace function public.dashboard_attention()
returns table (id uuid, kind text, lead_id uuid, customer_name text, urgency text, reason text, due date)
language plpgsql stable security definer set search_path = '' as $$
declare b uuid := (select private.my_business_id());
        lead_role boolean := (select private.my_role()) in ('business_admin', 'sales_manager');
        me uuid := auth.uid();
        today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if not (select private.is_active()) then raise exception 'Not signed in' using errcode = '42501'; end if;
  return query
  select * from (
    select t.id as x_id, 'task'::text as x_kind, t.lead_id as x_lead, l.customer_name as x_name,
           case when t.due < today then 'overdue' else 'today' end as x_urgency, t.title as x_reason, t.due as x_due
    from public.lead_tasks t join public.leads l on l.id = t.lead_id
    where t.business_id = b and not t.done and t.due <= today and (lead_role or t.owner_id = me)
      and l.business_id = b and (lead_role or l.owner_id = me or l.owner_id is null)  -- never a lead the caller can't open (e.g. reassigned since)
    union all
    select l.id, 'lead'::text, l.id, l.customer_name, 'new', 'New lead, no owner yet', null::date
    from public.leads l
    where lead_role and l.business_id = b and l.owner_id is null and l.created_at > now() - interval '3 days'
  ) a order by case a.x_urgency when 'overdue' then 0 when 'today' then 1 else 2 end, a.x_due nulls last
  limit 20;
end $$;

-- 2. Who may change a lead or a visit. A lead nobody owns must be taken first (claim_lead); managers and the admin may change any.
-- Copied from 20261212001000_site_visits.sql; new: an empty owner is not the caller.
create or replace function private.editable_lead(p_lead uuid) returns public.leads
language plpgsql stable security definer set search_path = '' as $$
declare r public.leads;
begin
  select * into r from public.leads l where l.id = p_lead;
  if r.id is null or not (select private.is_active()) or r.business_id is distinct from (select private.my_business_id())
     or not ((select private.my_role()) in ('business_admin', 'sales_manager') or coalesce(r.owner_id = auth.uid(), false)) then
    raise exception 'Lead not found' using hint = 'NOT_FOUND';
  end if;
  return r;
end $$;

-- Copied from 20261212001000_site_visits.sql; new: an empty owner is not the caller.
create or replace function private.editable_visit(p_visit uuid) returns public.site_visits
language plpgsql stable security definer set search_path = '' as $$
declare v public.site_visits;
begin
  select * into v from public.site_visits s where s.id = p_visit;
  if v.id is null or not (select private.is_active()) or v.business_id is distinct from (select private.my_business_id())
     or not ((select private.my_role()) in ('business_admin', 'sales_manager') or coalesce(v.owner_id = auth.uid(), false)
             or exists (select 1 from public.leads l where l.id = v.lead_id and l.owner_id = auth.uid())) then
    raise exception 'Visit not found' using hint = 'NOT_FOUND';
  end if;
  return v;
end $$;

-- Copied from 20261217000600_live_follow_up_cycle.sql; new: an empty owner is not the caller.
create or replace function public.reopen_follow_ups(p_lead uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  r public.leads;
  label jsonb := '{"awareness":"Awareness","conversation":"Conversation","conversion":"Conversion"}';
  who text := (select full_name from public.profiles where id = auth.uid());
begin
  select * into r from public.leads l where l.id = p_lead for update;
  if r.id is null or not (select private.is_active()) or r.business_id is distinct from (select private.my_business_id())
     or not ((select private.my_role()) in ('business_admin', 'sales_manager') or coalesce(r.owner_id = auth.uid(), false)) then
    raise exception 'Lead not found' using hint = 'NOT_FOUND';
  end if;
  if r.qualification = 'not_qualified' then
    raise exception '% is marked “Not a fit”. Requalify first.', r.customer_name using hint = 'NOT_A_FIT';
  end if;
  if r.flow_closed_at is null then raise exception 'This lead’s follow-ups are still running.' using hint = 'FLOW_RUNNING'; end if;
  perform set_config('fms.flow', '1', true);
  update public.leads set flow_stage = private.flow_stage_of(r.stage), flow_started_at = private.flow_start(r.business_id),
    flow_last_reply_at = null, flow_closed_at = null, flow_closed_reason = null where id = p_lead;
  perform set_config('fms.flow', '0', true);
  insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title)
  values (r.business_id, p_lead, 'edit', auth.uid(), coalesce(who, 'System'),
          'Follow-ups reopened · ' || (label ->> private.flow_stage_of(r.stage)) || ' Day 1 next');
  insert into public.audit_events (business_id, actor_id, action, target) values (r.business_id, auth.uid(), 'Reopened follow-ups', r.customer_name);
end $$;

-- 3. Qualified, Not a fit (with a reason) or back to in progress, by whoever may edit the lead. The follow-up cycle closes a lead marked
-- Not a fit by itself, and "Reopen follow-ups" starts it again after it is back in progress.
create function public.set_lead_qualification(p_lead uuid, p_value text, p_reason text default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  l public.leads := private.editable_lead(p_lead);
  reason text := case when p_value = 'not_qualified' then nullif(btrim(left(btrim(p_reason), 120)), '') end;
  title text := case p_value when 'qualified' then 'Marked Qualified' when 'not_qualified' then 'Marked Not a fit' when 'in_progress' then 'Back to in progress' end;
  changed uuid;
begin
  if title is null then raise exception 'Pick Qualified or Not a fit' using errcode = '22023'; end if;
  perform set_config('fms.flow', '1', true);  -- the line below says more than the trigger's "Details updated"
  update public.leads x set qualification = p_value, last_activity_at = now(),
    requirements = case when p_value <> 'not_qualified' then x.requirements - 'closeReason'
                        else x.requirements || jsonb_strip_nulls(jsonb_build_object('closeReason', reason)) end
  where x.id = l.id and x.qualification <> p_value returning x.id into changed;
  perform set_config('fms.flow', '0', true);
  if changed is null then return; end if;
  insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title, body)
  values (l.business_id, l.id, 'edit', auth.uid(), coalesce((select p.full_name from public.profiles p where p.id = auth.uid()), 'System'), title, reason);
  insert into public.audit_events (business_id, actor_id, action, target) values (l.business_id, auth.uid(), title, l.customer_name);
end $$;
revoke all on function public.set_lead_qualification(uuid, text, text) from public, anon;
grant execute on function public.set_lead_qualification(uuid, text, text) to authenticated;

-- 4. An enquiry with a usable phone number is never lost, and what could not be used is said on the lead.
-- One phone number, however it is written: a label in front ("p:"), spaces, brackets, dashes and invisible characters go, so do a 0 or a second
-- 91 after the country code, and a leading 00 means +. Null when the text is not exactly one number that can be right.
create function private.one_phone(p text) returns text language sql immutable set search_path = '' as $$
  select case
    when v ~ '^(\+?91|0)*[6-9][0-9]{9}$' then '+91' || right(v, 10)
    when v ~ '^\+91' then null
    when v ~ '^\+[1-9][0-9]{7,14}$' then v
  end
  from (select regexp_replace(regexp_replace(regexp_replace(coalesce(p, ''), '\(0\)|[^0-9[:alpha:]+/,;|&]', '', 'g'), '^[^0-9+]+', ''), '^00', '+') as v) n $$;

-- The first usable number of a phone field. Copied from 20261218000200_international_phones.sql; new: a field may hold more than one number
-- ("98765 43210 / 91234 56789") or words after it. toE164 in packages/shared/src/phone.ts stays stricter: a person who types one number sees the error.
create or replace function private.normalize_phone(p text) returns text language sql immutable set search_path = '' as $$
  select coalesce(private.one_phone(p), (
    select x.phone from regexp_split_to_table(p, '[/,;|&\n]+|[\s(]+[[:alpha:]]+') with ordinality t(part, n),
      lateral (select coalesce(private.one_phone(t.part),  -- else two Indian numbers with only spaces or dashes between them
        private.one_phone(substring(regexp_replace(t.part, '[\s-]', '', 'g') from '^((?:\+?91|0)*[6-9][0-9]{9})(?:\+?91|0)*[6-9][0-9]{9}$'))) as phone) x
    where x.phone is not null order by t.n limit 1)) $$;

-- The project an enquiry names (or its id): the same name; else one project's name inside the text, or the text (4 letters or more) inside one
-- project's name, whatever the case, spaces and punctuation; else a first word only one project has (by_word: they may mean something else, like
-- "Green Valley" for Green Park, so the lead shows what they wrote). Two that fit are no match.
create function private.match_project(p_business uuid, p_text text, out project uuid, out by_word boolean) language sql stable security definer set search_path = '' as $$
  with fits as (
    select p.id, p.created_at, case
      when lower(btrim(p_text)) in (p.id::text, lower(p.name)) then 1
      when length(n.flat) >= 4 and position(n.flat in t.flat) > 0 or length(t.flat) >= 4 and position(t.flat in n.flat) > 0 then 2
      when lower(split_part(p.name, ' ', 1)) = any (regexp_split_to_array(lower(p_text), '[^[:alnum:]]+')) and p.name !~* '^(the|new) ' then 3 end as step
    from public.projects p, lateral (select regexp_replace(lower(p.name), '[^[:alnum:]]+', '', 'g') as flat) n,
      lateral (select regexp_replace(lower(p_text), '[^[:alnum:]]+', '', 'g') as flat) t
    where p.business_id = p_business)
  select case when count(*) = 1 or min(step) = 1 then (array_agg(id order by created_at))[1] end, coalesce(min(step) = 3, false) from fits where step = (select min(step) from fits) $$;

-- Copied from 20261219000100_landing_enquiry_calls_again.sql; new: an odd name, an untidy phone field or an unknown project no longer loses or hides
-- the enquiry, a customer who comes back leaves a task and gives what their lead lacks (a name, an e-mail address, the project they mean).
create or replace function private.capture_row(s public.lead_sources, p_payload jsonb) returns table (result text, lead_id uuid)
language plpgsql volatile security definer set search_path = '' as $$
declare phone text; mail text; known public.leads; project uuid; chosen boolean; loose boolean; lead uuid; name text; sent text; asked text;
begin
  -- Keep only the known fields, trimmed to size, whatever was sent; "website" marks what private.capture_website counts.
  p_payload := jsonb_strip_nulls(jsonb_build_object('name', left(p_payload ->> 'name', 200), 'phone', left(p_payload ->> 'phone', 120),
    'email', left(p_payload ->> 'email', 200), 'project', left(p_payload ->> 'project', 120), 'message', left(p_payload ->> 'message', 2000),
    'website', nullif(current_setting('fms.landing', true), '')));
  name := btrim(left(btrim(regexp_replace(coalesce(p_payload ->> 'name', ''), '\s+', ' ', 'g')), 80));
  name := case when name ~ '^[[:punct:][:space:]]*$' then 'Name not given' when length(name) = 1 then name || '.' else name end;
  mail := nullif(btrim(p_payload ->> 'email'), '');
  phone := private.normalize_phone(p_payload ->> 'phone');
  if phone is null then
    insert into public.capture_events (business_id, source_id, payload, result) values (s.business_id, s.id, p_payload, 'invalid');
    return query select 'invalid'::text, null::uuid; return;
  end if;
  -- One capture at a time per phone in a business, so two posts at once can't create two leads.
  perform pg_advisory_xact_lock(hashtext(s.business_id::text || phone));
  asked := btrim(regexp_replace(coalesce(p_payload ->> 'project', ''), '\s+', ' ', 'g'));
  select m.project, m.by_word into project, loose from private.match_project(s.business_id, asked) m;
  asked := case when asked ~ '^[[:punct:][:space:]]*$' then null when project is null then 'Asked about “' || asked || '”, which is not one of your projects'
    when loose then 'Asked about “' || asked || '”, taken as ' || (select p.name from public.projects p where p.id = project) end;
  sent := case when private.one_phone(p_payload ->> 'phone') is null then 'Phone as sent: ' || btrim(p_payload ->> 'phone') end;
  project := coalesce(project, s.project_id);
  chosen := project is not null;
  project := coalesce(project, (select p.id from public.projects p where p.business_id = s.business_id order by p.created_at limit 1));
  if project is null then
    insert into public.capture_events (business_id, source_id, payload, result) values (s.business_id, s.id, p_payload, 'invalid');
    return query select 'invalid'::text, null::uuid; return;
  end if;
  -- The same person may be a lead of several projects: a known number is a new lead for another project, unless the known lead's is only a guess.
  -- An enquiry that names none belongs to their newest lead.
  select l.* into known from public.leads l where l.business_id = s.business_id and l.phone_e164 = phone
    and (not chosen or l.project_id = project or l.requirements ->> 'projectGuess' = l.project_id::text)
    order by (chosen and l.project_id = project) desc, l.created_at desc limit 1;
  if known.id is not null then
    lead := known.id;
    if chosen then perform private.project_chosen(known, project, 'Lead capture', 'They enquired about it via ' || s.name || '.'); end if;
    if not exists (select 1 from public.timeline_events t where t.lead_id = lead and t.title like 'Enquired again via %' and t.at > now() - interval '1 day') then
      insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body)
      values (s.business_id, lead, 'note', 'Lead capture', 'Enquired again via ' || s.name, nullif(concat_ws(E'\n', left(p_payload ->> 'message', 1000), sent), ''));
    end if;
    -- What the lead lacks, like the e-mail address of someone who wrote on WhatsApp first.
    if (known.email is null and mail is not null) or (private.first_name(known.customer_name) = 'there' and private.first_name(name) <> 'there') then
      update public.leads l set email = coalesce(l.email, mail), customer_name = case private.first_name(l.customer_name) when 'there' then name else l.customer_name end where l.id = lead;
    end if;
    -- A returning customer needs a call; a double click, a row of an imported file or one of a flood of website enquiries does not.
    if known.created_at < now() - interval '1 hour' and coalesce(current_setting('fms.no_task', true), '') <> '1'
       and not exists (select 1 from public.lead_tasks t where t.lead_id = lead and t.title like 'Enquired again via %' and t.created_at > now() - interval '1 day') then
      perform private.task_once(lead, 'Enquired again via ' || s.name || '. Call them', 'Enquired again via');
    end if;
  else
    perform set_config('fms.capture', '1', true);
    insert into public.leads (business_id, project_id, customer_name, phone_e164, email, source, owner_id, requirements)
    values (s.business_id, project, name, phone, mail, s.name, private.assign_captured(s.business_id),
            jsonb_strip_nulls(jsonb_build_object('notes', nullif(concat_ws(E'\n', left(p_payload ->> 'message', 1000), sent, asked), ''))))
    returning id into lead;
    perform set_config('fms.capture', '', true);
  end if;
  if asked is not null and not exists (select 1 from public.timeline_events t where t.lead_id = lead and t.title = asked and t.at > now() - interval '1 day') then
    insert into public.timeline_events (business_id, lead_id, kind, actor_name, title) values (s.business_id, lead, 'note', 'Lead capture', asked);
  end if;
  insert into public.capture_events (business_id, source_id, payload, result, lead_id)
  values (s.business_id, s.id, p_payload, case when known.id is null then 'created' else 'duplicate' end, lead);
  -- Once per transaction: writing the same row for each of 2,000 rows of a file gets slower and slower.
  update public.lead_sources x set last_lead_at = now() where x.id = s.id and x.last_lead_at is distinct from now();
  return query select case when known.id is null then 'created' else 'duplicate' end, lead;
end $$;

-- Copied from 20261214000300_lead_import.sql; new: a known lead in a file makes no task, and a row that cannot be saved no longer stops the file.
create or replace function public.import_leads(p_source uuid, p_rows jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  b uuid := (select private.my_business_id()); s public.lead_sources; r record; res text;
  created int := 0; duplicate int := 0; bad int[] := '{}';
begin
  if not (select private.is_active()) or (select private.my_role()) not in ('business_admin', 'sales_manager') or b is null then
    raise exception 'Only a business admin or sales manager can import leads' using errcode = '42501';
  end if;
  select * into s from public.lead_sources where id = p_source and business_id = b and active;
  if s.id is null then raise exception 'Pick one of your connected sources' using errcode = '22023'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'The file has no rows' using errcode = '22023'; end if;
  if jsonb_array_length(p_rows) > 2000 then raise exception 'Import at most 2000 rows at a time' using errcode = '22023'; end if;
  perform set_config('fms.no_task', '1', true);
  for r in select value as row, ordinality as n from jsonb_array_elements(p_rows) with ordinality loop
    begin
      select c.result into res from private.capture_row(s, case when jsonb_typeof(r.row) = 'object' then r.row else '{}' end) c;
    exception when others then  -- this row is reported as skipped, the others are saved
      res := 'invalid'; raise warning 'Import: skipped row %: %', r.n, sqlerrm;
    end;
    if res = 'created' then created := created + 1; elsif res = 'duplicate' then duplicate := duplicate + 1; else bad := bad || r.n::int; end if;
  end loop;
  perform set_config('fms.no_task', '', true);
  insert into public.audit_events (business_id, actor_id, action, target)
  values (b, auth.uid(), 'Imported leads', s.name || ': ' || created || ' new, ' || duplicate || ' already known, ' || coalesce(array_length(bad, 1), 0) || ' skipped');
  return jsonb_build_object('created', created, 'duplicate', duplicate, 'invalid', coalesce(array_length(bad, 1), 0), 'invalidRows', to_jsonb(bad[1:50]));
end $$;

-- 5. The website's enquiry form and visit booking are open to everybody, and a bot can call them around the API's limit of 5 a minute. After 30
-- enquiries of a business in 10 minutes the next ones are saved without starting anything, and one task asks a person to look.
create function private.capture_website(s public.lead_sources, p_payload jsonb, p_quiet boolean, out result text, out lead_id uuid, out flood boolean)
language plpgsql volatile security definer set search_path = '' as $$
declare note text := 'Many website enquiries at once. Check if they are real, then call them. Automatic calls and messages are paused for them.';
begin
  -- One at a time per business, so that enquiries sent at the same moment are counted too.
  perform pg_advisory_xact_lock(hashtext('website:' || s.business_id::text));
  flood := (select count(*) from public.lead_sources x join public.capture_events e on e.source_id = x.id
            where x.business_id = s.business_id and x.name = '3D website' and e.received_at > now() - interval '10 minutes'
              and e.payload ? 'website' and e.result in ('created', 'duplicate')) >= 30;
  perform set_config('fms.landing', '1', true), set_config('fms.quiet', case when flood or p_quiet then '1' else '' end, true),
          set_config('fms.no_task', case when flood then '1' else '' end, true);
  select c.result, c.lead_id into result, lead_id from private.capture_row(s, p_payload) c;
  perform set_config('fms.landing', '', true), set_config('fms.quiet', '', true), set_config('fms.no_task', '', true);
  if flood and lead_id is not null then
    if result = 'created' then  -- else the follow-up messages start tomorrow; "Reopen follow-ups" starts them for a real customer
      perform set_config('fms.flow', '1', true);
      update public.leads l set flow_closed_at = now(), flow_closed_reason = 'Many website enquiries at once' where l.id = capture_website.lead_id;
      perform set_config('fms.flow', '0', true);
    end if;
    if not exists (select 1 from public.lead_tasks t where t.business_id = s.business_id and t.title = note
                   and (not t.done or t.created_at > now() - interval '10 minutes')) then
      perform private.task_once(lead_id, note);
    end if;
  end if;
end $$;

-- Copied from 20261219000100_landing_enquiry_calls_again.sql; new: goes through capture_website, and no AI call in a flood.
create or replace function public.capture_landing_lead(p_project uuid, p_payload jsonb) returns table (result text, lead_id uuid)
language plpgsql volatile security definer set search_path = '' as $$
declare s public.lead_sources := private.landing_source(p_project); r record;
begin
  if s.id is null then return query select 'refused'::text, null::uuid; return; end if;
  select * into r from private.capture_website(s, jsonb_set(coalesce(p_payload, '{}'), '{project}', to_jsonb(p_project)), false);
  if r.result = 'duplicate' and not r.flood
     and not exists (select 1 from public.ai_calls a where a.lead_id = r.lead_id and a.created_at > now() - interval '5 minutes') then
    perform private.place_ai_call(l, null, true) from public.leads l where l.id = r.lead_id;
  end if;
  return query select r.result, r.lead_id;
end $$;

-- Copied from 20261221000200_chatbot_and_landing_booking.sql; new: goes through capture_website; in a flood no visit is booked, the lead's history
-- has the time they wanted, and the answer is the usual one for "the team will call".
create or replace function public.book_landing_visit(p_project uuid, p_payload jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare s public.lead_sources := private.landing_source(p_project); p public.projects; at timestamptz; c record; r record; l public.leads;
begin
  if s.id is null then return jsonb_build_object('result', 'refused'); end if;
  select * into p from public.projects where id = p_project;
  begin at := (p_payload ->> 'slot')::timestamptz; exception when others then at := null; end;
  if at is null then return jsonb_build_object('result', 'invalid', 'text', 'Pick a time.'); end if;
  select * into c from private.capture_website(s, jsonb_set(p_payload, '{project}', to_jsonb(p_project)), true);
  if c.lead_id is null then return jsonb_build_object('result', 'invalid', 'text', 'Check your name and phone number.'); end if;
  select * into l from public.leads where id = c.lead_id;
  if c.flood then
    insert into public.timeline_events (business_id, lead_id, kind, actor_name, title) values (l.business_id, l.id, 'note', 'Landing page',
      'Wanted a visit on ' || private.visit_label(at) || '. Not booked: many website enquiries at once');
    return jsonb_build_object('result', 'no_slots', 'slots', '[]'::jsonb, 'text', 'Thank you. Our team will call you to fix the time.');
  end if;
  select * into r from private.book_visit(l.id, p.id, at, l.owner_id, '3D website', 'Landing page',
    'Site visit booked on the landing page for ' || private.visit_label(at), true);
  if r.result <> 'booked' and c.result = 'created' then
    insert into public.lead_tasks (business_id, lead_id, title, due, owner_id)
    values (l.business_id, l.id, 'Landing page: wanted a visit, none booked yet. Call back', (now() at time zone 'Asia/Kolkata')::date, l.owner_id);
  end if;
  return private.booking_answer(r.result, p, at, l.id);
end $$;

revoke all on function private.one_phone(text), private.match_project(uuid, text), private.capture_website(public.lead_sources, jsonb, boolean)
  from public, anon, authenticated;

-- 6. Sharing new leads. Copied from 20261212000800_lead_capture.sql; new: a lead marked Not a fit is neither an open lead nor a turn, "By project" takes
-- turns, and counting stops at the limit. It is asked again for every row of a file, so both counts come from an index: 2,000 rows into 20,000 leads
-- of ten salespeople took 13 seconds (the limit is 8), now 4.
create index leads_open_owner_idx on public.leads (owner_id) where stage <> 'booking' and qualification <> 'not_qualified';
create index leads_owner_created_idx on public.leads (owner_id, created_at);
drop index public.leads_owner_id_idx;  -- the one above does its work too
create or replace function private.assign_captured(p_business uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.businesses b join public.profiles p on p.business_id = b.id,
    lateral (select count(*) as open from (select from public.leads l where l.owner_id = p.id and l.stage <> 'booking' and l.qualification <> 'not_qualified'
                                           limit b.max_open_leads) l) x
  -- Projects have no owner yet: until they do, "By project" works like "Take turns".
  where b.id = p_business and b.assignment_rule in ('round_robin', 'by_project') and p.role = 'sales_executive' and p.status = 'active'
    and x.open < b.max_open_leads
  order by x.open, (select max(l.created_at) from public.leads l where l.owner_id = p.id and l.qualification <> 'not_qualified') nulls first, p.id
  limit 1 $$;

-- The Team page shows open leads against that limit. Copied from 20261212000600_projects_team.sql; new: the same leads count.
create or replace function public.business_team()
returns table (id uuid, name text, email text, role text, status text, mfa_enabled boolean, last_sign_in_at timestamptz, open_leads int)
language plpgsql stable security definer set search_path = '' as $$
declare b uuid := (select private.my_business_id());
begin
  if not (select private.is_active()) or (select private.my_role()) not in ('business_admin', 'sales_manager') or b is null then
    raise exception 'Only admins and managers can see the team' using errcode = '42501';
  end if;
  return query
  select p.id, p.full_name, u.email::text, p.role, p.status,
         exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified'), u.last_sign_in_at,
         (select count(*)::int from public.leads l where l.owner_id = p.id and l.stage <> 'booking' and l.qualification <> 'not_qualified')
  from public.profiles p left join auth.users u on u.id = p.id
  where p.business_id = b order by p.full_name;
end $$;

-- 7. Crocodial sync. Copied from 20261214000100_crocodial.sql; new: a row that cannot be read (a call without a time, an employee without an id) is
-- skipped instead of stopping every round for ever, and a duration may have decimals.
create or replace function private.crocodial_apply(p_business uuid, p_resource text, p_rows jsonb) returns int
language plpgsql volatile security definer set search_path = '' as $$
declare
  r jsonb; n int := 0; phone text; lead uuid; staff public.crocodial_staff; who text; secret jsonb; link public.crocodial_links;
  cap record; secs int; url text;
begin
  for r in select * from jsonb_array_elements(coalesce(p_rows, '[]')) loop
   begin
    if p_resource = 'employees' then
      insert into public.crocodial_staff (business_id, employee_id, name, email)
      values (p_business, (r ->> 'id')::bigint, left(coalesce(r ->> 'name', 'Unnamed'), 120), nullif(lower(trim(r ->> 'email')), ''))
      on conflict (business_id, employee_id) do update set name = excluded.name, email = excluded.email;
      -- Matched by e-mail only if nobody matched them yet (an admin's choice is kept).
      update public.crocodial_staff s set profile_id = p.id
      from public.profiles p join auth.users u on u.id = p.id
      where s.business_id = p_business and s.employee_id = (r ->> 'id')::bigint and s.profile_id is null
        and p.business_id = p_business and lower(u.email) = s.email;
      n := n + 1;
      continue;
    end if;

    phone := private.crocodial_phone(coalesce(r ->> 'phone_number', r -> 'lead' ->> 'phone_number'));
    if phone is null then continue; end if;
    select l.id into lead from public.leads l where l.business_id = p_business and l.phone_e164 = phone order by l.created_at desc limit 1;

    if p_resource = 'leads' then
      if lead is not null then continue; end if;  -- already an FMS lead: no "enquired again" note for a lead the team is calling
      select * into link from public.crocodial_links where business_id = p_business;
      select decrypted_secret::jsonb into secret from vault.decrypted_secrets where id = link.secret_id;
      select * into cap from public.capture_lead(link.source_id, secret ->> 'capture',
        jsonb_strip_nulls(jsonb_build_object('name', r ->> 'name', 'phone', phone, 'email', r ->> 'email', 'message', r ->> 'latest_remark')));
      if cap.result = 'created' then
        select * into staff from public.crocodial_staff where business_id = p_business and employee_id = (r -> 'assigned_to' ->> 'id')::bigint;
        if staff.profile_id is not null then update public.leads set owner_id = staff.profile_id where id = cap.lead_id; end if;
        n := n + 1;
      end if;
      continue;
    end if;

    if p_resource = 'call-logs' then
      select * into staff from public.crocodial_staff where business_id = p_business and employee_id = (r -> 'called_by' ->> 'id')::bigint;
      secs := greatest(coalesce(round((r ->> 'duration_seconds')::numeric)::int, 0), 0);
      insert into public.crocodial_calls (business_id, call_id, phone_e164, call_type, call_at, duration_seconds, connected, employee_id, lead_id)
      values (p_business, (r ->> 'id')::bigint, phone, left(coalesce(r ->> 'call_type', 'outgoing'), 30), (r ->> 'call_at')::timestamptz, secs,
              coalesce((r ->> 'connected')::boolean, false), (r -> 'called_by' ->> 'id')::bigint, lead)
      on conflict (business_id, call_id) do update set duration_seconds = excluded.duration_seconds, connected = excluded.connected,
        lead_id = coalesce(public.crocodial_calls.lead_id, excluded.lead_id);
      if lead is not null then
        insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title, meta, at)
        values (p_business, lead, 'call', staff.profile_id, left(coalesce(r -> 'called_by' ->> 'name', 'Crocodial'), 120),
                initcap(replace(coalesce(r ->> 'call_type', 'outgoing'), '_', ' ')) || ' call' ||
                  case when secs > 0 then ' · ' || (secs / 60) || ' min ' || (secs % 60) || ' s' else '' end,
                jsonb_build_object('crocodial', 'call:' || (r ->> 'id'), 'durationSec', secs,
                  'outcome', case when coalesce((r ->> 'connected')::boolean, false) then 'Connected' else 'Not connected' end),
                (r ->> 'call_at')::timestamptz)
        on conflict (business_id, (meta ->> 'crocodial')) where meta ? 'crocodial' do nothing;
        n := n + 1;
      end if;
      continue;
    end if;

    if p_resource = 'recordings' then
      url := r ->> 'recording_url';
      if url is null or url !~ '^https://[^\s"<>]+$' or length(url) > 1000 then continue; end if;  -- only plain https links reach a page
      update public.crocodial_calls c set recording_url = url
      where c.business_id = p_business and (c.call_id::text = r ->> 'call_id'
        or (c.phone_e164 = phone and abs(extract(epoch from c.call_at - (r ->> 'recorded_at')::timestamptz)) < 120));
      update public.timeline_events t set meta = t.meta || jsonb_build_object('recordingUrl', url)
      where t.business_id = p_business and t.meta ->> 'crocodial' in
        (select 'call:' || c.call_id from public.crocodial_calls c where c.business_id = p_business and c.recording_url = url);
      if not found and lead is not null then  -- the call itself isn't in the FMS: keep the recording on its own line
        insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, meta, at)
        values (p_business, lead, 'call', left(coalesce(r -> 'recorded_by' ->> 'name', 'Crocodial'), 120), 'Call recording',
                jsonb_build_object('crocodial', 'recording:' || (r ->> 'id'), 'durationSec', coalesce(round((r ->> 'duration_seconds')::numeric)::int, 0), 'recordingUrl', url),
                coalesce((r ->> 'recorded_at')::timestamptz, now()))
        on conflict (business_id, (meta ->> 'crocodial')) where meta ? 'crocodial' do nothing;
      end if;
      n := n + 1;
      continue;
    end if;

    if lead is null then continue; end if;
    if p_resource = 'remarks' then
      who := r -> 'written_by' ->> 'name';
      select * into staff from public.crocodial_staff where business_id = p_business and employee_id = (r -> 'written_by' ->> 'id')::bigint;
      insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title, body, meta, at)
      values (p_business, lead, 'note', staff.profile_id, left(coalesce(who, 'Crocodial'), 120), 'Remark in Crocodial', left(r ->> 'remark', 1000),
              jsonb_build_object('crocodial', 'remark:' || (r ->> 'id')), coalesce((r ->> 'created_at')::timestamptz, now()))
      on conflict (business_id, (meta ->> 'crocodial')) where meta ? 'crocodial' do update set body = excluded.body;
      n := n + 1;
    elsif p_resource = 'followups' then
      who := r -> 'created_by' ->> 'name';
      select * into staff from public.crocodial_staff where business_id = p_business and employee_id = (r -> 'created_by' ->> 'id')::bigint;
      insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title, body, meta, at)
      values (p_business, lead, 'note', staff.profile_id, left(coalesce(who, 'Crocodial'), 120),
              case when coalesce((r ->> 'done')::boolean, false) then 'Follow-up done' else 'Follow-up set for ' ||
                to_char((r ->> 'scheduled_at')::timestamptz at time zone 'Asia/Kolkata', 'DD Mon, HH24:MI') end,
              left(r ->> 'note', 1000), jsonb_build_object('crocodial', 'followup:' || (r ->> 'id')), coalesce((r ->> 'created_at')::timestamptz, now()))
      on conflict (business_id, (meta ->> 'crocodial')) where meta ? 'crocodial' do update set title = excluded.title, body = excluded.body;
      n := n + 1;
    end if;
   -- Only what this row holds: any other problem (a deadlock, say) still stops the round, which is tried again.
   exception when data_exception or integrity_constraint_violation then
    raise warning 'Crocodial: skipped a row of %: %', p_resource, sqlerrm;
   end;
  end loop;
  return n;
end $$;

-- 8. Lead sources page. Copied from 20261212000800_lead_capture.sql; new: WhatsApp is a kind of source of its own, not "Offline".
create or replace function private.source_channel(p_name text) returns text language sql immutable set search_path = '' as $$
  select case when p_name in ('99acres', 'MagicBricks', 'Housing.com') then 'Portal' when p_name in ('Meta Ads', 'Google Ads') then 'Ads'
              when p_name in ('3D website', 'Website chat') then 'Website' when p_name = 'WhatsApp' then 'WhatsApp'
              when p_name = 'Reference' then 'Referral' else 'Offline' end $$;

-- 9. Functions for signed-in people that somebody without signing in could call. They all refuse inside; now they are closed at the door.
revoke execute on function public.create_lead_source(text, uuid), public.deactivate_lead_source(uuid), public.lead_source_stats(), public.sending_settings(),
  public.set_sending_mode(text, text[]), public.set_bolify_agent(text, text), public.request_ai_call(uuid), public.record_ai_call_outcome(uuid, text, text),
  public.messaging_connection(), public.connect_whatsapp(text, text, text, text), public.connect_email(text, text, text), public.disconnect_messaging(text),
  public.set_test_emails(text[]), public.connect_whatsapp_webhook(text, text), public.set_live_for_typed_leads(boolean) from public, anon;
grant execute on function public.create_lead_source(text, uuid), public.deactivate_lead_source(uuid), public.lead_source_stats(), public.sending_settings(),
  public.set_sending_mode(text, text[]), public.set_bolify_agent(text, text), public.request_ai_call(uuid), public.record_ai_call_outcome(uuid, text, text),
  public.messaging_connection(), public.connect_whatsapp(text, text, text, text), public.connect_email(text, text, text), public.disconnect_messaging(text),
  public.set_test_emails(text[]), public.connect_whatsapp_webhook(text, text), public.set_live_for_typed_leads(boolean) to authenticated;

-- 10. The API looks for the number first and saves then, so two requests in one moment both found nothing. "Save anyway" says so in a header.
create function private.lead_twice() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if nullif(current_setting('request.headers', true), '')::json ->> 'x-allow-duplicate' = '1' then return new; end if;
  perform pg_advisory_xact_lock(hashtext(new.business_id::text || new.phone_e164));  -- the lock private.capture_row takes
  if exists (select 1 from public.leads l where l.business_id = new.business_id and l.phone_e164 = new.phone_e164 and l.project_id = new.project_id
             and l.created_at > clock_timestamp() - interval '5 seconds') then
    raise exception 'This lead was saved a moment ago.' using errcode = '23505';
  end if;
  return new;
end $$;
revoke all on function private.lead_twice() from public, anon, authenticated;
create trigger leads_twice before insert on public.leads for each row when (auth.uid() is not null) execute function private.lead_twice();
