-- Declining a recharge needs a reason, and the client reads it next to the request (owner's request, 2 Jan 2027).
-- Needs 20261231000500_billing.sql. Run it before the app that uses it: without it that app cannot decline a recharge; everything else works.
-- Safe to run twice. Requests declined earlier simply show no reason.
-- Rollback: drop function public.decline_recharge(uuid, text), then decline_recharge(uuid) and private.requests_json() from 20261231000500 (with its
-- grants), and drop the column.

alter table public.recharge_requests add column if not exists reply text not null default '' check (length(reply) <= 200);

-- The one without a reason goes: a declined request always says why.
drop function if exists public.decline_recharge(uuid);
create or replace function public.decline_recharge(p_request uuid, p_reason text) returns void language plpgsql volatile security definer set search_path = '' as $$
declare client text; why text := btrim(coalesce(p_reason, ''));
begin
  perform private.require_amuwa(array['full', 'billing']);
  if length(why) not between 5 and 200 then raise exception 'Tell the client why, in 5 to 200 characters' using errcode = '22023', hint = 'FIELD:reason'; end if;
  client := private.billing_client((select r.business_id from public.recharge_requests r where r.id = p_request));
  update public.recharge_requests r set status = 'declined', reply = why where r.id = p_request and r.status = 'waiting';
  if not found then raise exception 'This request is already answered' using errcode = '22023'; end if;
  perform private.billing_log('Declined a recharge request: ' || why, client);
end $$;
revoke execute on function public.decline_recharge(uuid, text) from public, anon;
grant execute on function public.decline_recharge(uuid, text) to authenticated;

create or replace function private.requests_json(p_business uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.r order by x.at desc), '[]') from (
    select r.created_at as at, jsonb_build_object('id', r.id, 'businessId', r.business_id, 'pot', r.pot, 'quantity', r.quantity, 'note', r.note,
      'on', (r.created_at at time zone 'Asia/Kolkata')::date, 'status', r.status, 'reply', r.reply) as r
    from public.recharge_requests r where p_business is null or r.business_id = p_business order by r.created_at desc limit 200) x $$;
