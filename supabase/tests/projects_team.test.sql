-- Plan 4: projects with unit types, and team settings. Only the business's admin changes them; everyone in it reads.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

create function pg_temp.act_as(uid uuid, aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true) $$;
set local role authenticated;

-- Business admin of A
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select lives_ok($$select public.create_project('Skyline Test', 'selling', 'P51700000001', 'Dec 2028', 'Kharghar', 'Navi Mumbai', '410210',
  '[{"configuration":"2 BHK","carpetSqft":650,"priceLakh":85,"total":40},{"configuration":"3 BHK","carpetSqft":980,"priceLakh":125.5,"total":20}]'::jsonb)$$,
  'a business admin adds a project with its unit types');
select results_eq($$select status, rera_id, possession, pincode from public.projects where name = 'Skyline Test'$$,
  $$values ('selling', 'P51700000001', 'Dec 2028', '410210')$$, 'with its details');
select results_eq($$select configuration, carpet_sqft, price, total, available from public.unit_types u join public.projects p on p.id = u.project_id
  where p.name = 'Skyline Test' order by configuration$$, $$values ('2 BHK', 650, 8500000::bigint, 40, 40), ('3 BHK', 980, 12550000::bigint, 20, 20)$$,
  'unit prices are stored in rupees and every unit starts available');
select ok(exists (select 1 from public.audit_events where action = 'Added project' and target = 'Skyline Test'), 'adding a project is audited');
select throws_ok($$select public.create_project('No units', 'selling', 'Applied', 'Dec 2028', 'X', 'Y', '410210', '[]'::jsonb)$$, '22023', null,
  'a project needs at least one unit type');
select lives_ok($$select public.save_team_settings('round_robin', 40)$$, 'the admin saves how leads are shared');
select results_eq($$select assignment_rule, max_open_leads from public.businesses where id = '00000000-0000-0000-0000-0000000000a1'$$,
  $$values ('round_robin', 40)$$, 'and it is stored for the business');
select is((select count(*)::int from public.business_team()), 4, 'the admin sees their team of four');
select ok((select email from public.business_team() where name = 'Arjun Mehta') = 'exec1.a@demo.local', 'with e-mails');

-- Executive of A: reads, never writes
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5', 'aal1');
select ok((select count(*) from public.unit_types u join public.projects p on p.id = u.project_id where p.name = 'Skyline Test') = 2, 'an executive reads the unit types');
select throws_ok($$select public.create_project('Exec project', 'selling', 'Applied', 'Dec 2028', 'X', 'Y', '410210', '[{"configuration":"1 BHK","carpetSqft":400,"priceLakh":40,"total":5}]'::jsonb)$$,
  '42501', null, 'but cannot add projects');
select throws_ok($$select public.save_team_settings('manual', 50)$$, '42501', null, 'or change team settings');
select throws_ok('select * from public.business_team()', '42501', null, 'or list e-mails of the team');

-- Another business sees none of it
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b5', 'aal1');
select is((select count(*)::int from public.unit_types), 0, 'business B reads no unit types of business A');

select * from finish();
rollback;
