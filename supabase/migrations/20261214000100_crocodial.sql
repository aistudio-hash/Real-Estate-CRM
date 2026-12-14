-- Crocodial (the staff calling app): every 10 minutes the database reads Crocodial's Outbound API (read only) and copies
-- staff calls, recordings, remarks and follow-ups onto the matching lead's history, and leads created in Crocodial into
-- the FMS through the normal capture path. Runs in Supabase Cron with pg_net; the token is kept in Supabase Vault and
-- never leaves the database. Nothing is ever written back to Crocodial.
-- Rollback: select cron.unschedule('crocodial-sync'); drop function private.crocodial_tick(), private.crocodial_apply(uuid, text, jsonb),
-- private.crocodial_phone(text), public.crocodial_status(), public.connect_crocodial(text), public.disconnect_crocodial(),
-- public.match_crocodial_staff(bigint, uuid); delete from vault.secrets where name like 'crocodial:%';
-- drop table public.crocodial_calls, public.crocodial_staff, public.crocodial_links; drop index public.timeline_events_crocodial_key;
-- restore lead_sources_name_check from 20261212000800_lead_capture.sql.

create extension if not exists pg_net;
create extension if not exists pg_cron;
create extension if not exists supabase_vault;

alter table public.lead_sources drop constraint lead_sources_name_check;
alter table public.lead_sources add constraint lead_sources_name_check
  check (name in ('3D website', 'Meta Ads', '99acres', 'Google Ads', 'MagicBricks', 'Housing.com', 'Website chat', 'Crocodial'));

-- One connection per business. The sync state lives here too: which step of the round it is on and the request in flight.
create table public.crocodial_links (
  business_id uuid primary key references public.businesses on delete cascade,
  secret_id uuid not null,                         -- Vault secret: {"token": Crocodial token, "capture": this source's capture secret}
  source_id uuid not null references public.lead_sources on delete cascade,
  connected_at timestamptz not null default now(),
  last_synced_at timestamptz,
  last_error text,
  round_started_at timestamptz,
  step int,                                        -- null = waiting for the next round; 1..6 = the resource being read
  request_url text,                                -- the page to read next (kept on a retry)
  pending_request bigint,                          -- pg_net request id in flight
  requested_at timestamptz,
  cursors jsonb not null default '{}'              -- resource -> start of the last round that read it completely
);
-- Crocodial employees, matched to FMS people by e-mail or by the business admin.
create table public.crocodial_staff (
  business_id uuid not null references public.businesses on delete cascade,
  employee_id bigint not null,
  name text not null,
  email text,
  profile_id uuid references public.profiles on delete set null,
  primary key (business_id, employee_id)
);
create index crocodial_staff_profile_id_idx on public.crocodial_staff (profile_id);
-- Every staff call, also to numbers that are not leads (for the staff calling report).
create table public.crocodial_calls (
  business_id uuid not null references public.businesses on delete cascade,
  call_id bigint not null,
  phone_e164 text,
  call_type text not null,
  call_at timestamptz not null,
  duration_seconds int not null default 0,
  connected boolean not null default false,
  employee_id bigint,
  lead_id uuid references public.leads on delete set null,
  recording_url text,
  primary key (business_id, call_id)
);
create index crocodial_calls_business_at_idx on public.crocodial_calls (business_id, call_at desc);
create index crocodial_calls_lead_id_idx on public.crocodial_calls (lead_id);
-- Read only through the functions below; the token is never in a table anyone can read.
alter table public.crocodial_links enable row level security;
alter table public.crocodial_staff enable row level security;
alter table public.crocodial_calls enable row level security;
revoke all on public.crocodial_links, public.crocodial_staff, public.crocodial_calls from anon, authenticated;

-- A history line copied from Crocodial is written once, whatever how often it is read again.
create unique index timeline_events_crocodial_key on public.timeline_events (business_id, (meta ->> 'crocodial')) where meta ? 'crocodial';

-- Same clean number as lead capture: +91 and 10 digits starting 6 to 9.
create function private.crocodial_phone(p text) returns text language sql immutable set search_path = '' as $$
  select case when d ~ '^[6-9]\d{9}$' then '+91' || d when d ~ '^(91|0)[6-9]\d{9}$' then '+91' || right(d, 10) end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) x $$;

-- Copies one page of rows into the FMS. Every write is idempotent, so a page read twice changes nothing.
create function private.crocodial_apply(p_business uuid, p_resource text, p_rows jsonb) returns int
language plpgsql volatile security definer set search_path = '' as $$
declare
  r jsonb; n int := 0; phone text; lead uuid; staff public.crocodial_staff; who text; secret jsonb; link public.crocodial_links;
  cap record; secs int; url text;
begin
  for r in select * from jsonb_array_elements(coalesce(p_rows, '[]')) loop
    if p_resource = 'employees' then
      insert into public.crocodial_staff (business_id, employee_id, name, email)
      values (p_business, (r ->> 'id')::bigint, left(coalesce(r ->> 'name', 'Unnamed'), 120), nullif(lower(trim(r ->> 'email')), ''))
      on conflict (business_id, employee_id) do update set name = excluded.name, email = excluded.email;
      -- Matched by e-mail only if nobody matched them yet (an admin's choice is kept).
      update public.crocodial_staff s set profile_id = p.id
      from public.profiles p join auth.users u on u.id = p.id
      where s.business_id = p_business and s.employee_id = (r ->> 'id')::bigint and s.profile_id is null
        and p.business_id = p_business and lower(u.email) = s.email;
      n := n + 1;
      continue;
    end if;

    phone := private.crocodial_phone(coalesce(r ->> 'phone_number', r -> 'lead' ->> 'phone_number'));
    if phone is null then continue; end if;
    select l.id into lead from public.leads l where l.business_id = p_business and l.phone_e164 = phone order by l.created_at desc limit 1;

    if p_resource = 'leads' then
      if lead is not null then continue; end if;  -- already an FMS lead: no "enquired again" note for a lead the team is calling
      select * into link from public.crocodial_links where business_id = p_business;
      select decrypted_secret::jsonb into secret from vault.decrypted_secrets where id = link.secret_id;
      select * into cap from public.capture_lead(link.source_id, secret ->> 'capture',
        jsonb_strip_nulls(jsonb_build_object('name', r ->> 'name', 'phone', phone, 'email', r ->> 'email', 'message', r ->> 'latest_remark')));
      if cap.result = 'created' then
        select * into staff from public.crocodial_staff where business_id = p_business and employee_id = (r -> 'assigned_to' ->> 'id')::bigint;
        if staff.profile_id is not null then update public.leads set owner_id = staff.profile_id where id = cap.lead_id; end if;
        n := n + 1;
      end if;
      continue;
    end if;

    if p_resource = 'call-logs' then
      select * into staff from public.crocodial_staff where business_id = p_business and employee_id = (r -> 'called_by' ->> 'id')::bigint;
      secs := greatest(coalesce((r ->> 'duration_seconds')::int, 0), 0);
      insert into public.crocodial_calls (business_id, call_id, phone_e164, call_type, call_at, duration_seconds, connected, employee_id, lead_id)
      values (p_business, (r ->> 'id')::bigint, phone, left(coalesce(r ->> 'call_type', 'outgoing'), 30), (r ->> 'call_at')::timestamptz, secs,
              coalesce((r ->> 'connected')::boolean, false), (r -> 'called_by' ->> 'id')::bigint, lead)
      on conflict (business_id, call_id) do update set duration_seconds = excluded.duration_seconds, connected = excluded.connected,
        lead_id = coalesce(public.crocodial_calls.lead_id, excluded.lead_id);
      if lead is not null then
        insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title, meta, at)
        values (p_business, lead, 'call', staff.profile_id, left(coalesce(r -> 'called_by' ->> 'name', 'Crocodial'), 120),
                initcap(replace(coalesce(r ->> 'call_type', 'outgoing'), '_', ' ')) || ' call' ||
                  case when secs > 0 then ' · ' || (secs / 60) || ' min ' || (secs % 60) || ' s' else '' end,
                jsonb_build_object('crocodial', 'call:' || (r ->> 'id'), 'durationSec', secs,
                  'outcome', case when coalesce((r ->> 'connected')::boolean, false) then 'Connected' else 'Not connected' end),
                (r ->> 'call_at')::timestamptz)
        on conflict (business_id, (meta ->> 'crocodial')) where meta ? 'crocodial' do nothing;
        n := n + 1;
      end if;
      continue;
    end if;

    if p_resource = 'recordings' then
      url := r ->> 'recording_url';
      if url is null or url !~ '^https://[^\s"<>]+$' or length(url) > 1000 then continue; end if;  -- only plain https links reach a page
      update public.crocodial_calls c set recording_url = url
      where c.business_id = p_business and (c.call_id::text = r ->> 'call_id'
        or (c.phone_e164 = phone and abs(extract(epoch from c.call_at - (r ->> 'recorded_at')::timestamptz)) < 120));
      update public.timeline_events t set meta = t.meta || jsonb_build_object('recordingUrl', url)
      where t.business_id = p_business and t.meta ->> 'crocodial' in
        (select 'call:' || c.call_id from public.crocodial_calls c where c.business_id = p_business and c.recording_url = url);
      if not found and lead is not null then  -- the call itself isn't in the FMS: keep the recording on its own line
        insert into public.timeline_events (business_id, lead_id, kind, actor_name, title, meta, at)
        values (p_business, lead, 'call', left(coalesce(r -> 'recorded_by' ->> 'name', 'Crocodial'), 120), 'Call recording',
                jsonb_build_object('crocodial', 'recording:' || (r ->> 'id'), 'durationSec', coalesce((r ->> 'duration_seconds')::int, 0), 'recordingUrl', url),
                coalesce((r ->> 'recorded_at')::timestamptz, now()))
        on conflict (business_id, (meta ->> 'crocodial')) where meta ? 'crocodial' do nothing;
      end if;
      n := n + 1;
      continue;
    end if;

    if lead is null then continue; end if;
    if p_resource = 'remarks' then
      who := r -> 'written_by' ->> 'name';
      select * into staff from public.crocodial_staff where business_id = p_business and employee_id = (r -> 'written_by' ->> 'id')::bigint;
      insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title, body, meta, at)
      values (p_business, lead, 'note', staff.profile_id, left(coalesce(who, 'Crocodial'), 120), 'Remark in Crocodial', left(r ->> 'remark', 1000),
              jsonb_build_object('crocodial', 'remark:' || (r ->> 'id')), coalesce((r ->> 'created_at')::timestamptz, now()))
      on conflict (business_id, (meta ->> 'crocodial')) where meta ? 'crocodial' do update set body = excluded.body;
      n := n + 1;
    elsif p_resource = 'followups' then
      who := r -> 'created_by' ->> 'name';
      select * into staff from public.crocodial_staff where business_id = p_business and employee_id = (r -> 'created_by' ->> 'id')::bigint;
      insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title, body, meta, at)
      values (p_business, lead, 'note', staff.profile_id, left(coalesce(who, 'Crocodial'), 120),
              case when coalesce((r ->> 'done')::boolean, false) then 'Follow-up done' else 'Follow-up set for ' ||
                to_char((r ->> 'scheduled_at')::timestamptz at time zone 'Asia/Kolkata', 'DD Mon, HH24:MI') end,
              left(r ->> 'note', 1000), jsonb_build_object('crocodial', 'followup:' || (r ->> 'id')), coalesce((r ->> 'created_at')::timestamptz, now()))
      on conflict (business_id, (meta ->> 'crocodial')) where meta ? 'crocodial' do update set title = excluded.title, body = excluded.body;
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- Runs every minute. For each connection: handle the answer to the request in flight, then ask for the next page.
-- A round reads the six resources in order (staff first, so calls find their person; leads before calls, so calls find
-- their lead) and starts at most every 10 minutes. Crocodial allows 60 requests a minute; this makes at most one per business.
create function private.crocodial_tick() returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  base constant text := 'https://app.crocodial.app/api/datalake/outbound/';
  res constant text[] := array['employees', 'leads', 'call-logs', 'recordings', 'remarks', 'followups'];
  l public.crocodial_links; resp record; body jsonb; nxt text; token text; since timestamptz;
begin
  for l in select k.* from public.crocodial_links k join public.businesses b on b.id = k.business_id and b.status = 'active'
           for update of k skip locked loop
    begin
      -- 1. The answer to the last request.
      if l.pending_request is not null then
        select r.status_code, r.content, r.timed_out, r.error_msg into resp from net._http_response r where r.id = l.pending_request;
        if not found then
          if l.requested_at > now() - interval '5 minutes' then continue; end if;  -- still waiting
          l.last_error := 'Crocodial didn''t answer. Trying again.';
        elsif resp.status_code = 200 then
          body := resp.content::jsonb;
          perform private.crocodial_apply(l.business_id, res[l.step], body -> 'data');
          nxt := body -> 'meta' ->> 'next_page_url';
          -- Follow the next page only on Crocodial's own address: the token goes with it.
          if nxt is not null and starts_with(nxt, base || res[l.step] || '?') and nxt !~ '[\s#]' then
            l.request_url := nxt;
          else
            l.cursors := l.cursors || jsonb_build_object(res[l.step], l.round_started_at - interval '1 minute');
            l.step := l.step + 1; l.request_url := null;
          end if;
        elsif resp.status_code in (401, 403) then
          l.last_error := 'Crocodial refused the token. Make a new one in Crocodial (Setup, then Outbound API) and connect again.';
          l.step := null; l.request_url := null;
        elsif resp.status_code = 429 then
          null;  -- too many requests: the same page again next minute
        else
          l.last_error := 'Crocodial answered ' || coalesce(resp.status_code::text, 'nothing') || '. Trying again.';
        end if;
        l.pending_request := null;
      end if;

      -- 2. A new round every 10 minutes.
      if l.step is null and (l.round_started_at is null or l.round_started_at < now() - interval '10 minutes') then
        l.step := 1; l.round_started_at := now(); l.request_url := null;
      end if;
      if l.step > array_length(res, 1) then
        l.step := null; l.last_synced_at := now(); l.last_error := null;
      end if;

      -- 3. Ask for the next page.
      if l.step is not null then
        if l.request_url is null then
          since := coalesce((l.cursors ->> res[l.step])::timestamptz, now() - interval '30 days');  -- first sync: the last 30 days
          l.request_url := base || res[l.step] || '?per_page=500' || case when res[l.step] = 'employees' then '' else
            '&updated_since=' || to_char(since at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS') || '%2B00:00' end;
        end if;
        select decrypted_secret::jsonb ->> 'token' into token from vault.decrypted_secrets where id = l.secret_id;
        l.pending_request := net.http_get(url := l.request_url,
          headers := jsonb_build_object('Authorization', 'Bearer ' || token, 'Accept', 'application/json'), timeout_milliseconds := 30000);
        l.requested_at := now();
      end if;

      update public.crocodial_links set last_synced_at = l.last_synced_at, last_error = l.last_error, round_started_at = l.round_started_at,
        step = l.step, request_url = l.request_url, pending_request = l.pending_request, requested_at = l.requested_at, cursors = l.cursors
      where business_id = l.business_id;
    exception when others then
      -- A page that can't be read (not JSON, an unexpected field) stops this round only; the next round tries again.
      update public.crocodial_links set last_error = 'Sync stopped: ' || left(sqlerrm, 200), step = null, request_url = null, pending_request = null
      where business_id = l.business_id;
    end;
  end loop;
end $$;

create function private.require_business_admin() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare b uuid := (select private.my_business_id());
begin
  if not (select private.is_active()) or (select private.my_role()) is distinct from 'business_admin' or b is null then
    raise exception 'Only a business admin can manage the Crocodial connection' using errcode = '42501';
  end if;
  return b;
end $$;

-- The connect card: status, and the Crocodial staff with the FMS person each is matched to.
create function public.crocodial_status()
returns table (connected boolean, connected_at timestamptz, last_synced_at timestamptz, last_error text, syncing boolean, staff jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare b uuid := private.require_business_admin();
begin
  return query
  select k.business_id is not null, k.connected_at, k.last_synced_at, k.last_error, k.step is not null,
         coalesce((select jsonb_agg(jsonb_build_object('employeeId', s.employee_id, 'name', s.name, 'email', s.email, 'profileId', s.profile_id) order by s.name)
                   from public.crocodial_staff s where s.business_id = b), '[]')
  from (select 1) one left join public.crocodial_links k on k.business_id = b;
end $$;

-- Saves (or replaces) the token. The first time it also adds "Crocodial" as a lead source.
create function public.connect_crocodial(p_token text) returns void language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := private.require_business_admin(); k public.crocodial_links; capture text := encode(extensions.gen_random_bytes(32), 'hex'); src uuid;
begin
  if p_token is null or length(p_token) not between 10 and 512 or p_token !~ '^[A-Za-z0-9._|~+/=-]+$' then
    raise exception 'Paste the token from Crocodial (Setup, then Outbound API)' using errcode = '22023';
  end if;
  select * into k from public.crocodial_links where business_id = b;
  if k.business_id is null then
    insert into public.lead_sources (business_id, name, secret_hash) values (b, 'Crocodial', encode(extensions.digest(capture, 'sha256'), 'hex')) returning id into src;
    insert into public.crocodial_links (business_id, secret_id, source_id)
    values (b, vault.create_secret(jsonb_build_object('token', p_token, 'capture', capture)::text, 'crocodial:' || b, 'Crocodial token'), src);
  else
    perform vault.update_secret(k.secret_id, (select (decrypted_secret::jsonb || jsonb_build_object('token', p_token))::text from vault.decrypted_secrets where id = k.secret_id));
    update public.crocodial_links set last_error = null, step = null, round_started_at = null, request_url = null, pending_request = null where business_id = b;
  end if;
  insert into public.audit_events (business_id, actor_id, action, target, severity) values (b, auth.uid(), 'Connected Crocodial', 'Crocodial', 'warning');
end $$;

-- Deletes the token at once. Calls already copied stay on the leads' history.
create function public.disconnect_crocodial() returns void language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := private.require_business_admin(); k public.crocodial_links;
begin
  delete from public.crocodial_links where business_id = b returning * into k;
  if k.business_id is null then raise exception 'Crocodial is not connected' using errcode = '22023'; end if;
  delete from vault.secrets where id = k.secret_id;
  update public.lead_sources set active = false where id = k.source_id;
  insert into public.audit_events (business_id, actor_id, action, target, severity) values (b, auth.uid(), 'Disconnected Crocodial', 'Crocodial', 'warning');
end $$;

-- The admin matches a Crocodial employee to a person in the FMS (or clears it).
create function public.match_crocodial_staff(p_employee bigint, p_profile uuid) returns void language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := private.require_business_admin();
begin
  if p_profile is not null and not exists (select 1 from public.profiles p where p.id = p_profile and p.business_id = b) then
    raise exception 'Pick someone in your team' using errcode = '22023';
  end if;
  update public.crocodial_staff set profile_id = p_profile where business_id = b and employee_id = p_employee;
  if not found then raise exception 'Staff member not found' using errcode = '22023'; end if;
end $$;

revoke execute on function private.crocodial_phone(text), private.crocodial_apply(uuid, text, jsonb), private.crocodial_tick(),
  private.require_business_admin() from public, anon, authenticated;
revoke execute on function public.crocodial_status(), public.connect_crocodial(text), public.disconnect_crocodial(),
  public.match_crocodial_staff(bigint, uuid) from public, anon;
grant execute on function public.crocodial_status(), public.connect_crocodial(text), public.disconnect_crocodial(),
  public.match_crocodial_staff(bigint, uuid) to authenticated;
-- require_business_admin is called from the functions above, which run as their owner.

select cron.schedule('crocodial-sync', '* * * * *', 'select private.crocodial_tick()');
