# Before the first new client: going live

Do this at a quiet time, after a backup, in this order. The app must not go live before step 1: it reads what these files add.

1. **SQL editor**, one file at a time, only those that have not run yet:
   `20261229000300_flat_bookings.sql`, `20261229000400_project_media.sql`, `20261230000100_project_website_details.sql`, `20261231000100_first_client.sql`.
   Put `begin;` before and `commit;` after each file, so that a file that stops half way changes nothing.
2. **Authentication → Email Templates → Invite user:** the link must be `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=invite`
   (copy: `supabase/templates/invite.html`), and Site URL the address of the app.
3. **Authentication → SMTP:** a sender of our own. Supabase's own sender only reaches the members of the Supabase team, a few times an hour.
4. **SQL editor, once:** `select private.connect_invites('https://<project>.supabase.co', '<service key>', 'https://<app address>');`
   The key goes into Vault. Do not save this query, and do not send the key to anyone. Until this has run, invites wait and nothing is lost.
5. Release the app. Then invite one address of our own and open the e-mail.

What stays as it was: every business keeps its people (one with more than 6 keeps them all), its sending mode and its leads.
Real messages stay off until the Super Admin turns them on for a business, under its Settings.

Files 3 and 4 can be put back with the "Rollback" lines at their top.
