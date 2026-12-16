-- What the customer said on the AI call (pitch demo, /mnt/project-files/pitch-demo/ai-call-script.md): Bolify fills these
-- extra fields in its end-of-call webhook, and they go into the lead's requirements, the same panel a salesperson fills in.
-- Bolify's AI writes them in its own words, so each one is cleaned here; a blank or "not mentioned" answer changes nothing.

-- A text answer, trimmed; empty when the customer did not say.
create or replace function private.ai_call_text(p text) returns text language sql immutable set search_path = '' as $$
  select case when t = '' or lower(t) ~ '^(n/?a|na|none|null|nil|unknown|not sure|-+|not (mentioned|specified|discussed|provided|asked|known))\.?$'
              then null else t end
  from (select left(btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g')), 80) as t) x $$;

-- A budget in lakh (what Bolify is asked for), as whole rupees (how requirements store it); empty unless 1 to 100000 lakh.
create or replace function private.ai_call_lakh(p text) returns bigint language sql immutable set search_path = '' as $$
  select case when v between 1 and 100000 then round(v * 100000)::bigint end
  from (select case when btrim(coalesce(p, '')) ~ '^\d{1,6}(\.\d{1,2})?$' then btrim(p)::numeric end as v) x $$;

-- The requirements to merge into the lead, with the keys the app reads (packages/shared Requirements).
create or replace function private.ai_call_answers(p jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'propertyType', private.ai_call_text(p ->> 'property_type'),
    -- least/greatest skip nulls, so a single figure stays on its own side; a min above the max is swapped.
    'budgetMin', case when lo is not null then least(lo, hi) end, 'budgetMax', case when hi is not null then greatest(lo, hi) end,
    'location', private.ai_call_text(p ->> 'preferred_location'),
    'purpose', private.ai_call_text(p ->> 'purchase_purpose'),
    'timeline', private.ai_call_text(p ->> 'buying_timeline'),
    'financing', private.ai_call_text(p ->> 'home_loan'),
    'siteVisit', private.ai_call_text(p ->> 'site_visit_time'),
    'callback', private.ai_call_text(p ->> 'callback_time')))
  from (select private.ai_call_lakh(p ->> 'budget_min_lakh') as lo, private.ai_call_lakh(p ->> 'budget_max_lakh') as hi) x $$;

revoke execute on function private.ai_call_text(text), private.ai_call_lakh(text), private.ai_call_answers(jsonb) from public, anon, authenticated;

-- Bolify's report, as before, now also keeping the answers.
create or replace function public.receive_ai_call_report(p_hook uuid, p_secret text, p_payload jsonb) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare k public.calling_connections; digits text; phone text; c public.ai_calls; rep uuid; dur int;
begin
  select * into k from public.calling_connections where hook_id = p_hook;
  if k.business_id is null then return 'refused'; end if;
  if k.hook_secret_hash is distinct from encode(extensions.digest(coalesce(p_secret, ''), 'sha256'), 'hex') then
    insert into public.ai_call_reports (business_id, payload, result) values (k.business_id, '{}', 'refused');
    return 'refused';
  end if;
  -- Keep only the known fields, trimmed (this function is reachable without the API in front).
  p_payload := jsonb_strip_nulls(jsonb_build_object('phone_number', left(p_payload ->> 'phone_number', 40),
    'call_outcome', left(p_payload ->> 'call_outcome', 120), 'call_summary', left(p_payload ->> 'call_summary', 2000),
    'sentiment_analysis', left(p_payload ->> 'sentiment_analysis', 40), 'recording_url', left(p_payload ->> 'recording_url', 500),
    'call_duration', left(p_payload ->> 'call_duration', 12),
    'property_type', left(p_payload ->> 'property_type', 80), 'budget_min_lakh', left(p_payload ->> 'budget_min_lakh', 12),
    'budget_max_lakh', left(p_payload ->> 'budget_max_lakh', 12), 'preferred_location', left(p_payload ->> 'preferred_location', 80),
    'purchase_purpose', left(p_payload ->> 'purchase_purpose', 80), 'buying_timeline', left(p_payload ->> 'buying_timeline', 80),
    'home_loan', left(p_payload ->> 'home_loan', 80), 'site_visit_time', left(p_payload ->> 'site_visit_time', 80),
    'callback_time', left(p_payload ->> 'callback_time', 80)));
  -- 1. Stored before anything else, so a report that fails below is still there to replay.
  insert into public.ai_call_reports (business_id, payload, result) values (k.business_id, p_payload, 'unmatched') returning id into rep;
  digits := regexp_replace(coalesce(p_payload ->> 'phone_number', ''), '\D', '', 'g');
  phone := case when digits ~ '^[6-9]\d{9}$' then '+91' || digits when digits ~ '^91[6-9]\d{9}$' then '+' || digits end;
  -- 2. The newest open call to that number in this business.
  select a.* into c from public.ai_calls a join public.leads l on l.id = a.lead_id
  where a.business_id = k.business_id and a.status in ('placing', 'placed') and l.phone_e164 = phone
  order by a.created_at desc limit 1 for update of a;
  if c.id is null then return 'unmatched'; end if;
  begin
    dur := case when p_payload ->> 'call_duration' ~ '^\d{1,6}(\.\d+)?$' then round((p_payload ->> 'call_duration')::numeric)::int end;
    perform private.apply_ai_call(c.id, private.ai_call_outcome(p_payload ->> 'call_outcome'), nullif(p_payload ->> 'call_summary', ''),
      nullif(p_payload ->> 'sentiment_analysis', ''),
      case when p_payload ->> 'recording_url' ~ '^https://[^\s<>"]+$' then p_payload ->> 'recording_url' end, dur);
    -- 3. The customer's answers fill the lead's requirements (the AI call line above already records the call).
    if private.ai_call_answers(p_payload) <> '{}' then
      perform set_config('fms.flow', '1', true);
      update public.leads set requirements = requirements || private.ai_call_answers(p_payload) where id = c.lead_id;
      perform set_config('fms.flow', '', true);
    end if;
    update public.ai_call_reports set result = 'applied', call_id = c.id where id = rep;
    return 'applied';
  exception when others then
    update public.ai_call_reports set result = 'failed', call_id = c.id, error = left(sqlerrm, 300) where id = rep;
    return 'failed';
  end;
end $$;

