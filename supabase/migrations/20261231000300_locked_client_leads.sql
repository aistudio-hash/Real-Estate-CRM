-- A client whose access is stopped (not renewed, not paid) keeps getting leads: they are saved and wait until access is restored.
-- Before this, a portal, a website form or a first WhatsApp message was refused and the enquiry was lost (owner's plan, 30 Dec 2026).
-- Nothing else opens up: nobody of the client can sign in, private.contact_block keeps messages and AI calls away, and no visit can be booked.
-- Safe to run twice.
-- Rollback: recreate public.capture_lead from 20261214000300_lead_import.sql, private.landing_source and public.capture_landing_lead from
-- 20261221000200_chatbot_and_landing_booking.sql and private.whatsapp_message from the newest file before this one that has it.

-- The website form's source, whether or not the client's access is stopped. Booking a visit keeps asking private.landing_source.
create or replace function private.lead_form_source(p_project uuid) returns public.lead_sources language sql stable security definer set search_path = '' as $$
  select src.* from public.lead_sources src join public.projects p on p.id = p_project and p.business_id = src.business_id
  where src.active and src.name = '3D website' and (src.project_id = p_project or src.project_id is null)
  order by (src.project_id is not null) desc, src.created_at desc limit 1 $$;
revoke execute on function private.lead_form_source(uuid) from public, anon, authenticated;

create or replace function private.landing_source(p_project uuid) returns public.lead_sources language sql stable security definer set search_path = '' as $$
  select (s).* from (select private.lead_form_source(p_project) as s) x
  where exists (select 1 from public.businesses b where b.id = (x.s).business_id and b.status = 'active') $$;

-- One condition goes from each of these; the rest of the function stays as it is, line endings included.
do $$
declare f record; def text; made text;
begin
  for f in select * from (values
    ('public.capture_lead(uuid,text,jsonb)', '\s+or exists \(select 1 from public\.businesses b where b\.id = s\.business_id and b\.status <> ''active''\)', ''),
    ('public.capture_landing_lead(uuid,jsonb)', 'private\.landing_source\(', 'private.lead_form_source('),
    ('private.whatsapp_message(public.messaging_connections,uuid,text,jsonb,jsonb)', 'if not active or ours or kind', 'if ours or kind')
  ) v(name, old, new) loop
    def := pg_get_functiondef(f.name::regprocedure);
    made := regexp_replace(def, f.old, f.new);
    if made <> def then execute made;
    elsif def ~ f.old or (f.new <> '' and position(f.new in def) = 0) then raise exception '% is not the expected version', f.name;
    end if;
  end loop;
end $$;
