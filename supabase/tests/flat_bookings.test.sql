-- Flats: who loads, holds and books them, that a flat is sold once, and who sees the customer and the money.
begin;
create extension if not exists pgtap with schema extensions;
select plan(56);

create function pg_temp.act_as(uid uuid, aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true) $$;
create function pg_temp.flat(no text) returns uuid language sql security definer as $$ select id from public.flats where unit_no = no $$;
create function pg_temp.lead(name text) returns uuid language sql security definer as $$ select id from public.leads where customer_name = name $$;
create function pg_temp.booking(no text) returns uuid language sql security definer as $$
  select k.id from public.flat_bookings k join public.flats f on f.id = k.flat_id where f.unit_no = no and k.cancelled_at is null $$;
create function pg_temp.seen(no text) returns jsonb language sql as $$
  select x from jsonb_array_elements(public.project_flats('00000000-0000-0000-0000-0000000000a2')) x where x ->> 'unitNo' = no $$;
create function pg_temp.row(no text, more jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('unitNo', no, 'floor', 1, 'configuration', '2 BHK', 'carpetSqft', 700, 'price', 9000001) || more $$;
create function pg_temp.end_hold(no text) returns void language sql security definer as $$ update public.flats set hold_until = now() - interval '1 minute' where unit_no = no $$;

insert into public.leads (business_id, project_id, customer_name, phone_e164, source, stage, qualification, owner_id) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'F One', '+919820000101', 'Walk-in', 'negotiation', 'qualified', '00000000-0000-0000-0000-0000000000a5'),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'F Two', '+919820000102', 'Walk-in', 'negotiation', 'qualified', '00000000-0000-0000-0000-0000000000a6'),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'F Unfit', '+919820000103', 'Walk-in', 'awareness', 'not_qualified', '00000000-0000-0000-0000-0000000000a5'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b2', 'F Other Biz', '+919820000109', 'Walk-in', 'negotiation', 'qualified', null);

set local role authenticated;
-- The list.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');  -- business admin of A
select is(public.import_flats('00000000-0000-0000-0000-0000000000a2', jsonb_build_array(pg_temp.row('101'), pg_temp.row('102'), pg_temp.row('103'), pg_temp.row('104', '{"sold":true}'))),
  '{"added":4,"updated":0}'::jsonb, 'the admin loads the list');
select is(public.import_flats('00000000-0000-0000-0000-0000000000a2', jsonb_build_array(pg_temp.row('103', '{"price":9500000}'), pg_temp.row('104'))), '{"added":0,"updated":2}'::jsonb, 'loading again updates, never copies');
select is((pg_temp.seen('103') ->> 'price')::bigint, 9500000::bigint, 'with the new price');
select is(pg_temp.seen('104') ->> 'status', 'sold', 'a flat sold before the FMS stays sold when the new list does not say');
select results_eq($$select sum(total)::int, sum(available)::int from public.unit_types where project_id = '00000000-0000-0000-0000-0000000000a2'$$, $$values (4, 3)$$, 'the project card counts the flats');
select throws_ok($$select public.import_flats('00000000-0000-0000-0000-0000000000a2', jsonb_build_array(pg_temp.row('105'), pg_temp.row(' 105 ')))$$, '22023', null, 'the same flat twice is refused');
select throws_ok($$select public.import_flats('00000000-0000-0000-0000-0000000000a2', jsonb_build_array(pg_temp.row('106'), pg_temp.row('107', '{"price":5}')))$$, '23514', null, 'a bad row refuses the list');
select is(pg_temp.flat('106'), null, 'and nothing of it is kept');
select throws_ok($$select public.import_flats('00000000-0000-0000-0000-0000000000b2', jsonb_build_array(pg_temp.row('1')))$$, null, 'Project not found', 'not into another business');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');  -- manager
select throws_ok($$select public.import_flats('00000000-0000-0000-0000-0000000000a2', jsonb_build_array(pg_temp.row('108')))$$, '42501', null, 'a manager does not load the list');
select throws_ok($$select public.remove_flat(pg_temp.flat('101'))$$, '42501', null, 'or remove a flat');

-- Nobody goes around the functions.
select throws_ok($$select * from public.flats$$, '42501', null, 'flats are not read directly');
select throws_ok($$select * from public.flat_bookings$$, '42501', null, 'nor bookings');
select throws_ok($$select * from public.flat_payments$$, '42501', null, 'nor payments');
select throws_ok($$select * from public.flat_instalments$$, '42501', null, 'nor instalments');

-- Holds.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');  -- executive 1
select throws_ok($$select public.hold_flat(pg_temp.flat('101'), pg_temp.lead('F Two'))$$, null, 'Lead not found', 'an executive holds only for their own customer');
select lives_ok($$select public.hold_flat(pg_temp.flat('101'), pg_temp.lead('F One'))$$, 'and does so for theirs');
select is(pg_temp.seen('101') -> 'hold' ->> 'customerName', 'F One', 'they see who it is for');
select throws_ok($$select public.hold_flat(pg_temp.flat('101'), pg_temp.lead('F One'))$$, null, 'This flat is already on hold', 'a hold is not made longer');
select throws_ok($$select public.hold_flat(pg_temp.flat('104'), pg_temp.lead('F One'))$$, null, 'This flat is already sold', 'a sold flat is not held');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');  -- executive 2
select is(pg_temp.seen('101') ->> 'status', 'hold', 'a colleague sees that it is on hold');
select is(pg_temp.seen('101') -> 'hold' ->> 'customerName', null, 'but not for whom');
select throws_ok($$select public.book_flat(pg_temp.flat('101'), pg_temp.lead('F Two'), 9000000, '00000000-0000-0000-0000-0000000000a6', 100000)$$, null, 'This flat is on hold for another customer', 'and cannot book it');
select throws_ok($$select public.release_flat(pg_temp.flat('101'))$$, '42501', null, 'or release it');
select pg_temp.end_hold('101');
select is(pg_temp.seen('101') ->> 'status', 'free', 'after 24 hours it is free by itself');
select lives_ok($$select public.hold_flat(pg_temp.flat('101'), pg_temp.lead('F Two'))$$, 'and somebody else can hold it');
select lives_ok($$select public.release_flat(pg_temp.flat('101'))$$, 'the holder releases it');

-- Bookings.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select throws_ok($$select public.book_flat(pg_temp.flat('101'), pg_temp.lead('F One'), 9000001, '00000000-0000-0000-0000-0000000000a5', 1000000)$$, '22023', null, 'not more than 10% before the agreement');
select throws_ok($$select public.book_flat(pg_temp.flat('101'), pg_temp.lead('F One'), 9000001, '00000000-0000-0000-0000-0000000000b5', 0)$$, '22023', null, 'sold by somebody of this business');
select throws_ok($$select public.book_flat(pg_temp.flat('101'), pg_temp.lead('F Unfit'), 9000001, '00000000-0000-0000-0000-0000000000a5', 0)$$, null, null, 'not for a lead marked Not a fit');
select is(pg_temp.seen('101') ->> 'status', 'free', 'a refused booking leaves the flat free');
select lives_ok($$select public.book_flat(pg_temp.flat('101'), pg_temp.lead('F One'), 9000001, '00000000-0000-0000-0000-0000000000a5', 900000)$$, 'an executive books for their customer');
select is((select stage from public.leads where customer_name = 'F One'), 'booking', 'the lead moves to Booked');
select is((select sum((i ->> 'amount')::bigint)::bigint from jsonb_array_elements(pg_temp.seen('101') -> 'booking' -> 'instalments') i), 9000001::bigint, 'the instalments add up to the price');
select is(jsonb_array_length(pg_temp.seen('101') -> 'booking' -> 'instalments'), 7, 'in seven steps');
select is(pg_temp.seen('101') -> 'booking' -> 'instalments' -> 2 ->> 'dueOn', null, 'a building stage has no date until it is reached');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
select throws_ok($$select public.book_flat(pg_temp.flat('101'), pg_temp.lead('F Two'), 9000000, '00000000-0000-0000-0000-0000000000a6', 0)$$, null, 'This flat is already sold', 'a flat is sold once');
select is(pg_temp.seen('101') ->> 'status', 'sold', 'a colleague sees that it is sold');
select is(pg_temp.seen('101') -> 'booking', null, 'but not the customer or the money');
select throws_ok($$select public.record_flat_payment(pg_temp.booking('101'), 1000, current_date, '')$$, null, 'Lead not found', 'and records no payment on it');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select lives_ok($$select public.record_flat_payment(pg_temp.booking('101'), 500000, current_date - 1, 'Cheque')$$, 'its own salesperson records a payment');
select throws_ok($$select public.record_flat_payment(pg_temp.booking('101'), 9000000, current_date - 1, '')$$, '22023', null, 'never more than the price');
select throws_ok($$select public.record_flat_payment(pg_temp.booking('101'), 1000, current_date + 3, '')$$, '22023', null, 'or in the future');
select lives_ok($$select public.set_flat_document(pg_temp.booking('101'), 'agreement', true)$$, 'and ticks a document');
select is(pg_temp.seen('101') -> 'booking' -> 'documents', '["agreement"]'::jsonb, 'which shows');
select throws_ok($$select public.remove_flat_payment((pg_temp.seen('101') -> 'booking' -> 'payments' -> 0 ->> 'id')::uuid)$$, '42501', null, 'but takes no payment away');
select throws_ok($$select public.cancel_flat_booking(pg_temp.booking('101'), 'Changed mind')$$, '42501', null, 'and cancels no booking');
select throws_ok($$select public.delete_lead(pg_temp.lead('F One'))$$, '23503', null, 'a customer with a booking is not deleted');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');  -- manager
select lives_ok($$select public.set_instalment_due((pg_temp.seen('101') -> 'booking' -> 'instalments' -> 2 ->> 'id')::uuid, '2027-02-15', true)$$, 'a manager dates a building stage for every booking');
select is(pg_temp.seen('101') -> 'booking' -> 'instalments' -> 2 ->> 'dueOn', '2027-02-15', 'and it shows');
select is((public.business_report('30d', null) ->> 'bookingValue')::bigint, 9000001::bigint, 'Reports has the booking value');
select lives_ok($$select public.cancel_flat_booking(pg_temp.booking('101'), 'Loan refused')$$, 'a manager cancels');
select results_eq($$select pg_temp.seen('101') ->> 'status', (select stage from public.leads where customer_name = 'F One')$$, $$values ('free', 'negotiation')$$, 'the flat is free and the lead back in negotiation');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$select public.remove_flat(pg_temp.flat('101'))$$, null, 'This flat has a booking in its history, so it stays in the list', 'a flat with a booking stays');
select lives_ok($$select public.remove_flat(pg_temp.flat('102'))$$, 'one without goes');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b5');  -- another business
select throws_ok($$select public.project_flats('00000000-0000-0000-0000-0000000000a2')$$, null, 'Project not found', 'another business sees nothing');

select * from finish();
rollback;
