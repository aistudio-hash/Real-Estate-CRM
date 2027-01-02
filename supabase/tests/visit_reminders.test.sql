-- Visit reminders, the calendar invites and the cancellation message. Addresses point at .invalid and the transaction is
-- rolled back, so nothing is sent.
begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
create function pg_temp.sent(n int, t text) returns text[] language sql as $$
  select coalesce(array_agg(channel || ':' || status order by channel), '{}') from public.messages
  where lead_id = ('00000000-0000-0000-0000-00000000e00' || n)::uuid and template = t $$;

create function pg_temp.ics(cancel boolean) returns text language sql as $$
  select private.visit_ics(v, false, cancel, 'visit2@example.com') from public.site_visits v where id = '00000000-0000-0000-0000-00000000d002' $$;
create function pg_temp.mails(who text, m text) returns int language sql as $$
  select count(*)::int from net.http_request_queue q, lateral (select convert_from(q.body, 'UTF8')::jsonb b) x
  where q.url = 'https://api.resend.com/emails' and b #>> '{to,0}' = who and b #>> '{attachments,0,content_type}' = 'text/calendar; charset=utf-8; method=' || m
    and replace(convert_from(decode(b #>> '{attachments,0,content}', 'base64'), 'UTF8'), E'\r\n ', '') like '%METHOD:' || m || '%ATTENDEE%mailto:' || who || '%END:VCALENDAR%' $$;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
reset role;
select public.connect_whatsapp('tok_0123456789', 'https://wa.invalid/v1/', '123456');
select public.connect_email('re_0123456789', 'Aaranya Homes <hello@example.com>', 'sales@example.com');
set local role authenticated;
reset role;

insert into public.leads (id, business_id, project_id, customer_name, phone_e164, email, source, owner_id)
select ('00000000-0000-0000-0000-00000000e00' || n)::uuid, '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2',
  'Visit Lead ' || n, '+91984100000' || n, case when n <> 5 then 'visit' || n || '@example.com' end, 'Walk-in', '00000000-0000-0000-0000-0000000000a5'
from generate_series(1, 6) n;
insert into public.site_visits (id, business_id, lead_id, project_id, at, owner_id, created_at)
select ('00000000-0000-0000-0000-00000000d00' || n)::uuid, '00000000-0000-0000-0000-0000000000a1', ('00000000-0000-0000-0000-00000000e00' || n)::uuid,
  '00000000-0000-0000-0000-0000000000a2', now() + due, '00000000-0000-0000-0000-0000000000a5', now() - ago
from (values (1, interval '23 hours 59 minutes', interval '3 days'),   -- the day before
             (2, interval '1 hour 59 minutes', interval '3 days'),     -- 2 hours before
             (3, interval '1 hour 30 minutes', interval '10 minutes'), -- just booked
             (4, interval '3 days', interval '1 day'),                 -- not yet due
             (5, interval '23 hours', interval '3 days'),              -- no e-mail address
             (6, interval '12 hours', interval '3 days')) x(n, due, ago);  -- the job was down when the day-before one was due

select private.visit_reminders_tick();
select private.visit_reminders_tick();
select is(pg_temp.sent(1, 'visit_tomorrow'), array['email:simulated', 'whatsapp:simulated'], 'the day before: once on each channel');
select is(pg_temp.sent(1, 'visit_soon'), '{}', 'and not the 2-hour one yet');
select is(pg_temp.sent(2, 'visit_soon'), array['email:simulated', 'whatsapp:simulated'], '2 hours before: once on each channel');
select is(pg_temp.sent(3, 'visit_soon'), '{}', 'a visit booked just now gets only its confirmation');
select is((select count(*)::int from public.messages where template like 'visit\_%' and lead_id = '00000000-0000-0000-0000-00000000e004'), 0, 'nothing goes before it is due');
select is(pg_temp.sent(5, 'visit_tomorrow'), array['email:skipped', 'whatsapp:simulated'], 'without an e-mail address, WhatsApp still goes, and the e-mail is skipped once');
select is(pg_temp.sent(6, 'visit_tomorrow'), '{}', 'a reminder missed by hours is not sent late');
select ok((select body like 'Hi Visit, we look forward to seeing you at Aaranya Residences today at%' from public.timeline_events
  where lead_id = '00000000-0000-0000-0000-00000000e002' and title like 'WhatsApp%2 hours before'), 'the lead''s history shows what was sent');

-- Cancelling.
update public.site_visits set status = 'cancelled', at = now() + interval '1 hour 59 minutes' where id = '00000000-0000-0000-0000-00000000d004';
select private.visit_reminders_tick();
select is(pg_temp.sent(4, 'visit_cancelled'), array['email:simulated', 'whatsapp:simulated'], 'the customer is told their visit is cancelled');
select is(pg_temp.sent(4, 'visit_soon'), '{}', 'a cancelled visit is not reminded');
update public.site_visits set status = 'no_show' where id = '00000000-0000-0000-0000-00000000d001';
select is(pg_temp.sent(1, 'visit_cancelled'), '{}', 'a no-show is not a cancellation');

-- The calendar entry.
update public.projects set name = E'Aaranya, Phase; 2\\B' where id = '00000000-0000-0000-0000-0000000000a2';
select ok(pg_temp.ics(false) like E'BEGIN:VCALENDAR\r\n%METHOD:REQUEST\r\n%UID:00000000-0000-0000-0000-00000000d002@site-visits.fms\r\nSEQUENCE:0\r\n%', 'the invite asks for the entry');
select ok(position(E'SUMMARY:Site visit: Aaranya\\, Phase\\; 2\\\\B\r\n' in pg_temp.ics(false)) > 0, 'with special characters escaped');
select ok(position(E'ORGANIZER:mailto:hello@example.com\r\n' in pg_temp.ics(false)) > 0, 'from the business''s sending address');
select ok(position('METHOD:CANCEL' in pg_temp.ics(true)) > 0
  and position(E'UID:00000000-0000-0000-0000-00000000d002@site-visits.fms\r\nSEQUENCE:1' in pg_temp.ics(true)) > 0, 'a cancel names the same entry');

-- One visit that breaks does not stop the others, and says so on the lead.
create function pg_temp.break() returns trigger language plpgsql as $$ begin
  if new.lead_id = '00000000-0000-0000-0000-00000000e001' and new.status = 'simulated' then raise exception 'boom'; end if; return new; end $$;
create trigger break before insert on public.messages for each row execute function pg_temp.break();
update public.site_visits set status = 'scheduled' where id = '00000000-0000-0000-0000-00000000d001';
delete from public.messages where template like 'visit\_%';
select lives_ok('select private.visit_reminders_tick()', 'a visit that fails does not stop the job');
select is(pg_temp.sent(1, 'visit_tomorrow'), array['email:failed', 'whatsapp:failed'], 'it is recorded as failed');
select is(pg_temp.sent(2, 'visit_soon'), array['email:simulated', 'whatsapp:simulated'], 'and the others still go');
drop trigger break on public.messages;

-- Real sends: the customer and the salesperson each get the entry, and get it taken back.
update public.businesses set sending_mode = 'test', test_emails = array['visit4@example.com'], test_numbers = '{}' where id = '00000000-0000-0000-0000-0000000000a1';
insert into public.site_visits (id, business_id, lead_id, project_id, at, owner_id) values
  ('00000000-0000-0000-0000-00000000d007', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000e004', '00000000-0000-0000-0000-0000000000a2',
   now() + interval '2 days', '00000000-0000-0000-0000-0000000000a5');
select is(array[pg_temp.mails('visit4@example.com', 'REQUEST'), pg_temp.mails('exec1.a@demo.local', 'REQUEST')], array[1, 1], 'booking e-mails the entry to the customer and the salesperson');
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a5');
select public.delete_lead('00000000-0000-0000-0000-00000000e004');
reset role;
select is(array[pg_temp.mails('visit4@example.com', 'CANCEL'), pg_temp.mails('exec1.a@demo.local', 'CANCEL')], array[1, 1], 'removing the lead takes both entries back');

-- Nobody to send it to.
insert into public.site_visits (business_id, lead_id, project_id, at) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000e003', '00000000-0000-0000-0000-0000000000a2', now() + interval '2 days');
select is((select count(*)::int from public.lead_tasks where lead_id = '00000000-0000-0000-0000-00000000e003' and title like 'Site visit booked with no salesperson%'), 1,
  'a visit with no salesperson leaves a task');
update public.leads set owner_id = '00000000-0000-0000-0000-0000000000a6' where id = '00000000-0000-0000-0000-00000000e003';
select is((select array_agg(owner_id::text order by at) from public.site_visits where lead_id = '00000000-0000-0000-0000-00000000e003'),
  array['00000000-0000-0000-0000-0000000000a6', null], 'giving the lead to someone moves the visit its old owner hosted, not the other');
select is(array[pg_temp.mails('exec1.a@demo.local', 'CANCEL'), pg_temp.mails('exec2.a@demo.local', 'REQUEST')], array[2, 1], 'and the calendar entry with it');
update public.leads set owner_id = '00000000-0000-0000-0000-0000000000a5' where id = '00000000-0000-0000-0000-00000000e003';
select is(array[pg_temp.mails('exec2.a@demo.local', 'CANCEL'), pg_temp.mails('exec1.a@demo.local', 'REQUEST')], array[1, 2], 'and back again');
select is((select count(*)::int from net.http_request_queue where convert_from(body, 'UTF8')::jsonb #>> '{to,0}' = 'visit3@example.com'), 0,
  'Test mode still keeps real customers out');

-- Booked in the WhatsApp chat (not typed in, not a test number): the visit's messages are real once real contacts are on.
create function pg_temp.chat_visit(n int) returns void language sql as $$
  insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, owner_id) values (('00000000-0000-0000-0000-00000000e01' || n)::uuid,
    '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'Chat Lead', '+91984100001' || n, 'WhatsApp', '00000000-0000-0000-0000-0000000000a5');
  update public.leads set entered_by_hand = false where id = ('00000000-0000-0000-0000-00000000e01' || n)::uuid;
  insert into public.site_visits (business_id, lead_id, project_id, at, owner_id, booked_via) values ('00000000-0000-0000-0000-0000000000a1',
    ('00000000-0000-0000-0000-00000000e01' || n)::uuid, '00000000-0000-0000-0000-0000000000a2', now() + interval '2 days', '00000000-0000-0000-0000-0000000000a5', 'WhatsApp') $$;
create function pg_temp.chat_sent(n int, t text) returns text language sql as $$
  select status from public.messages where channel = 'whatsapp' and template = t and lead_id = ('00000000-0000-0000-0000-00000000e01' || n)::uuid $$;
update public.businesses set live_for_typed_leads = false where id = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.chat_visit(1);
select is(pg_temp.chat_sent(1, 'site_visit'), 'skipped', 'with real contacts off, a WhatsApp booking messages test numbers only');
update public.businesses set live_for_typed_leads = true where id = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.chat_visit(2);
select is(pg_temp.chat_sent(2, 'site_visit'), 'sending', 'with it on, the customer gets the confirmation');
select private.send_message('00000000-0000-0000-0000-00000000e012', 'whatsapp', 'details');
select is(pg_temp.chat_sent(2, 'details'), 'skipped', 'but no other message');
select is((select count(*)::int from public.messages where lead_id = '00000000-0000-0000-0000-00000000e012' and template like 'host\_visit:%' and status = 'sending'), 1,
  'and the salesperson gets the calendar invite');

select * from finish();
rollback;
