-- International phone numbers: a lead's number may be from any country (an NRI buyer, say), written with its country
-- code. Indian mobiles keep their old rule (+91 and 10 digits starting 6 to 9) and can still be sent without +91.
-- WhatsApp and e-mail reach every lead; AI calls stay India-only (an automatic one is skipped with a timeline note).
-- Business support numbers, owner numbers and test numbers stay Indian.
-- Rollback: delete leads whose number isn't +91 (or move them out), then restore leads_phone_e164_check and
-- private.mask_phone from 20261212000300_leads.sql, private.capture_row from 20261214000300_lead_import.sql,
-- private.place_ai_call from 20261217000200_live_for_typed_leads.sql; drop function private.normalize_phone(text).

alter table public.leads drop constraint leads_phone_e164_check;
alter table public.leads add constraint leads_phone_e164_check
  check (phone_e164 ~ '^\+91[6-9][0-9]{9}$' or (phone_e164 ~ '^\+[1-9][0-9]{7,14}$' and phone_e164 !~ '^\+91'));

-- Same rule as toE164 in packages/shared/src/phone.ts. Null when the number can't be right.
create function private.normalize_phone(p text) returns text language sql immutable set search_path = '' as $$
  select case
    when v ~ '^(\+?91|0)?[6-9][0-9]{9}$' then '+91' || right(v, 10)
    when v ~ '^\+91' then null
    when v ~ '^\+[1-9][0-9]{7,14}$' then v
  end
  -- Spaces, brackets, dots and dashes go; so does a label in front, like Meta's "p:+91…"; a leading 00 means +.
  from (select regexp_replace(regexp_replace(regexp_replace(coalesce(p, ''), '[\s().-]', '', 'g'), '^[^0-9+]+', ''), '^00', '+') as v) n $$;

-- Same form as maskPhone in packages/shared/src/phone.ts.
create or replace function private.mask_phone(p text) returns text language sql immutable set search_path = '' as $$
  select case when p like '+91%' then '+91 ' || substr(right(p, 10), 1, 2) || '•• ••' || right(p, 4)
              -- Country code from ITU's numbering plan: +1 and +7, the two-digit codes below, else three digits.
              else left(p, case when p ~ '^\+[17]' then 2 when p ~ '^\+(2[07]|3[0-469]|4[013-9]|5[1-8]|6[0-6]|8[1246]|9[0-58])' then 3 else 4 end)
                   || ' •••• ' || right(p, 4) end $$;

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

create or replace function private.place_ai_call(l public.leads, p_by uuid, p_auto boolean) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare b public.businesses; k public.calling_connections; c uuid; key text; first_name text; last_name text; project text; actor text;
begin
  select * into b from public.businesses where id = l.business_id;
  select * into k from public.calling_connections where business_id = l.business_id;
  actor := coalesce((select full_name from public.profiles where id = p_by), 'Automation');
  if k.business_id is null or lower(k.provider) <> 'bolify' or k.agent_id is null then
    if p_auto then return null; end if;
    raise exception 'Connect Bolify and pick its agent first' using errcode = '22023';
  end if;
  -- AI calls stay India-only: an international call may cost more or be blocked by the dialer.
  if l.phone_e164 not like '+91%' then
    if p_auto then
      insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, body)
      values (l.business_id, l.id, 'ai_call', actor, 'AI call skipped', 'The number is outside India. Call or WhatsApp this customer yourself.');
      return null;
    end if;
    raise exception 'AI calls only go to Indian (+91) numbers. Call or WhatsApp this customer yourself.' using errcode = '22023';
  end if;
  if exists (select 1 from public.ai_calls a where a.lead_id = l.id and a.status in ('placing', 'placed')) then
    if p_auto then return null; end if;
    raise exception 'An AI call to this lead is already under way' using errcode = '22023';
  end if;
  if b.sending_mode = 'simulated' then
    insert into public.ai_calls (business_id, lead_id, status, requested_by, finished_at) values (l.business_id, l.id, 'simulated', p_by, now()) returning id into c;
    insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title, body)
    values (l.business_id, l.id, 'ai_call', p_by, actor, 'AI call (simulated)', 'Sending mode is Simulated: no call was placed.');
    return c;
  end if;
  if not (l.phone_e164 = any (b.test_numbers)) and not (b.live_for_typed_leads and l.entered_by_hand) then
    if p_auto then return null; end if;
    raise exception 'In test mode, AI calls only go to the business''s test numbers' using errcode = '22023';
  end if;
  first_name := split_part(l.customer_name, ' ', 1);
  last_name := coalesce(nullif(trim(substr(l.customer_name, length(first_name) + 1)), ''), '-');
  select p.name into project from public.projects p where p.id = l.project_id;
  select decrypted_secret into key from vault.decrypted_secrets where id = k.secret_id;
  insert into public.ai_calls (business_id, lead_id, status, requested_by) values (l.business_id, l.id, 'placing', p_by) returning id into c;
  update public.ai_calls set request_id = net.http_post(
    url := coalesce(nullif(k.api_url, ''), 'https://api.bolifyai.com/api/v1') || '/playground/call',
    headers := jsonb_build_object('x-api-key', key, 'Content-Type', 'application/json'),
    body := jsonb_build_object('first_name', first_name, 'last_name', last_name, 'email', coalesce(l.email, ''),
      'phone_number', jsonb_build_array(l.phone_e164), 'assistant_id', k.agent_id, 'dialer_id', k.dialer_id,
      -- Bolify reads these as script variables ({{project_name}}); every one has a value so the agent never invents one.
      'description', jsonb_build_object('project_name', coalesce(project, 'our project'), 'customer_name', l.customer_name)::text),
    timeout_milliseconds := 15000) where id = c;
  insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title, meta)
  values (l.business_id, l.id, 'ai_call', p_by, actor, case when p_auto then 'AI call started automatically' else 'AI call requested' end,
          jsonb_build_object('callId', c));
  return c;
end $$;

revoke execute on function private.normalize_phone(text) from public, anon, authenticated;
