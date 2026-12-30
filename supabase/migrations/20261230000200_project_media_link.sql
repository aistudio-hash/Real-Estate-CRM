-- A project's Google Drive link for its site photos and videos, instead of uploading them (owner's request, 30 Dec 2026: saves
-- storage). Only a business admin changes it: the projects_write policy decides, as for website_url. Files uploaded before stay.
-- Rollback: alter table public.projects drop column media_link;

alter table public.projects add column media_link text
  constraint projects_media_link_check check (media_link ~ '^https://drive\.google\.com/[^\s]+$' and length(media_link) <= 500);
