-- The follow-up cycle goes live: every minute the database moves and closes leads (the same rules as the manual check)
-- and sends each lead's Day 1/3/7/15/21 message on WhatsApp and e-mail through private.send_message, so the sending
-- mode (simulated, test numbers, real contacts for typed-in leads) still decides who really gets a message.
-- Demo speed (per business, off by default): one cycle day is one minute and Day 1 starts a minute after the lead is
-- added, so a pitch can show the whole cycle in about 20 minutes. It applies to cycles that start after it is turned on.
-- Rollback: select cron.unschedule('flow-cycle'); drop functions private.flow_tick(), private.flow_check(uuid, uuid),
-- private.flow_day(uuid), private.flow_start(uuid), public.flow_settings(), public.set_flow_demo_speed(boolean);
-- recreate private.lead_flow_start, public.run_follow_up_cycle and public.reopen_follow_ups from 20261212000900_followups.sql
-- and private.message_content from 20261216000100_messaging.sql; alter table public.businesses drop column flow_demo_speed.

alter table public.businesses add column flow_demo_speed boolean not null default false;

-- One cycle day: a real day, or a minute at demo speed.
create function private.flow_day(b uuid) returns interval language sql stable security definer set search_path = '' as $$
  select case when coalesce((select s.flow_demo_speed from public.businesses s where s.id = b), false)
    then interval '1 minute' else interval '1 day' end $$;
-- When a fresh stage's Day 1 is due: the next 09:00 India time, or a minute from now at demo speed.
create function private.flow_start(b uuid) returns timestamptz language sql stable security definer set search_path = '' as $$
  select case when coalesce((select s.flow_demo_speed from public.businesses s where s.id = b), false)
    then now() + interval '1 minute' else private.next_nine_ist(now()) end $$;

create or replace function private.lead_flow_start() returns trigger language plpgsql set search_path = '' as $$
begin
  new.flow_stage := private.flow_stage_of(new.stage);
  new.flow_started_at := private.flow_start(new.business_id);
  new.flow_last_reply_at := null; new.flow_closed_at := null; new.flow_closed_reason := null;
  return new;
end $$;

-- The move and close rules for one business (run by the manual check and by the minute tick). p_actor is null for the tick.
create function private.flow_check(b uuid, p_actor uuid)
returns table (lead_id uuid, customer_name text, kind text, to_stage text, reason text)
language plpgsql volatile security definer set search_path = '' as $$
declare
  rank jsonb := '{"awareness":0,"conversation":1,"conversion":2}';
  label jsonb := '{"awareness":"Awareness","conversation":"Conversation","conversion":"Conversion"}';
  dlen interval := private.flow_day(b);
  r record; target text;
begin
  perform set_config('fms.flow', '1', true);
  for r in select l.* from public.leads l where l.business_id = b and l.flow_closed_at is null order by l.created_at for update skip locked loop
    target := private.flow_stage_of(r.stage);
    lead_id := r.id; customer_name := r.customer_name; to_stage := null;
    if r.qualification = 'not_qualified' then
      kind := 'close'; reason := 'Marked “Not a fit”';
    elsif (rank ->> target)::int > (rank ->> r.flow_stage)::int then
      kind := 'move'; to_stage := target; reason := case when target = 'conversion' then 'Booking made' else 'Now in conversation' end;
    -- Silent = no reply and no work by the team since the stage started.
    elsif r.flow_stage <> 'conversion' and (r.flow_last_reply_at is null or r.flow_last_reply_at < r.flow_started_at)
          and r.last_activity_at < r.flow_started_at
          and now() >= r.flow_started_at + 23 * dlen then  -- Day 21 plus CLOSE_AFTER_DAYS (3)
      kind := 'close'; reason := 'No reply or activity after ' || (label ->> r.flow_stage) || ' Day 21';
    else
      continue;
    end if;
    if kind = 'move' then
      update public.leads set flow_stage = target, flow_started_at = private.flow_start(b), flow_last_reply_at = null where id = r.id;
    else
      update public.leads set flow_closed_at = now(), flow_closed_reason = reason where id = r.id;
    end if;
    insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title)
    values (b, r.id, 'edit', p_actor, 'Follow-up cycle',
            case when kind = 'move' then 'Follow-ups: moved to ' || (label ->> target) || ' · ' || reason else 'Follow-ups: closed · ' || reason end);
    return next;
  end loop;
  perform set_config('fms.flow', '0', true);
end $$;

-- "Check bookings and stages now": the same rules, on demand. Admins and managers only.
create or replace function public.run_follow_up_cycle()
returns table (lead_id uuid, customer_name text, kind text, to_stage text, reason text)
language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := (select private.my_business_id()); n int;
begin
  if not (select private.is_active()) or (select private.my_role()) not in ('business_admin', 'sales_manager') or b is null then
    raise exception 'Only an admin or a sales manager can run the follow-up check' using errcode = '42501';
  end if;
  return query select * from private.flow_check(b, auth.uid());
  get diagnostics n = row_count;
  insert into public.audit_events (business_id, actor_id, action, target) values (b, auth.uid(), 'Ran follow-up check', n || ' changed');
end $$;

create or replace function public.reopen_follow_ups(p_lead uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  r public.leads;
  label jsonb := '{"awareness":"Awareness","conversation":"Conversation","conversion":"Conversion"}';
  who text := (select full_name from public.profiles where id = auth.uid());
begin
  select * into r from public.leads l where l.id = p_lead for update;
  if r.id is null or not (select private.is_active()) or r.business_id is distinct from (select private.my_business_id())
     or not ((select private.my_role()) in ('business_admin', 'sales_manager') or r.owner_id = auth.uid()) then
    raise exception 'Lead not found' using hint = 'NOT_FOUND';
  end if;
  if r.qualification = 'not_qualified' then
    raise exception '% is marked “Not a fit”. Requalify first.', r.customer_name using hint = 'NOT_A_FIT';
  end if;
  if r.flow_closed_at is null then raise exception 'This lead’s follow-ups are still running.' using hint = 'FLOW_RUNNING'; end if;
  perform set_config('fms.flow', '1', true);
  update public.leads set flow_stage = private.flow_stage_of(r.stage), flow_started_at = private.flow_start(r.business_id),
    flow_last_reply_at = null, flow_closed_at = null, flow_closed_reason = null where id = p_lead;
  perform set_config('fms.flow', '0', true);
  insert into public.timeline_events (business_id, lead_id, kind, actor_id, actor_name, title)
  values (r.business_id, p_lead, 'edit', auth.uid(), coalesce(who, 'System'),
          'Follow-ups reopened · ' || (label ->> private.flow_stage_of(r.stage)) || ' Day 1 next');
  insert into public.audit_events (business_id, actor_id, action, target) values (r.business_id, auth.uid(), 'Reopened follow-ups', r.customer_name);
end $$;

-- The 15 cycle messages. Key: 'flow:<stage>:<day>:<cycle start, epoch seconds>' (the start keeps a reopened or moved
-- cycle's messages apart from the last one's). WhatsApp template fms_flow_<stage>_d<day>, variables {{1}} name, {{2}} project.
create or replace function private.message_content(p_template text, l public.leads, p_extra jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  name text := split_part(l.customer_name, ' ', 1);
  project text := coalesce((select p.name from public.projects p where p.id = l.project_id), 'our project');
  company text := coalesce((select b.name from public.businesses b where b.id = l.business_id), 'our team');
  vdate text := coalesce(p_extra ->> 'date', ''); vtime text := coalesce(p_extra ->> 'time', '');
  fs text := split_part(p_template, ':', 2); fd text := split_part(p_template, ':', 3); t text;
begin
  if p_template like 'flow:%' then
    t := case fs || ':' || fd
      when 'awareness:1' then 'Hi {1}, thank you for your interest in {2}. Reply YES and we will send you the brochure and prices.'
      when 'awareness:3' then 'Hi {1}, {2} is close to schools, hospitals and the main road. Reply MAP and we will send you the location.'
      when 'awareness:7' then 'Hi {1}, take a 3D walk through the homes at {2} from your phone. Reply WALK and we will send you the link.'
      when 'awareness:15' then 'Hi {1}, prices and easy payment plans for {2} are ready. Reply PRICE and we will send them to you.'
      when 'awareness:21' then 'Hi {1}, are you still looking for a home? Reply YES if {2} is still of interest and we will call you.'
      when 'conversation:1' then 'Hi {1}, thank you for talking to us about {2}. Tell us what matters most: size, budget, floor or view.'
      when 'conversation:3' then 'Hi {1}, we have picked homes at {2} that match what you told us. Reply PLAN for the floor plans.'
      when 'conversation:7' then 'Hi {1}, come and see {2} in person. Reply with a day that suits you and we will book your site visit.'
      when 'conversation:15' then 'Hi {1}, we can help you with a home loan for {2}. Reply LOAN and our team will call you.'
      when 'conversation:21' then 'Hi {1}, is anything holding you back on {2}? Your relationship manager will call you soon.'
      when 'conversion:1' then 'Hi {1}, welcome to the {2} family. Please keep your ID, address proof, PAN and two photos ready.'
      when 'conversion:3' then 'Hi {1}, it is time to sign your agreement for {2}. Reply with a day that suits you.'
      when 'conversion:7' then 'Hi {1}, your payment schedule for {2} is ready. Reply PAY and we will send it to you.'
      when 'conversion:15' then 'Hi {1}, here is the latest construction update for {2}. Reply PHOTO for new site photos.'
      when 'conversion:21' then 'Hi {1}, we hope you love your new home at {2}. Know someone looking for a home? Reply with their name.'
    end;
    if t is null then return null; end if;
    return jsonb_build_object('label', 'Follow-up · ' || initcap(fs) || ' Day ' || fd, 'wa', 'fms_flow_' || fs || '_d' || fd,
      'params', jsonb_build_array(name, project), 'subject', project || ': a note from ' || company,
      'text', replace(replace(t, '{1}', name), '{2}', project));
  end if;
  return case p_template
    when 'welcome' then jsonb_build_object('label', 'Welcome', 'wa', 'fms_enquiry_received', 'params', jsonb_build_array(name, project, company),
      'subject', 'Thank you for your interest in ' || project,
      'text', 'Hi ' || name || ', thank you for your enquiry about ' || project || '. Our team at ' || company
        || ' will call you shortly to understand what you are looking for.')
    when 'details' then jsonb_build_object('label', 'Project details', 'wa', 'fms_project_details', 'params', jsonb_build_array(name, project),
      'subject', project || ': the details you asked for',
      'text', 'Hi ' || name || ', as discussed on the call, here are the details of ' || project
        || '. Reply to this message with a day that suits you and we will book your site visit.')
    when 'missed_call' then jsonb_build_object('label', 'Missed call', 'wa', 'fms_missed_call', 'params', jsonb_build_array(name, project),
      'subject', null,
      'text', 'Hi ' || name || ', we tried to call you about your enquiry for ' || project || '. Reply with a good time to call back.')
    when 'site_visit' then jsonb_build_object('label', 'Site visit confirmed', 'wa', 'fms_site_visit_confirmed', 'params', jsonb_build_array(name, project, vdate, vtime),
      'subject', 'Your site visit to ' || project || ' on ' || vdate,
      'text', 'Hi ' || name || ', your site visit to ' || project || ' is booked for ' || vdate || ' at ' || vtime || '. Reply if you need to change it.')
    when 'booking' then jsonb_build_object('label', 'Booking confirmed', 'wa', 'fms_booking_confirmed', 'params', jsonb_build_array(name, project),
      'subject', 'Your booking at ' || project,
      'text', 'Hi ' || name || ', thank you for booking your home at ' || project || '. Your relationship manager will share the next steps.')
  end;
end $$;

-- Every minute: move and close, then send each open lead's latest due day once. Only a day that fell due recently is sent
-- (2 hours, or 2 minutes at demo speed): a lead never gets a backlog of old days at once.
create function private.flow_tick() returns void language plpgsql volatile security definer set search_path = '' as $$
declare b record; r record; d int; key text; ch text;
begin
  for b in select s.id, private.flow_day(s.id) as day, case when s.flow_demo_speed then interval '2 minutes' else interval '2 hours' end as fresh
           from public.businesses s where exists (select 1 from public.leads l where l.business_id = s.id and l.flow_closed_at is null) loop
    perform private.flow_check(b.id, null);
    for r in select l.id, l.flow_stage, l.flow_started_at from public.leads l
             where l.business_id = b.id and l.flow_closed_at is null and l.flow_started_at <= now() loop
      select max(x) into d from unnest(array[1, 3, 7, 15, 21]) x where r.flow_started_at + (x - 1) * b.day <= now();
      if d is null or now() >= r.flow_started_at + (d - 1) * b.day + b.fresh then continue; end if;
      key := 'flow:' || r.flow_stage || ':' || d || ':' || extract(epoch from r.flow_started_at)::bigint;
      foreach ch in array array['whatsapp', 'email'] loop
        -- Once per channel, skipped included (send_message's own check lets a skipped one try again).
        if not exists (select 1 from public.messages m where m.lead_id = r.id and m.channel = ch and m.template = key) then
          perform private.send_message(r.id, ch, key);
        end if;
      end loop;
    end loop;
  end loop;
end $$;

-- Demo speed: read by admins and managers, changed by the business admin.
create function public.flow_settings() returns table (demo_speed boolean)
language plpgsql stable security definer set search_path = '' as $$
declare b uuid := (select private.my_business_id());
begin
  if not (select private.is_active()) or (select private.my_role()) not in ('business_admin', 'sales_manager') or b is null then
    raise exception 'Only an admin or a sales manager can see the follow-up settings' using errcode = '42501';
  end if;
  return query select s.flow_demo_speed from public.businesses s where s.id = b;
end $$;

create function public.set_flow_demo_speed(p_on boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare b uuid := (select private.my_business_id());
begin
  if not (select private.is_active()) or (select private.my_role()) is distinct from 'business_admin' or b is null then
    raise exception 'Only a business admin can change the follow-up speed' using errcode = '42501';
  end if;
  update public.businesses set flow_demo_speed = coalesce(p_on, false) where id = b;
  insert into public.audit_events (business_id, actor_id, action, target, severity)
  values (b, auth.uid(), 'Follow-up demo speed', case when coalesce(p_on, false) then 'on' else 'off' end, 'warning');
end $$;

-- flow_day and flow_start keep their default grant: the lead insert trigger runs as the person adding the lead.
revoke all on function private.flow_check(uuid, uuid), private.flow_tick() from public, anon, authenticated;
revoke all on function public.flow_settings(), public.set_flow_demo_speed(boolean) from public, anon;
grant execute on function public.flow_settings(), public.set_flow_demo_speed(boolean) to authenticated;

select cron.schedule('flow-cycle', '* * * * *', 'select private.flow_tick()');
