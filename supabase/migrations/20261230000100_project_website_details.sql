-- What a project's website needs: its details, and what each photo, video, plan and paper is (asked for by the owner, 29 Dec 2026).
-- * The business admin fills it in and may save it half done; the rest of the business can read it. Details are for builder projects; files for resale too.
-- * Nothing here is public and nothing is sent anywhere. The project's own name, RERA number, homes and prices stay on the project and are not copied.
-- * Files are in the private bucket "project-media" of 20261229000400, with its rules, as <business>/<project>/<file>. That bucket now takes PDFs too.
--   project_files only says what a file is. A file without a line there (added before this update) is listed as a photo or video, so nothing is lost.
-- * website_requests: the admin sends a complete project to the website team once. After that every change to its name, RERA number, possession, location, prices,
--   details or files is made here at once and also noted as a change request with the old and the new value. "queued" means: not delivered yet
--   (the delivery to the website team is not built, so nothing leaves this database).
-- Needs 20261229000400_project_media.sql first.
-- Rollback: drop function public.project_website_details(uuid), public.save_project_website_details(uuid, jsonb), public.add_project_file(uuid, text, text, text),
-- public.set_project_file(uuid, text, text), public.remove_project_file(uuid), private.website_project(uuid, boolean), private.project_file(uuid),
-- public.send_project_website(uuid), public.change_project(uuid, jsonb, text), private.website_change(uuid, jsonb, text);
-- drop table public.website_requests, public.project_files, public.project_website_details; take application/pdf out of the bucket's allowed types.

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

create table public.website_requests (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects on delete cascade,
  kind text not null check (kind in ('new', 'change')),
  status text not null default 'queued' check (status in ('queued', 'sent', 'working', 'done')),
  changes jsonb not null default '[]' check (jsonb_typeof(changes) = 'array'),
  note text not null default '' check (length(note) <= 4000),
  requested_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index website_requests_project_id_idx on public.website_requests (project_id);
create index website_requests_requested_by_idx on public.website_requests (requested_by);
create unique index website_requests_one_new_idx on public.website_requests (project_id) where kind = 'new';

-- Only through the functions below.
alter table public.project_website_details enable row level security;
alter table public.project_files enable row level security;
alter table public.website_requests enable row level security;
revoke all on public.project_website_details, public.project_files, public.website_requests from anon, authenticated;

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
              where o.bucket_id = 'project-media' and starts_with(o.name, b || '/' || p_project || '/') and o.metadata is not null),
    'requests', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'status', r.status, 'changes', r.changes, 'note', r.note,
                   'by', coalesce(p.full_name, ''), 'at', r.updated_at) order by r.created_at desc), '[]')
                 from public.website_requests r left join public.profiles p on p.id = r.requested_by where r.project_id = p_project));
end $$;

-- After the project went to the website team: notes what changed. Before that there is nobody to tell, and nothing happens.
-- Changes the team has not started on stay one request: the first old value and the last new one count.
create function private.website_change(p_project uuid, p_changes jsonb, p_note text) returns void language plpgsql volatile security definer set search_path = '' as $$
declare r public.website_requests; c jsonb; had jsonb; n text := btrim(coalesce(p_note, ''));
begin
  if not exists (select 1 from public.website_requests x where x.project_id = p_project and x.kind = 'new') or (p_changes = '[]' and n = '') then return; end if;
  select * into r from public.website_requests x where x.project_id = p_project and x.kind = 'change' and x.status in ('queued', 'sent') order by x.created_at desc limit 1 for update;
  had := coalesce(r.changes, '[]');
  for c in select * from jsonb_array_elements(p_changes) loop
    if c ->> 'field' <> 'files' and exists (select 1 from jsonb_array_elements(had) h where h ->> 'field' = c ->> 'field') then
      select coalesce(jsonb_agg(case when h ->> 'field' = c ->> 'field' then h || jsonb_build_object('new', c ->> 'new') else h end order by o), '[]') into had
      from jsonb_array_elements(had) with ordinality t(h, o) where not (h ->> 'field' = c ->> 'field' and h ->> 'old' = c ->> 'new');
    else had := had || c; end if;
  end loop;
  if r.id is null then
    insert into public.website_requests (project_id, kind, changes, note, requested_by) values (p_project, 'change', had, n, auth.uid());
  elsif had = '[]' and n = '' and r.note = '' then
    delete from public.website_requests where id = r.id;  -- everything was changed back
  else
    update public.website_requests set changes = had, note = left(concat_ws(E'\n', nullif(r.note, ''), nullif(n, '')), 4000), status = 'queued', requested_by = auth.uid(), updated_at = now() where id = r.id;
  end if;
end $$;

-- The server has checked that nothing is missing. Once per project.
create function public.send_project_website(p_project uuid) returns void language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := private.website_project(p_project, true);
begin
  if not exists (select 1 from public.projects p where p.id = p_project and p.kind = 'builder') then raise exception 'Project not found' using hint = 'NOT_FOUND'; end if;
  insert into public.website_requests (project_id, kind, requested_by) values (p_project, 'new', auth.uid());
  perform private.audit(b, 'Asked for the project website', (select p.name from public.projects p where p.id = p_project), 'info');
exception when unique_violation then
  raise exception 'It was already sent. Use Request a change' using errcode = '22023';
end $$;

-- The facts of a builder project that were typed in wrong or have changed. A home type's price can be changed until there is a list of flats:
-- from then on the prices follow that list.
create function public.change_project(p_project uuid, p jsonb, p_note text) returns void language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := private.website_project(p_project, true); o public.projects; diff jsonb;
begin
  select * into o from public.projects x where x.id = p_project and x.kind = 'builder' for update;
  if o.id is null then raise exception 'Project not found' using hint = 'NOT_FOUND'; end if;
  if btrim(coalesce(p ->> 'name', '')) = '' then raise exception 'Enter the project name' using errcode = '22023', hint = 'FIELD:name'; end if;
  if exists (select 1 from public.projects x where x.business_id = b and x.id <> p_project and lower(x.name) = lower(btrim(p ->> 'name'))) then
    raise exception 'You already have a project with this name' using errcode = '22023', hint = 'FIELD:name';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('field', v.f, 'old', v.a, 'new', v.z) order by v.i), '[]') into diff
  from (values (1, 'name', o.name, btrim(p ->> 'name')), (2, 'status', o.status, p ->> 'status'), (3, 'reraId', o.rera_id, btrim(p ->> 'reraId')), (4, 'possession', o.possession, btrim(p ->> 'possession')),
               (5, 'locality', o.locality, btrim(p ->> 'locality')), (6, 'city', o.city, btrim(p ->> 'city')), (7, 'pincode', o.pincode, btrim(p ->> 'pincode'))) v(i, f, a, z)
  where v.a is distinct from v.z;
  select diff || coalesce(jsonb_agg(jsonb_build_object('field', 'price:' || u.configuration || ', ' || u.carpet_sqft || ' sq ft', 'old', u.price::text, 'new', x.price::text) order by u.configuration, u.carpet_sqft), '[]') into diff
  from public.unit_types u join (select (e ->> 'id')::uuid id, round((e ->> 'priceLakh')::numeric * 100000)::bigint price from jsonb_array_elements(coalesce(p -> 'prices', '[]')) e) x on x.id = u.id
  where u.project_id = p_project and u.price <> x.price;
  if diff @? '$[*].field ? (@ starts with "price:")' then
    if exists (select 1 from public.flats f where f.project_id = p_project) then raise exception 'The prices come from the list of flats. Upload a new list' using errcode = '22023'; end if;
    update public.unit_types u set price = round((e ->> 'priceLakh')::numeric * 100000)::bigint from jsonb_array_elements(p -> 'prices') e where u.project_id = p_project and u.id = (e ->> 'id')::uuid;
  end if;
  if diff = '[]' and btrim(coalesce(p_note, '')) = '' then raise exception 'Nothing is changed yet' using errcode = '22023'; end if;
  update public.projects set name = btrim(p ->> 'name'), status = p ->> 'status', rera_id = btrim(p ->> 'reraId'), possession = btrim(p ->> 'possession'),
    locality = btrim(p ->> 'locality'), city = btrim(p ->> 'city'), pincode = btrim(p ->> 'pincode') where id = p_project;
  perform private.website_change(p_project, diff, p_note);
  perform private.audit(b, 'Changed project', btrim(p ->> 'name'), 'info');
end $$;

create function public.save_project_website_details(p_project uuid, p_details jsonb) returns void language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := private.website_project(p_project, true); old jsonb;
begin
  if not exists (select 1 from public.projects p where p.id = p_project and p.kind = 'builder') then
    raise exception 'Project not found' using hint = 'NOT_FOUND';
  end if;
  select d.details into old from public.project_website_details d where d.project_id = p_project for update;
  insert into public.project_website_details (project_id, business_id, details) values (p_project, b, p_details)
  on conflict (project_id) do update set details = excluded.details, updated_at = now();
  perform private.website_change(p_project, (select coalesce(jsonb_agg(jsonb_build_object('field', n.key, 'old', coalesce(old ->> n.key, ''), 'new', coalesce(n.value, '')) order by n.key), '[]')
    from jsonb_each_text(p_details) n where coalesce(n.value, '') is distinct from coalesce(old ->> n.key, '')), '');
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
  perform private.website_change(p_project, jsonb_build_array(jsonb_build_object('field', 'files', 'old', '', 'new', 'Added ' || left(btrim(p_name), 200))), '');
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
  perform private.website_change(split_part(o.name, '/', 2)::uuid, jsonb_build_array(jsonb_build_object('field', 'files', 'old', '',
    'new', 'Removed ' || coalesce((select f.name from public.project_files f where f.path = o.name), 'a file'))), '');
  delete from public.project_files where path = o.name;
  return o.name;
end $$;

-- ── The bucket takes papers too ──
update storage.buckets set allowed_mime_types = array_append(allowed_mime_types, 'application/pdf')
where id = 'project-media' and not 'application/pdf' = any (allowed_mime_types);

revoke all on function private.website_project(uuid, boolean), private.project_file(uuid), private.website_change(uuid, jsonb, text),
  public.send_project_website(uuid), public.change_project(uuid, jsonb, text), public.project_website_details(uuid),
  public.save_project_website_details(uuid, jsonb), public.add_project_file(uuid, text, text, text), public.set_project_file(uuid, text, text),
  public.remove_project_file(uuid) from public, anon;
grant execute on function public.send_project_website(uuid), public.change_project(uuid, jsonb, text), public.project_website_details(uuid), public.save_project_website_details(uuid, jsonb),
  public.add_project_file(uuid, text, text, text), public.set_project_file(uuid, text, text), public.remove_project_file(uuid) to authenticated;
