-- What a project's website needs: its details, and what each photo, video, plan and paper is (asked for by the owner, 29 Dec 2026).
-- * The business admin fills it in and may save it half done; the rest of the business can read it. Details are for builder projects; files for resale too.
-- * Nothing here is public and nothing is sent anywhere. The project's own name, RERA number, homes and prices stay on the project and are not copied.
-- * Files are in the private bucket "project-media" of 20261229000400, with its rules, as <business>/<project>/<file>. That bucket now takes PDFs too.
--   project_files only says what a file is. A file without a line there (added before this update) is listed as a photo or video, so nothing is lost.
-- Needs 20261229000400_project_media.sql first.
-- Rollback: drop function public.project_website_details(uuid), public.save_project_website_details(uuid, jsonb), public.add_project_file(uuid, text, text, text),
-- public.set_project_file(uuid, text, text), public.remove_project_file(uuid), private.website_project(uuid, boolean), private.project_file(uuid);
-- drop table public.project_files, public.project_website_details; take application/pdf out of the bucket's allowed types.

create table public.project_website_details (
  project_id uuid primary key references public.projects on delete cascade,
  business_id uuid not null references public.businesses on delete cascade,
  details jsonb not null check (jsonb_typeof(details) = 'object' and length(details::text) <= 60000),
  updated_at timestamptz not null default now()
);
create index project_website_details_business_id_idx on public.project_website_details (business_id);

create table public.project_files (
  path text primary key,  -- the file's name in the bucket
  project_id uuid not null references public.projects on delete cascade,
  kind text not null check (kind in ('main_photo', 'photo', 'video', 'floor_plan', 'master_plan', 'logo', 'rera_qr', 'brochure', 'price_sheet')),
  label text not null default '' check (length(label) <= 60),
  source text not null default '' check (source in ('', 'real', 'render', 'sample')),  -- '' until someone says which
  name text not null check (length(name) between 1 and 200)
);
create index project_files_project_id_idx on public.project_files (project_id);
create unique index project_files_only_one_idx on public.project_files (project_id, kind) where kind not in ('photo', 'video', 'floor_plan');

-- Only through the functions below.
alter table public.project_website_details enable row level security;
alter table public.project_files enable row level security;
revoke all on public.project_website_details, public.project_files from anon, authenticated;

-- The business of a project the caller may read, or change.
create function private.website_project(p_project uuid, p_change boolean) returns uuid language plpgsql stable security definer set search_path = '' as $$
declare b uuid;
begin
  if p_change and (select private.my_role()) is distinct from 'business_admin' then
    raise exception 'Only a business admin can change this' using errcode = '42501';
  end if;
  select p.business_id into b from public.projects p where p.id = p_project;
  if b is null or not (select private.is_active()) or not (select private.mfa_satisfied())
     or not coalesce(b = (select private.my_business_id()) or (not p_change and (select private.my_role()) = 'super_admin'), false) then
    raise exception 'Project not found' using hint = 'NOT_FOUND';
  end if;
  return b;
end $$;

create function public.project_website_details(p_project uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare b uuid := private.website_project(p_project, false);
begin
  return jsonb_build_object(
    'details', coalesce((select d.details from public.project_website_details d where d.project_id = p_project), '{}'),
    'files', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'path', o.name, 'mimeType', o.metadata ->> 'mimetype', 'sizeBytes', (o.metadata ->> 'size')::bigint,
                'kind', coalesce(f.kind, case when o.metadata ->> 'mimetype' like 'video/%' then 'video' else 'photo' end),
                'label', coalesce(f.label, ''), 'source', coalesce(f.source, ''),
                'name', coalesce(f.name, case when o.metadata ->> 'mimetype' like 'video/%' then 'Video' else 'Photo' end)) order by o.created_at, o.id), '[]')
              from storage.objects o left join public.project_files f on f.path = o.name
              where o.bucket_id = 'project-media' and starts_with(o.name, b || '/' || p_project || '/') and o.metadata is not null));
end $$;

create function public.save_project_website_details(p_project uuid, p_details jsonb) returns void language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := private.website_project(p_project, true);
begin
  if not exists (select 1 from public.projects p where p.id = p_project and p.kind = 'builder') then
    raise exception 'Project not found' using hint = 'NOT_FOUND';
  end if;
  insert into public.project_website_details (project_id, business_id, details) values (p_project, b, p_details)
  on conflict (project_id) do update set details = excluded.details, updated_at = now();
  perform private.audit(b, 'Saved website details', (select p.name from public.projects p where p.id = p_project), 'info');
end $$;

-- Called after the browser has uploaded the file: it must really be in the storage, in this project's folder. The type is the storage's word, not the browser's.
create function public.add_project_file(p_project uuid, p_path text, p_kind text, p_name text) returns void language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := private.website_project(p_project, true); folder text := b || '/' || p_project || '/'; mime text;
begin
  perform 1 from public.projects p where p.id = p_project for update;  -- one at a time, so the checks below hold
  select o.metadata ->> 'mimetype' into mime from storage.objects o where o.bucket_id = 'project-media' and o.name = p_path and starts_with(p_path, folder);
  if mime is null then raise exception 'The file did not arrive. Try again' using errcode = '22023'; end if;
  if (p_kind = 'video') <> (mime like 'video/%') then raise exception 'Add videos under Videos, and pictures under the others' using errcode = '22023'; end if;
  if mime = 'application/pdf' and p_kind not in ('floor_plan', 'master_plan', 'brochure', 'price_sheet') then
    raise exception 'This has to be a picture (JPG, PNG or WebP)' using errcode = '22023';
  end if;
  if (select count(*) from storage.objects o where o.bucket_id = 'project-media' and starts_with(o.name, folder)) > 100 then
    raise exception 'A project can have at most 100 files. Remove one first' using errcode = '22023';
  end if;
  -- What was said about a file that is gone (deleted in the storage itself) must not block a new one.
  delete from public.project_files f where f.project_id = p_project and not exists (select 1 from storage.objects o where o.bucket_id = 'project-media' and o.name = f.path);
  insert into public.project_files (path, project_id, kind, name) values (p_path, p_project, p_kind, left(btrim(p_name), 200));
exception when unique_violation then
  raise exception 'There is already one. Remove it first' using errcode = '22023';
end $$;

-- A stored file the caller may change.
create function private.project_file(p_file uuid) returns storage.objects language plpgsql stable security definer set search_path = '' as $$
declare o storage.objects;
begin
  select x.* into o from storage.objects x where x.id = p_file and x.bucket_id = 'project-media';
  perform private.website_project(case when split_part(o.name, '/', 2) ~ '^[0-9a-f-]{36}$' then split_part(o.name, '/', 2)::uuid end, true);
  return o;
end $$;

create function public.set_project_file(p_file uuid, p_label text, p_source text) returns void language plpgsql volatile security definer set search_path = '' as $$
declare o storage.objects := private.project_file(p_file); video boolean := o.metadata ->> 'mimetype' like 'video/%';
begin
  insert into public.project_files (path, project_id, kind, label, source, name)
  values (o.name, split_part(o.name, '/', 2)::uuid, case when video then 'video' else 'photo' end, btrim(p_label), p_source, case when video then 'Video' else 'Photo' end)
  on conflict (path) do update set label = excluded.label, source = excluded.source;
end $$;

-- Gives back the path: the caller deletes the file itself through the storage, because SQL may not.
create function public.remove_project_file(p_file uuid) returns text language plpgsql volatile security definer set search_path = '' as $$
declare o storage.objects := private.project_file(p_file);
begin
  delete from public.project_files where path = o.name;
  return o.name;
end $$;

-- ── The bucket takes papers too ──
update storage.buckets set allowed_mime_types = array_append(allowed_mime_types, 'application/pdf')
where id = 'project-media' and not 'application/pdf' = any (allowed_mime_types);

revoke all on function private.website_project(uuid, boolean), private.project_file(uuid), public.project_website_details(uuid),
  public.save_project_website_details(uuid, jsonb), public.add_project_file(uuid, text, text, text), public.set_project_file(uuid, text, text),
  public.remove_project_file(uuid) from public, anon;
grant execute on function public.project_website_details(uuid), public.save_project_website_details(uuid, jsonb),
  public.add_project_file(uuid, text, text, text), public.set_project_file(uuid, text, text), public.remove_project_file(uuid) to authenticated;
