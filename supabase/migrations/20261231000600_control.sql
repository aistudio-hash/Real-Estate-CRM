-- Amuwa's control over one shared app: the team's tasks and project updates, what clients ask for, which client has which feature, and a client's own
-- look (owner's request, 31 Dec 2026). The screens were on the demo first.
-- Nothing changes for a client that works now: without a rule everybody has every feature, and without a look the app keeps its own.
-- A feature switch closes pages only. It does not stop calls or messages that run by themselves.
-- Run it BEFORE the app that uses it: every page of that app asks for the feature rules. Works with the app from before it. Safe to run twice.
-- Needs 20261231000500_billing.sql.
-- Rollback: private client_onboardings() and approve_client_onboarding() from 20261231000200, drop policy client_onboarding_read_mine and trigger
-- businesses_brand, then the functions and tables below. That loses every task, update and request: export them first.

-- ── Tables: only the functions below read or write them ──
create table if not exists public.client_requests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  kind text not null check (kind in ('feature', 'change', 'problem', 'addon')),
  title text not null check (length(title) between 5 and 100), details text not null default '' check (length(details) <= 1500),
  decided text not null default 'new' check (decided in ('new', 'price', 'accepted', 'declined', 'refused')),
  price int check (price between 1 and 10000000), reply text not null default '' check (length(reply) <= 500),
  assignee_id uuid references public.profiles (id) on delete set null,
  requested_by uuid references public.profiles (id) on delete set null, created_at timestamptz not null default now(),
  -- Who said yes or no to the price, and when.
  answered_by uuid references public.profiles (id) on delete set null, answered_at timestamptz,
  check (decided not in ('price', 'refused') or price is not null));
create index if not exists client_requests_business_idx on public.client_requests (business_id, created_at desc);
create index if not exists client_requests_assignee_idx on public.client_requests (assignee_id);
create index if not exists client_requests_requested_by_idx on public.client_requests (requested_by);
create index if not exists client_requests_answered_by_idx on public.client_requests (answered_by);

create table if not exists public.work_tasks (
  id uuid primary key default gen_random_uuid(), seq bigint generated always as identity,
  business_id uuid references public.businesses (id) on delete cascade,  -- null: Amuwa's own work
  title text not null check (length(title) between 3 and 120), details text not null default '' check (length(details) <= 2000),
  assignee_id uuid references public.profiles (id) on delete set null,
  status text not null default 'todo' check (status in ('todo', 'doing', 'review', 'done')),
  priority text not null default 'normal' check (priority in ('high', 'normal', 'low')), due date,
  request_id uuid unique references public.client_requests (id) on delete cascade,  -- one task for a request, whatever is pressed twice
  created_by uuid references public.profiles (id) on delete set null, created_at timestamptz not null default now());
create index if not exists work_tasks_business_idx on public.work_tasks (business_id);
create index if not exists work_tasks_assignee_idx on public.work_tasks (assignee_id);
create index if not exists work_tasks_created_by_idx on public.work_tasks (created_by);

create table if not exists public.work_notes (
  id uuid primary key default gen_random_uuid(), task_id uuid not null references public.work_tasks (id) on delete cascade,
  body text not null check (length(body) between 1 and 1000),
  created_by uuid references public.profiles (id) on delete set null, created_at timestamptz not null default now());
create index if not exists work_notes_task_idx on public.work_notes (task_id, created_at);
create index if not exists work_notes_created_by_idx on public.work_notes (created_by);

create table if not exists public.project_updates (
  id uuid primary key default gen_random_uuid(), business_id uuid not null references public.businesses (id) on delete cascade,
  health text not null check (health in ('on_track', 'at_risk', 'blocked')), body text not null check (length(body) between 5 and 500),
  created_by uuid references public.profiles (id) on delete set null, created_at timestamptz not null default now());
create index if not exists project_updates_business_idx on public.project_updates (business_id, created_at desc);
create index if not exists project_updates_created_by_idx on public.project_updates (created_by);

create table if not exists public.feature_rules (
  feature text primary key check (feature in ('ai_calling', 'inbox', 'performance', 'follow_ups', 'automations')),
  rollout text not null check (rollout in ('amuwa', 'chosen', 'everyone')));  -- no row: everyone
create table if not exists public.feature_clients (
  feature text not null references public.feature_rules (feature) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade, primary key (feature, business_id));
create index if not exists feature_clients_business_idx on public.feature_clients (business_id);

-- A table of its own: the jobs that send messages read whole rows of "businesses", and a logo is big.
create table if not exists public.client_brands (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  link text not null unique,
  colour text check (colour ~ '^#[0-9a-fA-F]{6}$'),
  -- Shown through <img> only, where an SVG can't run anything. 300 KB as text is a third more.
  logo text check (octet_length(logo) <= 420000 and logo ~ '^data:image/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/]+=*$'));

do $$ declare t text; begin
  foreach t in array array['client_requests', 'work_tasks', 'work_notes', 'project_updates', 'feature_rules', 'feature_clients', 'client_brands'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
end $$;

-- ── Who may work for a client ──
/* An active person with full access, or a "projects" person who has this client. Amuwa's own work (null) is for both. Never an invite that is still open. */
create or replace function private.may_work_for(p_person uuid, p_business uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = p_person and p.role = 'super_admin' and p.status = 'active'
    and (coalesce(p.amuwa_access, 'full') = 'full' or (p.amuwa_access = 'projects'
      and (p_business is null or exists (select 1 from public.amuwa_clients c where c.user_id = p.id and c.business_id = p_business))))) $$;
create or replace function private.need_worker(p_person uuid, p_business uuid) returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if p_person is not null and not private.may_work_for(p_person, p_business) then
    raise exception 'This person has no access to this client’s tasks. Change it on the Amuwa team page' using errcode = '22023', hint = 'FIELD:assigneeId';
  end if;
end $$;
/* In Amuwa's own log: a client's admin reads the client's log, and none of this is for clients. */
create or replace function private.control_log(p_action text, p_business uuid, p_severity text default 'info') returns void language sql volatile security definer set search_path = '' as $$
  insert into public.audit_events (business_id, actor_id, action, target, severity)
  values (null, auth.uid(), left(p_action, 300), coalesce((select b.name from public.businesses b where b.id = p_business), 'Amuwa'), p_severity) $$;

/* Whom a task can be given to. "Projects" people read it too, so no e-mail addresses, and of the clients only their own. */
create or replace function public.work_people() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_amuwa(array['full', 'projects']);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'email', '', 'access', coalesce(p.amuwa_access, 'full'), 'status', case p.status when 'active' then 'active' else 'disabled' end,
      'clientIds', (select coalesce(jsonb_agg(c.business_id), '[]') from public.amuwa_clients c where c.user_id = p.id
        and ((select private.sees_all()) or c.business_id = any ((select private.my_clients())::uuid[])))) order by p.full_name), '[]')
    from public.profiles p where p.role = 'super_admin');
end $$;

-- ── Tasks and project updates: full access and "projects", each only what they may see ──
/* shortcut: every open task and the newest finished ones, 1,000 together; ask per client once Amuwa has more. */
create or replace function public.work_tasks() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_amuwa(array['full', 'projects']);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'details', t.details, 'businessId', t.business_id, 'assigneeId', t.assignee_id, 'status', t.status,
      'priority', t.priority, 'due', t.due, 'requestId', t.request_id, 'notes', (select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'by', coalesce(p.full_name, ''), 'at', n.created_at, 'text', n.body) order by n.created_at), '[]')
        from public.work_notes n left join public.profiles p on p.id = n.created_by where n.task_id = t.id)) order by t.seq), '[]')
    from (select * from public.work_tasks x where (select private.sees_all()) or x.business_id is null or x.business_id = any ((select private.my_clients())::uuid[])
          order by x.status = 'done', x.seq desc limit 1000) t);
end $$;

/* The task, locked, if the caller may see it. A task of another person's client answers like one that is not there. */
create or replace function private.my_task(p_id uuid) returns public.work_tasks language plpgsql volatile security definer set search_path = '' as $$
declare t public.work_tasks;
begin
  perform private.require_amuwa(array['full', 'projects']);
  select * into t from public.work_tasks x where x.id = p_id for update;
  if t.id is null or not (t.business_id is null or private.oversees(t.business_id)) then raise exception 'Task not found' using hint = 'NOT_FOUND'; end if;
  return t;
end $$;

create or replace function public.save_task(p_id uuid, p_business uuid, p_title text, p_details text, p_assignee uuid, p_status text, p_priority text, p_due date) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare old public.work_tasks;
begin
  perform private.require_amuwa(array['full', 'projects'], p_business);  -- the client it goes to
  if p_id is not null then old := private.my_task(p_id); end if;          -- and the one it comes from
  if p_business is not null and not exists (select 1 from public.businesses b where b.id = p_business) then raise exception 'Choose a client' using errcode = '22023', hint = 'FIELD:businessId'; end if;
  if old.request_id is not null and p_business is distinct from old.business_id then
    raise exception 'This client asked for this task, so it stays with them' using errcode = '22023', hint = 'FIELD:businessId';
  end if;
  if length(btrim(coalesce(p_title, ''))) not between 3 and 120 then raise exception 'Say what has to be done, in 3 to 120 characters' using errcode = '22023', hint = 'FIELD:title'; end if;
  if p_status <> 'todo' and p_assignee is null then raise exception 'Choose who does it before it starts' using errcode = '22023', hint = 'FIELD:assigneeId'; end if;
  -- Somebody who left keeps the old tasks, but gets no new ones.
  if p_id is null or p_assignee is distinct from old.assignee_id or p_business is distinct from old.business_id then perform private.need_worker(p_assignee, p_business); end if;
  if p_id is null then
    insert into public.work_tasks (business_id, title, details, assignee_id, status, priority, due, created_by)
    values (p_business, btrim(p_title), btrim(coalesce(p_details, '')), p_assignee, p_status, p_priority, p_due, auth.uid());
  else
    update public.work_tasks set business_id = p_business, title = btrim(p_title), details = btrim(coalesce(p_details, '')), assignee_id = p_assignee, status = p_status, priority = p_priority, due = p_due where id = p_id;
  end if;
  perform private.control_log(case when p_id is null then 'Added task: ' else 'Changed task: ' end || btrim(p_title), p_business);
end $$;

create or replace function public.set_task_status(p_id uuid, p_status text) returns void language plpgsql volatile security definer set search_path = '' as $$
declare t public.work_tasks := private.my_task(p_id);
begin
  if p_status <> 'todo' and t.assignee_id is null then raise exception 'Choose who does it before it starts' using errcode = '22023', hint = 'FIELD:assigneeId'; end if;
  update public.work_tasks set status = p_status where id = t.id;
  perform private.control_log('Moved task to ' || case p_status when 'todo' then 'To do' when 'doing' then 'In progress' when 'review' then 'In review' else 'Done' end || ': ' || t.title, t.business_id);
end $$;

create or replace function public.add_task_note(p_id uuid, p_text text) returns void language plpgsql volatile security definer set search_path = '' as $$
declare t public.work_tasks := private.my_task(p_id);
begin
  if length(btrim(coalesce(p_text, ''))) not between 1 and 1000 then raise exception 'Write a note of up to 1,000 characters' using errcode = '22023'; end if;
  insert into public.work_notes (task_id, body, created_by) values (t.id, btrim(p_text), auth.uid());
end $$;

/* Newest first, the last 30 of each client. */
create or replace function public.project_updates() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_amuwa(array['full', 'projects']);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'businessId', u.business_id, 'health', u.health, 'text', u.body, 'by', coalesce(p.full_name, ''), 'at', u.created_at) order by u.created_at desc), '[]')
    from (select x.*, row_number() over (partition by x.business_id order by x.created_at desc) as n from public.project_updates x
          where (select private.sees_all()) or x.business_id = any ((select private.my_clients())::uuid[])) u
    left join public.profiles p on p.id = u.created_by where u.n <= 30);
end $$;
create or replace function public.post_project_update(p_business uuid, p_health text, p_text text) returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.require_amuwa(array['full', 'projects'], p_business);
  if p_business is null or not exists (select 1 from public.businesses b where b.id = p_business) then raise exception 'Choose a client' using errcode = '22023', hint = 'FIELD:businessId'; end if;
  insert into public.project_updates (business_id, health, body, created_by) values (p_business, p_health, btrim(p_text), auth.uid());
  perform private.control_log('Posted a project update', p_business);
end $$;

-- ── What clients ask for ──
/* A task for a request. Its own step, so that Amuwa's yes and the client's yes make the same task. Paid work is due a week after the client's yes. */
create or replace function private.start_request(r public.client_requests) returns void language sql volatile security definer set search_path = '' as $$
  insert into public.work_tasks (business_id, title, details, assignee_id, priority, due, request_id, created_by)
  values (r.business_id, r.title, r.details, case when private.may_work_for(r.assignee_id, r.business_id) then r.assignee_id end, case when r.kind = 'problem' then 'high' else 'normal' end,
    case when r.price is not null then private.today_ist() + 7 end, r.id, auth.uid()) $$;
/* What a client may read of its request: never a task, a person at Amuwa or a note. Once there is a task, the task says how far it is. */
create or replace function private.request_json(r public.client_requests, p_task_status text) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'businessId', r.business_id, 'kind', r.kind, 'title', r.title, 'details', r.details, 'on', (r.created_at at time zone 'Asia/Kolkata')::date,
    'stage', case when p_task_status = 'done' then 'done' when p_task_status is not null or r.decided = 'accepted' then 'working' else r.decided end, 'price', r.price, 'reply', r.reply) $$;
/* The client's own admin. Somebody at Amuwa who acts for the client is not: they must not ask, or agree to a price, in the client's name. */
create or replace function private.own_admin() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare b uuid := (select private.my_business_id());
begin
  if not (select private.is_active()) or b is null or (select private.my_role()) is distinct from 'business_admin' or (select private.amuwa_level()) is not null then
    raise exception 'Only the client’s own admin can do this' using errcode = '42501';
  end if;
  return b;
end $$;

create or replace function public.all_requests() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_amuwa(array['full']);
  return (select coalesce(jsonb_agg(private.request_json(r, t.status) || jsonb_build_object('taskId', t.id, 'assigneeId', r.assignee_id) order by r.created_at desc), '[]')
    from (select * from public.client_requests x order by x.created_at desc limit 500) r left join public.work_tasks t on t.request_id = r.id);
end $$;
/* A client's admin always gets its own; Amuwa's people those of a client they look after. */
create or replace function public.my_requests(p_business uuid default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare b uuid := (select private.my_business_id());
begin
  if (select private.my_role()) = 'super_admin' then
    perform private.require_amuwa(array['full', 'projects'], p_business);
    b := p_business;
  elsif not (select private.is_active()) or b is null or (select private.my_role()) <> 'business_admin' then
    raise exception 'Only an admin can see the requests' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(private.request_json(r, t.status) order by r.created_at desc), '[]')
    from (select * from public.client_requests x where x.business_id = b order by x.created_at desc limit 200) r left join public.work_tasks t on t.request_id = r.id);
end $$;

create or replace function public.ask_request(p_kind text, p_title text, p_details text) returns void language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := private.own_admin();
begin
  perform 1 from public.businesses x where x.id = b for update;  -- one at a time, so the count holds
  if (select count(*) from public.client_requests r where r.business_id = b and r.decided = 'new') >= 20 then
    raise exception 'You have 20 requests waiting. Amuwa will answer those first' using errcode = '22023';
  end if;
  insert into public.client_requests (business_id, kind, title, details, requested_by) values (b, p_kind, btrim(p_title), btrim(coalesce(p_details, '')), auth.uid());
  perform private.control_log('Client sent a request: ' || btrim(p_title), b);
end $$;

/* p_answer: accept (work starts, no extra cost), price (work waits for the client's yes) or decline. */
create or replace function public.answer_request(p_id uuid, p_answer text, p_price int, p_reply text, p_assignee uuid) returns void language plpgsql volatile security definer set search_path = '' as $$
declare r public.client_requests;
begin
  perform private.require_amuwa(array['full']);
  select * into r from public.client_requests x where x.id = p_id for update;
  if r.id is null then raise exception 'Request not found' using hint = 'NOT_FOUND'; end if;
  if r.decided <> 'new' then raise exception 'This request is already answered' using errcode = '22023'; end if;
  if p_answer is null or p_answer not in ('accept', 'price', 'decline') then raise exception 'Pick an answer' using errcode = '22023', hint = 'FIELD:answer'; end if;
  if p_answer = 'decline' and length(btrim(coalesce(p_reply, ''))) < 5 then raise exception 'Tell the client why, in a sentence' using errcode = '22023', hint = 'FIELD:reply'; end if;
  if p_answer = 'price' and p_price is null then raise exception 'Enter the price' using errcode = '22023', hint = 'FIELD:price'; end if;
  -- The price goes on the bill with the client's yes, and there is no bill without a package. Said here, not to the client.
  if p_answer = 'price' and not exists (select 1 from public.packages k where k.business_id = r.business_id) then
    raise exception 'Start the package of this client first, so the price can go on a bill' using errcode = '22023', hint = 'FIELD:price';
  end if;
  if p_answer = 'price' and p_assignee is null then  -- the work starts by itself with the client's yes, maybe days later
    raise exception 'Choose who does it. The work starts as soon as the client says yes' using errcode = '22023', hint = 'FIELD:assigneeId';
  end if;
  if p_answer <> 'decline' then perform private.need_worker(p_assignee, r.business_id); end if;
  update public.client_requests set decided = case p_answer when 'accept' then 'accepted' when 'price' then 'price' else 'declined' end, reply = btrim(coalesce(p_reply, '')),
    price = case when p_answer = 'price' then p_price end, assignee_id = case when p_answer <> 'decline' then p_assignee end where id = r.id returning * into r;
  if p_answer = 'accept' then perform private.start_request(r); end if;
  perform private.control_log(case p_answer when 'accept' then 'Accepted a request: ' when 'price' then 'Asked ' || private.rupees(p_price) || ' for a request: ' else 'Declined a request: ' end || r.title, r.business_id);
end $$;

/* The client's answer to a price. A yes makes the task and the bill together, or neither. */
create or replace function public.decide_request(p_id uuid, p_yes boolean) returns void language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := private.own_admin(); r public.client_requests;
begin
  perform 1 from public.businesses x where x.id = b for update;  -- the same lock as every change of a bill
  select * into r from public.client_requests x where x.id = p_id and x.business_id = b for update;
  if r.id is null then raise exception 'Request not found' using hint = 'NOT_FOUND'; end if;
  if r.decided <> 'price' or p_yes is null then raise exception 'This request has no price to answer' using errcode = '22023'; end if;
  update public.client_requests set decided = case when p_yes then 'accepted' else 'refused' end, answered_by = auth.uid(), answered_at = now() where id = r.id returning * into r;
  if p_yes then
    perform private.start_request(r);
    insert into public.bill_entries (business_id, kind, amount, on_day, due, note, created_by) values (b, 'other', r.price, private.today_ist(), private.today_ist() + 7, r.title, auth.uid());
  end if;
  perform private.control_log('Client said ' || case when p_yes then 'yes' else 'no' end || ' to ' || private.rupees(r.price) || ': ' || r.title, b);
end $$;

-- ── Feature switches ──
/*
 * Only what is not open to everyone. A client gets its own yes or no and never learns of another client: "chosen" with nobody in it means "not you".
 * Amuwa's people get the rules, also while acting; "projects" people see of the clients only their own.
 */
create or replace function public.feature_list() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare level text := (select private.amuwa_level()); b uuid := (select private.my_business_id());
begin
  if not (select private.is_active()) then raise exception 'Sign in again' using errcode = '42501'; end if;
  if level is null then
    return (select coalesce(jsonb_agg(jsonb_build_object('feature', r.feature, 'rollout', 'chosen', 'clientIds', '[]'::jsonb)), '[]') from public.feature_rules r
      where r.rollout = 'amuwa' or (r.rollout = 'chosen' and not exists (select 1 from public.feature_clients c where c.feature = r.feature and c.business_id = b)));
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('feature', r.feature, 'rollout', r.rollout, 'clientIds', (select coalesce(jsonb_agg(c.business_id), '[]') from public.feature_clients c
      where c.feature = r.feature and (level = 'full' or exists (select 1 from public.amuwa_clients a where a.user_id = auth.uid() and a.business_id = c.business_id))))), '[]') from public.feature_rules r);
end $$;
create or replace function public.set_feature(p_feature text, p_rollout text, p_clients uuid[]) returns void language plpgsql volatile security definer set search_path = '' as $$
declare clients uuid[] := case when p_rollout = 'chosen' then array(select b.id from public.businesses b where b.id = any (coalesce(p_clients, '{}'))) else '{}' end;
begin
  perform private.require_amuwa(array['full']);
  if p_rollout = 'chosen' and cardinality(clients) = 0 then raise exception 'Tick at least one client, or choose “Amuwa only”' using errcode = '22023', hint = 'FIELD:clientIds'; end if;
  insert into public.feature_rules (feature, rollout) values (p_feature, p_rollout) on conflict (feature) do update set rollout = excluded.rollout;
  delete from public.feature_clients c where c.feature = p_feature;
  insert into public.feature_clients (feature, business_id) select p_feature, x from unnest(clients) x;
  perform private.control_log('Switched ' || p_feature || ' to ' || case p_rollout when 'amuwa' then 'Amuwa only' when 'everyone' then 'everyone'
    else (select string_agg(b.name, ', ' order by b.name) from public.businesses b where b.id = any (clients)) end, null, 'warning');
end $$;

-- ── A client's own look ──
/* The client's part of its sign-in link. The random end keeps two equal names apart, and keeps strangers from finding out who our clients are by trying names. */
create or replace function private.brand_link(p_name text) returns text language sql volatile set search_path = '' as $$
  select coalesce(nullif(left(btrim(regexp_replace(lower(p_name), '[^a-z0-9]+', '-', 'g'), '-'), 40), ''), 'client') || '-' || encode(extensions.gen_random_bytes(4), 'hex') $$;
create or replace function private.new_brand() returns trigger language plpgsql security definer set search_path = '' as $$
begin insert into public.client_brands (business_id, link) values (new.id, private.brand_link(new.name)) on conflict (business_id) do nothing; return null; end $$;
create or replace trigger businesses_brand after insert on public.businesses for each row execute function private.new_brand();
insert into public.client_brands (business_id, link) select b.id, private.brand_link(b.name) from public.businesses b on conflict (business_id) do nothing;

create or replace function private.brand_json(p_business uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', b.name, 'colour', k.colour, 'logo', k.logo, 'link', k.link) from public.client_brands k join public.businesses b on b.id = k.business_id where k.business_id = p_business $$;
/* Everybody at a client gets its own; Amuwa's people that of a client they look after. */
create or replace function public.client_brand(p_business uuid default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if (select private.my_role()) = 'super_admin' then
    perform private.require_amuwa(array['full', 'projects'], p_business);
    return private.brand_json(p_business);
  end if;
  if not (select private.is_active()) then raise exception 'Sign in again' using errcode = '42501'; end if;
  return private.brand_json((select private.my_business_id()));
end $$;
/* For the sign-in page, before anybody is known: open to everyone who has the link, so only the look. Null for a link that is not ours. */
create or replace function public.brand_by_link(p_link text) returns jsonb language sql stable security definer set search_path = '' as $$
  select private.brand_json(k.business_id) from public.client_brands k where k.link = p_link $$;
create or replace function public.save_brand(p_business uuid, p_colour text, p_logo text) returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.require_amuwa(array['full']);
  update public.client_brands set colour = lower(p_colour), logo = p_logo where business_id = p_business;
  if not found then raise exception 'Business not found' using hint = 'NOT_FOUND'; end if;
  perform private.control_log('Changed the client’s look', p_business);
end $$;

-- ── The onboarding form: "projects" people read that of their own clients once it is approved, and approving makes the set-up tasks ──
create or replace function public.client_onboardings() returns table (id uuid, code text, answers jsonb, sent_at timestamptz, business_id uuid, approved_at timestamptz, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_amuwa(array['full', 'projects']);
  -- shortcut: the newest 200 forms, add paging when there are more.
  return query select o.id, o.code, o.answers, o.sent_at, o.business_id, o.approved_at, o.updated_at from private.client_onboardings o
    where (select private.sees_all()) or (o.approved_at is not null and o.business_id = any ((select private.my_clients())::uuid[])) order by o.updated_at desc limit 200;
end $$;
create or replace function private.my_form_codes() returns text[] language sql stable security definer set search_path = '' as $$
  select array(select o.code from private.client_onboardings o where o.approved_at is not null and o.business_id = any ((select private.my_clients())::uuid[])) $$;
drop policy if exists client_onboarding_read_mine on storage.objects;
create policy client_onboarding_read_mine on storage.objects for select to authenticated using (
  bucket_id = 'client-onboarding' and (select private.is_active()) and (storage.foldername(name))[1] = any ((select private.my_form_codes())::text[]));

/* p.tasks and p.leadId are new: the app from before does not send them and gets no tasks. Business, tasks and the lead's access come together or not at all. */
create or replace function public.approve_client_onboarding(p_id uuid, p jsonb) returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare o private.client_onboardings; b public.businesses; lead uuid := (p ->> 'leadId')::uuid;
begin
  perform private.require_platform();
  select * into o from private.client_onboardings x where x.id = p_id for update;
  if o.id is null then raise exception 'Form not found' using hint = 'NOT_FOUND'; end if;
  if o.approved_at is not null then raise exception 'This client already has a workspace' using errcode = '22023'; end if;
  if o.sent_at is null then raise exception 'The client has not sent the form yet' using errcode = '22023'; end if;
  if lead is not null and not private.may_work_for(lead, null) then raise exception 'This person has no task board. Choose somebody else' using errcode = '22023'; end if;
  b := public.create_business(p ->> 'name', p ->> 'city', p ->> 'legalName', p ->> 'plan', p ->> 'ownerName', p ->> 'ownerEmail',
    array(select jsonb_array_elements_text(p -> 'languages')));
  update public.businesses set gstin = p ->> 'gstin', support_phone = p ->> 'supportPhone', office_start = p ->> 'officeStart',
    office_end = p ->> 'officeEnd', assignment_rule = p ->> 'rule', max_open_leads = (p ->> 'maxOpenLeads')::int where id = b.id;
  update private.client_onboardings set business_id = b.id, approved_at = now() where id = o.id;
  insert into public.amuwa_clients (user_id, business_id) select x.id, b.id from public.profiles x where x.id = lead and x.amuwa_access = 'projects' on conflict do nothing;
  insert into public.work_tasks (business_id, title, details, assignee_id, priority, due, created_by)
    select b.id, t ->> 'title', t ->> 'details', lead, case when (t ->> 'urgent')::boolean then 'high' else 'normal' end, private.today_ist() + (t ->> 'day')::int, auth.uid()
    from jsonb_array_elements(coalesce(p -> 'tasks', '[]')) t;
  return b.id;
end $$;

revoke execute on function private.may_work_for(uuid, uuid), private.need_worker(uuid, uuid), private.control_log(text, uuid, text), private.my_task(uuid), private.start_request(public.client_requests),
  private.request_json(public.client_requests, text), private.own_admin(), private.brand_link(text), private.new_brand(), private.brand_json(uuid), private.my_form_codes() from public, anon, authenticated;
grant execute on function private.my_form_codes() to authenticated;  -- the rule on the files asks it
do $$ declare f text; begin
  foreach f in array array['work_people()', 'work_tasks()', 'save_task(uuid, uuid, text, text, uuid, text, text, date)', 'set_task_status(uuid, text)', 'add_task_note(uuid, text)', 'project_updates()',
    'post_project_update(uuid, text, text)', 'all_requests()', 'my_requests(uuid)', 'ask_request(text, text, text)', 'answer_request(uuid, text, int, text, uuid)', 'decide_request(uuid, boolean)',
    'feature_list()', 'set_feature(text, text, uuid[])', 'client_brand(uuid)', 'brand_by_link(text)', 'save_brand(uuid, text, text)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
grant execute on function public.brand_by_link(text) to anon;
