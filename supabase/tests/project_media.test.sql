-- Site photos and videos: the business reads the files and the Google Drive link, only its admin changes them. Rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
create function pg_temp.add(path text) returns void language sql as $$
  insert into storage.objects (bucket_id, name) values ('project-media', path) $$;
create function pg_temp.seen() returns int language sql as $$ select count(*)::int from storage.objects where bucket_id = 'project-media' $$;

select is((select public from storage.buckets where id = 'project-media'), false, 'the files are not public');

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select lives_ok($$select pg_temp.add('00000000-0000-0000-0000-0000000000a1/00000000-0000-0000-0000-0000000000a2/one.jpg')$$, 'a business admin adds a photo');
select throws_ok($$select pg_temp.add('00000000-0000-0000-0000-0000000000b1/00000000-0000-0000-0000-0000000000b2/x.jpg')$$, '42501', null, 'not to another business');
select throws_ok($$select pg_temp.add('00000000-0000-0000-0000-0000000000a1/00000000-0000-0000-0000-0000000000b2/x.jpg')$$, '42501', null, 'nor to another business''s project in their own folder');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select is(pg_temp.seen(), 1, 'a salesperson of the business sees it');
select throws_ok($$select pg_temp.add('00000000-0000-0000-0000-0000000000a1/00000000-0000-0000-0000-0000000000a2/two.jpg')$$, '42501', null, 'but cannot add one');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000b5');
select is(pg_temp.seen(), 0, 'another business sees nothing');
reset role;
set local role anon;
select is(pg_temp.seen(), 0, 'nor does a visitor');
reset role;
-- Deleting itself goes through the storage API (tested in apps/api/test/project_media.int.test.ts); SQL may not delete files.
select is((select count(*)::int from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'project_media_%' and cmd in ('UPDATE', 'ALL')), 0,
  'a file is never overwritten');

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
update public.projects set media_link = 'https://drive.google.com/manager' where id = '00000000-0000-0000-0000-0000000000a2';
select is((select media_link from public.projects where id = '00000000-0000-0000-0000-0000000000a2'), null, 'a sales manager cannot set the Google Drive link');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
update public.projects set media_link = 'https://drive.google.com/admin' where id = '00000000-0000-0000-0000-0000000000a2';
select is((select media_link from public.projects where id = '00000000-0000-0000-0000-0000000000a2'), 'https://drive.google.com/admin', 'a business admin can');
select throws_ok($$update public.projects set media_link = 'https://example.com/x' where id = '00000000-0000-0000-0000-0000000000a2'$$, '23514', null, 'and only a Google Drive one');
reset role;

select * from finish();
rollback;
