-- What a new client needs before the first day (asked for by the owner, 30 Dec 2026).
-- 1. Invites: a new business invites its owner as Business admin, and a job in this database sends every queued invite through Supabase Auth.
--    Until now nothing sent them. The job does nothing until private.connect_invites() was run once in the SQL editor (see docs/deploy/first-client.md).
-- 2. Places: a business has 6 (1 admin and 5 more, any role). Active people and open invites count. A business that has more keeps them.
-- 3. A person who leaves is turned off and their leads go to someone else. Nothing is deleted.
-- 4. Real messages: sending mode "live", which only the Super Admin can turn on and any business admin can turn off. Off for everyone until then.
--    Automatic first messages, the follow-up cycle and automatic AI calls then reach only leads that come in after that moment, never imported ones.
-- 5. The website requests of all businesses, for the Super Admin.
-- Needs 20261230000100_project_website_details.sql first. Changes in place: private.test_mode_block, private.place_ai_call, private.whatsapp_chat.
-- Rollback: select cron.unschedule('team-invites'); set every business that is 'live' to 'simulated'; put back the functions named above and
-- create_business, invite_team_member, claim_invites, set_sending_mode, lead_entered_by_hand from the earlier files; drop the new functions; drop the columns
-- businesses.user_limit, businesses.live_since, leads.imported, team_invites.request_id.

-- ── Places ──
alter table public.businesses add column user_limit int not null default 6 check (user_limit between 1 and 500);
update public.businesses b set user_limit = n.people from (select business_id, count(*)::int as people from public.profiles where status = 'active' group by 1) n
where n.business_id = b.id and n.people > b.user_limit;
grant select (user_limit) on public.businesses to authenticated;

create function private.check_places(p_business uuid) returns void language plpgsql volatile security definer set search_path = '' as $$
declare allowed int;
begin
  select b.user_limit into allowed from public.businesses b where b.id = p_business for update;  -- one at a time, so the count holds
  if (select count(*) from public.profiles p where p.business_id = p_business and p.status = 'active')
     + (select count(*) from public.team_invites i where i.business_id = p_business and i.status in ('queued', 'sending')) >= allowed then
    raise exception 'All % places are in use. Turn someone off first, or ask Amuwa for more', allowed using hint = 'FIELD:email';
  end if;
end $$;

-- ── Invites ──
alter table public.team_invites add column request_id bigint;

create function private.queue_invite(p_business uuid, p_name text, p_email text, p_role text) returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare e text := lower(btrim(p_email)); new_id uuid;
begin
  if p_role is null or p_role not in ('business_admin', 'sales_manager', 'sales_executive') then raise exception 'Pick a role' using hint = 'FIELD:role'; end if;
  if length(btrim(coalesce(p_name, ''))) not between 2 and 60 then raise exception 'Enter the person''s name' using hint = 'FIELD:name'; end if;
  if e is null or e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a full e-mail address' using hint = 'FIELD:email'; end if;
  -- The same words for "has an account" and "invited elsewhere", so nobody learns who is on the platform.
  if exists (select 1 from public.profiles p join auth.users u on u.id = p.id where lower(u.email) = e)
     or exists (select 1 from auth.users u where lower(u.email) = e and u.email_confirmed_at is not null)
     or exists (select 1 from public.team_invites i where i.email = e and i.status in ('queued', 'sending')) then
    raise exception 'This address can''t be invited. If they already use the FMS, ask the FMS team to move them.' using hint = 'FIELD:email';
  end if;
  if (select count(*) from public.team_invites i where i.business_id = p_business and i.created_at > now() - interval '1 day') >= 50 then
    raise exception 'That is 50 invites today. Try again tomorrow.' using hint = 'FIELD:email';
  end if;
  perform private.check_places(p_business);
  delete from public.team_invites i where i.business_id = p_business and i.email = e and i.status = 'failed';  -- this one takes its place
  insert into public.team_invites (business_id, email, full_name, role, invited_by) values (p_business, e, btrim(p_name), p_role, auth.uid()) returning id into new_id;
  insert into public.audit_events (business_id, actor_id, action, target) values (p_business, auth.uid(), 'Invited team member', e);
  return new_id;
end $$;

create or replace function public.invite_team_member(p_name text, p_email text, p_role text) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := (select private.my_business_id());
begin
  if not (select private.is_active()) or (select private.my_role()) is distinct from 'business_admin' or b is null then
    raise exception 'Only a business admin can invite people' using errcode = '42501';
  end if;
  return private.queue_invite(b, p_name, p_email, p_role);
end $$;

-- Takes back an invite that has not gone out, or clears one that failed.
create function public.cancel_invite(p_invite uuid) returns void language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := (select private.my_business_id()); e text;
begin
  if not (select private.is_active()) or (select private.my_role()) is distinct from 'business_admin' or b is null then
    raise exception 'Only a business admin can cancel invites' using errcode = '42501';
  end if;
  delete from public.team_invites i where i.id = p_invite and i.business_id = b and i.status in ('queued', 'failed') returning i.email into e;
  if e is null then raise exception 'This invite has gone out already' using errcode = '22023'; end if;
  insert into public.audit_events (business_id, actor_id, action, target) values (b, auth.uid(), 'Cancelled invite', e);
end $$;

-- The Super Admin: a business's invites, and inviting its admin (again).
create function public.platform_invites(p_business uuid) returns table (id uuid, name text, email text, role text, status text, error text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_platform();
  return query select i.id, i.full_name, i.email, i.role, i.status, i.last_error, i.created_at from public.team_invites i
  where i.business_id = p_business and i.status <> 'sent' order by i.created_at desc;
end $$;

create function public.platform_invite_admin(p_business uuid, p_name text, p_email text) returns uuid language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.require_platform();
  if not exists (select 1 from public.businesses b where b.id = p_business and b.status = 'active') then
    raise exception 'Business not found or suspended' using hint = 'NOT_FOUND';
  end if;
  return private.queue_invite(p_business, p_name, p_email, 'business_admin');
end $$;

create or replace function public.create_business(p_name text, p_city text, p_legal_name text, p_plan text, p_owner_name text,
                                       p_owner_email text, p_languages text[])
returns public.businesses language plpgsql volatile security definer set search_path = '' as $$
declare b public.businesses;
begin
  perform private.require_platform();
  if length(trim(coalesce(p_name, ''))) < 2 or length(trim(coalesce(p_city, ''))) < 2 then
    raise exception 'Give the business a name and a city' using errcode = '22023';
  end if;
  insert into public.businesses (name, city, legal_name, plan, owner_name, owner_email, languages)
  values (trim(p_name), trim(p_city), nullif(trim(p_legal_name), ''), coalesce(p_plan, 'Standard'), nullif(trim(p_owner_name), ''),
          nullif(lower(trim(p_owner_email)), ''), coalesce(p_languages, array['English', 'Hindi']))
  returning * into b;
  insert into public.audit_events (business_id, actor_id, action, target) values (b.id, auth.uid(), 'Added business', b.name);
  if b.owner_email is not null then perform private.queue_invite(b.id, coalesce(b.owner_name, b.name), b.owner_email, 'business_admin'); end if;
  return b;
end $$;

-- As in 20261212001200, and: an invite by the Super Admin counts too, and a failed one waits longer before each new try.
create or replace function public.claim_invites(p_limit int) returns table (id uuid, email text, full_name text)
language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.team_invites t set status = 'failed', last_error = 'The business or the person who invited is no longer active'
  where t.status in ('queued', 'sending') and not exists (
    select 1 from public.businesses bz, public.profiles p
    where bz.id = t.business_id and bz.status = 'active' and p.id = t.invited_by and p.status = 'active'
      and ((p.role = 'business_admin' and p.business_id = bz.id) or p.role = 'super_admin'));
  return query
  update public.team_invites t set status = 'sending', attempts = t.attempts + 1, claimed_at = now(), request_id = null
  where t.id in (select q.id from public.team_invites q
                 where (q.status = 'queued' and (q.claimed_at is null or q.claimed_at < now() - q.attempts * interval '10 minutes'))
                    or (q.status = 'sending' and q.claimed_at < now() - interval '15 minutes')
                 order by q.created_at limit p_limit for update skip locked)
  returning t.id, t.email, t.full_name;
end $$;

-- Run once by the owner, in the SQL editor. The key stays in Vault and is never shown to a screen.
create function private.connect_invites(p_supabase_url text, p_service_key text, p_app_url text) returns void language plpgsql volatile security definer set search_path = '' as $$
declare s text; old uuid := (select v.id from vault.secrets v where v.name = 'fms:invites');
begin
  if p_supabase_url !~ '^https?://[^\s/]+$' or p_app_url !~ '^https?://[^\s/]+$' or length(coalesce(p_service_key, '')) < 20 then
    raise exception 'Give the Supabase address, the service key and the app address, without a / at the end';
  end if;
  s := jsonb_build_object('url', p_supabase_url, 'key', p_service_key, 'app', p_app_url)::text;
  if old is null then perform vault.create_secret(s, 'fms:invites', 'Sends team invites through Supabase Auth'); else perform vault.update_secret(old, s); end if;
end $$;

-- Every minute: record what Supabase Auth answered, then hand over the next few.
create function private.invites_tick() returns void language plpgsql volatile security definer set search_path = '' as $$
declare cfg jsonb; i record; resp record; person uuid; body jsonb;
begin
  for i in select t.id, t.email, t.request_id, t.claimed_at from public.team_invites t where t.status = 'sending' and t.request_id is not null for update skip locked loop
    select r.status_code, r.content, r.error_msg into resp from net._http_response r where r.id = i.request_id;
    if not found and i.claimed_at > now() - interval '5 minutes' then continue; end if;
    begin body := resp.content::jsonb; exception when others then body := null; end;
    person := case when resp.status_code between 200 and 299 then (select u.id from auth.users u where lower(u.email) = i.email) end;
    perform public.finish_invite(i.id, person, case when person is null then
      coalesce(body ->> 'msg', body ->> 'message', resp.error_msg, 'Supabase answered ' || resp.status_code, 'Supabase did not answer') end);
    update public.team_invites t set request_id = null where t.id = i.id;
  end loop;
  if not exists (select 1 from public.team_invites t where t.status in ('queued', 'sending')) then return; end if;
  select v.decrypted_secret::jsonb into cfg from vault.decrypted_secrets v where v.name = 'fms:invites';
  if cfg is null then return; end if;  -- not connected: they wait in the queue
  for i in select * from public.claim_invites(5) loop
    update public.team_invites t set request_id = net.http_post(
      url := (cfg ->> 'url') || '/auth/v1/invite?redirect_to=' || (cfg ->> 'app') || '/auth/callback?next=/reset-password',
      headers := jsonb_build_object('apikey', cfg ->> 'key', 'Authorization', 'Bearer ' || (cfg ->> 'key'), 'Content-Type', 'application/json'),
      body := jsonb_build_object('email', i.email, 'data', jsonb_build_object('full_name', i.full_name)), timeout_milliseconds := 15000) where t.id = i.id;
  end loop;
end $$;
select cron.schedule('team-invites', '* * * * *', 'select private.invites_tick()');

-- ── Someone leaves, or comes back ──
create function public.set_member_active(p_member uuid, p_active boolean, p_leads_to uuid default null) returns int language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := (select private.my_business_id()); m public.profiles; moved int := 0;
begin
  if not (select private.is_active()) or (select private.my_role()) is distinct from 'business_admin' or b is null then
    raise exception 'Only a business admin can turn people on or off' using errcode = '42501';
  end if;
  perform 1 from public.businesses x where x.id = b for update;
  select * into m from public.profiles p where p.id = p_member and p.business_id = b for update;
  if m.id is null then raise exception 'Person not found' using hint = 'NOT_FOUND'; end if;
  if p_active = (m.status = 'active') then return 0; end if;
  if p_active then
    perform private.check_places(b);
    update public.profiles set status = 'active' where id = m.id;
  else
    if m.id = auth.uid() then raise exception 'You can''t turn yourself off. Ask another admin' using errcode = '22023'; end if;
    if m.role = 'business_admin' and not exists (select 1 from public.profiles p where p.business_id = b and p.id <> m.id and p.role = 'business_admin' and p.status = 'active') then
      raise exception 'This is the only admin. Invite another admin first' using errcode = '22023';
    end if;
    if p_leads_to is not null and not exists (select 1 from public.profiles p where p.id = p_leads_to and p.id <> m.id and p.business_id = b and p.status = 'active') then
      raise exception 'Pick someone who is on the team' using errcode = '22023';
    end if;
    -- The leads first: moving their coming visits needs the new person, and nobody is told about a visit after they are gone.
    update public.leads l set owner_id = p_leads_to where l.owner_id = m.id;
    get diagnostics moved = row_count;
    update public.lead_tasks t set owner_id = p_leads_to where t.owner_id = m.id and not t.done;
    update public.profiles set status = 'suspended' where id = m.id;
  end if;
  insert into public.audit_events (business_id, actor_id, action, target, severity)
  values (b, auth.uid(), case when p_active then 'Turned on team member' else 'Turned off team member' end,
          m.full_name || case when moved > 0 then ' · ' || moved || ' leads to ' || coalesce((select p.full_name from public.profiles p where p.id = p_leads_to), 'nobody yet') else '' end, 'warning');
  return moved;
end $$;

-- ── Real messages ──
alter table public.businesses drop constraint businesses_sending_mode_check;
alter table public.businesses add constraint businesses_sending_mode_check check (sending_mode in ('simulated', 'test', 'live'));
alter table public.businesses add column live_since timestamptz;
alter table public.leads add column imported boolean not null default false;  -- from a file: the business may not have spoken to them for years

create or replace function private.lead_entered_by_hand() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.entered_by_hand := (auth.uid() is not null and coalesce(current_setting('fms.capture', true), '') <> '1')
                         or coalesce(current_setting('fms.landing', true), '') = '1';
  new.imported := coalesce(current_setting('fms.no_task', true), '') = '1';  -- only import_leads sets it
  return new;
end $$;

-- May we write to or call this person first, by ourselves? Only a lead that came in after real messages were turned on.
create function private.live_first(l public.leads) returns boolean language sql stable security definer set search_path = '' as $$
  select not l.imported and l.created_at >= b.live_since from public.businesses b where b.id = l.business_id $$;
revoke all on function private.live_first(public.leads) from public;

-- Each of the three must hold exactly one copy of the old words, else this file stops and nothing changes.
-- The words are never more than one line: a file pasted from Windows has other line ends.
do $do$
declare c record; src text;
begin
  for c in select * from (values
    ('private.test_mode_block(public.leads,text,text,uuid)', $a$select case$a$, $b$select case
    when b.sending_mode = 'live' then case when (p_template = 'welcome' or p_template like 'flow:%') and not private.live_first(l) then 'Not a new lead: write to them yourself first' end$b$),
    ('private.place_ai_call(public.leads,uuid,boolean)', $a$  if not test_number and not (b.live_for_typed_leads and l.entered_by_hand) then$a$,
     $b$  if b.sending_mode = 'live' then
    if p_auto and not test_number and not private.live_first(l) then return null; end if;
  elsif not test_number and not (b.live_for_typed_leads and l.entered_by_hand) then$b$),
    ('private.whatsapp_chat(public.messaging_connections,uuid,text,text,text,text,text,boolean)', $a$not (b.live_for_typed_leads or p_phone = any (b.test_numbers))$a$,
     $b$not (b.sending_mode = 'live' or b.live_for_typed_leads or p_phone = any (b.test_numbers))$b$)) v(f, old, new)
  loop
    src := pg_get_functiondef(c.f::regprocedure);
    if (length(src) - length(replace(src, c.old, ''))) <> length(c.old) then raise exception 'The function % is not the one this file was written for', c.f; end if;
    execute replace(src, c.old, c.new);
  end loop;
end $do$;

create or replace function public.set_sending_mode(p_mode text, p_numbers text[]) returns void language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := private.require_calling_admin(); n text;
begin
  if p_mode is null or p_mode not in ('simulated', 'test', 'live') then
    raise exception 'Pick Off, Test or Real' using errcode = '22023';
  end if;
  foreach n in array coalesce(p_numbers, '{}') loop
    if n !~ '^\+91[6-9]\d{9}$' then raise exception 'Enter each test number like +919876543210' using errcode = '22023'; end if;
  end loop;
  if cardinality(coalesce(p_numbers, '{}')) > 10 then raise exception 'At most 10 test numbers' using errcode = '22023'; end if;
  if p_mode = 'test' and cardinality(coalesce(p_numbers, '{}')) = 0 then
    raise exception 'Test mode needs at least one test number' using errcode = '22023';
  end if;
  if p_mode = 'live' and (select x.sending_mode from public.businesses x where x.id = b) <> 'live' then
    if (select private.real_role()) is distinct from 'super_admin' then raise exception 'Only Amuwa can turn on real messages' using errcode = '22023'; end if;
    if not exists (select 1 from public.messaging_connections k where k.business_id = b and (k.wa_secret_id is not null or k.email_secret_id is not null)) then
      raise exception 'Connect WhatsApp or e-mail for this business first' using errcode = '22023';
    end if;
    update public.businesses set live_since = now() where id = b;
  end if;
  update public.businesses set sending_mode = p_mode, test_numbers = (select coalesce(array_agg(distinct x), '{}') from unnest(p_numbers) x) where id = b;
  insert into public.audit_events (business_id, actor_id, action, target, severity) values (b, auth.uid(), 'Changed the sending mode', p_mode, case when p_mode = 'live' then 'critical' else 'warning' end);
end $$;

-- ── Website requests, for the Super Admin ──
create function public.platform_website_requests() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_platform();
  return (select coalesce(jsonb_agg(x.r order by x.closed, x.at desc), '[]') from (
    select r.status = 'done' as closed, r.updated_at as at, jsonb_build_object('id', r.id, 'kind', r.kind, 'status', r.status, 'changes', r.changes, 'note', r.note,
      'by', coalesce(p.full_name, ''), 'at', r.updated_at, 'business', b.name, 'projectId', j.id, 'project', j.name, 'websiteUrl', coalesce(j.website_url, '')) as r
    from public.website_requests r join public.projects j on j.id = r.project_id join public.businesses b on b.id = j.business_id
    left join public.profiles p on p.id = r.requested_by
    order by closed, r.updated_at desc limit 300) x);
end $$;

-- 'done' for a new website needs its address: the client's project then links to it.
create function public.set_website_request(p_request uuid, p_status text, p_url text default '') returns void language plpgsql volatile security definer set search_path = '' as $$
declare r public.website_requests; j public.projects; u text := btrim(coalesce(p_url, ''));
begin
  perform private.require_platform();
  if p_status is null or p_status not in ('queued', 'working', 'done') then raise exception 'Pick New, Working or Live' using errcode = '22023'; end if;
  select * into r from public.website_requests x where x.id = p_request for update;
  if r.id is null then raise exception 'Request not found' using hint = 'NOT_FOUND'; end if;
  if r.kind = 'change' and p_status = 'queued' and r.status <> 'queued'
     and exists (select 1 from public.website_requests x where x.project_id = r.project_id and x.kind = 'change' and x.status in ('queued', 'sent')) then
    raise exception 'A newer change is waiting already. Work on both' using errcode = '22023';  -- changes not started on stay one request
  end if;
  select * into j from public.projects x where x.id = r.project_id;
  if p_status = 'done' and r.kind = 'new' then
    if u !~ '^https://[^\s<>"]+$' or length(u) > 500 then raise exception 'Enter the website''s address, starting with https://' using errcode = '22023', hint = 'FIELD:url'; end if;
    update public.projects set website_url = u where id = j.id;
  end if;
  update public.website_requests set status = p_status, updated_at = now() where id = r.id;
  insert into public.audit_events (business_id, actor_id, action, target)
  values (j.business_id, auth.uid(), case p_status when 'queued' then 'Website request put back to New' when 'working' then 'Started on a website request' else 'Finished a website request' end, j.name);
end $$;

revoke all on function private.check_places(uuid), private.queue_invite(uuid, text, text, text), private.connect_invites(text, text, text), private.invites_tick(),
  public.cancel_invite(uuid), public.platform_invites(uuid), public.platform_invite_admin(uuid, text, text), public.set_member_active(uuid, boolean, uuid),
  public.platform_website_requests(), public.set_website_request(uuid, text, text) from public, anon, authenticated;
grant execute on function public.cancel_invite(uuid), public.platform_invites(uuid), public.platform_invite_admin(uuid, text, text), public.set_member_active(uuid, boolean, uuid),
  public.platform_website_requests(), public.set_website_request(uuid, text, text) to authenticated;
