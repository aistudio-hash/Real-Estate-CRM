-- The client onboarding form at /client-onboarding: a new client (builder, broker, ...) fills it in without signing in, and the Super
-- Admin reads it, then creates the business from it. One open link for everybody (owner's decision, 30 Dec 2026): each form gets its own
-- random code, kept by the client's browser, and only that code opens or changes it. The table is reached through the functions below only.
--
-- Rollback: drop function public.open_client_onboarding(text), public.save_client_onboarding(text, jsonb, boolean), public.client_onboardings(),
-- public.approve_client_onboarding(uuid, jsonb), public.remove_client_onboarding(uuid); drop the three client_onboarding_* policies on
-- storage.objects; drop function private.onboarding_takes_file(text); drop table private.client_onboardings; then empty and delete the
-- bucket in the dashboard (Storage), because Supabase refuses to delete stored files with SQL.

create table private.client_onboardings (
  id uuid primary key default gen_random_uuid(),
  -- Kept as it is, not hashed: the Super Admin sends the client their own link again in a reminder.
  code text not null unique default encode(extensions.gen_random_bytes(16), 'hex'),
  answers jsonb not null constraint client_onboardings_answers_check check (jsonb_typeof(answers) = 'object' and octet_length(answers::text) <= 300000),
  sent_at timestamptz,
  business_id uuid references public.businesses on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index client_onboardings_business_id_idx on private.client_onboardings (business_id);
create index client_onboardings_created_at_idx on private.client_onboardings (created_at);
alter table private.client_onboardings enable row level security;
revoke all on private.client_onboardings from public, anon, authenticated;

create function public.open_client_onboarding(p_code text) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('result', case when o.approved_at is null then 'ok' else 'closed' end, 'sent', o.sent_at is not null,
    'answers', case when o.approved_at is null then o.answers end) from private.client_onboardings o where o.code = p_code), '{"result": "unknown"}') $$;

-- Without a code it starts a form. The link is open to everyone, so new forms are capped for the whole platform.
create function public.save_client_onboarding(p_code text, p_answers jsonb, p_send boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare o private.client_onboardings;
begin
  if p_code is null then
    perform pg_advisory_xact_lock(hashtext('client_onboarding'));
    if (select count(*) from private.client_onboardings x where x.created_at > now() - interval '1 hour') >= 30 then
      return '{"result": "busy"}';
    end if;
    insert into private.client_onboardings (answers, sent_at) values (p_answers, case when p_send then now() end) returning * into o;
  else
    select * into o from private.client_onboardings x where x.code = p_code for update;
    if o.id is null then return '{"result": "unknown"}'; end if;
    if o.approved_at is not null then return '{"result": "closed"}'; end if;
    update private.client_onboardings set answers = p_answers, updated_at = now(), sent_at = case when p_send then now() else sent_at end where id = o.id returning * into o;
  end if;
  return jsonb_build_object('result', 'ok', 'code', o.code, 'sent', o.sent_at is not null);
end $$;

create function public.client_onboardings() returns table (id uuid, code text, answers jsonb, sent_at timestamptz, business_id uuid, approved_at timestamptz, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_platform();
  -- shortcut: the newest 200 forms, add paging when there are more.
  return query select o.id, o.code, o.answers, o.sent_at, o.business_id, o.approved_at, o.updated_at
    from private.client_onboardings o order by o.updated_at desc limit 200;
end $$;

-- Creates the business and its settings from a form the client has sent. p: what the API read from the answers, checked again by the
-- constraints on businesses.
create function public.approve_client_onboarding(p_id uuid, p jsonb) returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare o private.client_onboardings; b public.businesses;
begin
  perform private.require_platform();
  select * into o from private.client_onboardings x where x.id = p_id for update;
  if o.id is null then raise exception 'Form not found' using hint = 'NOT_FOUND'; end if;
  if o.approved_at is not null then raise exception 'This client already has a workspace' using errcode = '22023'; end if;
  if o.sent_at is null then raise exception 'The client has not sent the form yet' using errcode = '22023'; end if;
  b := public.create_business(p ->> 'name', p ->> 'city', p ->> 'legalName', p ->> 'plan', p ->> 'ownerName', p ->> 'ownerEmail',
    array(select jsonb_array_elements_text(p -> 'languages')));
  update public.businesses set gstin = p ->> 'gstin', support_phone = p ->> 'supportPhone', office_start = p ->> 'officeStart',
    office_end = p ->> 'officeEnd', assignment_rule = p ->> 'rule', max_open_leads = (p ->> 'maxOpenLeads')::int where id = b.id;
  update private.client_onboardings set business_id = b.id, approved_at = now() where id = o.id;
  return b.id;
end $$;

create function public.remove_client_onboarding(p_id uuid) returns void language plpgsql volatile security definer set search_path = '' as $$
declare o private.client_onboardings;
begin
  perform private.require_platform();
  delete from private.client_onboardings x where x.id = p_id returning * into o;
  if o.id is null then raise exception 'Form not found' using hint = 'NOT_FOUND'; end if;
  insert into public.audit_events (business_id, actor_id, action, target)
  values (o.business_id, auth.uid(), 'Removed client onboarding form', coalesce(nullif(left(o.answers #>> '{v,biz.name}', 80), ''), 'No name'));
end $$;

revoke all on function public.open_client_onboarding(text), public.save_client_onboarding(text, jsonb, boolean), public.client_onboardings(),
  public.approve_client_onboarding(uuid, jsonb), public.remove_client_onboarding(uuid) from public, anon, authenticated;
grant execute on function public.open_client_onboarding(text), public.save_client_onboarding(text, jsonb, boolean) to anon;
grant execute on function public.client_onboardings(), public.approve_client_onboarding(uuid, jsonb), public.remove_client_onboarding(uuid) to authenticated;

-- The files of a form, kept as <code>/<file>. A client can only add; the Super Admin reads and removes.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('client-onboarding', 'client-onboarding', false, 52428800,
        array['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml', 'video/mp4', 'video/quicktime', 'video/webm', 'application/pdf', 'text/csv',
              'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);

create function private.onboarding_takes_file(p_code text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.client_onboardings o where o.code = p_code and o.approved_at is null)
    and (select count(*) from storage.objects f where f.bucket_id = 'client-onboarding' and f.name like p_code || '/%') < 100 $$;
revoke all on function private.onboarding_takes_file(text) from public;
grant execute on function private.onboarding_takes_file(text) to anon;

create policy client_onboarding_add on storage.objects for insert to anon with check (
  bucket_id = 'client-onboarding' and private.onboarding_takes_file((storage.foldername(name))[1]));
create policy client_onboarding_read on storage.objects for select to authenticated using (
  bucket_id = 'client-onboarding' and (select private.is_active()) and (select private.my_role()) = 'super_admin');
create policy client_onboarding_remove on storage.objects for delete to authenticated using (
  bucket_id = 'client-onboarding' and (select private.is_active()) and (select private.my_role()) = 'super_admin');
