-- Resale properties: who adds, reads and changes them, who sees the owner, and that they never get in a builder project's way.
begin;
create extension if not exists pgtap with schema extensions;
select plan(43);

create function pg_temp.act_as(uid uuid, aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true) $$;
create function pg_temp.home(title text, more jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('name', title, 'configuration', '2 BHK', 'building', 'Sai Heights', 'areaSqft', 700, 'floor', '4', 'condition', 'vacant', 'locality', 'Kharghar',
    'city', 'Navi Mumbai', 'pincode', '410210', 'priceLakh', 85, 'ownerName', 'Test Owner', 'ownerPhone', '98200 00001', 'ownerNote', 'Flat 1204') || more $$;
create function pg_temp.pid(title text) returns uuid language sql security definer as $$ select id from public.projects where name = title $$;
create function pg_temp.means(said text) returns text language sql security definer as $$
  select p.name from private.match_project('00000000-0000-0000-0000-0000000000a1', said) m left join public.projects p on p.id = m.project $$;
create function pg_temp.names(said text, known uuid[] default '{}') returns text language sql security definer as $$
  select coalesce(p.name, case when m.unclear then 'unclear' end) from private.named_project('00000000-0000-0000-0000-0000000000a1', said, known) m left join public.projects p on p.id = m.project $$;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');  -- business admin of A
select lives_ok($$select public.create_resale_property(pg_temp.home('2 BHK resale, Sai Heights'))$$, 'a business admin adds a resale property');
select results_eq($$select kind, status, rera_id, possession from public.projects where name = '2 BHK resale, Sai Heights'$$, $$values ('resale', 'selling', '', '')$$, 'it is for sale, without RERA or possession');
select results_eq($$select configuration, carpet_sqft, price, total, available from public.unit_types where project_id = pg_temp.pid('2 BHK resale, Sai Heights')$$,
  $$values ('2 BHK', 700, 8500000::bigint, 1, 1)$$, 'as one home at its asking price');
select results_eq($$select name, phone_e164, note from public.resale_owners$$, $$values ('Test Owner', '+919820000001', 'Flat 1204')$$, 'with its owner');
select throws_ok($$select public.create_resale_property(pg_temp.home(' 2 bhk RESALE, sai heights '))$$, '22023', null, 'a title is used once');
select throws_ok($$select public.create_project('2 BHK resale, Sai Heights', 'selling', 'Applied', 'Dec 2028', 'X', 'Y', '410210', '[{"configuration":"1 BHK","carpetSqft":400,"priceLakh":40,"total":5}]')$$,
  '22023', null, 'also not for a builder project');
select throws_ok($$select public.create_resale_property(pg_temp.home('No phone home', '{"ownerPhone":"12"}'))$$, '22023', null, 'the owner needs a phone number');
select lives_ok($$select public.create_resale_property(pg_temp.home('Corner shop', '{"configuration":"Shop","areaSqft":60,"priceLakh":2}'))$$, 'a small shop is fine');
select throws_ok($$select public.create_resale_property(pg_temp.home('Tiny shop', '{"configuration":"Shop","areaSqft":49}'))$$, '23514', null, 'under 50 sq ft is not');
select throws_ok($$select public.create_project('Small units', 'selling', 'Applied', 'Dec 2028', 'X', 'Y', '410210', '[{"configuration":"1 BHK","carpetSqft":150,"priceLakh":40,"total":5}]')$$,
  '22023', null, 'builder projects keep their limits');
select throws_ok($$select public.create_project('Shops', 'selling', 'Applied', 'Dec 2028', 'X', 'Y', '410210', '[{"configuration":"Shop","carpetSqft":300,"priceLakh":40,"total":5}]')$$,
  '22023', null, 'and their types');
select lives_ok($$select public.update_resale_property(pg_temp.pid('2 BHK resale, Sai Heights'), pg_temp.home('2 BHK resale, Sai Heights', '{"priceLakh":82,"condition":"rented"}'))$$, 'the admin changes it');
select results_eq($$select u.price, d.condition from public.unit_types u join public.resale_details d using (project_id) where project_id = pg_temp.pid('2 BHK resale, Sai Heights')$$,
  $$values (8200000::bigint, 'rented')$$, 'the new price and condition are kept');
select throws_ok($$select public.update_resale_property('00000000-0000-0000-0000-0000000000a2', pg_temp.home('Hijack'))$$, null, 'Property not found', 'a builder project is not changed this way');
select throws_ok($$select public.set_resale_status(pg_temp.pid('Corner shop'), 'pre_launch')$$, '22023', null, 'resale has no pre-launch');
select is((select count(*)::int from public.audit_events where target like '%Test Owner%' or target like '%9820000001%' or action like '%Test Owner%'), 0, 'the audit log never holds the owner');
select ok(exists (select 1 from public.audit_events where action = 'Added resale property' and target = 'Corner shop'), 'but does hold who added what');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4', 'aal1');  -- manager
select is((select count(*)::int from public.resale_owners), 2, 'a manager sees owners');
select throws_ok($$select public.create_resale_property(pg_temp.home('Manager home'))$$, '42501', null, 'but adds no property');
select throws_ok($$select public.set_resale_status(pg_temp.pid('Corner shop'), 'sold_out')$$, '42501', null, 'and marks none as sold');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5', 'aal1');  -- executive
select is((select count(*)::int from public.resale_details), 2, 'an executive sees the property');
select is((select count(*)::int from public.resale_owners), 0, 'but not its owner');
select throws_ok($$select public.update_resale_property(pg_temp.pid('Corner shop'), pg_temp.home('Mine now'))$$, '42501', null, 'and changes nothing');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b5', 'aal1');  -- another business
select is((select count(*)::int from public.resale_details) + (select count(*)::int from public.resale_owners), 0, 'another business sees nothing');
reset role;

-- Which one an enquiry means.
insert into public.projects (id, business_id, name, locality, city) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', 'Altair Sky', 'Panvel', 'Navi Mumbai'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a1', 'Belapur Grand', 'Nerul', 'Navi Mumbai');
insert into public.projects (id, business_id, kind, name, locality, city) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a1', 'resale', '3 BHK resale, Altair Sky', 'Belapur', 'Navi Mumbai');
insert into public.unit_types (business_id, project_id, configuration, carpet_sqft, price, total, available)
  values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000d1', '3 BHK', 900, 9000000, 1, 1);
select is(pg_temp.means('altair'), 'Altair Sky', 'part of a name means the builder project');
select is(pg_temp.means('Altair Sky phase 2'), 'Altair Sky', 'also inside a longer text');
select is(pg_temp.means('3 bhk resale altair sky'), '3 BHK resale, Altair Sky', 'the full title means the resale property');
select is(pg_temp.names('I want to see Altair'), 'Altair Sky', 'the chat understands it the same way');
select is(pg_temp.names('belapur grand or just belapur'), 'Belapur Grand', 'a resale property in Belapur does not blur Belapur Grand');
select is(pg_temp.names('belapur please'), 'Belapur Grand', 'not even by its first word');
select is(pg_temp.names('2', array[pg_temp.pid('2 BHK resale, Sai Heights')]), null, 'a "2" picks from the list, it does not name "2 BHK resale"');
select is(pg_temp.names('Is the 3 BHK resale, Altair Sky still there?'), '3 BHK resale, Altair Sky', 'the full title names it');
select ok((private.unknown_project('00000000-0000-0000-0000-0000000000a1') ->> 'text') !~ 'resale', 'buyers are not shown a list with resale properties');

-- An enquiry that names nothing.
insert into public.lead_sources (id, business_id, name, secret_hash) values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a1', 'Housing.com', 'x');
create function pg_temp.enquire(phone text, project text default null) returns uuid language sql as $$
  select c.lead_id from public.lead_sources s, lateral private.capture_row(s, jsonb_build_object('name', 'Asks ' || phone, 'phone', phone, 'project', project)) c
  where s.id = '00000000-0000-0000-0000-0000000000e1' $$;
update public.projects set created_at = now() - interval '9 years' where id = '00000000-0000-0000-0000-0000000000d1';
select pg_temp.enquire('9820011101');
select is((select p.kind from public.leads l join public.projects p on p.id = l.project_id where l.phone_e164 = '+919820011101'), 'builder',
  'goes to a builder project, even when a resale property is older');

-- Sold.
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, stage) values
  ('00000000-0000-0000-0000-00000000f101', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000d1', 'Still Looking', '+919820011102', 'Walk-in', 'awareness'),
  ('00000000-0000-0000-0000-00000000f102', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000d1', 'Bought It', '+919820011103', 'Walk-in', 'booking');
create function pg_temp.block(lead text, template text, visit uuid default null) returns text language sql as $$
  select private.message_block(l, 'whatsapp', template, visit) from public.leads l where l.id = ('00000000-0000-0000-0000-00000000' || lead)::uuid $$;
select is(pg_temp.block('f101', 'welcome'), null, 'messages go out while it is for sale');
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select lives_ok($$select public.set_resale_status('00000000-0000-0000-0000-0000000000d1', 'sold_out')$$, 'the admin marks it as sold');
reset role;
select is((select available from public.unit_types where project_id = '00000000-0000-0000-0000-0000000000d1'), 0, 'nothing is left to sell');
select is(pg_temp.block('f101', 'flow:awareness:3:1'), 'The property is sold or on hold', 'then its open leads get no automatic messages');
select is(pg_temp.block('f101', 'visit_tomorrow', gen_random_uuid()), null, 'a reminder of a booked visit still goes');
select is(pg_temp.block('f102', 'booking'), null, 'and so does everything for who bought it');
select pg_temp.enquire('9820011104', '3 BHK resale, Altair Sky');
select ok(exists (select 1 from public.lead_tasks t join public.leads l on l.id = t.lead_id where l.phone_e164 = '+919820011104' and t.title like 'Asked about 3 BHK resale, Altair Sky, which is not for sale now%'),
  'a new enquiry about it is saved, with a task');
update public.projects set status = 'sold_out' where kind = 'resale' and business_id = '00000000-0000-0000-0000-0000000000a1';
insert into public.businesses (id, name, city) values ('00000000-0000-0000-0000-0000000000f9', 'Only resale', 'Pune');
insert into public.projects (business_id, kind, name, status) values ('00000000-0000-0000-0000-0000000000f9', 'resale', 'Sold flat', 'sold_out');
insert into public.lead_sources (id, business_id, name, secret_hash) values ('00000000-0000-0000-0000-0000000000e9', '00000000-0000-0000-0000-0000000000f9', 'Housing.com', 'y');
select isnt((select c.lead_id from public.lead_sources s, lateral private.capture_row(s, '{"name":"Late Buyer","phone":"9820011105"}') c where s.id = '00000000-0000-0000-0000-0000000000e9'), null,
  'an enquiry is never lost because everything is sold');
insert into public.projects (business_id, kind, name, created_at) values ('00000000-0000-0000-0000-0000000000f9', 'resale', 'Open flat', now() + interval '1 day');
select c.lead_id from public.lead_sources s, lateral private.capture_row(s, '{"name":"Next Buyer","phone":"9820011106"}') c where s.id = '00000000-0000-0000-0000-0000000000e9';
select is((select p.name from public.leads l join public.projects p on p.id = l.project_id where l.phone_e164 = '+919820011106'), 'Open flat', 'one for sale comes before one that is sold');

select * from finish();
rollback;
