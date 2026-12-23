-- The small rules shared by messages, calls and tasks: greeting names, one open task of a kind, who may not be contacted, quiet hours.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, owner_id) values
  ('00000000-0000-0000-0000-00000000aa01', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Meera Joshi', '+919830000901', 'Walk-in', '00000000-0000-0000-0000-0000000000a5');

select is(private.first_name('Meera Joshi'), 'Meera', 'a customer is greeted by the first name');
select is(private.first_name('Name not given'), 'there', 'a lead without a name is greeted as "there"');
select is(private.first_name('WhatsApp customer'), 'there', 'and so is one without a WhatsApp name');

select private.task_once('00000000-0000-0000-0000-00000000aa01', 'Customer replied on WhatsApp: hello', 'Customer replied on WhatsApp');
select private.task_once('00000000-0000-0000-0000-00000000aa01', 'Customer replied on WhatsApp: price?', 'Customer replied on WhatsApp');
select is((select string_agg(title || '/' || owner_id, ',') from public.lead_tasks where lead_id = '00000000-0000-0000-0000-00000000aa01'),
  'Customer replied on WhatsApp: price?/00000000-0000-0000-0000-0000000000a5', 'two events leave one task with the newest text, for the lead''s salesperson');
update public.lead_tasks set done = true where lead_id = '00000000-0000-0000-0000-00000000aa01';
select private.task_once('00000000-0000-0000-0000-00000000aa01', 'Customer replied on WhatsApp: again', 'Customer replied on WhatsApp');
select is((select count(*)::int from public.lead_tasks where lead_id = '00000000-0000-0000-0000-00000000aa01' and not done), 1, 'a ticked task is not reused');

create function pg_temp.block() returns text language sql as $$ select private.contact_block(l) from public.leads l where l.id = '00000000-0000-0000-0000-00000000aa01' $$;
select is(pg_temp.block(), null, 'an ordinary lead may be contacted');
update public.leads set communication = 'opted_out' where id = '00000000-0000-0000-0000-00000000aa01';
select is(pg_temp.block(), 'The customer asked us to stop messages', 'one who wrote STOP may not');
update public.leads set communication = 'none', qualification = 'not_qualified' where id = '00000000-0000-0000-0000-00000000aa01';
select is(pg_temp.block(), 'The lead is marked Not a fit', 'nor one marked Not a fit');
update public.leads set qualification = 'new' where id = '00000000-0000-0000-0000-00000000aa01';
update public.businesses set status = 'suspended' where id = '00000000-0000-0000-0000-0000000000a1';
select is(pg_temp.block(), 'The business is suspended', 'nor anyone of a suspended business');

-- Quiet hours always cover 21:00 to 09:00 (a table rule), so "now" is moved by moving the hours around it.
select is(private.quiet_now('00000000-0000-0000-0000-0000000000a1'),
  (now() at time zone 'Asia/Kolkata')::time >= '21:00' or (now() at time zone 'Asia/Kolkata')::time < '09:00', 'quiet hours follow the clock in India');
alter table public.businesses drop constraint businesses_quiet_hours;
update public.businesses set quiet_start = '00:00' where id = '00000000-0000-0000-0000-0000000000a1';
select is(private.quiet_now('00000000-0000-0000-0000-0000000000a1'), true, 'inside the hours it is quiet');
update public.businesses set quiet_start = '23:59', quiet_end = '00:00' where id = '00000000-0000-0000-0000-0000000000a1';
select is(private.quiet_now('00000000-0000-0000-0000-0000000000a1'), to_char(now() at time zone 'Asia/Kolkata', 'HH24:MI') = '23:59', 'outside them it is not');

select * from finish();
rollback;
