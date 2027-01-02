-- The bell also tells about client requests and recharges, both ways: Amuwa hears that a client asked or answered a price, the client's admin hears
-- what Amuwa answered (owner's request, 2 Jan 2027). Nothing is sent by e-mail or phone.
-- Works before and after the app that uses it: without this file the bell shows leads only, as before. Safe to run twice.
-- Needs 20261231000600_control.sql.
-- Rollback: drop function public.my_alerts(), the two triggers, private.stamp_answer() and the two columns.

-- When Amuwa answered. (client_requests.answered_at is the client's yes or no to a price.)
alter table public.client_requests add column if not exists replied_at timestamptz;
alter table public.recharge_requests add column if not exists answered_at timestamptz;
create or replace function private.stamp_answer() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'client_requests' then new.replied_at := now(); else new.answered_at := now(); end if;
  return new;
end $$;
revoke execute on function private.stamp_answer() from public, anon, authenticated;
create or replace trigger client_requests_replied before update on public.client_requests for each row
  when (old.decided = 'new' and new.decided <> 'new') execute function private.stamp_answer();
create or replace trigger recharge_requests_answered before update on public.recharge_requests for each row
  when (old.status = 'waiting' and new.status <> 'waiting') execute function private.stamp_answer();

/* The ten newest facts for the caller; the app makes the sentences (packages/shared/src/alerts.ts). Nobody is refused: the bell asks on every page.
   amuwa: the caller is at Amuwa and not acting for a client, so leads are not their news.
   shortcut: reads all requests of all clients for Amuwa's people; add a date limit once there are many thousands. */
create or replace function public.my_alerts() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid(); lvl text; b uuid; v_alerts jsonb;
begin
  if (select private.is_active()) is not true or (select private.acting_business()) is not null then return jsonb_build_object('amuwa', false, 'alerts', '[]'::jsonb); end if;
  lvl := (select private.amuwa_level());
  if lvl is null and (select private.my_role()) = 'business_admin' then b := (select private.my_business_id()); end if;
  with facts (id, at, what, business_id, title, price, pot, quantity) as (
    -- For Amuwa
    select r.id || ':asked', r.created_at, 'asked', r.business_id, r.title, null::int, null::text, null::int from public.client_requests r where lvl = 'full'
    union all select r.id || ':decided', r.answered_at, case when r.decided = 'accepted' then 'yes' else 'no' end, r.business_id, r.title, r.price, null, null
      from public.client_requests r where lvl = 'full' and r.answered_at is not null
    union all select r.id || ':task', r.answered_at, 'task', r.business_id, r.title, r.price, null, null  -- to whoever does it: nobody else tells them
      from public.client_requests r join public.work_tasks t on t.request_id = r.id
      where lvl = 'projects' and r.answered_at is not null and t.assignee_id = me and private.oversees(r.business_id)
    union all select q.id || ':asked', q.created_at, 'recharge_asked', q.business_id, '', null, q.pot, q.quantity from public.recharge_requests q where lvl in ('full', 'billing')
    -- For the client's own admin
    union all select r.id || ':replied', r.replied_at, case when r.decided = 'price' then 'price_waiting' when r.price is not null then 'price' when r.decided = 'declined' then 'declined' else 'accepted' end,
      r.business_id, r.title, r.price, null, null from public.client_requests r where r.business_id = b and r.replied_at is not null
    union all select q.id || ':answered', q.answered_at, 'recharge_' || q.status, q.business_id, '', null, q.pot, q.quantity
      from public.recharge_requests q where q.business_id = b and q.answered_at is not null)
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'at', f.at, 'what', f.what, 'client', x.name, 'title', f.title, 'price', f.price, 'pot', f.pot, 'quantity', f.quantity) order by f.at desc), '[]')
    into v_alerts from (select * from facts order by at desc limit 10) f join public.businesses x on x.id = f.business_id;
  return jsonb_build_object('amuwa', lvl is not null, 'alerts', v_alerts);
end $$;
revoke execute on function public.my_alerts() from public, anon;
grant execute on function public.my_alerts() to authenticated;
