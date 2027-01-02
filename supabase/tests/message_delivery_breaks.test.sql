-- What must hold when sending goes wrong: a lead is never lost because of a message, an error inside a 200 is an error, a busy
-- platform is asked again after 1, 5 and 30 minutes, a delivery report that comes early is not lost, and nobody is messaged who
-- must not be. Answers of the platform are written into net._http_response. Addresses are .invalid and everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(75);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
create temp table hook (id uuid, secret text);
grant all on hook to authenticated, anon;
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
reset role;
insert into hook select * from public.connect_whatsapp('tok_0123456789', 'https://wa.invalid/v1', '123456');
select public.connect_email('re_0123456789', 'Aaranya Homes <hello@example.com>', 'sales@example.com');
set local role authenticated;
reset role;
-- Leads added below count as typed in by hand, so each one really gets its messages.
update public.businesses set sending_mode = 'test', live_for_typed_leads = true where id = '00000000-0000-0000-0000-0000000000a1';

create function pg_temp.id(n int) returns uuid language sql as $$ select ('00000000-0000-0000-0000-0000000c' || lpad(n::text, 4, '0'))::uuid $$;
create function pg_temp.lead(n int, p_name text default 'Meera Joshi') returns void language sql as $$
  insert into public.leads (id, business_id, project_id, customer_name, phone_e164, email, source, owner_id) values (pg_temp.id(n), '00000000-0000-0000-0000-0000000000a1',
    '00000000-0000-0000-0000-0000000000a2', p_name, '+91983100' || lpad(n::text, 4, '0'), 'lead' || n || '@example.com', 'Walk-in', '00000000-0000-0000-0000-0000000000a5') $$;
create function pg_temp.visit(n int) returns uuid language sql as $$
  insert into public.site_visits (business_id, lead_id, project_id, at, owner_id) values ('00000000-0000-0000-0000-0000000000a1', pg_temp.id(n),
    '00000000-0000-0000-0000-0000000000a2', now() + interval '3 days', '00000000-0000-0000-0000-0000000000a5') returning id $$;
create function pg_temp.status(n int, ch text, t text default 'welcome') returns text language sql as $$
  select status from public.messages where lead_id = pg_temp.id(n) and channel = ch and template = t $$;
create function pg_temp.error(n int, ch text, t text default 'welcome') returns text language sql as $$
  select error from public.messages where lead_id = pg_temp.id(n) and channel = ch and template = t $$;
-- The lead's history lines that say something went wrong: "title | what the salesperson reads".
create function pg_temp.trouble(n int) returns text language sql as $$
  select string_agg(title || ' | ' || coalesce(body, ''), ' // ' order by title) from public.timeline_events where lead_id = pg_temp.id(n) and title ~ 'could not' $$;
-- The platform's answer to the last request for this message, then the minute's check. Returns the message's status.
create function pg_temp.answer(n int, ch text, code int, said text, t text default 'welcome') returns text language plpgsql as $$
begin
  insert into net._http_response (id, status_code, content, error_msg, timed_out)
  select request_id, code, case when code is not null then said end, case when code is null then said end, code is null from public.messages
  where lead_id = pg_temp.id(n) and channel = ch and template = t;
  perform private.messages_tick();
  return pg_temp.status(n, ch, t);
end $$;
create function pg_temp.requests(n int, ch text) returns int language sql as $$
  select count(*)::int from net.http_request_queue q, lateral (select convert_from(q.body, 'utf8')::jsonb b) x
  where case ch when 'email' then b #>> '{to,0}' = 'lead' || n || '@example.com' else b ->> 'to' = '91983100' || lpad(n::text, 4, '0') end $$;

-- ── A lead is never lost because of a message ──
update public.messaging_connections set wa_api_url = null where business_id = '00000000-0000-0000-0000-0000000000a1';
select lives_ok($$select pg_temp.lead(1)$$, 'without the WhatsApp address a lead can still be added');
select is(array[pg_temp.status(1, 'whatsapp'), pg_temp.status(1, 'email')], array['failed', 'sending'], 'its WhatsApp is marked failed, and the e-mail still goes');
select ok(pg_temp.error(1, 'whatsapp') is not null, 'with the reason kept on the message');
select is(pg_temp.trouble(1), 'WhatsApp could not be sent | Something went wrong on our side. Ask your admin to check the connection.', 'and one plain line on the lead''s history');
update public.messaging_connections set wa_api_url = 'https://wa.invalid/v1' where business_id = '00000000-0000-0000-0000-0000000000a1';
select lives_ok($$select private.send_message(pg_temp.id(1), 'whatsapp', 'site_visit', '{"visitId": "not a visit"}')$$, 'whatever goes wrong inside, sending raises nothing');
select lives_ok($$select private.send_message(pg_temp.id(99), 'whatsapp', 'details')$$, 'not even for a lead that is gone');

-- ── An error inside a 200 is an error (the WhatsApp platform and Resend) ──
select pg_temp.lead(n) from generate_series(11, 19) n;
select is(pg_temp.answer(11, 'whatsapp', 200, '{"error":{"message":"(#132001) Template name does not exist","code":132001}}'), 'failed', 'a 200 with an error inside is a failure');
select is(pg_temp.answer(12, 'whatsapp', 200, '{"success":false,"message":"Low balance"}'), 'failed', 'so is "success": false');
select is(pg_temp.answer(13, 'whatsapp', 200, '<html><body>Under maintenance</body></html>'), 'failed', 'and a maintenance page');
select is(pg_temp.answer(14, 'email', 200, '{"error":"Domain is not verified"}'), 'failed', 'the same for an e-mail');
select is(pg_temp.trouble(11), 'WhatsApp could not be sent | The WhatsApp platform did not accept it', 'the salesperson reads one plain sentence');
select is(pg_temp.trouble(14), 'E-mail could not be sent | The e-mail service did not accept it', 'for an e-mail too');
select ok(pg_temp.error(11, 'whatsapp') like '%132001%', 'the platform''s own words stay on the message');
select is(pg_temp.answer(15, 'whatsapp', 200, '{"messaging_product":"whatsapp","contacts":[{"wa_id":"1"}],"messages":[{"id":"wamid.OK15"}]}'), 'sent', 'a real answer is a sent message');
select is(pg_temp.answer(16, 'whatsapp', 200, '{"error":null,"success":true,"messages":[{"id":"wamid.OK16"}]}'), 'sent', 'an empty error field is no error');
select is(pg_temp.answer(15, 'email', 200, '{"id":"49a3999c-0ce1-4ea6-ab68-afcd6dc2e794"}'), 'sent', 'and so is Resend''s');

-- ── A short outage ──
-- Moves the clock to this message's next try, and returns the minutes it had to wait.
create function pg_temp.next_try(n int, ch text, t text default 'welcome') returns numeric language plpgsql as $$
declare w numeric; mid uuid := (select id from public.messages where lead_id = pg_temp.id(n) and channel = ch and template = t);
begin
  select extract(epoch from next_at - now()) / 60 into w from private.message_tries where message_id = mid;
  update private.message_tries set next_at = now() where message_id = mid;
  perform private.messages_tick();
  return round(w, 2);
end $$;
select is(pg_temp.answer(17, 'whatsapp', 503, 'Service Unavailable'), 'sending', 'a busy platform: the message waits');
select private.messages_tick();
select is(pg_temp.requests(17, 'whatsapp'), 1, 'and is not sent again before its time');
select is(pg_temp.trouble(17), null, 'nothing is reported while it waits');
select vault.update_secret((select wa_secret_id from public.messaging_connections where business_id = '00000000-0000-0000-0000-0000000000a1'), 'tok_new_9876543');
select is(pg_temp.next_try(17, 'whatsapp'), 1.00, 'the second try is a minute later');
select results_eq($$select headers ->> 'Authorization', url, count(*) over () from net.http_request_queue q
    where convert_from(q.body, 'utf8')::jsonb ->> 'to' = '919831000017' order by id desc limit 1$$,
  $$values ('Bearer tok_new_9876543', 'https://wa.invalid/v1/123456/messages', 2::bigint)$$, 'with the key of now, not of then');
select is((select count(distinct body)::int from net.http_request_queue where convert_from(body, 'utf8')::jsonb ->> 'to' = '919831000017'), 1, 'and the same message');
select is(pg_temp.answer(17, 'whatsapp', 429, '{"error":"Too many requests"}'), 'sending', '"too many requests" is an outage too');
select is(pg_temp.next_try(17, 'whatsapp'), 5.00, 'the third try is 5 minutes later');
select is(pg_temp.answer(17, 'whatsapp', 200, '{"messages":[{"id":"wamid.OK17"}]}'), 'sent', 'and once it is accepted, it is sent');
select is((select count(*)::int from private.message_tries t join public.messages m on m.id = t.message_id where m.lead_id = pg_temp.id(17) and m.channel = 'whatsapp'), 0,
  'the copy of the message is gone');

select is(array[pg_temp.answer(18, 'email', 500, 'oops'), pg_temp.next_try(18, 'email')::text, pg_temp.answer(18, 'email', 502, 'oops'), pg_temp.next_try(18, 'email')::text,
                pg_temp.answer(18, 'email', 503, 'oops'), pg_temp.next_try(18, 'email')::text, pg_temp.answer(18, 'email', 503, '{"message":"still down"}')],
  array['sending', '1.00', 'sending', '5.00', 'sending', '30.00', 'failed'], 'after 1, 5 and 30 minutes it gives up');
select is(pg_temp.trouble(18), 'E-mail could not be sent | The e-mail service was busy, tried 4 times', 'and says so once, in plain words');
select ok(pg_temp.error(18, 'email') like '%503%still down%', 'with the last answer on the message');
select is((select array[count(*), count(distinct headers ->> 'Idempotency-Key'), count(distinct body)] from net.http_request_queue
    where convert_from(body, 'utf8')::jsonb #>> '{to,0}' = 'lead18@example.com'), array[4, 1, 1]::bigint[], 'every try carries the same key against double sending, and the same words');
select private.messages_tick();
select is(pg_temp.requests(18, 'email'), 4, 'nothing is tried a fifth time');

-- Refusals are final.
select pg_temp.lead(n) from generate_series(21, 29) n;
select is((select array_agg(pg_temp.answer(n, 'whatsapp', code, '{"error":{"message":"no"}}') order by n) from (values (21, 400), (22, 401), (23, 403), (24, 404), (25, 422)) x(n, code)),
  array['failed', 'failed', 'failed', 'failed', 'failed'], 'a refusal is final');
select is(pg_temp.trouble(22), 'WhatsApp could not be sent | The WhatsApp platform did not accept it', 'with the same plain sentence for a refused key');

-- No answer at all: the e-mail service recognises a repeat, WhatsApp may have sent it.
select is(pg_temp.answer(26, 'whatsapp', null, 'Timeout of 15000 ms reached'), 'failed', 'a WhatsApp without an answer is not sent twice');
select is(pg_temp.trouble(26), 'WhatsApp could not be sent | The WhatsApp platform did not answer', 'and says so');
select is(array[pg_temp.answer(26, 'email', null, 'Timeout of 15000 ms reached'), pg_temp.next_try(26, 'email')::text, pg_temp.answer(26, 'email', 200, '{"id":"re-26"}')],
  array['sending', '1.00', 'sent'], 'an e-mail without an answer is tried again');

-- No answer row at all: 5 minutes, counted from the last try.
select private.messages_tick();
select is(array[pg_temp.status(27, 'whatsapp'), pg_temp.status(27, 'email')], array['sending', 'sending'], 'a message just sent waits for its answer');
update private.message_tries set tried_at = now() - interval '6 minutes' where message_id in (select id from public.messages where lead_id = pg_temp.id(27));
update public.messages set created_at = now() - interval '1 hour' where lead_id = pg_temp.id(28);
select private.messages_tick();
select is(array[pg_temp.status(27, 'whatsapp'), pg_temp.status(27, 'email'), pg_temp.status(28, 'whatsapp')], array['failed', 'sending', 'sending'],
  'after 5 minutes WhatsApp has failed, the e-mail waits for its next try, and an old message tried just now still has its 5 minutes');

-- Messages that were on their way when this was installed have no copy kept: they still finish.
delete from private.message_tries where message_id in (select id from public.messages where lead_id = pg_temp.id(29));
insert into public.messages (business_id, lead_id, channel, template, status, request_id, created_at)
select '00000000-0000-0000-0000-0000000000a1', pg_temp.id(29), c, 'details', 'sending', -1, now() - interval '6 minutes' from unnest(array['whatsapp', 'email']) c;
select is(array[pg_temp.answer(29, 'whatsapp', 200, '{"messages":[{"id":"wamid.OK29"}]}'), pg_temp.answer(29, 'email', 503, 'oops'), pg_temp.status(29, 'whatsapp', 'details'), pg_temp.status(29, 'email', 'details')],
  array['sent', 'failed', 'failed', 'failed'], 'an accepted one is sent, the others end');

-- The salesperson's calendar invite and the chat go the same way.
select pg_temp.lead(n) from generate_series(31, 39) n;
select pg_temp.visit(31);
create function pg_temp.host(n int) returns text language sql as $$ select template from public.messages where lead_id = pg_temp.id(n) and template like 'host\_visit:%' order by created_at desc limit 1 $$;
select is(array[pg_temp.answer(31, 'email', 503, 'oops', pg_temp.host(31)), pg_temp.next_try(31, 'email', pg_temp.host(31))::text, pg_temp.answer(31, 'email', 422, 'no', pg_temp.host(31))],
  array['sending', '1.00', 'failed'], 'the salesperson''s invite is tried again too');
select is(pg_temp.trouble(31), 'The salesperson''s calendar invite could not be sent | The e-mail service did not accept it', 'and the history says whose e-mail it was');
select private.whatsapp_text(k, '+919831000032', pg_temp.id(32), 'Free times: 1. Saturday') from public.messaging_connections k where business_id = '00000000-0000-0000-0000-0000000000a1';
select is(array[pg_temp.answer(32, 'whatsapp', 503, 'oops', 'chat'), pg_temp.next_try(32, 'whatsapp', 'chat')::text, pg_temp.answer(32, 'whatsapp', 200, '{"messages":[{"id":"wamid.C32"}]}', 'chat')],
  array['sending', '1.00', 'sent'], 'so is an answer of the chat');
select is((select count(*)::int from private.message_tries where body::text ~ 'tok_|re_0123|wa\.invalid|resend\.com'), 0, 'no copy holds a key or an address');

set local role authenticated;
select throws_ok('select count(*) from private.message_tries', '42501', null, 'and nobody in the app can read them');
reset role;

-- What was right then may be wrong now.
create function pg_temp.block(what text) returns text language plpgsql as $$
begin
  perform pg_temp.answer(n, 'whatsapp', 503, 'oops') from generate_series(33, 34) n;
  execute what;
  return pg_temp.next_try(33, 'whatsapp')::text;
end $$;
select pg_temp.block($$update public.leads set communication = 'opted_out' where id = pg_temp.id(33)$$);
select is(array[pg_temp.status(33, 'whatsapp'), pg_temp.error(33, 'whatsapp'), pg_temp.requests(33, 'whatsapp')::text], array['skipped', 'The customer asked us to stop messages', '1'],
  'a waiting message does not go to someone who wrote STOP in the meantime');
select pg_temp.visit(35);
select pg_temp.answer(35, 'whatsapp', 503, 'oops', 'site_visit');
update public.site_visits set status = 'cancelled' where lead_id = pg_temp.id(35);
select pg_temp.next_try(35, 'whatsapp', 'site_visit');
select is(array[pg_temp.status(35, 'whatsapp', 'site_visit'), pg_temp.status(35, 'whatsapp', 'visit_cancelled')], array['skipped', 'sending'],
  'nor does "your visit is booked" after "your visit is cancelled"');

select pg_temp.lead(n) from generate_series(71, 72) n;
select pg_temp.answer(71, 'whatsapp', 503, 'oops'), pg_temp.answer(71, 'email', 503, 'oops');
update public.leads set phone_e164 = '+919831009951', email = 'right@example.com' where id = pg_temp.id(71);
select pg_temp.next_try(71, 'whatsapp'), pg_temp.next_try(71, 'email');
select is(array[pg_temp.status(71, 'whatsapp'), pg_temp.status(71, 'email'), pg_temp.error(71, 'email')], array['skipped', 'skipped', 'The lead has another number or address now'],
  'a waiting message does not go to a number or address that was corrected in the meantime');
select pg_temp.visit(72);
select pg_temp.answer(72, 'whatsapp', 503, 'oops'), pg_temp.answer(72, 'email', 503, 'oops', pg_temp.host(72));
update public.businesses set live_for_typed_leads = false where id = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.next_try(72, 'whatsapp'), pg_temp.next_try(72, 'email', pg_temp.host(72));
select is(array[pg_temp.status(72, 'whatsapp'), pg_temp.error(72, 'whatsapp')], array['skipped', 'Test mode: not a test number'], 'nor to a customer after sending was limited to test numbers');
select is(pg_temp.status(72, 'email', pg_temp.host(72)), 'sending', 'the salesperson''s own invite still goes');
update public.businesses set live_for_typed_leads = true where id = '00000000-0000-0000-0000-0000000000a1';

-- One message that cannot be sent again does not stop the others.
select is(pg_temp.answer(36, 'whatsapp', 503, 'oops'), 'sending', 'two messages wait');
select is(pg_temp.answer(37, 'email', 503, 'oops'), 'sending', '(one on each channel)');
update public.messaging_connections set wa_api_url = null where business_id = '00000000-0000-0000-0000-0000000000a1';
update private.message_tries set next_at = now() where next_at is not null;
select lives_ok('select private.messages_tick()', 'a connection that is gone does not stop the job');
select is(array[pg_temp.status(36, 'whatsapp'), pg_temp.requests(37, 'email')::text], array['failed', '2'], 'its message has failed, the other is sent again');
update public.messaging_connections set wa_api_url = 'https://wa.invalid/v1' where business_id = '00000000-0000-0000-0000-0000000000a1';

-- ── Delivery reports ──
create function pg_temp.report(s jsonb) returns text language sql as $$
  select public.receive_whatsapp_event((select id from hook), (select secret from hook), jsonb_build_object('entry', jsonb_build_array(jsonb_build_object('changes',
    jsonb_build_array(jsonb_build_object('value', jsonb_build_object('statuses', jsonb_build_array(s)))))))) $$;
select pg_temp.lead(n) from generate_series(41, 46) n;
insert into net._http_response (id, status_code, content) select request_id, 200, '{"messages":[{"id":"wamid.EARLY"}]}' from public.messages where lead_id = pg_temp.id(41) and channel = 'whatsapp';
select is(pg_temp.report('{"id":"wamid.EARLY","status":"delivered"}'), 'applied', 'a delivery report in the first minute, before our record has the platform''s id');
select is(pg_temp.status(41, 'whatsapp'), 'delivered', 'is not lost');
select pg_temp.lead(47);
select pg_temp.report('{"id":"wamid.FIRST","status":"delivered"}');
select is(pg_temp.answer(47, 'whatsapp', 200, '{"messages":[{"id":"wamid.FIRST"}]}'), 'delivered', 'nor one that comes before the answer to our request');
select pg_temp.answer(42, 'whatsapp', 200, '{"messages":[{"id":"wamid.BAD"}]}');
select pg_temp.report('{"id":"wamid.BAD","status":"failed","errors":[{"code":131026,"title":"Message undeliverable","message":"Message undeliverable","error_data":{"details":"The number is not on WhatsApp"}}]}');
select is(array[pg_temp.status(42, 'whatsapp'), pg_temp.error(42, 'whatsapp')], array['failed', 'Message undeliverable: The number is not on WhatsApp (131026)'], 'a failed delivery keeps the platform''s reason');
select is(pg_temp.trouble(42), 'WhatsApp could not be delivered: Welcome | The customer did not get it. Call them instead.', 'and the history says so in plain words');
select pg_temp.report('{"id":"wamid.BAD","status":"failed","errors":[{"code":131026,"title":"Message undeliverable"}]}');
select is((select count(*)::int from public.timeline_events where lead_id = pg_temp.id(42) and title like '%could not be delivered%'), 1, 'once, however often it is reported');
select pg_temp.answer(43, 'whatsapp', 200, '{"messages":[{"id":"wamid.READ"}]}');
select pg_temp.report('{"id":"wamid.READ","status":"read"}');
select pg_temp.report('{"id":"wamid.READ","status":"failed"}');
select is(pg_temp.status(43, 'whatsapp'), 'read', 'a message that was read has not failed');

-- ── Who must not be messaged ──
create function pg_temp.sent(n int, t text) returns text[] language sql as $$
  select array_agg(channel || ':' || status || coalesce(':' || error, '') order by channel) from public.messages where lead_id = pg_temp.id(n) and template = t $$;
select pg_temp.visit(n) from generate_series(43, 46) n;
update public.leads set communication = 'opted_out' where id = pg_temp.id(43);
update public.leads set qualification = 'not_qualified' where id = pg_temp.id(44);
update public.leads set qualification = 'not_qualified', requirements = '{"closeReason": "Wrong number"}' where id = pg_temp.id(45);
select private.visit_message(v, c, 'visit_tomorrow') from public.site_visits v, unnest(array['whatsapp', 'email']) c where v.lead_id in (pg_temp.id(43), pg_temp.id(44), pg_temp.id(45));
select is(pg_temp.sent(43, 'visit_tomorrow'), array['email:sending', 'whatsapp:skipped:The customer asked us to stop messages'], 'after STOP a booked visit still gets its e-mails, not its WhatsApp messages');
select private.send_message(pg_temp.id(43), c, 'details') from unnest(array['whatsapp', 'email']) c;
select is(pg_temp.sent(43, 'details'), array['email:skipped:The customer asked us to stop messages', 'whatsapp:skipped:The customer asked us to stop messages'], 'and nothing else goes');
select is(pg_temp.sent(44, 'visit_tomorrow'), array['email:skipped:The lead is marked Not a fit', 'whatsapp:skipped:The lead is marked Not a fit'], 'a lead marked Not a fit gets no reminder');
update public.site_visits set status = 'cancelled' where lead_id in (pg_temp.id(43), pg_temp.id(44), pg_temp.id(45));
select is(pg_temp.sent(44, 'visit_cancelled'), array['email:sending', 'whatsapp:sending'], 'but is told that the visit is cancelled, or they travel for nothing');
select is(pg_temp.sent(45, 'visit_cancelled'), array['email:skipped:The lead is marked Not a fit', 'whatsapp:skipped:The lead is marked Not a fit'], 'a wrong number is not told');
select is(pg_temp.sent(43, 'visit_cancelled'), array['email:sending', 'whatsapp:skipped:The customer asked us to stop messages'], 'after STOP the cancellation goes by e-mail');
update public.businesses set status = 'suspended' where id = '00000000-0000-0000-0000-0000000000a1';
update public.site_visits set status = 'cancelled' where lead_id = pg_temp.id(46);
select is(pg_temp.sent(46, 'visit_cancelled'), array['email:skipped:The business is suspended', 'whatsapp:skipped:The business is suspended'], 'a suspended business sends nothing');
select is((select count(*)::int from public.messages where lead_id = pg_temp.id(46) and template like 'host\_cancelled%' and status = 'sending'), 0, 'not to its salespeople either');
update public.businesses set status = 'active' where id = '00000000-0000-0000-0000-0000000000a1';

-- ── Templates the platform does not have ──
update public.messaging_connections set wa_templates = '{"fms_enquiry_received": {"name": "adsfgh_4365", "language": "en"}}' where business_id = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.lead(51);
select is(pg_temp.status(51, 'whatsapp'), 'sending', 'a template that is set up goes out');
select private.send_message(pg_temp.id(51), 'whatsapp', 'details');
select is(pg_temp.sent(51, 'details'), array['whatsapp:skipped:This WhatsApp template is not set up yet'], 'one that is not is skipped, with the reason');
select is(array[pg_temp.requests(51, 'whatsapp')::text, pg_temp.trouble(51)], array['1', null], 'without asking the platform, and without a line on the lead');
update public.messaging_connections set wa_templates = '{}' where business_id = '00000000-0000-0000-0000-0000000000a1';
select private.send_message(pg_temp.id(51), 'whatsapp', 'details');
select is((select status from public.messages where lead_id = pg_temp.id(51) and template = 'details' and status <> 'skipped'), 'sending', 'with no list of templates, our own names are used as before');

-- ── Names ──
select pg_temp.lead(52, 'WhatsApp customer'), pg_temp.lead(53, 'Name not given');
select is((select array_agg(distinct split_part(body, ',', 1)) from public.timeline_events where lead_id in (pg_temp.id(52), pg_temp.id(53)) and title like '%sent: Welcome'), array['Hi there'],
  'a lead without a name is greeted as "there"');

-- ── The company's own automation (webhook mode): any 2xx is accepted, and its address is a secret ──
set local role authenticated;
reset role;
do $$ begin perform public.connect_whatsapp_webhook('https://hooks.invalid/webhook/SECRETPATH'); end $$;
set local role authenticated;
reset role;
select pg_temp.lead(61); select pg_temp.lead(62);
select is(array[pg_temp.answer(61, 'whatsapp', 200, 'Workflow started'), pg_temp.answer(62, 'whatsapp', 200, '{"error":"x"}')], array['sent', 'sent'], 'the automation''s 2xx is accepted as before');
select vault.update_secret((select wa_secret_id from public.messaging_connections where business_id = '00000000-0000-0000-0000-0000000000a1'), 'https://hooks.invalid/SECRETPATH with a space');
select pg_temp.lead(63);
select ok(pg_temp.status(63, 'whatsapp') = 'failed' and pg_temp.error(63, 'whatsapp') !~ 'SECRET', 'an address that cannot be used fails without being written down');

select * from finish();
rollback;
