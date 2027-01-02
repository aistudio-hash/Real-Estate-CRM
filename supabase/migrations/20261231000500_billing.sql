-- Packages, bills, payments, recharges and renewals of Amuwa's clients, and the counting of messages and calls (owner's request, 31 Dec 2026).
-- It counts and never blocks: nothing here stops a message, a call or a lead, whatever is left. A person at Amuwa decides about access.
-- A client without a row in "packages" is not counted against anything and gets no bill. No existing client gets a package from this file.
-- Money is in whole rupees with GST included. Days are days in India.
-- Safe to run twice. Works with the app from before it. Needs 20261231000400_amuwa_levels.sql.
-- Rollback: drop the triggers messages_usage and ai_calls_usage, then the functions and the five tables below. That loses every bill: export them first.

-- ── Tables: only the functions below read or write them ──
create table if not exists public.packages (
  business_id uuid primary key references public.businesses (id) on delete restrict,  -- a client with bills cannot be deleted by accident
  monthly_fee int not null default 30000 check (monthly_fee between 1 and 10000000),
  messages int not null default 10000 check (messages between 0 and 1000000),
  calls int not null default 1000 check (calls between 0 and 1000000),  -- calling credit, rupees
  pages int not null default 2 check (pages between 0 and 100),
  crocodial_users int not null default 2 check (crocodial_users between 0 and 100),
  created_at timestamptz not null default now());

-- Each period keeps what it included, so changing the package later does not rewrite the months before.
create table if not exists public.package_periods (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.packages (business_id) on delete restrict,
  starts_on date not null, ends_on date not null check (ends_on > starts_on),
  messages int not null, calls int not null,
  created_at timestamptz not null default now(),
  unique (business_id, starts_on));

create table if not exists public.bill_entries (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,  -- the order in which entries of the same day were added
  business_id uuid not null references public.packages (business_id) on delete restrict,
  kind text not null check (kind in ('monthly_fee', 'recharge', 'messages', 'page', 'setup_fee', 'other', 'payment')),
  amount int not null check (amount between 1 and 10000000),
  -- Monthly fees only: the month it is for, and the period it pays. Not worked out from "due", because an agreed later date moves that.
  fee_month date, period_id uuid unique references public.package_periods (id) on delete restrict,
  on_day date not null, due date, credits int check (credits between 1 and 1000000),
  method text check (method in ('UPI', 'Bank transfer', 'Cheque', 'Cash', 'TDS deducted by client')),
  reference text not null default '', note text not null default '',
  created_by uuid references public.profiles (id) on delete set null, created_at timestamptz not null default now(),
  cancelled text,
  check ((kind = 'payment') = (method is not null) and (kind = 'payment') = (due is null)),
  check ((kind in ('recharge', 'messages', 'page')) = (credits is not null)),
  check ((kind = 'monthly_fee') = (fee_month is not null)));
create index if not exists bill_entries_business_idx on public.bill_entries (business_id, on_day, seq);
create index if not exists bill_entries_created_by_idx on public.bill_entries (created_by);
create unique index if not exists bill_entries_reference_idx on public.bill_entries (lower(reference)) where kind = 'payment' and cancelled is null and reference <> '';

create table if not exists public.recharge_requests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.packages (business_id) on delete restrict,
  pot text not null check (pot in ('messages', 'calls', 'pages')),
  quantity int not null check (quantity between 1 and 1000000),
  note text not null default '' check (length(note) <= 200),
  status text not null default 'waiting' check (status in ('waiting', 'added', 'declined')),
  requested_by uuid references public.profiles (id) on delete set null, created_at timestamptz not null default now());
create index if not exists recharge_requests_business_idx on public.recharge_requests (business_id, created_at desc);
create index if not exists recharge_requests_requested_by_idx on public.recharge_requests (requested_by);
create unique index if not exists recharge_requests_one_waiting_idx on public.recharge_requests (business_id, pot) where status = 'waiting';

-- What was really used. A copy, because deleting a lead deletes its messages and calls, and that must not give the count back.
create table if not exists public.usage_events (
  source uuid primary key,  -- the message or the call: one never counts twice
  business_id uuid not null references public.businesses (id) on delete cascade,
  pot text not null check (pot in ('messages', 'calls')),
  at timestamptz not null, seconds int not null default 0);
create index if not exists usage_events_business_idx on public.usage_events (business_id, at) include (pot, seconds);

alter table public.packages enable row level security;
alter table public.package_periods enable row level security;
alter table public.bill_entries enable row level security;
alter table public.recharge_requests enable row level security;
alter table public.usage_events enable row level security;
revoke all on public.packages, public.package_periods, public.bill_entries, public.recharge_requests, public.usage_events from public, anon, authenticated;

-- ── Counting ──
-- A WhatsApp template counts once WhatsApp took it, and no longer when it reports a failure afterwards. Not counted: simulated and skipped
-- messages, e-mail, and the answers in a chat the customer started (the package is about utility templates).
-- A problem here is only a warning: it must never stop a message or a call report from being written down.
create or replace function private.count_message() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'failed' then delete from public.usage_events where source = new.id;
  else insert into public.usage_events (source, business_id, pot, at) values (new.id, new.business_id, 'messages', new.created_at) on conflict do nothing; end if;
  return null;
exception when others then
  raise warning 'A message was not counted: %', sqlerrm;
  return null;
end $$;
create or replace trigger messages_usage after insert or update of status on public.messages for each row
  when (new.channel = 'whatsapp' and new.template <> 'chat' and new.status in ('sent', 'delivered', 'read', 'failed')) execute function private.count_message();

create or replace function private.count_call() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.usage_events (source, business_id, pot, at, seconds) values (new.id, new.business_id, 'calls', new.created_at, new.duration_sec)
  on conflict (source) do update set seconds = excluded.seconds;
  return null;
exception when others then
  raise warning 'A call was not counted: %', sqlerrm;
  return null;
end $$;
create or replace trigger ai_calls_usage after insert or update of duration_sec on public.ai_calls for each row
  when (new.duration_sec > 0 and new.status <> 'simulated') execute function private.count_call();

-- What was sent before this file, so that a package can start on an earlier day.
insert into public.usage_events (source, business_id, pot, at)
  select m.id, m.business_id, 'messages', m.created_at from public.messages m
  where m.channel = 'whatsapp' and m.template <> 'chat' and m.status in ('sent', 'delivered', 'read') on conflict do nothing;
insert into public.usage_events (source, business_id, pot, at, seconds)
  select c.id, c.business_id, 'calls', c.created_at, c.duration_sec from public.ai_calls c where c.duration_sec > 0 and c.status <> 'simulated' on conflict do nothing;

create or replace function private.today_ist() returns date language sql stable set search_path = '' as $$ select (now() at time zone 'Asia/Kolkata')::date $$;

/*
 * Where each package stands; no money in it, because a client reads this about itself.
 * A period counts until the next one starts, so what is used after the last day still belongs to it.
 * Recharges: what a period used above its package comes out of them, in every period, not only this one. "over" is what no recharge covers
 * yet: the next recharge covers that first. Calling credit is in rupees and the price of a minute is not agreed: only the time is counted.
 * shortcut: adds up every period each time; keep the totals of finished periods once a client has some millions of messages.
 */
create or replace function private.package_facts(p_business uuid default null) returns table (business_id uuid, facts jsonb)
language sql stable security definer set search_path = '' as $$
  with per as (
    select p.*, lead(p.starts_on) over (partition by p.business_id order by p.starts_on) as next_on from public.package_periods p where p_business is null or p.business_id = p_business
  ), used as (
    select per.business_id, per.starts_on, per.ends_on, per.next_on, per.messages, per.calls,
      count(u.source) filter (where u.pot = 'messages') as sent, coalesce(sum(u.seconds), 0) as seconds
    from per left join public.usage_events u on u.business_id = per.business_id and u.at >= per.starts_on::timestamp at time zone 'Asia/Kolkata'
      and (per.next_on is null or u.at < per.next_on::timestamp at time zone 'Asia/Kolkata')
    group by 1, 2, 3, 4, 5, 6
  ), credit as (
    select e.business_id, coalesce(sum(e.credits) filter (where e.kind = 'messages'), 0) as messages, coalesce(sum(e.credits) filter (where e.kind = 'recharge'), 0) as calls,
      coalesce(sum(e.credits) filter (where e.kind = 'page'), 0) as pages
    from public.bill_entries e where e.cancelled is null and (p_business is null or e.business_id = p_business) group by 1
  ), total as (
    select u.business_id, sum(greatest(0, u.sent - u.messages)) as over, max(u.ends_on) as ends_on, min(u.starts_on) filter (where u.starts_on > private.today_ist()) as next_on from used u group by 1
  ), cur as (  -- the period that runs; before the first one starts, that first one
    select distinct on (u.business_id) u.* from used u
    order by u.business_id, (u.starts_on <= private.today_ist()) desc, abs(u.starts_on - private.today_ist())
  )
  select k.business_id, jsonb_build_object('businessId', k.business_id, 'startsOn', c.starts_on, 'endsOn', t.ends_on,
    'nextStartsOn', case when c.starts_on <= private.today_ist() then t.next_on end,
    'usage', jsonb_build_object(
      'messages', jsonb_build_object('included', c.messages, 'used', c.sent, 'extra', greatest(0, coalesce(r.messages, 0) - t.over), 'over', greatest(0, t.over - coalesce(r.messages, 0))),
      'calls', jsonb_build_object('included', c.calls, 'used', 0, 'extra', coalesce(r.calls, 0), 'seconds', c.seconds),
      'pages', jsonb_build_object('included', k.pages, 'used', g.n, 'extra', greatest(0, coalesce(r.pages, 0) - greatest(0, g.n - k.pages)), 'over', greatest(0, g.n - k.pages - coalesce(r.pages, 0)))),
    'users', jsonb_build_object('included', b.user_limit, 'used', (select count(*) from public.profiles p where p.business_id = k.business_id and p.status = 'active')
      + (select count(*) from public.team_invites i where i.business_id = k.business_id and i.status in ('queued', 'sending'))),
    'crocodialUsers', jsonb_build_object('included', k.crocodial_users, 'used', (select count(*) from public.crocodial_staff s where s.business_id = k.business_id and s.profile_id is not null)))
  from public.packages k join public.businesses b on b.id = k.business_id join cur c on c.business_id = k.business_id join total t on t.business_id = k.business_id
  left join credit r on r.business_id = k.business_id
  cross join lateral (select count(*) as n from public.projects p where p.business_id = k.business_id and coalesce(p.website_url, '') <> '') g $$;

-- ── Amuwa's side: full and billing access only, never while acting for a client ──
/* Checks the caller, and keeps two people from changing one client's bills at the same moment. */
create or replace function private.billing_client(p_business uuid) returns text language plpgsql volatile security definer set search_path = '' as $$
declare n text;
begin
  perform private.require_amuwa(array['full', 'billing']);
  select b.name into n from public.businesses b where b.id = p_business for update;
  if n is null then raise exception 'Business not found' using hint = 'NOT_FOUND'; end if;
  return n;
end $$;
create or replace function private.need_package(p_business uuid) returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.packages k where k.business_id = p_business) then raise exception 'Start the package of this client first' using errcode = '22023'; end if;
end $$;
/* In Amuwa's own log, not in the client's: a client's admin reads that one, and bills are not shown to clients. */
create or replace function private.billing_log(p_action text, p_client text, p_severity text default 'info') returns void language sql volatile security definer set search_path = '' as $$
  insert into public.audit_events (business_id, actor_id, action, target, severity) values (null, auth.uid(), p_action, p_client, p_severity) $$;
create or replace function private.rupees(p_amount int) returns text language sql immutable set search_path = '' as $$
  -- Indian grouping: 1,00,000
  select '₹' || case when p_amount < 1000 then p_amount::text else
    regexp_replace(reverse(regexp_replace(reverse((p_amount / 1000)::text), '(\d\d)(?=\d)', '\1,', 'g')), '^,', '') || ',' || lpad((p_amount % 1000)::text, 3, '0') end $$;
create or replace function private.bill_json(p_business uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'businessId', e.business_id, 'kind', e.kind, 'amount', e.amount, 'on', e.on_day, 'due', e.due, 'credits', e.credits,
    'method', e.method, 'reference', e.reference, 'note', e.note, 'by', coalesce(p.full_name, ''), 'cancelled', e.cancelled) order by e.on_day, e.seq), '[]')
  from public.bill_entries e left join public.profiles p on p.id = e.created_by where e.business_id = p_business $$;

/* Every client with a package. The entries come along, oldest first, so that one rule (balanceOf in @fms/shared) works out what is due. */
create or replace function public.billing_accounts() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_amuwa(array['full', 'billing']);
  return (select coalesce(jsonb_agg(f.facts || jsonb_build_object('monthlyFee', k.monthly_fee, 'entries', private.bill_json(k.business_id))), '[]')
    from private.package_facts() f join public.packages k on k.business_id = f.business_id);
end $$;
create or replace function public.billing_entries(p_business uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_amuwa(array['full', 'billing']);
  return private.bill_json(p_business);
end $$;
create or replace function private.requests_json(p_business uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.r order by x.at desc), '[]') from (
    select r.created_at as at, jsonb_build_object('id', r.id, 'businessId', r.business_id, 'pot', r.pot, 'quantity', r.quantity, 'note', r.note,
      'on', (r.created_at at time zone 'Asia/Kolkata')::date, 'status', r.status) as r
    from public.recharge_requests r where p_business is null or r.business_id = p_business order by r.created_at desc limit 200) x $$;
create or replace function public.billing_requests() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_amuwa(array['full', 'billing']);
  return private.requests_json(null);
end $$;

/* The first period starts the package; every later one renews it. Every period gets its own fee: the one
   somebody already added for that month, or a new one. Stopped access stays stopped. */
create or replace function public.renew_package(p_business uuid, p_starts date, p_ends date, p_amount int, p_due date) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare client text := private.billing_client(p_business); until date; k public.packages; period uuid;
begin
  if p_starts is null or p_ends is null or p_ends <= p_starts then raise exception 'The end date must be after the start date' using errcode = '22023', hint = 'FIELD:endsOn'; end if;
  if p_due is null then raise exception 'Pick a date' using errcode = '22023', hint = 'FIELD:due'; end if;
  insert into public.packages (business_id) values (p_business) on conflict do nothing;
  select * into k from public.packages where business_id = p_business;
  select max(ends_on) into until from public.package_periods where business_id = p_business;
  if p_starts <= until then
    raise exception 'The present package runs until %. Start after that', to_char(until, 'FMDD Mon YYYY') using errcode = '22023', hint = 'FIELD:startsOn';
  end if;
  insert into public.package_periods (business_id, starts_on, ends_on, messages, calls) values (p_business, p_starts, p_ends, k.messages, k.calls) returning id into period;
  update public.bill_entries e set period_id = period where e.id = (select x.id from public.bill_entries x where x.business_id = p_business and x.kind = 'monthly_fee'
    and x.cancelled is null and x.period_id is null and x.fee_month = date_trunc('month', p_starts)::date order by x.seq limit 1);
  if not found then
    insert into public.bill_entries (business_id, kind, amount, fee_month, period_id, on_day, due, note, created_by)
    values (p_business, 'monthly_fee', p_amount, date_trunc('month', p_starts)::date, period, private.today_ist(), p_due, to_char(p_starts, 'FMDD Mon YYYY') || ' to ' || to_char(p_ends, 'FMDD Mon YYYY'), auth.uid());
  end if;
  perform private.billing_log(case when until is null then 'Started the package until ' else 'Renewed the package until ' end || to_char(p_ends, 'FMDD Mon YYYY'), client);
end $$;

/* Counts at once, also for the period that runs and one already renewed. The periods before stay as they were. */
create or replace function public.save_package(p_business uuid, p_fee int, p_users int, p_messages int, p_calls int, p_pages int, p_crocodial int) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare client text := private.billing_client(p_business); people int; running date;
begin
  perform private.need_package(p_business);
  if p_users is null or p_users not between 1 and 1000 then raise exception 'Enter a number from 1 to 1,000' using errcode = '22023', hint = 'FIELD:userLimit'; end if;
  people := (select count(*) from public.profiles p where p.business_id = p_business and p.status = 'active')
    + (select count(*) from public.team_invites i where i.business_id = p_business and i.status in ('queued', 'sending'));
  if p_users < people then raise exception '% already has % users', client, people using errcode = '22023', hint = 'FIELD:userLimit'; end if;
  update public.packages set monthly_fee = p_fee, messages = p_messages, calls = p_calls, pages = p_pages, crocodial_users = p_crocodial where business_id = p_business;
  update public.businesses set user_limit = p_users where id = p_business;
  select max(starts_on) into running from public.package_periods where business_id = p_business and starts_on <= private.today_ist();
  update public.package_periods set messages = p_messages, calls = p_calls where business_id = p_business and (running is null or starts_on >= running);
  perform private.billing_log('Changed the package, ' || private.rupees(p_fee) || ' a month', client);
end $$;

/* p_request: the charge answers what the client asked for, in the same step. */
create or replace function public.add_charge(p_business uuid, p_kind text, p_amount int, p_due date, p_credits int, p_note text, p_request uuid default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare client text := private.billing_client(p_business); v_pot text := case p_kind when 'messages' then 'messages' when 'recharge' then 'calls' when 'page' then 'pages' end;
begin
  perform private.need_package(p_business);
  if p_kind is null or p_kind not in ('monthly_fee', 'recharge', 'messages', 'page', 'setup_fee', 'other') then raise exception 'Pick what it is for' using errcode = '22023', hint = 'FIELD:kind'; end if;
  if p_due is null then raise exception 'Pick a date' using errcode = '22023', hint = 'FIELD:due'; end if;
  if v_pot is not null and coalesce(p_credits, 0) < 1 then raise exception 'Enter how much to add' using errcode = '22023', hint = 'FIELD:credits'; end if;
  if p_kind = 'monthly_fee' and exists (select 1 from public.bill_entries e where e.business_id = p_business and e.kind = 'monthly_fee' and e.cancelled is null
                                       and e.fee_month = date_trunc('month', p_due)::date) then
    raise exception 'This client already has a monthly fee for that month' using errcode = '22023', hint = 'FIELD:due';
  end if;
  -- A second click, or the same request sent again after a lost connection.
  if exists (select 1 from public.bill_entries e where e.business_id = p_business and e.kind = p_kind and e.amount = p_amount and e.cancelled is null
             and e.created_by = auth.uid() and e.created_at > now() - interval '10 seconds') then
    raise exception 'This was added a moment ago' using errcode = '22023';
  end if;
  if p_request is not null then
    update public.recharge_requests r set status = 'added' where r.id = p_request and r.business_id = p_business and r.pot = v_pot and r.status = 'waiting';
    if not found then raise exception 'This request is already answered' using errcode = '22023'; end if;
  end if;
  insert into public.bill_entries (business_id, kind, amount, fee_month, on_day, due, credits, note, created_by)
  values (p_business, p_kind, p_amount, case when p_kind = 'monthly_fee' then date_trunc('month', p_due)::date end, private.today_ist(), p_due, case when v_pot is not null then p_credits end, btrim(coalesce(p_note, '')), auth.uid());
  perform private.billing_log('Added ' || case p_kind when 'monthly_fee' then 'monthly fee' when 'recharge' then 'AI calling recharge' when 'messages' then 'WhatsApp message recharge'
    when 'page' then 'extra project page' when 'setup_fee' then 'set-up fee' else 'other charge' end || ' of ' || private.rupees(p_amount), client);
end $$;

create or replace function public.add_payment(p_business uuid, p_amount int, p_on date, p_method text, p_reference text, p_note text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare client text := private.billing_client(p_business);
begin
  perform private.need_package(p_business);
  if p_on is null or p_on > private.today_ist() then raise exception 'The payment date can’t be in the future' using errcode = '22023', hint = 'FIELD:on'; end if;
  if exists (select 1 from public.bill_entries e where e.business_id = p_business and e.kind = 'payment' and e.amount = p_amount and e.cancelled is null
             and e.created_by = auth.uid() and e.created_at > now() - interval '10 seconds' and lower(e.reference) = lower(btrim(coalesce(p_reference, '')))) then
    raise exception 'This payment was recorded a moment ago' using errcode = '22023';
  end if;
  begin
    insert into public.bill_entries (business_id, kind, amount, on_day, method, reference, note, created_by)
    values (p_business, 'payment', p_amount, p_on, p_method, btrim(coalesce(p_reference, '')), btrim(coalesce(p_note, '')), auth.uid());
  exception when unique_violation then
    raise exception 'A payment with this reference is already recorded' using errcode = '22023', hint = 'FIELD:reference';
  end;
  perform private.billing_log('Recorded a payment of ' || private.rupees(p_amount) || ' (' || p_method || ')', client);
end $$;

create or replace function public.change_bill_due(p_entry uuid, p_due date) returns void language plpgsql volatile security definer set search_path = '' as $$
declare e public.bill_entries; client text;
begin
  perform private.require_amuwa(array['full', 'billing']);
  client := private.billing_client((select x.business_id from public.bill_entries x where x.id = p_entry));
  select * into e from public.bill_entries x where x.id = p_entry;
  if e.kind = 'payment' or e.cancelled is not null then raise exception 'Charge not found' using hint = 'NOT_FOUND'; end if;
  if p_due is null or p_due < private.today_ist() then raise exception 'Pick today or a later date' using errcode = '22023', hint = 'FIELD:due'; end if;
  -- Payments settle the oldest charge first (the same order as unpaid() in @fms/shared).
  if (select coalesce(sum(x.amount), 0) from public.bill_entries x where x.business_id = e.business_id and x.cancelled is null and x.kind = 'payment')
     >= (select sum(x.amount) from public.bill_entries x where x.business_id = e.business_id and x.cancelled is null and x.kind <> 'payment' and (x.on_day, x.seq) <= (e.on_day, e.seq)) then
    raise exception 'This charge is already paid' using errcode = '22023';
  end if;
  update public.bill_entries x set due = p_due where x.id = e.id;
  perform private.billing_log('Moved a due date from ' || to_char(e.due, 'FMDD Mon YYYY') || ' to ' || to_char(p_due, 'FMDD Mon YYYY'), client);
end $$;

/* Takes back a mistake. The entry stays, with the reason; what a recharge added is taken back too. */
create or replace function public.cancel_bill_entry(p_entry uuid, p_reason text) returns void language plpgsql volatile security definer set search_path = '' as $$
declare e public.bill_entries; client text;
begin
  perform private.require_amuwa(array['full', 'billing']);
  client := private.billing_client((select x.business_id from public.bill_entries x where x.id = p_entry));
  if length(btrim(coalesce(p_reason, ''))) not between 5 and 200 then raise exception 'Say why, in 5 to 200 characters' using errcode = '22023', hint = 'FIELD:reason'; end if;
  update public.bill_entries x set cancelled = btrim(p_reason) where x.id = p_entry and x.cancelled is null returning * into e;
  if e.id is null then raise exception 'Entry not found' using hint = 'NOT_FOUND'; end if;
  perform private.billing_log('Cancelled a ' || case when e.kind = 'payment' then 'payment' else 'bill' end || ' of ' || private.rupees(e.amount) || ': ' || e.cancelled, client, 'warning');
end $$;

create or replace function public.decline_recharge(p_request uuid) returns void language plpgsql volatile security definer set search_path = '' as $$
declare client text;
begin
  perform private.require_amuwa(array['full', 'billing']);
  client := private.billing_client((select r.business_id from public.recharge_requests r where r.id = p_request));
  update public.recharge_requests r set status = 'declined' where r.id = p_request and r.status = 'waiting';
  if not found then raise exception 'This request is already answered' using errcode = '22023'; end if;
  perform private.billing_log('Declined a recharge request', client);
end $$;

-- ── The client's side ──
/* A client always gets its own package, whatever it asks for; Amuwa's people that of a client they look after. Null: no package yet. No bills. */
create or replace function public.client_package(p_business uuid default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare b uuid := (select private.my_business_id());
begin
  if (select private.my_role()) = 'super_admin' then
    perform private.require_amuwa(array['full', 'projects'], p_business);
    b := p_business;
  elsif not (select private.is_active()) or b is null or (select private.my_role()) not in ('business_admin', 'sales_manager') then
    raise exception 'Only an admin or manager can see the package' using errcode = '42501';
  end if;
  return (select f.facts || jsonb_build_object('requests', private.requests_json(b)) from private.package_facts(b) f where b is not null);
end $$;

create or replace function public.ask_recharge(p_pot text, p_quantity int, p_note text) returns void language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := (select private.my_business_id());
begin
  if not (select private.is_active()) or b is null or (select private.my_role()) is distinct from 'business_admin' then
    raise exception 'Only an admin can ask for a recharge' using errcode = '42501';
  end if;
  perform private.need_package(b);
  insert into public.recharge_requests (business_id, pot, quantity, note, requested_by) values (b, p_pot, p_quantity, btrim(coalesce(p_note, '')), auth.uid()) on conflict do nothing;
  if not found then raise exception 'You already asked for this. Amuwa will answer that request first' using errcode = '22023'; end if;
end $$;

revoke execute on function private.count_message(), private.count_call(), private.package_facts(uuid), private.billing_client(uuid), private.need_package(uuid), private.billing_log(text, text, text),
  private.bill_json(uuid), private.requests_json(uuid), private.today_ist(), private.rupees(int) from public, anon, authenticated;
do $$ declare f text; begin
  foreach f in array array['billing_accounts()', 'billing_entries(uuid)', 'billing_requests()', 'renew_package(uuid, date, date, int, date)', 'save_package(uuid, int, int, int, int, int, int)',
    'add_charge(uuid, text, int, date, int, text, uuid)', 'add_payment(uuid, int, date, text, text, text)', 'change_bill_due(uuid, date)', 'cancel_bill_entry(uuid, text)', 'decline_recharge(uuid)',
    'client_package(uuid)', 'ask_recharge(text, int, text)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
