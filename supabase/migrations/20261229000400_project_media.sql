-- Site photos and videos of a project, kept in Supabase Storage as <business id>/<project id>/<file>. The bucket is private:
-- the API hands out links that work for an hour. Reads: everyone in the business. Adding and removing: the business admin
-- (or a Super Admin acting on behalf), as for the project itself. No update policy, so a file is never overwritten.
--
-- Rollback: drop the three project_media_* policies on storage.objects, then empty and delete the bucket in the dashboard
-- (Storage), because Supabase refuses to delete stored files with SQL.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('project-media', 'project-media', false, 52428800,
        array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime', 'video/webm']);

create policy project_media_read on storage.objects for select to authenticated using (
  bucket_id = 'project-media' and (select private.is_active())
  and ((select private.my_role()) = 'super_admin' or (storage.foldername(name))[1] = (select private.my_business_id())::text));

create policy project_media_add on storage.objects for insert to authenticated with check (
  bucket_id = 'project-media' and (select private.is_active()) and (select private.my_role()) = 'business_admin'
  and (storage.foldername(name))[1] = (select private.my_business_id())::text
  and exists (select 1 from public.projects p where p.id::text = (storage.foldername(objects.name))[2] and p.business_id = (select private.my_business_id())));

create policy project_media_remove on storage.objects for delete to authenticated using (
  bucket_id = 'project-media' and (select private.is_active()) and (select private.my_role()) = 'business_admin'
  and (storage.foldername(name))[1] = (select private.my_business_id())::text);
