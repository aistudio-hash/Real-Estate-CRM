-- Lead import: a CSV, Excel or Google Sheet file (Meta's lead export included) is read in the browser and its rows go
-- through the same checks as the capture address, as leads of one of the business's connected sources. A row that is
-- already a lead is added to its history, never copied.
-- The capture logic moves into private.capture_row so the address and the import share it; capture_lead keeps checking the secret.
-- Rollback: drop function public.import_leads(uuid, jsonb); restore public.capture_lead from 20261212000800_lead_capture.sql;
-- drop function private.capture_row(public.lead_sources, jsonb).

-- Everything capture_lead did after the secret check, unchanged.
create function private.capture_row(s public.lead_sources, p_payload jsonb) returns table (result text, lead_id uuid)
language plpgsql volatile security definer set search_path = '' as $$
declare digits text; phone text; existing uuid; project uuid; created uuid; name text;
begin
  -- Keep only the known fields, trimmed to size, whatever was sent.
  p_payload := jsonb_strip_nulls(jsonb_build_object('name', left(p_payload ->> 'name', 200), 'phone', left(p_payload ->> 'phone', 40),
    'email', left(p_payload ->> 'email', 200), 'project', left(p_payload ->> 'project', 120), 'message', left(p_payload ->> 'message', 2000)));
  name := trim(coalesce(p_payload ->> 'name', ''));
  digits := regexp_replace(coalesce(p_payload ->> 'phone', ''), '\D', '', 'g');
  phone := case when digits ~ '^[6-9]\d{9}$' then '+91' || digits when digits ~ '^91[6-9]\d{9}$' then '+' || digits end;
  if phone is null or length(name) < 2 or length(name) > 80 then
    insert into public.capture_events (business_id, source_id, payload, result) values (s.business_id, s.id, p_payload, 'invalid');
    return query select 'invalid'::text, null::uuid; return;
  end if;
  -- One capture at a time per phone in a business, so two posts at once can't create two leads.
  perform pg_advisory_xact_lock(hashtext(s.business_id::text || phone));
  select l.id into existing from public.leads l where l.business_id = s.business_id and l.phone_e164 = phone limit 1;
  if existing is not null then
    if not exists (select 1 from public.timeline_events t where t.lead_id = existing and t.title like 'Enquired again via %' and t.at > now() - interval '1 day') then
      insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body)
      values (s.business_id, existing, 'note', 'Lead capture', 'Enquired again via ' || s.name, left(p_payload ->> 'message', 1000));
    end if;
    insert into public.capture_events (business_id, source_id, payload, result, lead_id) values (s.business_id, s.id, p_payload, 'duplicate', existing);
    update public.lead_sources set last_lead_at = now() where id = s.id;
    return query select 'duplicate'::text, existing; return;
  end if;
  select p.id into project from public.projects p where p.business_id = s.business_id and lower(p.name) = lower(trim(p_payload ->> 'project'));
  project := coalesce(project, s.project_id, (select p.id from public.projects p where p.business_id = s.business_id order by p.created_at limit 1));
  if project is null then
    insert into public.capture_events (business_id, source_id, payload, result) values (s.business_id, s.id, p_payload, 'invalid');
    return query select 'invalid'::text, null::uuid; return;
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

-- The private address: checks the secret, then the shared logic.
create or replace function public.capture_lead(p_source uuid, p_secret text, p_payload jsonb) returns table (result text, lead_id uuid)
language plpgsql volatile security definer set search_path = '' as $$
declare s public.lead_sources;
begin
  select * into s from public.lead_sources where id = p_source and active;
  if s.id is null then return query select 'refused'::text, null::uuid; return; end if;
  if s.secret_hash is distinct from encode(extensions.digest(coalesce(p_secret, ''), 'sha256'), 'hex')
     or exists (select 1 from public.businesses b where b.id = s.business_id and b.status <> 'active') then
    -- Counted, but nothing a caller without the secret sent is stored.
    insert into public.capture_events (business_id, source_id, payload, result) values (s.business_id, s.id, '{}', 'refused');
    return query select 'refused'::text, null::uuid; return;
  end if;
  return query select * from private.capture_row(s, p_payload);
end $$;

-- Import from a file: business admins and sales managers, into one of their connected sources, at most 2000 rows a time.
-- Answers the counts and the numbers of the rows that couldn't be used (1 = the first row after the header).
create function public.import_leads(p_source uuid, p_rows jsonb) returns jsonb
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
  for r in select value as row, ordinality as n from jsonb_array_elements(p_rows) with ordinality loop
    select c.result into res from private.capture_row(s, case when jsonb_typeof(r.row) = 'object' then r.row else '{}' end) c;
    if res = 'created' then created := created + 1; elsif res = 'duplicate' then duplicate := duplicate + 1; else bad := bad || r.n::int; end if;
  end loop;
  insert into public.audit_events (business_id, actor_id, action, target)
  values (b, auth.uid(), 'Imported leads', s.name || ': ' || created || ' new, ' || duplicate || ' already known, ' || coalesce(array_length(bad, 1), 0) || ' skipped');
  return jsonb_build_object('created', created, 'duplicate', duplicate, 'invalid', coalesce(array_length(bad, 1), 0), 'invalidRows', to_jsonb(bad[1:50]));
end $$;

revoke execute on function private.capture_row(public.lead_sources, jsonb) from public, anon, authenticated;
revoke execute on function public.import_leads(uuid, jsonb) from public, anon;
grant execute on function public.import_leads(uuid, jsonb) to authenticated;
