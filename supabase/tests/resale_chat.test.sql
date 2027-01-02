-- The WhatsApp chat and resale properties: never in the list of projects, offered to who asks about one, and gone when it is sold.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
create temp table hook (id uuid, secret text);
grant all on hook to anon, authenticated;
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
reset role;
insert into hook select * from public.connect_whatsapp('tok_0123456789', 'https://wa.invalid/v1', '123456');
set local role authenticated;
select public.set_sending_mode('test', array['+919830000001', '+919830000002', '+919830000003']);
reset role;
update public.messaging_connections set wa_chat = true;
insert into public.projects (id, business_id, kind, name) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a1', 'resale', '2 BHK resale, Sai Heights'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000a1', 'resale', 'Shop resale, Palm Arcade');
insert into public.projects (id, business_id, name) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', 'Zenith Heights');
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, owner_id) values
  ('00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000d1', 'Meera Joshi', '+919830000001', 'Walk-in', '00000000-0000-0000-0000-0000000000a5');
create sequence pg_temp.msg;
create function pg_temp.says(p_phone text, p_text text) returns text language plpgsql as $$
declare last bigint := coalesce((select max(id) from net.http_request_queue), 0);
begin
  perform public.receive_whatsapp_event((select id from hook), (select secret from hook), jsonb_build_object('entry', jsonb_build_array(jsonb_build_object('changes',
    jsonb_build_array(jsonb_build_object('value', jsonb_build_object('metadata', '{"display_phone_number": "919999999999"}'::jsonb, 'contacts', '[{"profile": {"name": "Ravi Kumar"}}]'::jsonb,
      'messages', jsonb_build_array(jsonb_build_object('from', ltrim(p_phone, '+'), 'id', 'm' || nextval('pg_temp.msg'), 'type', 'text', 'text', jsonb_build_object('body', p_text))))))))));
  return (select convert_from(q.body, 'utf8')::jsonb #>> '{text,body}' from net.http_request_queue q
    where q.id > last and convert_from(q.body, 'utf8')::jsonb ->> 'type' = 'text' and convert_from(q.body, 'utf8')::jsonb ->> 'to' = ltrim(p_phone, '+') order by q.id desc limit 1);
end $$;

select is(pg_temp.says('+919830000002', 'Book site visit'), E'Which project would you like to visit?\n1. Aaranya Residences\n2. Zenith Heights\nReply with a number.', 'the list holds builder projects only');
select ok(pg_temp.says('+919830000002', '2') like 'Free visit times at Zenith Heights:%', 'and "2" is the second one, not "2 BHK resale"');
select ok(pg_temp.says('+919830000003', 'Can I visit Shop resale, Palm Arcade?') like 'Free visit times at Shop resale, Palm Arcade:%', 'who names a resale property gets its times');
select ok(pg_temp.says('+919830000001', 'I want to visit') like 'Free visit times at 2 BHK resale, Sai Heights:%', 'and so does who asked about one before');
-- Their salesperson is taken at another project for the first offered time: it is offered no more.
insert into public.leads (id, business_id, project_id, customer_name, phone_e164, source, owner_id) values
  ('00000000-0000-0000-0000-00000000f002', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000f1', 'Other Buyer', '+919830000009', 'Walk-in', '00000000-0000-0000-0000-0000000000a5');
insert into public.site_visits (business_id, lead_id, project_id, at, owner_id, booked_via)
  select '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000f002', '00000000-0000-0000-0000-0000000000f1', (options -> 0 ->> 'id')::timestamptz, '00000000-0000-0000-0000-0000000000a5', 'Executive'
  from public.whatsapp_chats where phone_e164 = '+919830000001';
select ok(pg_temp.says('+919830000001', '1') like 'Sorry, % was just taken. Free times:%', 'a time their salesperson lost meanwhile is not booked');
select ok((select not exists (select 1 from jsonb_array_elements(c.options) o join public.site_visits v on v.at = (o ->> 'id')::timestamptz where v.lead_id = '00000000-0000-0000-0000-00000000f002')
  from public.whatsapp_chats c where c.phone_e164 = '+919830000001'), 'nor offered again');
update public.projects set status = 'sold_out' where id = '00000000-0000-0000-0000-0000000000d1';
select is(pg_temp.says('+919830000001', 'I want to visit'), '2 BHK resale, Sai Heights is no longer available. Our team will contact you about similar properties.', 'sold: the customer is told');
select ok(exists (select 1 from public.lead_tasks where lead_id = '00000000-0000-0000-0000-00000000f001' and title like 'Customer replied on WhatsApp%' and not done), 'and the salesperson has a task');

select * from finish();
rollback;
