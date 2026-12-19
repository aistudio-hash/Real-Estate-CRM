-- A known number that fills a project landing page form again (a returning buyer, or a repeat demo) gets a fresh AI
-- call on its existing lead, instead of only an "Enquired again" note. Still one lead per person.
-- At most one call every 5 minutes per lead, so the public form can't be used to ring someone over and over; the usual
-- rules of private.place_ai_call (one open call, India only, Test mode reaches only test numbers) still apply.
-- Only the landing page form does this: the capture address, Crocodial and file imports keep the note only.
-- Rollback: recreate public.capture_landing_lead from 20261217000800_landing_page_leads.sql.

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
