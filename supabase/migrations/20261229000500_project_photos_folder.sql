-- The Google Drive folder with a project's photos and videos: a link instead of uploaded files, so a project can have any number of them.
-- Who reads and changes it is decided by the policies on projects: everyone in the business reads it, the business admin changes it.
-- Files uploaded earlier (20261229000400) stay in storage and stay visible.
--
-- Rollback: alter table public.projects drop column photos_url;

alter table public.projects add column photos_url text
  constraint projects_photos_url_check check (photos_url is null or (photos_url ~ '^https://drive\.google\.com/drive/[^\s]+$' and length(photos_url) <= 500));
