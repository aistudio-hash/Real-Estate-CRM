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

## Amuwa's levels and the second code (20261231000400_amuwa_levels.sql)

1. Somebody must have full access and a password that works before this runs. Every Super Admin who exists already keeps full access.
2. Deploy the app that knows the levels first, or at the same time. The app before it also asks for the code, but shows every Amuwa person the full menu.
3. Run the file. From then on an Amuwa person who signs in is asked to set up an authenticator app and to save ten recovery codes.
4. Sign in as the first person with full access and finish that step before inviting anybody else on the Amuwa team page.

## Packages and bills (20261231000500_billing.sql)

1. Run it after 20261231000400_amuwa_levels.sql, and before or together with the app that has the billing screens (without it those screens show an error).
2. Nothing changes for a client until somebody opens the client, Billing, and presses "Start package". Messages count from the start date, also when that is in the past.
3. After the last day nothing stops: the count goes on until the next period starts. A person at Amuwa decides about access.
4. A client with bills cannot be deleted. Deleting a lead does not give its messages back.

## Tasks, client requests, feature switches and client looks (20261231000600_control.sql)

1. Run it after 20261231000500_billing.sql and **before** the app that uses it: every page of that app asks for the feature rules.
2. Nothing changes for a client: without a rule everybody has every feature, and without a look the app keeps its own.
3. A switch closes the page and its link. AI calls, follow-ups and messages that run by themselves go on; do not use it to stop them.
4. Each client gets its own sign-in link with a random ending. Copy it from the client's page; a link made up from the name shows our own look.
5. A price for a request needs a started package and a person for the work; the task is due 7 days after the client says yes. Only the client's own admin can say yes to it, never somebody at Amuwa who acts for the client.

## The bell for requests and recharges (20270102000100_bell_alerts.sql)

1. Run it after 20261231000600_control.sql, before or after the app that uses it: without it the bell shows leads only, as before.
2. Requests and recharges answered before it was run have no answer time, so the client is not told about those.
3. Outside a client's workspace the bell of Amuwa's people no longer lists the leads of all clients. While acting for a client it shows that client's leads.

## A reason for declining a recharge (20270102000200_decline_reason.sql)

1. Run it after 20261231000500_billing.sql and before the app that uses it: without it that app cannot decline a recharge.

## WhatsApp and e-mail accounts (20270102000300_connect_messages.sql)

1. Run it after 20261231000600_control.sql, before or together with the app that has the "WhatsApp & e-mail" tab on a client's page.
2. Accounts that are connected already stay connected, and nothing is sent by running it.
3. From then on only Amuwa connects accounts: full access, and project people for their own clients. A client's admin sees "Connected" and can still turn messages off.
   The old functions (`connect_whatsapp`, `connect_whatsapp_webhook`, `connect_email`, `disconnect_messaging`) work in the SQL editor only.
4. For each client: connect, paste the reply address in the panel, add your own test contacts, send a test and wait for "The test arrived". Then turn on real messages.
5. The test is the client's welcome message (`fms_enquiry_received`), so WhatsApp has to have approved that one first. The names of ready-made messages
   (`wa_templates`), the site address and the chat switches are still set in the SQL editor.
