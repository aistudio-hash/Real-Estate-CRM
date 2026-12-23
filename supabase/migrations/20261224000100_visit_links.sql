-- A personal "Book a visit" link for one lead and one project (docs/designs/first_contact.md): the page at /visit/<code> knows who opens it,
-- shows the free times of the next 7 days and books through private.book_visit. Also a photo per project, and the site's address.
-- Rollback: drop function public.open_visit_link(text), public.book_visit_link(text, timestamptz), private.visit_link(uuid, uuid),
-- private.coming_visit(uuid, text); drop table private.visit_links; alter table public.projects drop column photo_url, drop column photo_note;
-- alter table public.messaging_connections drop column site_url. (Roll back 20261224000200_email_design.sql first.)

alter table public.projects
  add column photo_url text constraint projects_photo_url_check check (photo_url ~ '^https://[^\s<>"]+$' and length(photo_url) <= 500),
  add column photo_note text constraint projects_photo_note_check check (length(photo_note) <= 200);  -- the small line under the photo
alter table public.messaging_connections add column site_url text  -- where customers open our pages: https://homes.example.com
  constraint messaging_connections_site_url_check check (site_url ~ '^https://[^\s<>"/]+$' and length(site_url) <= 200);

-- The code is kept as it is, not hashed: the same link goes into several messages. Only the functions below can read this table.
create table private.visit_links (
  code text primary key default encode(extensions.gen_random_bytes(16), 'hex'),
  lead_id uuid not null references public.leads on delete cascade,
  project_id uuid not null references public.projects on delete cascade,
  expires_at timestamptz not null default now() + interval '30 days',
  opened_at timestamptz,
  unique (lead_id, project_id)
);
create index visit_links_project_id_idx on private.visit_links (project_id);
alter table private.visit_links enable row level security;

-- The code for a message to this lead. It stays the same, and works for another 30 days each time a message carries it.
create function private.visit_link(p_lead uuid, p_project uuid) returns text language sql volatile security definer set search_path = '' as $$
  insert into private.visit_links as v (lead_id, project_id) values (p_lead, p_project)
  on conflict (lead_id, project_id) do update set expires_at = excluded.expires_at returning v.code $$;

-- The visit this customer has coming, on any of their leads: they come once at a time.
create function private.coming_visit(p_business uuid, p_phone text) returns public.site_visits
language sql stable security definer set search_path = '' as $$
  select s.* from public.site_visits s join public.leads l on l.id = s.lead_id
  where l.business_id = p_business and l.phone_e164 = p_phone and s.status in ('scheduled', 'confirmed') and s.at >= now() order by s.at limit 1 $$;

-- What the page shows. Never the full name or number: a forwarded link must not tell a stranger whose it is.
create function public.open_visit_link(p_code text) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare k private.visit_links; l public.leads; p public.projects; v public.site_visits; free jsonb; facts jsonb;
begin
  select * into k from private.visit_links where code = p_code;
  select * into l from public.leads where id = k.lead_id;
  select * into p from public.projects where id = k.project_id;
  if l.id is null or not exists (select 1 from public.businesses b where b.id = l.business_id and b.status = 'active') then
    return jsonb_build_object('result', 'unknown');
  end if;
  facts := jsonb_build_object('project', jsonb_build_object('id', p.id, 'name', p.name, 'locality', p.locality, 'city', p.city, 'photoUrl', p.photo_url,
    'photoNote', p.photo_note, 'homes', coalesce((select jsonb_agg(distinct u.configuration) from public.unit_types u where u.project_id = p.id), '[]')));
  if k.expires_at < now() then return facts || jsonb_build_object('result', 'expired'); end if;

  select coalesce(jsonb_agg(jsonb_build_object('id', s.slot_at, 'label', s.label) order by s.slot_at), '[]') into free from private.visit_slots(p.id) s where s.free;
  v := private.coming_visit(l.business_id, l.phone_e164);
  update private.visit_links set opened_at = now() where code = k.code and opened_at is null;
  if found then
    insert into public.timeline_events (business_id, lead_id, kind, actor_name, title)
    values (l.business_id, l.id, 'note', 'Visit page', 'Opened the visit page for ' || p.name);
  end if;
  if free = '[]' and v.id is null and l.qualification <> 'not_qualified' then
    perform private.task_once(l.id, 'Wants to visit ' || p.name || ', but no time is free this week. Call to fix one');
  end if;
  return facts || jsonb_build_object('result', 'ok', 'firstName', private.first_name(l.customer_name), 'phoneEnd', right(l.phone_e164, 2), 'slots', free,
    'visit', case when v.id is not null then jsonb_build_object('project', (select x.name from public.projects x where x.id = v.project_id), 'label', private.visit_label(v.at)) end);
end $$;

-- Books for the person the link was sent to. Another project than their lead's own gets its own lead, as everywhere, with the same salesperson.
create function public.book_visit_link(p_code text, p_slot timestamptz) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare k private.visit_links; l public.leads; p public.projects; v public.site_visits; own uuid; r record; a jsonb;
begin
  select * into k from private.visit_links where code = p_code and expires_at >= now();
  select * into l from public.leads where id = k.lead_id;
  if l.id is null or p_slot is null or not exists (select 1 from public.businesses b where b.id = l.business_id and b.status = 'active') then
    return jsonb_build_object('result', 'refused');
  end if;
  select * into p from public.projects where id = k.project_id;
  -- One booking of a number at a time (the lock lead capture takes), so two cards tapped at once cannot book twice.
  perform pg_advisory_xact_lock(hashtext(l.business_id::text || l.phone_e164));
  v := private.coming_visit(l.business_id, l.phone_e164);
  if v.id is not null and (v.project_id <> p.id or v.at <> p_slot) then
    return jsonb_build_object('result', 'has_visit', 'visit', jsonb_build_object('project', (select x.name from public.projects x where x.id = v.project_id),
      'label', private.visit_label(v.at)));
  end if;
  if l.qualification = 'not_qualified' then return private.booking_answer('not_a_fit', p, p_slot, l.id); end if;

  own := case when v.id is not null then v.lead_id when l.project_id = p.id then l.id else private.chat_lead(l.business_id, p, l.phone_e164, null, false) end;
  if own is null then
    own := private.chat_lead(l.business_id, p, l.phone_e164, l.customer_name, true);
    if l.owner_id is not null then
      perform set_config('fms.flow', '1', true);  -- made by us, not an edit: no "Updated lead" line
      update public.leads set owner_id = l.owner_id where id = own and owner_id is distinct from l.owner_id;
      perform set_config('fms.flow', '', true);
    end if;
  end if;
  select * into r from private.book_visit(own, p.id, p_slot, (select x.owner_id from public.leads x where x.id = own), 'WhatsApp', 'Visit page',
    'Site visit booked on the visit page for ' || private.visit_label(p_slot), true);
  a := private.booking_answer(r.result, p, p_slot, own);
  if r.result = 'booked' then
    return a || jsonb_build_object('messaged', exists (select 1 from public.messages m where m.site_visit_id = r.visit_id and m.channel = 'whatsapp'
      and m.template = 'site_visit' and m.status in ('sending', 'sent', 'delivered', 'read')));
  end if;
  return a || jsonb_build_object('slots', (select coalesce(jsonb_agg(jsonb_build_object('id', s.slot_at, 'label', s.label) order by s.slot_at), '[]')
    from private.visit_slots(p.id) s where s.free));
end $$;

revoke all on private.visit_links from public, anon, authenticated;
revoke all on function private.visit_link(uuid, uuid), private.coming_visit(uuid, text) from public, anon, authenticated;
revoke all on function public.open_visit_link(text), public.book_visit_link(text, timestamptz) from public, authenticated;
grant execute on function public.open_visit_link(text), public.book_visit_link(text, timestamptz) to anon;
