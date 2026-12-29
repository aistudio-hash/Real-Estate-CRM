-- What a project's website needs: its details, photos, floor plans and papers (asked for by the owner, 29 Dec 2026).
-- * The business admin fills it in and may save it half done; the rest of the business can read it. Builder projects only.
-- * Nothing here is public and nothing is sent anywhere. The project's own name, RERA number, homes and prices stay on the project and are not copied.
-- * Files live in the private storage bucket "project-files" as <business>/<project>/<random name>; the size and type in project_files come from
--   the storage, not from the browser.
-- Rollback: delete the bucket's files and the bucket project-files in the dashboard; drop policy project_files_read, project_files_add,
-- project_files_delete on storage.objects; drop function public.project_website_details(uuid), public.save_project_website_details(uuid, jsonb),
-- public.add_project_file(uuid, text, text, text), public.set_project_file(uuid, text, text), public.remove_project_file(uuid),
-- private.website_project(uuid, boolean), private.may_use_project_file(text, boolean); drop table public.project_files, public.project_website_details.

create table public.project_website_details (
  project_id uuid primary key references public.projects on delete cascade,
  business_id uuid not null references public.businesses on delete cascade,
  details jsonb not null check (jsonb_typeof(details) = 'object' and length(details::text) <= 60000),
  updated_at timestamptz not null default now()
);
create index project_website_details_business_id_idx on public.project_website_details (business_id);

create table public.project_files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects on delete cascade,
  business_id uuid not null references public.businesses on delete cascade,
  kind text not null check (kind in ('main_photo', 'photo', 'floor_plan', 'master_plan', 'logo', 'rera_qr', 'brochure', 'price_sheet')),
  label text not null default '' check (length(label) <= 60),
  source text not null default '' check (source in ('', 'real', 'render', 'sample')),  -- '' until someone says which
  name text not null check (length(name) between 1 and 200),
  path text not null unique,
  mime_type text not null,
  size_bytes bigint not null,
  created_at timestamptz not null default now()
);
create index project_files_project_id_idx on public.project_files (project_id);
create index project_files_business_id_idx on public.project_files (business_id);
create unique index project_files_only_one_idx on public.project_files (project_id, kind) where kind not in ('photo', 'floor_plan');

-- Only through the functions below.
alter table public.project_website_details enable row level security;
alter table public.project_files enable row level security;
revoke all on public.project_website_details, public.project_files from anon, authenticated;

-- The business of a builder project the caller may read, or change.
create function private.website_project(p_project uuid, p_change boolean) returns uuid language plpgsql stable security definer set search_path = '' as $$
declare b uuid;
begin
  if p_change and (select private.my_role()) is distinct from 'business_admin' then
    raise exception 'Only a business admin can change the website details' using errcode = '42501';
  end if;
  select p.business_id into b from public.projects p where p.id = p_project and p.kind = 'builder';
  if b is null or not (select private.is_active()) or not (select private.mfa_satisfied())
     or not coalesce(b = (select private.my_business_id()) or (not p_change and (select private.my_role()) = 'super_admin'), false) then
    raise exception 'Project not found' using hint = 'NOT_FOUND';
  end if;
  return b;
end $$;

create function public.project_website_details(p_project uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.website_project(p_project, false);
  return jsonb_build_object(
    'details', coalesce((select d.details from public.project_website_details d where d.project_id = p_project), '{}'),
    'files', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind, 'label', f.label, 'source', f.source, 'name', f.name, 'path', f.path,
                                                           'mimeType', f.mime_type, 'sizeBytes', f.size_bytes) order by f.created_at, f.id), '[]')
              from public.project_files f where f.project_id = p_project));
end $$;

create function public.save_project_website_details(p_project uuid, p_details jsonb) returns void language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := private.website_project(p_project, true);
begin
  insert into public.project_website_details (project_id, business_id, details) values (p_project, b, p_details)
  on conflict (project_id) do update set details = excluded.details, updated_at = now();
  perform private.audit(b, 'Saved website details', (select p.name from public.projects p where p.id = p_project), 'info');
end $$;

-- Called after the browser has uploaded the file: it must really be in the storage, in this project's folder.
create function public.add_project_file(p_project uuid, p_path text, p_kind text, p_name text) returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := private.website_project(p_project, true); meta jsonb; new_id uuid;
begin
  perform 1 from public.projects p where p.id = p_project for update;  -- one at a time, so the count below holds
  select o.metadata into meta from storage.objects o
  where o.bucket_id = 'project-files' and o.name = p_path and starts_with(p_path, b || '/' || p_project || '/');
  if meta is null then raise exception 'The file did not arrive. Try again' using errcode = '22023'; end if;
  if meta ->> 'mimetype' not like 'image/%' and p_kind not in ('floor_plan', 'master_plan', 'brochure', 'price_sheet') then
    raise exception 'This has to be a picture (JPG, PNG or WebP)' using errcode = '22023';
  end if;
  if (select count(*) from public.project_files f where f.project_id = p_project) >= 40 then
    raise exception 'A project can have at most 40 files. Remove one first' using errcode = '22023';
  end if;
  insert into public.project_files (project_id, business_id, kind, name, path, mime_type, size_bytes)
  values (p_project, b, p_kind, left(btrim(p_name), 200), p_path, meta ->> 'mimetype', (meta ->> 'size')::bigint) returning id into new_id;
  return new_id;
exception when unique_violation then
  raise exception 'There is already one. Remove it first' using errcode = '22023';
end $$;

create function public.set_project_file(p_file uuid, p_label text, p_source text) returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.website_project((select f.project_id from public.project_files f where f.id = p_file), true);
  update public.project_files set label = btrim(p_label), source = p_source where id = p_file;
end $$;

-- Gives back the path, so the caller can delete the file itself through the storage.
create function public.remove_project_file(p_file uuid) returns text language plpgsql volatile security definer set search_path = '' as $$
declare gone text;
begin
  perform private.website_project((select f.project_id from public.project_files f where f.id = p_file), true);
  delete from public.project_files where id = p_file returning path into gone;
  return gone;
end $$;

-- ── The files themselves ──
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('project-files', 'project-files', false, 26214400, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

create function private.may_use_project_file(p_path text, p_change boolean) returns boolean language plpgsql stable security definer set search_path = '' as $$
declare part text[] := string_to_array(p_path, '/');
begin
  if p_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp|pdf)$' then return false; end if;
  return private.website_project(part[2]::uuid, p_change) = part[1]::uuid;
exception when others then return false;
end $$;

create policy project_files_read on storage.objects for select to authenticated using (bucket_id = 'project-files' and private.may_use_project_file(name, false));
create policy project_files_add on storage.objects for insert to authenticated with check (bucket_id = 'project-files' and private.may_use_project_file(name, true));
create policy project_files_delete on storage.objects for delete to authenticated using (bucket_id = 'project-files' and private.may_use_project_file(name, true));

revoke all on function private.website_project(uuid, boolean), private.may_use_project_file(text, boolean), public.project_website_details(uuid),
  public.save_project_website_details(uuid, jsonb), public.add_project_file(uuid, text, text, text), public.set_project_file(uuid, text, text),
  public.remove_project_file(uuid) from public, anon;
grant execute on function private.may_use_project_file(text, boolean), public.project_website_details(uuid), public.save_project_website_details(uuid, jsonb),
  public.add_project_file(uuid, text, text, text), public.set_project_file(uuid, text, text), public.remove_project_file(uuid) to authenticated;
