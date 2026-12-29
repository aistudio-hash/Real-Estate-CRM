-- Resale properties (docs/superpowers/specs/2026-12-29-resale-properties-design.md): one home, plot or shop sold by its current owner, kept as a second
-- kind of project, so leads, visits, messages and reports work for it.
-- * projects.kind; resale_details (facts, everyone in the business reads them); resale_owners (name, phone, private note: admins and managers only;
--   two tables because row level security hides rows, not columns).
-- * Resale never gets in a builder project's way: an enquiry or a message means a resale property only by its full title or id, and an
--   enquiry that names nothing goes to a builder project first.
-- * Sold or on hold: private.can_offer is false. Its open leads get no automatic messages or calls; messages about a booked visit still go.
-- Rollback: recreate private.match_project and private.capture_row from 20261223000700_lead_intake_and_speed.sql, private.named_project and
-- private.message_block from 20261223000800_messages_and_whatsapp.sql, private.contact_block from 20261223000600_contact_rules.sql,
-- private.unknown_project from 20261221000200_chatbot_and_landing_booking.sql and public.create_project from 20261212000600_projects_team.sql; drop
-- function public.create_resale_property(jsonb), public.update_resale_property(uuid, jsonb), public.set_resale_status(uuid, text),
-- private.save_resale(uuid, jsonb), private.can_offer(uuid); drop trigger projects_resale_name on public.projects; drop function private.resale_name();
-- drop table public.resale_owners, public.resale_details; delete the resale projects; drop column projects.kind; put the old unit_types checks back.

alter table public.projects add column kind text not null default 'builder' check (kind in ('builder', 'resale')),
  add constraint projects_resale_status_check check (kind = 'builder' or status <> 'pre_launch');

-- Shops, small areas and land. The builder form's own limits are now checked in create_project.
alter table public.unit_types drop constraint unit_types_configuration_check, drop constraint unit_types_carpet_sqft_check, drop constraint unit_types_price_check,
  add constraint unit_types_configuration_check check (configuration in ('1 BHK', '2 BHK', '3 BHK', '4 BHK', 'Villa', 'Plot', 'Shop')),
  add constraint unit_types_carpet_sqft_check check (carpet_sqft between 50 and 1000000),
  add constraint unit_types_price_check check (price between 100000 and 50000000000);

create table public.resale_details (
  project_id uuid primary key references public.projects on delete cascade,
  business_id uuid not null references public.businesses on delete cascade,
  building text not null default '' check (length(building) <= 80),
  floor text not null default '' check (length(floor) <= 20),
  condition text not null check (condition in ('vacant', 'owner', 'rented'))
);
create table public.resale_owners (
  project_id uuid primary key references public.projects on delete cascade,
  business_id uuid not null references public.businesses on delete cascade,
  name text not null check (length(name) between 2 and 80),
  phone_e164 text not null check (phone_e164 ~ '^\+[1-9][0-9]{6,14}$'),
  note text not null default '' check (length(note) <= 500)
);
create index resale_details_business_id_idx on public.resale_details (business_id);
create index resale_owners_business_id_idx on public.resale_owners (business_id);

alter table public.resale_details enable row level security;
alter table public.resale_owners enable row level security;
revoke all on public.resale_details, public.resale_owners from anon, authenticated;
grant select, insert, update, delete on public.resale_details, public.resale_owners to authenticated;
create policy resale_details_read on public.resale_details for select to authenticated using (
  (select private.is_active()) and ((select private.my_role()) = 'super_admin' or business_id = (select private.my_business_id())));
create policy resale_owners_read on public.resale_owners for select to authenticated using (
  (select private.is_active()) and ((select private.my_role()) = 'super_admin'
    or ((select private.my_role()) in ('business_admin', 'sales_manager') and business_id = (select private.my_business_id()))));
create policy resale_details_write on public.resale_details for all to authenticated
  using ((select private.is_active()) and (select private.my_role()) = 'business_admin' and business_id = (select private.my_business_id()))
  with check ((select private.is_active()) and (select private.my_role()) = 'business_admin' and business_id = (select private.my_business_id())
              and exists (select 1 from public.projects p where p.id = project_id and p.business_id = resale_details.business_id and p.kind = 'resale'));
create policy resale_owners_write on public.resale_owners for all to authenticated
  using ((select private.is_active()) and (select private.my_role()) = 'business_admin' and business_id = (select private.my_business_id()))
  with check ((select private.is_active()) and (select private.my_role()) = 'business_admin' and business_id = (select private.my_business_id())
              and exists (select 1 from public.projects p where p.id = project_id and p.business_id = resale_owners.business_id and p.kind = 'resale'));
create policy resale_details_mfa on public.resale_details as restrictive for all to authenticated
  using ((select private.mfa_satisfied())) with check ((select private.mfa_satisfied()));
create policy resale_owners_mfa on public.resale_owners as restrictive for all to authenticated
  using ((select private.mfa_satisfied())) with check ((select private.mfa_satisfied()));

-- Whether buyers may be offered this: always for a builder project (as before), a resale property only while it is for sale.
create function private.can_offer(p_project uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select p.kind = 'builder' or p.status = 'selling' from public.projects p where p.id = p_project), false) $$;

-- Buyers and enquiries mean a resale property by its title alone, so no other project of the business may have the same one.
create function private.resale_name() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('project-name:' || new.business_id));
  if exists (select 1 from public.projects p where p.business_id = new.business_id and p.id <> new.id and lower(btrim(p.name)) = lower(btrim(new.name))
             and 'resale' in (p.kind, new.kind)) then
    raise exception 'You already have a property with this title. Change it a little' using errcode = '22023', hint = 'FIELD:name';
  end if;
  return new;
end $$;
create trigger projects_resale_name before insert or update of name, kind on public.projects for each row execute function private.resale_name();

-- The facts of a resale property, new or changed. Security invoker, like create_project: the policies decide who may.
create function private.save_resale(p_project uuid, p jsonb) returns void language plpgsql volatile security invoker set search_path = '' as $$
declare b uuid := (select private.my_business_id()); phone text := private.one_phone(p ->> 'ownerPhone');
begin
  if phone is null then raise exception 'Enter the owner’s phone number' using errcode = '22023', hint = 'FIELD:ownerPhone'; end if;
  delete from public.unit_types where project_id = p_project;
  insert into public.unit_types (business_id, project_id, configuration, carpet_sqft, price, total, available)
  select b, p_project, p ->> 'configuration', (p ->> 'areaSqft')::int, round((p ->> 'priceLakh')::numeric * 100000)::bigint, 1,
         case when x.status = 'sold_out' then 0 else 1 end from public.projects x where x.id = p_project;
  insert into public.resale_details (project_id, business_id, building, floor, condition)
  values (p_project, b, btrim(coalesce(p ->> 'building', '')), btrim(coalesce(p ->> 'floor', '')), p ->> 'condition')
  on conflict (project_id) do update set building = excluded.building, floor = excluded.floor, condition = excluded.condition;
  insert into public.resale_owners (project_id, business_id, name, phone_e164, note)
  values (p_project, b, btrim(p ->> 'ownerName'), phone, btrim(coalesce(p ->> 'ownerNote', '')))
  on conflict (project_id) do update set name = excluded.name, phone_e164 = excluded.phone_e164, note = excluded.note;
end $$;

create function public.create_resale_property(p jsonb) returns uuid language plpgsql volatile security invoker set search_path = '' as $$
declare id uuid; b uuid := (select private.my_business_id());
begin
  if (select private.my_role()) is distinct from 'business_admin' then raise exception 'Only a business admin can add properties' using errcode = '42501'; end if;
  insert into public.projects (business_id, kind, name, status, locality, city, pincode)
  values (b, 'resale', btrim(p ->> 'name'), 'selling', btrim(p ->> 'locality'), btrim(p ->> 'city'), btrim(p ->> 'pincode')) returning projects.id into id;
  perform private.save_resale(id, p);
  perform private.audit(b, 'Added resale property', btrim(p ->> 'name'), 'info');
  return id;
end $$;

create function public.update_resale_property(p_id uuid, p jsonb) returns void language plpgsql volatile security invoker set search_path = '' as $$
begin
  if (select private.my_role()) is distinct from 'business_admin' then raise exception 'Only a business admin can change properties' using errcode = '42501'; end if;
  update public.projects set name = btrim(p ->> 'name'), locality = btrim(p ->> 'locality'), city = btrim(p ->> 'city'), pincode = btrim(p ->> 'pincode')
  where id = p_id and kind = 'resale' and business_id = (select private.my_business_id());
  if not found then raise exception 'Property not found' using hint = 'NOT_FOUND'; end if;
  perform private.save_resale(p_id, p);
  perform private.audit((select private.my_business_id()), 'Changed resale property', btrim(p ->> 'name'), 'info');
end $$;

create function public.set_resale_status(p_id uuid, p_status text) returns void language plpgsql volatile security invoker set search_path = '' as $$
declare title text;
begin
  if (select private.my_role()) is distinct from 'business_admin' then raise exception 'Only a business admin can change properties' using errcode = '42501'; end if;
  if p_status is null or p_status not in ('selling', 'paused', 'sold_out') then raise exception 'Unknown status' using errcode = '22023'; end if;
  update public.projects set status = p_status where id = p_id and kind = 'resale' and business_id = (select private.my_business_id()) returning name into title;
  if not found then raise exception 'Property not found' using hint = 'NOT_FOUND'; end if;
  update public.unit_types set available = case when p_status = 'sold_out' then 0 else 1 end where project_id = p_id;
  perform private.audit((select private.my_business_id()),
    case p_status when 'sold_out' then 'Marked resale property as sold' when 'paused' then 'Put resale property on hold' else 'Put resale property up for sale' end, title, 'info');
end $$;

revoke all on function private.can_offer(uuid), private.resale_name(), private.save_resale(uuid, jsonb) from public, anon, authenticated;
grant execute on function private.save_resale(uuid, jsonb), private.one_phone(text) to authenticated;  -- called by the functions below as the signed-in person
revoke all on function public.create_resale_property(jsonb), public.update_resale_property(uuid, jsonb), public.set_resale_status(uuid, text) from public, anon;
grant execute on function public.create_resale_property(jsonb), public.update_resale_property(uuid, jsonb), public.set_resale_status(uuid, text) to authenticated;

-- Copied from 20261212000600_projects_team.sql; new: the limits of the builder form, which the table no longer holds.
create or replace function public.create_project(p_name text, p_status text, p_rera_id text, p_possession text, p_locality text, p_city text,
                                      p_pincode text, p_unit_types jsonb)
returns public.projects language plpgsql volatile security invoker set search_path = '' as $$
declare pr public.projects; u jsonb;
begin
  if (select private.my_role()) is distinct from 'business_admin' then
    raise exception 'Only a business admin can add projects' using errcode = '42501';
  end if;
  if coalesce(jsonb_typeof(p_unit_types), '') <> 'array' or jsonb_array_length(p_unit_types) = 0 then
    raise exception 'Add at least one unit type' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_unit_types) x where x ->> 'configuration' = 'Shop' or (x ->> 'carpetSqft')::int not between 200 and 10000
             or (x ->> 'priceLakh')::numeric < 5) then
    raise exception 'Check the unit types: 200 to 10,000 sq ft, from ₹5 lakh' using errcode = '22023';
  end if;
  insert into public.projects (business_id, name, status, rera_id, possession, locality, city, pincode)
  values ((select private.my_business_id()), trim(p_name), p_status, trim(p_rera_id), trim(p_possession), trim(p_locality), trim(p_city), trim(p_pincode))
  returning * into pr;
  for u in select * from jsonb_array_elements(p_unit_types) loop
    insert into public.unit_types (business_id, project_id, configuration, carpet_sqft, price, total, available)
    values (pr.business_id, pr.id, u ->> 'configuration', (u ->> 'carpetSqft')::int, round((u ->> 'priceLakh')::numeric * 100000)::bigint,
            (u ->> 'total')::int, (u ->> 'total')::int);
  end loop;
  perform private.audit(pr.business_id, 'Added project', pr.name, 'info');
  return pr;
end $$;

-- ---------- Which project an enquiry or a message means ----------
-- Copied from 20261223000700_lead_intake_and_speed.sql; new: a resale property fits by its id or its full title only (also inside a longer text, unless
-- a longer project name is in there too), before the looser fits of builder projects.
create or replace function private.match_project(p_business uuid, p_text text, out project uuid, out by_word boolean) language sql stable security definer set search_path = '' as $$
  with named as (
    select p.id, p.created_at, p.name, p.kind, regexp_replace(lower(p.name), '[^[:alnum:]]+', '', 'g') as flat, regexp_replace(lower(p_text), '[^[:alnum:]]+', '', 'g') as said
    from public.projects p where p.business_id = p_business),
  fits as (
    select n.id, n.created_at, case
      when lower(btrim(p_text)) in (n.id::text, lower(n.name)) then 1
      when n.kind = 'resale' then case when length(n.flat) >= 4 and position(n.flat in n.said) > 0
        and not exists (select 1 from named o where o.id <> n.id and position(o.flat in o.said) > 0 and length(o.flat) > length(n.flat)) then 2 end
      when length(n.flat) >= 4 and position(n.flat in n.said) > 0 or length(n.said) >= 4 and position(n.said in n.flat) > 0 then 3
      when lower(split_part(n.name, ' ', 1)) = any (regexp_split_to_array(lower(p_text), '[^[:alnum:]]+')) and n.name !~* '^(the|new) ' then 4 end as step
    from named n)
  select case when count(*) = 1 or min(step) = 1 then (array_agg(id order by created_at))[1] end, coalesce(min(step) = 4, false) from fits where step = (select min(step) from fits) $$;

-- Copied from 20261223000800_messages_and_whatsapp.sql; new: a resale property is named by its full title only ("2" is a choice from a list, not
-- "2 BHK resale"), and where it lies does not make a builder project's first word unclear.
create or replace function private.named_project(p_business uuid, p_text text, p_known uuid[] default '{}', out project uuid, out unclear boolean)
language sql stable security definer set search_path = '' as $$
  with x as (select p.id, w.name, w.whole, p.id = any (p_known) as known, exists (select 1 from public.projects o where o.business_id = p_business and o.id <> p.id and o.kind = 'builder'
      and w.first = any (regexp_split_to_array(lower(concat_ws(' ', o.locality, o.city)), '[^[:alnum:]]+'))) as place
    from public.projects p, lateral (select btrim(regexp_replace(lower(p.name), '[^[:alnum:]]+', ' ', 'g')) as name) n,
      lateral (select n.name, split_part(n.name, ' ', 1) as first, position(' ' || n.name || ' ' in t) > 0 as whole, t
        from (select ' ' || regexp_replace(lower(p_text), '[^[:alnum:]]+', ' ', 'g') || ' ') y(t)) w
    where p.business_id = p_business and (w.whole or (p.kind = 'builder' and position(' ' || w.first || ' ' in w.t) > 0 and w.first not in ('the', 'my', 'new', 'one', 'our')))),
  hit as (select coalesce((select id from x where whole order by length(name) desc limit 1),
    (select case when count(*) = 1 then min(id::text)::uuid end from x where known),
    (select case when count(*) = 1 and not bool_or(place) then min(id::text)::uuid end from x)) as id)
  select hit.id, hit.id is null and exists (select 1 from x) from hit $$;

-- Copied from 20261221000200_chatbot_and_landing_booking.sql; new: resale properties are not listed to buyers.
create or replace function private.unknown_project(p_business uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('result', 'unknown_project', 'projects', coalesce(jsonb_agg(p.name order by p.name), '[]'),
    'text', 'Which project would you like to visit? ' || coalesce(string_agg(p.name, ', ' order by p.name), ''))
  from public.projects p where p.business_id = p_business and p.kind = 'builder' $$;

-- Copied from 20261223000700_lead_intake_and_speed.sql; new: an enquiry that names nothing goes to a builder project first, then to a resale property that is
-- for sale (any other is better than losing the enquiry); one about a resale property that is sold or on hold leaves a task.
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
  project := coalesce(project, (select p.id from public.projects p where p.business_id = s.business_id 
    order by p.kind = 'resale', p.kind = 'resale' and p.status <> 'selling', p.created_at limit 1));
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
  if chosen and not private.can_offer(project) then
    perform private.task_once(lead, 'Asked about ' || (select p.name from public.projects p where p.id = project) || ', which is not for sale now. Suggest another property', 'Asked about ');
  end if;
  insert into public.capture_events (business_id, source_id, payload, result, lead_id)
  values (s.business_id, s.id, p_payload, case when known.id is null then 'created' else 'duplicate' end, lead);
  -- Once per transaction: writing the same row for each of 2,000 rows of a file gets slower and slower.
  update public.lead_sources x set last_lead_at = now() where x.id = s.id and x.last_lead_at is distinct from now();
  return query select case when known.id is null then 'created' else 'duplicate' end, lead;
end $$;

-- ---------- Sold or on hold ----------
-- Copied from 20261223000600_contact_rules.sql; new: the resale property the lead is about is no longer offered. Not for who bought it, nor for a guessed one.
create or replace function private.contact_block(l public.leads) returns text language sql stable security definer set search_path = '' as $$
  select case
    when (select b.status from public.businesses b where b.id = l.business_id) <> 'active' then 'The business is suspended'
    when l.qualification = 'not_qualified' then 'The lead is marked Not a fit'
    when l.communication = 'opted_out' then 'The customer asked us to stop messages'
    when l.stage <> 'booking' and l.requirements ->> 'projectGuess' is distinct from l.project_id::text and not private.can_offer(l.project_id) then 'The property is sold or on hold' end $$;

-- Copied from 20261223000800_messages_and_whatsapp.sql; new: a visit that is booked, an answer in the chat and the salesperson's invite do not depend on
-- the property being for sale.
create or replace function private.message_block(l public.leads, p_channel text, p_template text, p_visit uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_template = 'chat' or p_template like 'host\_%' or p_visit is not null then l.stage := 'booking'; end if;  -- only read by the rule about the property
  if p_template = 'chat' or p_template like 'host\_%' then l.qualification := 'in_progress'; l.communication := 'none'; end if;
  if p_template = 'visit_cancelled' and l.requirements ->> 'closeReason' is distinct from 'Wrong number' then l.qualification := 'in_progress'; end if;
  if p_channel = 'email' and p_visit is not null then l.communication := 'none'; end if;
  return private.contact_block(l);
end $$;
