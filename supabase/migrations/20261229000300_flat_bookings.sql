-- Flat by flat availability, with holds, bookings, instalments, payments and the papers received (asked for by the owner, 29 Dec 2026).
-- * flats: one row per flat of a builder project, loaded from the admin's list. A flat is sold when it has a live booking (or was sold before
--   the FMS), on hold while hold_until is in the future, and free otherwise; nothing has to run for a hold to end.
-- * One flat, one booking: the flat's row is locked while it is held or booked, and a unique index allows one live booking per flat.
-- * No table can be read or written directly. project_flats() answers what the caller may see: everyone in the business sees which flats are free, but a
--   customer's name, price and payments only when they may see that lead.
-- * No document is stored, only which ones were received. No message is sent by this file; booking a flat moves its lead to Booked, which sends the
--   same booking message as moving it by hand.
-- * Units on the project card follow the flats once there are any (a flat on hold still counts as available, holds end by themselves).
-- * business_report: booking value is the price of the live flat bookings of the leads in the report (null while there are none).
-- Rollback: recreate public.business_report from 20261212001100_reports.sql; drop function public.project_flats(uuid), public.import_flats(uuid, jsonb),
-- public.remove_flat(uuid), public.hold_flat(uuid, uuid), public.release_flat(uuid), public.book_flat(uuid, uuid, bigint, uuid, bigint),
-- public.cancel_flat_booking(uuid, text), public.record_flat_payment(uuid, bigint, date, text), public.remove_flat_payment(uuid),
-- public.set_flat_document(uuid, text, boolean), public.set_instalment_due(uuid, date, boolean), private.flat_to_change(uuid), private.booking_to_change(uuid),
-- private.count_units(uuid), private.flat_line(uuid, text), private.india_today(); drop table public.flat_payments, public.flat_instalments, public.flat_bookings, public.flats.

create table public.flats (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  project_id uuid not null references public.projects on delete cascade,
  tower text not null default '' check (length(tower) <= 30),
  unit_no text not null check (length(unit_no) between 1 and 12),
  floor int not null default 0 check (floor between -5 and 200),
  configuration text not null check (configuration in ('1 BHK', '2 BHK', '3 BHK', '4 BHK', 'Villa', 'Plot', 'Shop')),
  carpet_sqft int not null check (carpet_sqft between 50 and 1000000),
  price bigint not null check (price between 100000 and 50000000000),  -- INR, list price before GST and stamp duty
  facing text not null default '' check (length(facing) <= 60),
  sold_before boolean not null default false,  -- sold before the FMS kept bookings, so there is no booking to show
  hold_lead_id uuid references public.leads on delete set null,
  hold_by uuid references public.profiles on delete set null,
  hold_until timestamptz,
  created_at timestamptz not null default now()
);
create unique index flats_number_idx on public.flats (project_id, lower(tower), lower(unit_no));
create index flats_business_id_idx on public.flats (business_id);
create index flats_hold_lead_id_idx on public.flats (hold_lead_id) where hold_lead_id is not null;
create index flats_hold_by_idx on public.flats (hold_by) where hold_by is not null;

-- A flat or a lead with a booking (also a cancelled one: it may carry payments) cannot be deleted. "no action", not "restrict", so removing a whole business works.
create table public.flat_bookings (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  flat_id uuid not null references public.flats on delete no action,
  lead_id uuid not null references public.leads on delete no action,
  price bigint not null check (price between 100000 and 50000000000),
  sold_by uuid references public.profiles on delete set null,
  booked_on date not null,
  documents text[] not null default '{}' check (documents <@ array['identity', 'booking_form', 'agreement', 'loan_letter']),
  cancelled_at timestamptz,
  cancel_reason text check (length(cancel_reason) <= 300),
  created_at timestamptz not null default now()
);
create unique index flat_bookings_one_live_idx on public.flat_bookings (flat_id) where cancelled_at is null;
create index flat_bookings_flat_id_idx on public.flat_bookings (flat_id);
create index flat_bookings_lead_id_idx on public.flat_bookings (lead_id);
create index flat_bookings_business_id_idx on public.flat_bookings (business_id);
create index flat_bookings_sold_by_idx on public.flat_bookings (sold_by);

create table public.flat_instalments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  booking_id uuid not null references public.flat_bookings on delete cascade,
  position int not null,
  label text not null,
  amount bigint not null check (amount >= 0),
  due_on date,  -- empty: due when the building reaches that stage
  unique (booking_id, position)
);
create index flat_instalments_business_id_idx on public.flat_instalments (business_id);

create table public.flat_payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  booking_id uuid not null references public.flat_bookings on delete cascade,
  amount bigint not null check (amount > 0),
  received_on date not null,
  note text not null default '' check (length(note) <= 120),
  recorded_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create index flat_payments_booking_id_idx on public.flat_payments (booking_id);
create index flat_payments_business_id_idx on public.flat_payments (business_id);
create index flat_payments_recorded_by_idx on public.flat_payments (recorded_by);

alter table public.flats enable row level security;
alter table public.flat_bookings enable row level security;
alter table public.flat_instalments enable row level security;
alter table public.flat_payments enable row level security;
revoke all on public.flats, public.flat_bookings, public.flat_instalments, public.flat_payments from anon, authenticated;

create function private.india_today() returns date language sql stable set search_path = '' as $$ select (now() at time zone 'Asia/Kolkata')::date $$;

-- The flat, locked until the end of the change, for anyone who works in its business.
create function private.flat_to_change(p_flat uuid) returns public.flats language plpgsql volatile security definer set search_path = '' as $$
declare f public.flats;
begin
  if not (select private.is_active()) or (select private.my_role()) not in ('business_admin', 'sales_manager', 'sales_executive') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select * into f from public.flats x where x.id = p_flat and x.business_id = (select private.my_business_id()) for update;
  if f.id is null then raise exception 'Flat not found' using hint = 'NOT_FOUND'; end if;
  return f;
end $$;

-- A live booking, locked, for whoever may change its lead (its owner, a manager or the admin).
create function private.booking_to_change(p_booking uuid) returns public.flat_bookings language plpgsql volatile security definer set search_path = '' as $$
declare k public.flat_bookings;
begin
  select * into k from public.flat_bookings x where x.id = p_booking and x.business_id = (select private.my_business_id()) for update;
  if k.id is null then raise exception 'Booking not found' using hint = 'NOT_FOUND'; end if;
  perform private.editable_lead(k.lead_id);
  if k.cancelled_at is not null then raise exception 'This booking was cancelled' using hint = 'CLOSED'; end if;
  return k;
end $$;

-- The project card's unit types follow the flats. With no flats left, the last figures stay.
create function private.count_units(p_project uuid) returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.flats f where f.project_id = p_project) then return; end if;
  delete from public.unit_types where project_id = p_project;
  insert into public.unit_types (business_id, project_id, configuration, carpet_sqft, price, total, available)
  select f.business_id, f.project_id, f.configuration, f.carpet_sqft, min(f.price), count(*)::int,
         (count(*) filter (where not f.sold_before and not exists (select 1 from public.flat_bookings k where k.flat_id = f.id and k.cancelled_at is null)))::int
  from public.flats f where f.project_id = p_project group by f.business_id, f.project_id, f.configuration, f.carpet_sqft;
end $$;

-- One line in the lead's history, as a change and not as a note, so it does not count as a follow-up note on the Performance page.
create function private.flat_line(p_lead uuid, p_title text) returns void language sql volatile security definer set search_path = '' as $$
  insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title)
  select l.business_id, l.id, 'edit', auth.uid(), coalesce((select p.full_name from public.profiles p where p.id = auth.uid()), 'System'), p_title
  from public.leads l where l.id = p_lead $$;

-- ── Reading ──
create function public.project_flats(p_project uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare b uuid;
begin
  select p.business_id into b from public.projects p where p.id = p_project;
  if not (select private.is_active()) or b is null
     or not coalesce((select private.my_role()) = 'super_admin' or b = (select private.my_business_id()), false) then
    raise exception 'Project not found' using hint = 'NOT_FOUND';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', f.id, 'tower', f.tower, 'unitNo', f.unit_no, 'floor', f.floor, 'configuration', f.configuration, 'carpetSqft', f.carpet_sqft,
        'price', f.price, 'facing', f.facing,
        'status', case when f.sold_before or k.id is not null then 'sold' when f.hold_until > now() and hl.id is not null then 'hold' else 'free' end)
      || case when k.id is null and not f.sold_before and f.hold_until > now() and hl.id is not null then jsonb_build_object('hold', jsonb_build_object(
          'by', hp.full_name, 'until', f.hold_until, 'leadId', case when private.can_see_lead(hl.business_id, hl.owner_id) then hl.id end,
          'customerName', case when private.can_see_lead(hl.business_id, hl.owner_id) then hl.customer_name end,
          'mayRelease', (select private.my_role()) in ('business_admin', 'sales_manager') or coalesce(f.hold_by = auth.uid(), false))) else '{}' end
      || case when k.id is not null and private.can_see_lead(l.business_id, l.owner_id) then jsonb_build_object('booking', jsonb_build_object(
          'id', k.id, 'leadId', l.id, 'customerName', l.customer_name, 'soldBy', sp.full_name, 'bookedOn', k.booked_on, 'price', k.price, 'documents', to_jsonb(k.documents),
          'mayEdit', coalesce((select private.my_role()) in ('business_admin', 'sales_manager') or l.owner_id = auth.uid(), false),
          'instalments', (select jsonb_agg(jsonb_build_object('id', i.id, 'label', i.label, 'amount', i.amount, 'dueOn', i.due_on) order by i.position)
                          from public.flat_instalments i where i.booking_id = k.id),
          'payments', (select coalesce(jsonb_agg(jsonb_build_object('id', y.id, 'amount', y.amount, 'receivedOn', y.received_on, 'note', y.note) order by y.received_on, y.created_at), '[]')
                       from public.flat_payments y where y.booking_id = k.id))) else '{}' end
      order by lower(f.tower), f.floor desc, length(f.unit_no), f.unit_no), '[]')
    from public.flats f
    left join public.flat_bookings k on k.flat_id = f.id and k.cancelled_at is null
    left join public.leads l on l.id = k.lead_id
    left join public.profiles sp on sp.id = k.sold_by
    left join public.leads hl on hl.id = f.hold_lead_id
    left join public.profiles hp on hp.id = f.hold_by
    where f.project_id = p_project);
end $$;

-- ── The list of flats: business admin only ──
-- New flats are added; a flat already there gets the new type, area, price, floor and facing. A blank status leaves the flat as it is. All rows or none.
create function public.import_flats(p_project uuid, p_rows jsonb) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := (select private.my_business_id()); title text; added int; total int;
begin
  if not (select private.is_active()) or (select private.my_role()) is distinct from 'business_admin' or b is null then
    raise exception 'Only a business admin can add or change flats' using errcode = '42501';
  end if;
  if coalesce(jsonb_typeof(p_rows), '') <> 'array' or jsonb_array_length(p_rows) not between 1 and 2000 then
    raise exception 'Send between 1 and 2,000 flats at a time' using errcode = '22023';
  end if;
  select p.name into title from public.projects p where p.id = p_project and p.business_id = b and p.kind = 'builder' for update;
  if title is null then raise exception 'Project not found' using hint = 'NOT_FOUND'; end if;
  total := jsonb_array_length(p_rows);
  if (select count(distinct (lower(btrim(coalesce(r ->> 'tower', ''))), lower(btrim(r ->> 'unitNo')))) from jsonb_array_elements(p_rows) r) <> total then
    raise exception 'The list has the same flat twice' using errcode = '22023';
  end if;
  with put as (
    insert into public.flats (business_id, project_id, tower, unit_no, floor, configuration, carpet_sqft, price, facing, sold_before)
    select b, p_project, btrim(coalesce(r ->> 'tower', '')), btrim(r ->> 'unitNo'), coalesce((r ->> 'floor')::int, 0), r ->> 'configuration', (r ->> 'carpetSqft')::int,
           (r ->> 'price')::bigint, btrim(coalesce(r ->> 'facing', '')), coalesce((r ->> 'sold')::boolean, false)
    from jsonb_array_elements(p_rows) r
    on conflict (project_id, lower(tower), lower(unit_no)) do update set floor = excluded.floor, configuration = excluded.configuration,
      carpet_sqft = excluded.carpet_sqft, price = excluded.price, facing = excluded.facing
    returning xmax = 0 as fresh
  ) select count(*) filter (where fresh) into added from put;
  -- "sold" and "free" in the list speak only about sales from before the FMS; a booking made here is never undone by a file.
  update public.flats f set sold_before = (r ->> 'sold')::boolean and not exists (select 1 from public.flat_bookings k where k.flat_id = f.id and k.cancelled_at is null)
  from jsonb_array_elements(p_rows) r
  where f.project_id = p_project and lower(f.tower) = lower(btrim(coalesce(r ->> 'tower', ''))) and lower(f.unit_no) = lower(btrim(r ->> 'unitNo')) and r ->> 'sold' is not null;
  perform private.count_units(p_project);
  perform private.audit(b, 'Uploaded flat list', title || ' · ' || total || ' flats', 'info');
  return jsonb_build_object('added', added, 'updated', total - added);
end $$;

create function public.remove_flat(p_flat uuid) returns void language plpgsql volatile security definer set search_path = '' as $$
declare f public.flats := private.flat_to_change(p_flat);
begin
  if (select private.my_role()) <> 'business_admin' then raise exception 'Only a business admin can add or change flats' using errcode = '42501'; end if;
  if exists (select 1 from public.flat_bookings k where k.flat_id = f.id) then
    raise exception 'This flat has a booking in its history, so it stays in the list' using hint = 'CLOSED';
  end if;
  delete from public.flats where id = f.id;
  perform private.count_units(f.project_id);
  perform private.audit(f.business_id, 'Removed flat', f.unit_no, 'warning');
end $$;

-- ── Holding and booking ──
create function public.hold_flat(p_flat uuid, p_lead uuid) returns void language plpgsql volatile security definer set search_path = '' as $$
declare f public.flats := private.flat_to_change(p_flat); l public.leads := private.editable_lead(p_lead);
begin
  if f.sold_before or exists (select 1 from public.flat_bookings k where k.flat_id = f.id and k.cancelled_at is null) then
    raise exception 'This flat is already sold' using hint = 'FLAT_TAKEN';
  end if;
  -- Also for the same customer: a hold is 24 hours, not 24 hours again and again.
  if f.hold_until > now() and f.hold_lead_id is not null then raise exception 'This flat is already on hold' using hint = 'FLAT_TAKEN'; end if;
  update public.flats set hold_lead_id = l.id, hold_by = auth.uid(), hold_until = now() + interval '24 hours' where id = f.id;
  perform private.flat_line(l.id, 'Flat ' || f.unit_no || ' put on hold for 24 hours');
end $$;

create function public.release_flat(p_flat uuid) returns void language plpgsql volatile security definer set search_path = '' as $$
declare f public.flats := private.flat_to_change(p_flat);
begin
  if (select private.my_role()) not in ('business_admin', 'sales_manager') and f.hold_by is distinct from auth.uid() then
    raise exception 'Only the person who put it on hold or a manager can release it' using errcode = '42501';
  end if;
  update public.flats set hold_lead_id = null, hold_by = null, hold_until = null where id = f.id;
end $$;

create function public.book_flat(p_flat uuid, p_lead uuid, p_price bigint, p_sold_by uuid, p_received bigint) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  f public.flats := private.flat_to_change(p_flat); l public.leads := private.editable_lead(p_lead); booking uuid; today date := private.india_today();
  -- Each step as a share of the price. Never more than 10% before the registered agreement (RERA, section 13).
  steps jsonb := '[["Booking amount",10],["Registered agreement",10],["Plinth complete",20],["Half of the floor slabs",15],["All floor slabs",15],["Finishing work",20],["Possession",10]]';
begin
  if f.sold_before or exists (select 1 from public.flat_bookings k where k.flat_id = f.id and k.cancelled_at is null) then
    raise exception 'This flat is already sold' using hint = 'FLAT_TAKEN';
  end if;
  if f.hold_until > now() and f.hold_lead_id <> l.id then
    raise exception 'This flat is on hold for another customer' using hint = 'FLAT_TAKEN';
  end if;
  if p_price is null or p_price not between 100000 and 50000000000 then raise exception 'Check the agreed price' using errcode = '22023', hint = 'FIELD:price'; end if;
  if p_received is null or p_received < 0 or p_received > ceil(p_price * 0.1) then
    raise exception 'Not more than 10%% can be taken before the registered agreement' using errcode = '22023', hint = 'FIELD:received';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_sold_by and p.business_id = f.business_id and p.status = 'active') then
    raise exception 'Pick an active team member' using errcode = '22023', hint = 'FIELD:soldBy';
  end if;
  insert into public.flat_bookings (business_id, flat_id, lead_id, price, sold_by, booked_on) values (f.business_id, f.id, l.id, p_price, p_sold_by, today) returning id into booking;
  insert into public.flat_instalments (business_id, booking_id, position, label, amount, due_on)
  select f.business_id, booking, s.n, s.step ->> 0,
         round(p_price * s.upto / 100) - round(p_price * (s.upto - (s.step ->> 1)::int) / 100),  -- so the parts always add up to the price
         case s.n when 1 then today when 2 then today + 30 end
  from (select x.step, x.n, sum((x.step ->> 1)::numeric) over (order by x.n) as upto from jsonb_array_elements(steps) with ordinality x(step, n)) s;
  if p_received > 0 then
    insert into public.flat_payments (business_id, booking_id, amount, received_on, note, recorded_by) values (f.business_id, booking, p_received, today, 'Booking amount', auth.uid());
  end if;
  update public.flats set hold_lead_id = null, hold_by = null, hold_until = null where id = f.id;
  -- The lead's own rules apply (a lead marked "Not a fit" cannot be booked), and its history says who moved it.
  update public.leads set stage = 'booking', project_id = f.project_id where id = l.id and (stage <> 'booking' or project_id <> f.project_id);
  perform private.flat_line(l.id, 'Booked flat ' || f.unit_no);
  insert into public.audit_events (business_id, actor_id, action, target) values (f.business_id, auth.uid(), 'Booked flat', f.unit_no || ' · ' || l.customer_name);
  perform private.count_units(f.project_id);
  return booking;
end $$;

create function public.cancel_flat_booking(p_booking uuid, p_reason text) returns void language plpgsql volatile security definer set search_path = '' as $$
declare k public.flat_bookings := private.booking_to_change(p_booking); f public.flats;
begin
  if (select private.my_role()) not in ('business_admin', 'sales_manager') then raise exception 'Only an admin or a manager can cancel a booking' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_reason, ''))) not between 3 and 300 then raise exception 'Say why it is cancelled' using errcode = '22023', hint = 'FIELD:reason'; end if;
  update public.flat_bookings set cancelled_at = now(), cancel_reason = btrim(p_reason) where id = k.id;
  select * into f from public.flats where id = k.flat_id;
  if not exists (select 1 from public.flat_bookings x where x.lead_id = k.lead_id and x.cancelled_at is null) then
    update public.leads set stage = 'negotiation' where id = k.lead_id and stage = 'booking';
  end if;
  perform private.flat_line(k.lead_id, 'Booking of flat ' || f.unit_no || ' cancelled: ' || btrim(p_reason));
  insert into public.audit_events (business_id, actor_id, action, target, severity) values (k.business_id, auth.uid(), 'Cancelled flat booking', f.unit_no, 'warning');
  perform private.count_units(f.project_id);
end $$;

-- ── Payments, papers and dates of a booking ──
create function public.record_flat_payment(p_booking uuid, p_amount bigint, p_received_on date, p_note text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare k public.flat_bookings := private.booking_to_change(p_booking); got bigint;
begin
  select coalesce(sum(y.amount), 0) into got from public.flat_payments y where y.booking_id = k.id;
  if p_amount is null or p_amount <= 0 then raise exception 'Enter the amount received' using errcode = '22023', hint = 'FIELD:amount'; end if;
  if got + p_amount > k.price then raise exception 'This is more than what is left to pay' using errcode = '22023', hint = 'FIELD:amount'; end if;
  if p_received_on is null or p_received_on > private.india_today() or p_received_on < '2000-01-01' then
    raise exception 'Pick the day the money came in' using errcode = '22023', hint = 'FIELD:receivedOn';
  end if;
  insert into public.flat_payments (business_id, booking_id, amount, received_on, note, recorded_by)
  values (k.business_id, k.id, p_amount, p_received_on, left(btrim(coalesce(p_note, '')), 120), auth.uid());
  insert into public.audit_events (business_id, actor_id, action, target)
  select k.business_id, auth.uid(), 'Recorded flat payment', f.unit_no || ' · ₹' || p_amount from public.flats f where f.id = k.flat_id;
end $$;

create function public.remove_flat_payment(p_payment uuid) returns void language plpgsql volatile security definer set search_path = '' as $$
declare y public.flat_payments; k public.flat_bookings;
begin
  select * into y from public.flat_payments x where x.id = p_payment;
  k := private.booking_to_change(y.booking_id);
  if (select private.my_role()) not in ('business_admin', 'sales_manager') then raise exception 'Only an admin or a manager can remove a payment' using errcode = '42501'; end if;
  delete from public.flat_payments where id = y.id;
  insert into public.audit_events (business_id, actor_id, action, target, severity)
  select k.business_id, auth.uid(), 'Removed flat payment', f.unit_no || ' · ₹' || y.amount, 'warning' from public.flats f where f.id = k.flat_id;
end $$;

create function public.set_flat_document(p_booking uuid, p_document text, p_received boolean) returns void language plpgsql volatile security definer set search_path = '' as $$
declare k public.flat_bookings := private.booking_to_change(p_booking);
begin
  if p_document is null or p_received is null or p_document not in ('identity', 'booking_form', 'agreement', 'loan_letter') then raise exception 'Unknown document' using errcode = '22023'; end if;
  update public.flat_bookings set documents = case when p_received then array_append(array_remove(documents, p_document), p_document) else array_remove(documents, p_document) end where id = k.id;
end $$;

-- p_all: the building reached a stage, so the same step gets this date in every live booking of the project (admin or manager).
create function public.set_instalment_due(p_instalment uuid, p_due date, p_all boolean) returns void language plpgsql volatile security definer set search_path = '' as $$
declare i public.flat_instalments; k public.flat_bookings;
begin
  select * into i from public.flat_instalments x where x.id = p_instalment;
  k := private.booking_to_change(i.booking_id);
  if p_due is null or p_due not between '2000-01-01' and '2100-01-01' then raise exception 'Pick a date' using errcode = '22023', hint = 'FIELD:dueOn'; end if;
  if not coalesce(p_all, false) then update public.flat_instalments set due_on = p_due where id = i.id; return; end if;
  if (select private.my_role()) not in ('business_admin', 'sales_manager') then raise exception 'Only an admin or a manager can set the date for every booking' using errcode = '42501'; end if;
  update public.flat_instalments x set due_on = p_due
  from public.flat_bookings o join public.flats f on f.id = o.flat_id
  where x.booking_id = o.id and x.position = i.position and o.cancelled_at is null and f.project_id = (select z.project_id from public.flats z where z.id = k.flat_id);
end $$;

-- Copied from 20261212001100_reports.sql; new: the booking value.
create or replace function public.business_report(p_range text, p_business uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  b uuid := case when (select private.my_role()) = 'super_admin' then p_business else (select private.my_business_id()) end;
  mine uuid := case when (select private.my_role()) = 'sales_executive' then auth.uid() end;
  start timestamptz := now() - case p_range when '30d' then interval '30 days' when '90d' then interval '90 days' else interval '12 months' end;
  bucket text := case p_range when '30d' then 'week' else 'month' end;
  rank jsonb := '{"acquisition":0,"awareness":1,"qualification":2,"sales_conversation":3,"site_visit":4,"negotiation":5,"booking":6}';
  result jsonb;
begin
  if not (select private.is_active()) or b is null then raise exception 'Reports are for people in a business' using errcode = '42501'; end if;
  if p_range not in ('30d', '90d', '12m') then raise exception 'Unknown period' using errcode = '22023'; end if;

  -- Everything is about the leads added in the period (one group): their steps, sources, visits and bookings.
  -- Narrow rows, scanned once into l; the rest are small group-bys over it.
  with l as materialized (
    select x.id, x.owner_id, x.source, x.qualification, x.stage, (rank ->> x.stage)::int as r,
           date_trunc(bucket, x.created_at at time zone 'Asia/Kolkata') as p
    from public.leads x
    where x.business_id = b and x.created_at >= start and (mine is null or x.owner_id = mine)
  ),
  by_rank as (select l.r, count(*)::int n from l group by l.r),
  by_period as (select l.p, count(*)::int n, (count(*) filter (where l.stage = 'booking'))::int bk from l group by l.p),
  by_owner as (select l.owner_id, count(*)::int n, (count(*) filter (where l.stage = 'booking'))::int bk from l group by l.owner_id),
  visits as (select v.owner_id, count(*)::int n from public.site_visits v join l on l.id = v.lead_id
             where v.status = 'completed' group by v.owner_id),
  periods as (  -- every week or month of the period, India time, so empty ones show as zero
    select g as p from generate_series(date_trunc(bucket, start at time zone 'Asia/Kolkata'), date_trunc(bucket, now() at time zone 'Asia/Kolkata'),
                                       ('1 ' || bucket)::interval) g
  )
  select jsonb_build_object(
    'range', p_range,
    'funnel', (select jsonb_object_agg(k, (select coalesce(sum(br.n), 0) from by_rank br where br.r >= (rank ->> k)::int)) from jsonb_object_keys(rank) k),
    'bookingValue', (select sum(fb.price) from public.flat_bookings fb join l on l.id = fb.lead_id where fb.cancelled_at is null),
    'trend', (select coalesce(jsonb_agg(jsonb_build_object(
                'label', to_char(pp.p, case when bucket = 'week' then 'DD Mon' when p_range = '12m' then 'Mon YY' else 'Mon' end),
                'leads', coalesce(bp.n, 0), 'bookings', coalesce(bp.bk, 0)) order by pp.p), '[]')
              from periods pp left join by_period bp on bp.p = pp.p),
    'sources', (select coalesce(jsonb_agg(jsonb_build_object('name', s.source, 'leads', s.n, 'qualifiedPct', s.q, 'bookings', s.bk) order by s.n desc, s.source), '[]')
                from (select l.source, count(*)::int n, round(100.0 * count(*) filter (where l.qualification = 'qualified') / count(*))::int q,
                             count(*) filter (where l.stage = 'booking')::int bk from l group by l.source) s),
    'team', (select coalesce(jsonb_agg(jsonb_build_object('ownerId', p.id, 'name', p.full_name,
                'leads', coalesce(o.n, 0), 'visits', coalesce(v.n, 0), 'bookings', coalesce(o.bk, 0), 'firstReplyMins', null) order by p.full_name), '[]')
             from public.profiles p left join by_owner o on o.owner_id = p.id left join visits v on v.owner_id = p.id
             where p.business_id = b and p.status = 'active' and p.role in ('sales_manager', 'sales_executive', 'business_admin') and (mine is null or p.id = mine))
  ) into result;
  return result;
end $$;

revoke all on function private.india_today(), private.flat_to_change(uuid), private.booking_to_change(uuid), private.count_units(uuid),
  private.flat_line(uuid, text) from public, anon, authenticated;
revoke all on function public.project_flats(uuid), public.import_flats(uuid, jsonb), public.remove_flat(uuid), public.hold_flat(uuid, uuid), public.release_flat(uuid),
  public.book_flat(uuid, uuid, bigint, uuid, bigint), public.cancel_flat_booking(uuid, text), public.record_flat_payment(uuid, bigint, date, text),
  public.remove_flat_payment(uuid), public.set_flat_document(uuid, text, boolean), public.set_instalment_due(uuid, date, boolean) from public, anon;
grant execute on function public.project_flats(uuid), public.import_flats(uuid, jsonb), public.remove_flat(uuid), public.hold_flat(uuid, uuid), public.release_flat(uuid),
  public.book_flat(uuid, uuid, bigint, uuid, bigint), public.cancel_flat_booking(uuid, text), public.record_flat_payment(uuid, bigint, date, text),
  public.remove_flat_payment(uuid), public.set_flat_document(uuid, text, boolean), public.set_instalment_due(uuid, date, boolean) to authenticated;
