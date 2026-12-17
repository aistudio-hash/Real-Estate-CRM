-- Answers during the AI call (pitch demo): Bolify's agent can send what the customer just said while the call is still on,
-- through a second webhook tool with only the phone number and the answer fields. Such a report (no outcome, no summary)
-- fills the lead's requirements and leaves the call open; the lead page polls and fills in field by field.
-- A report whose number matches no open call goes to the business's only open call, when there is exactly one, because
-- the agent may not know the customer's number. Two calls at once in one business still need the number.
-- Rollback: re-run receive_ai_call_report from 20261216000200_ai_call_answers.sql, then
-- alter table public.ai_call_reports drop constraint ai_call_reports_result_check, add constraint ai_call_reports_result_check
--   check (result in ('applied', 'unmatched', 'refused', 'failed')) (after deleting the 'live' rows).

alter table public.ai_call_reports drop constraint ai_call_reports_result_check;
alter table public.ai_call_reports add constraint ai_call_reports_result_check check (result in ('applied', 'live', 'unmatched', 'refused', 'failed'));

create or replace function public.receive_ai_call_report(p_hook uuid, p_secret text, p_payload jsonb) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare k public.calling_connections; digits text; phone text; c public.ai_calls; rep uuid; dur int; live boolean;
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
  live := private.ai_call_text(p_payload ->> 'call_outcome') is null and private.ai_call_text(p_payload ->> 'call_summary') is null;
  -- 1. Stored before anything else, so a report that fails below is still there to replay.
  insert into public.ai_call_reports (business_id, payload, result) values (k.business_id, p_payload, 'unmatched') returning id into rep;
  digits := regexp_replace(coalesce(p_payload ->> 'phone_number', ''), '\D', '', 'g');
  phone := case when digits ~ '^[6-9]\d{9}$' then '+91' || digits when digits ~ '^91[6-9]\d{9}$' then '+' || digits end;
  -- 2. The newest open call to that number in this business; else the only open call, if there is just one.
  select a.* into c from public.ai_calls a join public.leads l on l.id = a.lead_id
  where a.business_id = k.business_id and a.status in ('placing', 'placed') and l.phone_e164 = phone
  order by a.created_at desc limit 1 for update of a;
  if c.id is null and (select count(*) from public.ai_calls a where a.business_id = k.business_id and a.status in ('placing', 'placed')) = 1 then
    select a.* into c from public.ai_calls a where a.business_id = k.business_id and a.status in ('placing', 'placed') for update;
  end if;
  if c.id is null then return 'unmatched'; end if;
  begin
    -- 3. A finished call: the outcome, summary and the rest close it (an answers-only report leaves it open).
    if not live then
      dur := case when p_payload ->> 'call_duration' ~ '^\d{1,6}(\.\d+)?$' then round((p_payload ->> 'call_duration')::numeric)::int end;
      perform private.apply_ai_call(c.id, private.ai_call_outcome(p_payload ->> 'call_outcome'), nullif(p_payload ->> 'call_summary', ''),
        nullif(p_payload ->> 'sentiment_analysis', ''),
        case when p_payload ->> 'recording_url' ~ '^https://[^\s<>"]+$' then p_payload ->> 'recording_url' end, dur);
    end if;
    -- 4. The customer's answers fill the lead's requirements.
    if private.ai_call_answers(p_payload) <> '{}' then
      perform set_config('fms.flow', '1', true);
      update public.leads set requirements = requirements || private.ai_call_answers(p_payload) where id = c.lead_id;
      perform set_config('fms.flow', '', true);
    end if;
    update public.ai_call_reports set result = case when live then 'live' else 'applied' end, call_id = c.id where id = rep;
    return case when live then 'live' else 'applied' end;
  exception when others then
    update public.ai_call_reports set result = 'failed', call_id = c.id, error = left(sqlerrm, 300) where id = rep;
    return 'failed';
  end;
end $$;
