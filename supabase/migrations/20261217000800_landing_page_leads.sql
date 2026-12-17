-- Project landing pages: the public form on a project's landing page creates a lead through the business's connected
-- "3D website" source (for that project, or for no project), with the same checks and history as the capture address.
-- No secret travels with the form, so only a project that has such a source accepts it.
-- With "real contacts for typed-in leads" on (pitch demo), a landing-page lead counts as typed in: the visitor gets the
-- real AI call, WhatsApp and e-mail at their own number. Off, it reaches only the test numbers, like any captured lead.
-- Rollback: drop function public.capture_landing_lead(uuid, jsonb); recreate private.lead_entered_by_hand from
-- 20261217000200_live_for_typed_leads.sql.

create or replace function private.lead_entered_by_hand() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.entered_by_hand := (auth.uid() is not null and coalesce(current_setting('fms.capture', true), '') <> '1')
                         or coalesce(current_setting('fms.landing', true), '') = '1';
  return new;
end $$;

create function public.capture_landing_lead(p_project uuid, p_payload jsonb) returns table (result text, lead_id uuid)
language plpgsql volatile security definer set search_path = '' as $$
declare s public.lead_sources;
begin
  select src.* into s from public.lead_sources src join public.projects p on p.id = p_project and p.business_id = src.business_id
    join public.businesses b on b.id = src.business_id and b.status = 'active'
  where src.active and src.name = '3D website' and (src.project_id = p_project or src.project_id is null)
  order by (src.project_id is not null) desc, src.created_at desc limit 1;
  if s.id is null then return query select 'refused'::text, null::uuid; return; end if;
  p_payload := jsonb_set(coalesce(p_payload, '{}'), '{project}', to_jsonb((select p.name from public.projects p where p.id = p_project)));
  perform set_config('fms.landing', '1', true);
  return query select * from private.capture_row(s, p_payload);
  perform set_config('fms.landing', '', true);
end $$;

revoke execute on function public.capture_landing_lead(uuid, jsonb) from public, authenticated;
grant execute on function public.capture_landing_lead(uuid, jsonb) to anon;
