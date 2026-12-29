-- Website details and files: the business admin changes them, the business reads them, nobody else sees them. Rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
\set project '''00000000-0000-0000-0000-0000000000a2'''
\set folder '''00000000-0000-0000-0000-0000000000a1/00000000-0000-0000-0000-0000000000a2/'''
insert into public.projects (id, business_id, name, locality, city, kind) values
  ('00000000-0000-0000-0000-0000000000af', '00000000-0000-0000-0000-0000000000a1', 'Resale home', 'Kharghar', 'Navi Mumbai', 'resale');

select ok((select 'application/pdf' = any (allowed_mime_types) and 'video/mp4' = any (allowed_mime_types) and not public from storage.buckets where id = 'project-media'), 'the private bucket takes papers, and still videos');

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select is(public.project_website_details(:project), '{"details": {}, "files": []}', 'empty before anyone fills it in');
select lives_ok($$select public.save_project_website_details('00000000-0000-0000-0000-0000000000a2', '{"developer": "Aaranya"}')$$, 'the admin saves half of it');
select lives_ok($$select public.save_project_website_details('00000000-0000-0000-0000-0000000000a2', '{"developer": "Aaranya Developers"}')$$, 'and again');
select is(public.project_website_details(:project) -> 'details' ->> 'developer', 'Aaranya Developers', 'the last one counts');
select throws_ok($$select public.save_project_website_details('00000000-0000-0000-0000-0000000000a2', '[]')$$, '23514', null, 'only an object');
select throws_ok($$select public.save_project_website_details('00000000-0000-0000-0000-0000000000a2', jsonb_build_object('x', repeat('x', 60001)))$$, '23514', null, 'not without end');
select throws_ok($$select public.save_project_website_details('00000000-0000-0000-0000-0000000000af', '{}')$$, 'P0001', 'Project not found', 'not for a resale property');
select throws_ok($$select public.save_project_website_details('00000000-0000-0000-0000-0000000000b2', '{}')$$, 'P0001', 'Project not found', 'not for another business');

-- Files: the storage policies, then the list.
select lives_ok($$insert into storage.objects (bucket_id, name, metadata) values ('project-media', '00000000-0000-0000-0000-0000000000a1/00000000-0000-0000-0000-0000000000a2/11111111-1111-1111-1111-111111111111.jpg', '{"size": 1234, "mimetype": "image/jpeg"}')$$, 'the admin uploads into the project');
select lives_ok($$insert into storage.objects (bucket_id, name, metadata) values ('project-media', '00000000-0000-0000-0000-0000000000a1/00000000-0000-0000-0000-0000000000a2/22222222-2222-2222-2222-222222222222.pdf', '{"size": 99, "mimetype": "application/pdf"}')$$, 'and a paper');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('project-media', '00000000-0000-0000-0000-0000000000b1/00000000-0000-0000-0000-0000000000b2/11111111-1111-1111-1111-111111111111.jpg')$$, '42501', null, 'not into another business');
select is((select jsonb_agg(f ->> 'kind') from jsonb_array_elements(public.project_website_details(:project) -> 'files') f), '["photo", "photo"]', 'files nobody described yet are listed, so nothing added before is lost');
select lives_ok($$select public.add_project_file('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a1/00000000-0000-0000-0000-0000000000a2/11111111-1111-1111-1111-111111111111.jpg', 'main_photo', 'front.jpg')$$, 'the admin says what it is');
select throws_ok($$select public.add_project_file('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a1/00000000-0000-0000-0000-0000000000a2/11111111-1111-1111-1111-111111111111.jpg', 'video', 'x')$$, '22023', 'Add videos under Videos, and pictures under the others', 'a picture is not a video');
select results_eq($$select f ->> 'sizeBytes', f ->> 'name' from jsonb_array_elements(public.project_website_details('00000000-0000-0000-0000-0000000000a2') -> 'files') f where f ->> 'kind' = 'main_photo'$$,
  $$values ('1234', 'front.jpg')$$, 'with the size the storage measured');
insert into storage.objects (bucket_id, name, metadata) values ('project-media', :folder || '55555555-5555-5555-5555-555555555555.jpg', '{"size": 5, "mimetype": "image/jpeg"}');
select throws_ok($$select public.add_project_file('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a1/00000000-0000-0000-0000-0000000000a2/55555555-5555-5555-5555-555555555555.jpg', 'main_photo', 'b.jpg')$$, '22023', 'There is already one. Remove it first', 'one main photo');
select lives_ok(format('select public.set_project_file(%L, %L, %L)', (select id from storage.objects where name = :folder || '55555555-5555-5555-5555-555555555555.jpg'), 'Inside', 'real'), 'a file nobody described yet can be described');
select is((select f ->> 'label' from jsonb_array_elements(public.project_website_details(:project) -> 'files') f where f ->> 'source' = 'real'), 'Inside', 'and keeps it');
insert into storage.objects (bucket_id, name, metadata) values ('project-media', '00000000-0000-0000-0000-0000000000a1/00000000-0000-0000-0000-0000000000af/66666666-6666-6666-6666-666666666666.mp4', '{"size": 9, "mimetype": "video/mp4"}');
select lives_ok($$select public.add_project_file('00000000-0000-0000-0000-0000000000af', '00000000-0000-0000-0000-0000000000a1/00000000-0000-0000-0000-0000000000af/66666666-6666-6666-6666-666666666666.mp4', 'video', 'walk.mp4')$$, 'a resale property has files too');
select throws_ok($$select public.add_project_file('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a1/00000000-0000-0000-0000-0000000000a2/33333333-3333-3333-3333-333333333333.jpg', 'photo', 'x.jpg')$$, '22023', 'The file did not arrive. Try again', 'a file that is not in the storage is refused');
select throws_ok($$select public.add_project_file('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a1/00000000-0000-0000-0000-0000000000a2/22222222-2222-2222-2222-222222222222.pdf', 'photo', 'x.pdf')$$, '22023', 'This has to be a picture (JPG, PNG or WebP)', 'a PDF is not a photo');

-- A sales manager reads, but changes nothing.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
select is(jsonb_array_length(public.project_website_details(:project) -> 'files'), 3, 'a manager sees the files');
select throws_ok($$select public.save_project_website_details('00000000-0000-0000-0000-0000000000a2', '{}')$$, '42501', null, 'a manager cannot save');
select throws_ok(format('select public.remove_project_file(%L)', public.project_website_details(:project) -> 'files' -> 0 ->> 'id'), '42501', null, 'or remove a file');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('project-media', '00000000-0000-0000-0000-0000000000a1/00000000-0000-0000-0000-0000000000a2/44444444-4444-4444-4444-444444444444.jpg')$$, '42501', null, 'or upload one');

-- Somebody of another business sees nothing.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b5');
select throws_ok($$select public.project_website_details('00000000-0000-0000-0000-0000000000a2')$$, 'P0001', 'Project not found', 'another business cannot read the details');
select is((select count(*)::int from storage.objects where bucket_id = 'project-media'), 0, 'or the files');
select throws_ok($$select * from public.project_files$$, '42501', null, 'the tables are closed');
reset role;

select * from finish();
rollback;
