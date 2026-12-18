-- A project's website link: set by a page builder with a lead source's secret, or by a business admin. Rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
create temp table src (id uuid, secret text);
grant all on src to public;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
insert into src select * from public.create_lead_source('3D website', '00000000-0000-0000-0000-0000000000a2');
insert into src select * from public.create_lead_source('Meta Ads', null);
reset role;

set local role anon;
select is(public.set_project_website((select id from src limit 1), 'wrong', 'https://example.com/horizon'), 'refused', 'a wrong secret is refused');
select is(public.set_project_website((select id from src offset 1 limit 1), (select secret from src offset 1 limit 1), 'https://example.com/x'),
  'refused', 'a source with no project has no project to set');
select is(public.set_project_website((select id from src limit 1), (select secret from src limit 1), 'javascript:alert(1)'), 'invalid', 'only web links');
select is(public.set_project_website((select id from src limit 1), (select secret from src limit 1), ' https://example.com/horizon '), 'saved', 'the right secret saves it');
reset role;
select is((select website_url from public.projects where id = '00000000-0000-0000-0000-0000000000a2'), 'https://example.com/horizon', 'on that project, trimmed');

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
update public.projects set website_url = 'https://example.com/manager' where id = '00000000-0000-0000-0000-0000000000a2';
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select is((select website_url from public.projects where id = '00000000-0000-0000-0000-0000000000a2'), 'https://example.com/horizon', 'a sales manager cannot change it');
update public.projects set website_url = 'https://example.com/admin' where id = '00000000-0000-0000-0000-0000000000a2';
select is((select website_url from public.projects where id = '00000000-0000-0000-0000-0000000000a2'), 'https://example.com/admin', 'a business admin can');
reset role;

select * from finish();
rollback;
