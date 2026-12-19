-- A known number that fills a project landing page form again (a returning buyer, or a repeat demo) gets a fresh AI
-- call on its existing lead, instead of only an "Enquired again" note. Still one lead per person.
-- At most one call every 5 minutes per lead, so the public form can't be used to ring someone over and over; the usual
-- rules of private.place_ai_call (one open call, India only, Test mode reaches only test numbers) still apply.
-- Only the landing page form does this: the capture address, Crocodial and file imports keep the note only.
-- The same person may enquire about several projects: every automatic source (form, capture address, Crocodial,
-- import) now treats a known number as a new lead when it is for another project, with its own welcome and AI call.
-- Rollback: recreate public.capture_landing_lead from 20261217000800_landing_page_leads.sql and private.capture_row
-- from 20261218000200_international_phones.sql.

create or replace function private.capture_row(s public.lead_sources, p_payload jsonb) returns table (result text, lead_id uuid)
language plpgsql volatile security definer set search_path = '' as $$
declare phone text; existing uuid; project uuid; created uuid; name text;
begin
  -- Keep only the known fields, trimmed to size, whatever was sent.
  p_payload := jsonb_strip_nulls(jsonb_build_object('name', left(p_payload ->> 'name', 200), 'phone', left(p_payload ->> 'phone', 40),
    'email', left(p_payload ->> 'email', 200), 'project', left(p_payload ->> 'project', 120), 'message', left(p_payload ->> 'message', 2000)));
  name := trim(coalesce(p_payload ->> 'name', ''));
  phone := private.normalize_phone(p_payload ->> 'phone');
  if phone is null or length(name) < 2 or length(name) > 80 then
    insert into public.capture_events (business_id, source_id, payload, result) values (s.business_id, s.id, p_payload, 'invalid');
    return query select 'invalid'::text, null::uuid; return;
  end if;
  -- One capture at a time per phone in a business, so two posts at once can't create two leads.
  perform pg_advisory_xact_lock(hashtext(s.business_id::text || phone));
  select p.id into project from public.projects p where p.business_id = s.business_id and lower(p.name) = lower(trim(p_payload ->> 'project'));
  project := coalesce(project, s.project_id, (select p.id from public.projects p where p.business_id = s.business_id order by p.created_at limit 1));
  if project is null then
    insert into public.capture_events (business_id, source_id, payload, result) values (s.business_id, s.id, p_payload, 'invalid');
    return query select 'invalid'::text, null::uuid; return;
  end if;
  -- The same person may be a lead of several projects: a known number is a new lead for another project.
  select l.id into existing from public.leads l where l.business_id = s.business_id and l.phone_e164 = phone and l.project_id = project limit 1;
  if existing is not null then
    if not exists (select 1 from public.timeline_events t where t.lead_id = existing and t.title like 'Enquired again via %' and t.at > now() - interval '1 day') then
      insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body)
      values (s.business_id, existing, 'note', 'Lead capture', 'Enquired again via ' || s.name, left(p_payload ->> 'message', 1000));
    end if;
    insert into public.capture_events (business_id, source_id, payload, result, lead_id) values (s.business_id, s.id, p_payload, 'duplicate', existing);
    update public.lead_sources set last_lead_at = now() where id = s.id;
    return query select 'duplicate'::text, existing; return;
  end if;
  perform set_config('fms.capture', '1', true);
  insert into public.leads (business_id, project_id, customer_name, phone_e164, email, source, owner_id, requirements)
  values (s.business_id, project, name, phone, nullif(left(trim(p_payload ->> 'email'), 200), ''), s.name, private.assign_captured(s.business_id),
          case when p_payload ? 'message' then jsonb_build_object('notes', left(p_payload ->> 'message', 1000)) else '{}'::jsonb end)
  returning id into created;
  perform set_config('fms.capture', '', true);
  insert into public.capture_events (business_id, source_id, payload, result, lead_id) values (s.business_id, s.id, p_payload, 'created', created);
  update public.lead_sources set last_lead_at = now() where id = s.id;
  return query select 'created'::text, created;
end $$;

create or replace function public.capture_landing_lead(p_project uuid, p_payload jsonb) returns table (result text, lead_id uuid)
language plpgsql volatile security definer set search_path = '' as $$
declare s public.lead_sources; r record;
begin
  select src.* into s from public.lead_sources src join public.projects p on p.id = p_project and p.business_id = src.business_id
    join public.businesses b on b.id = src.business_id and b.status = 'active'
  where src.active and src.name = '3D website' and (src.project_id = p_project or src.project_id is null)
  order by (src.project_id is not null) desc, src.created_at desc limit 1;
  if s.id is null then return query select 'refused'::text, null::uuid; return; end if;
  p_payload := jsonb_set(coalesce(p_payload, '{}'), '{project}', to_jsonb((select p.name from public.projects p where p.id = p_project)));
  perform set_config('fms.landing', '1', true);
  select * into r from private.capture_row(s, p_payload);
  perform set_config('fms.landing', '', true);
  if r.result = 'duplicate'
     and not exists (select 1 from public.ai_calls a where a.lead_id = r.lead_id and a.created_at > now() - interval '5 minutes') then
    perform private.place_ai_call(l, null, true) from public.leads l where l.id = r.lead_id;
  end if;
  return query select r.result, r.lead_id;
end $$;

revoke execute on function public.capture_landing_lead(uuid, jsonb) from public, authenticated;
grant execute on function public.capture_landing_lead(uuid, jsonb) to anon;
