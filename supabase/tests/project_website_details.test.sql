-- Website details and files: the business admin changes them, the business reads them, nobody else sees them. Rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(46);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
\set project '''00000000-0000-0000-0000-0000000000a2'''
\set folder '''00000000-0000-0000-0000-0000000000a1/00000000-0000-0000-0000-0000000000a2/'''
insert into public.projects (id, business_id, name, locality, city, kind) values
  ('00000000-0000-0000-0000-0000000000af', '00000000-0000-0000-0000-0000000000a1', 'Resale home', 'Kharghar', 'Navi Mumbai', 'resale');

select ok((select 'application/pdf' = any (allowed_mime_types) and 'video/mp4' = any (allowed_mime_types) and not public from storage.buckets where id = 'project-media'), 'the private bucket takes papers, and still videos');

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select is(public.project_website_details(:project), '{"details": {}, "files": [], "requests": []}', 'empty before anyone fills it in');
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

-- Requests to the website team.
create function pg_temp.facts(p_name text, p_rera text) returns jsonb language sql as $$
  select jsonb_build_object('name', p_name, 'status', 'selling', 'reraId', p_rera, 'possession', 'Dec 2028', 'locality', 'Kharghar', 'city', 'Navi Mumbai', 'pincode', '410210') $$;
create function pg_temp.requests() returns jsonb language sql as $$ select public.project_website_details('00000000-0000-0000-0000-0000000000a2') -> 'requests' $$;
select lives_ok($$select public.change_project('00000000-0000-0000-0000-0000000000a2', pg_temp.facts('Aaranya Residences', 'Applied'), 'hello')$$, 'before it is sent the admin just corrects the project');
select is(pg_temp.requests(), '[]', 'and nobody is told');
select throws_ok($$select public.change_project('00000000-0000-0000-0000-0000000000a2', pg_temp.facts('Aaranya Residences', 'Applied'), '')$$, '22023', 'Nothing is changed yet', 'no change, no save');
select throws_ok($$select public.change_project('00000000-0000-0000-0000-0000000000a2', pg_temp.facts('resale HOME', 'Applied'), '')$$, '22023', 'You already have a project with this name', 'names stay apart');
select throws_ok($$select public.change_project('00000000-0000-0000-0000-0000000000af', pg_temp.facts('X', 'Y'), '')$$, 'P0001', 'Project not found', 'a resale property has its own form');
select lives_ok($$select public.send_project_website('00000000-0000-0000-0000-0000000000a2')$$, 'the project goes to the website team');
select throws_ok($$select public.send_project_website('00000000-0000-0000-0000-0000000000a2')$$, '22023', 'It was already sent. Use Request a change', 'once');
select public.change_project('00000000-0000-0000-0000-0000000000a2', pg_temp.facts('Aaranya Residences', 'P52000011111'), 'The number came');
select public.change_project('00000000-0000-0000-0000-0000000000a2', pg_temp.facts('Aaranya Heights', 'P52000022222'), '');
select public.save_project_website_details('00000000-0000-0000-0000-0000000000a2', '{"developer": "Aaranya Group"}');
select results_eq($$select r ->> 'status', r -> 'changes', r ->> 'note' from jsonb_array_elements(pg_temp.requests()) r where r ->> 'kind' = 'change'$$,
  $$values ('queued', '[{"field": "reraId", "old": "Applied", "new": "P52000022222"}, {"field": "name", "old": "Aaranya Residences", "new": "Aaranya Heights"}, {"field": "developer", "old": "Aaranya Developers", "new": "Aaranya Group"}]'::jsonb, 'The number came')$$,
  'later changes are one request with the old and the new values');
select is((select name || ' ' || rera_id from public.projects where id = '00000000-0000-0000-0000-0000000000a2'), 'Aaranya Heights P52000022222', 'and the project has them at once');
reset role;
update public.website_requests set status = 'working' where kind = 'change';
set local role authenticated;
select public.change_project('00000000-0000-0000-0000-0000000000a2', pg_temp.facts('Aaranya Residences', 'P52000022222'), '');
select is((select count(*)::int from jsonb_array_elements(pg_temp.requests()) r where r ->> 'kind' = 'change'), 2, 'once the team works on it, a new change is a new request');
select public.change_project('00000000-0000-0000-0000-0000000000a2', pg_temp.facts('Aaranya Heights', 'P52000022222'), '');
select is((select count(*)::int from jsonb_array_elements(pg_temp.requests()) r where r ->> 'kind' = 'change'), 1, 'changed back before anyone started: no request is left');

reset role;
insert into public.unit_types (id, business_id, project_id, configuration, carpet_sqft, price, total, available) values
  ('00000000-0000-0000-0000-00000000aa01', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', '2 BHK', 700, 7500000, 10, 10);
set local role authenticated;
select public.change_project('00000000-0000-0000-0000-0000000000a2', pg_temp.facts('Aaranya Heights', 'P52000022222') || '{"prices": [{"id": "00000000-0000-0000-0000-00000000aa01", "priceLakh": 85}]}', '');
select is((select r -> 'changes' from jsonb_array_elements(pg_temp.requests()) r where r ->> 'status' = 'queued' and r ->> 'kind' = 'change'), '[{"field": "price:2 BHK, 700 sq ft", "old": "7500000", "new": "8500000"}]'::jsonb, 'a new price is a request too');
select is((select price from public.unit_types where id = '00000000-0000-0000-0000-00000000aa01'), 8500000::bigint, 'and is on the project at once');
reset role;
insert into public.flats (business_id, project_id, unit_no, configuration, carpet_sqft, price) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', '101', '2 BHK', 700, 8500000);
set local role authenticated;
select throws_ok($$select public.change_project('00000000-0000-0000-0000-0000000000a2', pg_temp.facts('Aaranya Heights', 'P52000022222') || '{"prices": [{"id": "00000000-0000-0000-0000-00000000aa01", "priceLakh": 90}]}', '')$$, '22023', 'The prices come from the list of flats. Upload a new list', 'with a list of flats the prices follow it');

-- A sales manager reads, but changes nothing.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
select is(jsonb_array_length(public.project_website_details(:project) -> 'files'), 3, 'a manager sees the files');
select throws_ok($$select public.save_project_website_details('00000000-0000-0000-0000-0000000000a2', '{}')$$, '42501', null, 'a manager cannot save');
select throws_ok($$select public.send_project_website('00000000-0000-0000-0000-0000000000a2')$$, '42501', null, 'nor send it');
select throws_ok($$select public.change_project('00000000-0000-0000-0000-0000000000a2', '{}', '')$$, '42501', null, 'nor change the project');
select throws_ok(format('select public.remove_project_file(%L)', public.project_website_details(:project) -> 'files' -> 0 ->> 'id'), '42501', null, 'or remove a file');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('project-media', '00000000-0000-0000-0000-0000000000a1/00000000-0000-0000-0000-0000000000a2/44444444-4444-4444-4444-444444444444.jpg')$$, '42501', null, 'or upload one');

-- Somebody of another business sees nothing.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b5');
select throws_ok($$select public.project_website_details('00000000-0000-0000-0000-0000000000a2')$$, 'P0001', 'Project not found', 'another business cannot read the details');
select is((select count(*)::int from storage.objects where bucket_id = 'project-media'), 0, 'or the files');
select throws_ok($$select public.change_project('00000000-0000-0000-0000-0000000000a2', '{"name": "x"}', '')$$, '42501', null, 'or change the project');
select throws_ok($$select * from public.project_files$$, '42501', null, 'the tables are closed');
reset role;

select * from finish();
rollback;
