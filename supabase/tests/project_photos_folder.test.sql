-- The Drive folder link of a project: the business reads it, only its admin changes it. Rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
create function pg_temp.link() returns text language sql as $$ select photos_url from public.projects where id = '00000000-0000-0000-0000-0000000000a2' $$;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
update public.projects set photos_url = 'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMn' where id = '00000000-0000-0000-0000-0000000000a2';
select is(pg_temp.link(), 'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMn', 'a business admin saves the folder');
select throws_ok($$update public.projects set photos_url = 'https://example.com/photos' where id = '00000000-0000-0000-0000-0000000000a2'$$, '23514', null, 'only a Google Drive link');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select is(pg_temp.link(), 'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMn', 'a salesperson of the business sees it');
update public.projects set photos_url = null where id = '00000000-0000-0000-0000-0000000000a2';
select isnt(pg_temp.link(), null, 'but cannot change it');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000b5');
select is(pg_temp.link(), null, 'another business sees nothing');
reset role;

select * from finish();
rollback;
