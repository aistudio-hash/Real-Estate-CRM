-- Local demo data only: `supabase db reset` loads it; staging and production never do.
-- Every demo account signs in with the password demo-pass-2026 (local stack only).
insert into public.businesses (id, name, city) values
  ('00000000-0000-0000-0000-0000000000a1', 'Aaranya Developers', 'Navi Mumbai'),
  ('00000000-0000-0000-0000-0000000000b1', 'Sabarmati Homes', 'Ahmedabad');
insert into public.projects (id, business_id, name, locality, city) values
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a1', 'Aaranya Residences', 'Kharghar', 'Navi Mumbai'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000b1', 'Riverfront Heights', 'Ellisbridge', 'Ahmedabad');

with u(id, email, full_name, role, business_id) as (values
  ('00000000-0000-0000-0000-000000000001'::uuid, 'super@demo.local', 'Platform Owner', 'super_admin', null::uuid),
  ('00000000-0000-0000-0000-0000000000a3', 'admin.a@demo.local', 'Anita Desai', 'business_admin', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000a4', 'manager.a@demo.local', 'Kavya Rao', 'sales_manager', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000a5', 'exec1.a@demo.local', 'Arjun Mehta', 'sales_executive', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000a6', 'exec2.a@demo.local', 'Priya Nair', 'sales_executive', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000b5', 'exec.b@demo.local', 'Hetal Shah', 'sales_executive', '00000000-0000-0000-0000-0000000000b1')
), users as (
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
                          created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email, extensions.crypt('demo-pass-2026', extensions.gen_salt('bf')),
         now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
  from u returning id
), identities as (
  insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at, last_sign_in_at)
  select gen_random_uuid(), u.id, u.id::text, 'email', json_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), now(), now(), now()
  from u join users using (id) returning user_id
)
insert into public.profiles (id, business_id, full_name, role)
select u.id, u.business_id, u.full_name, u.role from u join identities on identities.user_id = u.id;
