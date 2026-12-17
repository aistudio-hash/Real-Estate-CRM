-- Removing a lead (asked for the pitch demo, so salespeople can clear leads they added while pitching).
-- Allowed to whoever may edit the lead: its owner, a sales manager or the business admin. Its history, tasks, messages,
-- AI calls and site visits go with it (their foreign keys cascade); the removal is kept in the audit trail.
-- Rollback: drop function public.delete_lead(uuid).

create function public.delete_lead(p_lead uuid) returns void language plpgsql volatile security definer set search_path = '' as $$
declare l public.leads;
begin
  if (select private.real_role()) = 'super_admin' then raise exception 'Not allowed' using errcode = '42501'; end if;
  l := private.editable_lead(p_lead);
  delete from public.leads where id = l.id;
  insert into public.audit_events (business_id, actor_id, action, target) values (l.business_id, auth.uid(), 'Removed lead', l.customer_name);
end $$;

revoke execute on function public.delete_lead(uuid) from public, anon;
grant execute on function public.delete_lead(uuid) to authenticated;
