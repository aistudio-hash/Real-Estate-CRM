# Status

Last updated: 30 December 2026, with the client onboarding form (migration 20261231000200), a Google Drive link per project (20261230000200), project photos and videos (migration 20261229000400), flats and bookings (20261229000300), resale properties and the visit clash rule (20261229000100 and 20261229000200), none of them confirmed on the live database. Update this file in every pull request that changes
what is real.

The app runs in one of two modes, chosen by `NEXT_PUBLIC_DATA`:

- **Demo** (unset or `mock`): every screen works with made-up data; anything that would contact the outside world is
  simulated and labelled so. This is what the design demo and the screenshot tests use.
  The demo reaches no database, whatever settings its host has: its project pages answer by themselves and save nothing
  (`apps/admin/src/server/demo-api.ts`). The demo site deploys from the branch `demo`, the live site from `main`.
- **Real data** (`api`): only what is listed as complete below. Every other area shows "not connected yet" and never shows
  demo records, demo counts or demo history.

## Complete (real in real-data mode)

- Sign-in with e-mail and password; the session survives reloads and new tabs, refreshes itself, and ends on the server at sign-out.
- Sign-in is email and password only for everyone (owner's decision, 17 Dec 2026): the authenticator code is no longer asked
  for, admins included. The authenticator screens are still there but unused.
- Forgot password, reset link, new password (asks for the authenticator code when the person has one).
- Account suspended and business suspended: signed out with a clear message, mid-session too.
- Leads: list, search, filters, add (with duplicate check), edit, stage moves, assignment, notes, tasks, history. Anyone who may edit a lead marks
  it Qualified or Not a fit (with a reason), and a salesperson takes a lead nobody has. Lists hold the newest 3,000 leads. Leads and Pipeline
  say when older ones are left out, and their search looks at all of them; the search window, the Follow-up cycle counts and
  the lead box for a new visit cover the newest 3,000 only.
- Pipeline board.
- Resale properties: "New project" first asks whether it is a builder's project or a resale property (one flat, house, plot or shop sold by its
  current owner). A resale property has a price, area, floor, condition and a private owner card that only admins and managers can read. The
  admin edits it, puts it on hold or marks it as sold: then nobody can book a new visit, and its open leads get no more automatic messages or
  calls. An enquiry only lands on a resale property when it names it in full, and the WhatsApp chat never lists resale properties: it offers
  one only to a buyer who already asked about it.
- Flats and bookings (a builder project's page): the business admin uploads the project's flat list from Excel or CSV, and can upload it again when
  prices change. Everyone sees each flat as free, on hold or sold. A hold is for one customer and ends by itself after 24 hours. Booking a flat
  moves the lead to Booked (with the usual booking message), takes at most 10% and sets up seven instalments. Payments, due dates and which of four
  documents were received are kept on the booking; the document files are not stored, and nobody is reminded automatically. Two people can never
  sell the same flat. A customer's name and money show only to people who may open that lead. Only an admin or a manager cancels a booking, removes
  a payment, or sets a building-stage date for every customer at once. The project card's units and the booking value in Reports and Home follow
  these bookings. A lead that has or had a flat booking cannot be deleted.
- Client onboarding: a new client opens `/client-onboarding` (one open link, no sign-in) and answers nine steps about their business, team, projects,
  website, lead sources, WhatsApp and e-mail, AI calling, way of selling and approval, with files up to 50 MB each. Answers are kept on their device
  and saved to us once the business has a name. The Super Admin sees every form, what is missing, a reminder text to copy, and turns a sent form
  into a business with its settings. Team logins, projects, sources and messages are not created from it, and nothing is sent to anyone. Anybody with
  the link can start a form: at most 30 new ones an hour, and the Super Admin removes junk. The list shows the newest 200 forms.
- One salesperson, one place: customers are only offered hours when their salesperson is not at another project, and cannot book one that was
  just taken. The team gets a warning and can "Book anyway". Two visits an hour at the same project stay allowed.
- Home: new leads this month (against last month), qualified, bookings and conversion, the pipeline by stage with the leads in
  the chosen stage, and "needs your attention" (overdue and today's tasks, new leads without an owner). Ticking a task marks it
  done. Numbers count every lead of the business, whoever is looking.
- Lead capture: the business admin connects a source (99acres, MagicBricks, Housing.com, Meta Ads, Google Ads, website) and gets
  a private address and secret key (shown once). Enquiries posted there become leads within seconds, with a clean phone number;
  a repeat enquiry is added to the existing lead's history instead of creating a second lead, and leaves its salesperson a task. An enquiry with a
  usable phone number is never refused for a missing name, a second number or a project name that is written differently. With "take turns", each
  captured lead goes to the sales executive with the fewest open leads under the limit (Not a fit leads don't count). More than 30 website
  enquiries within 10 minutes are saved without calls, messages or bookings, with one task to look at them.
- Crocodial (staff calling app): the business admin pastes Crocodial's Outbound API token on the Lead sources page. Every
  10 minutes the database itself (Supabase Cron with pg_net; the token stays in Supabase Vault) reads Crocodial, read only, and
  copies each staff call onto the lead with that phone number (who called, when, how long, connected or not, "Play recording"),
  plus remarks and follow-ups as notes. Leads created in Crocodial arrive as new leads with source "Crocodial", held by the
  matched person. Staff are matched by e-mail, or by the admin on the card. Every call is also kept for the staff calling report.
- Staff calls report (Reports, once Crocodial is connected): per Crocodial staff member, for today, 7 or 30 days: calls,
  connected calls, talk time, leads called, and their open leads never called from Crocodial. An executive sees their own row.
- Performance page (menu: Performance): per team member, for today, 7 or 30 days: leads followed up out of their open leads,
  new leads, connected calls and call attempts from Crocodial, notes, stage moves forward, completed site visits (and how many
  the AI booked) and bookings made. A "Needs attention" list names leads not contacted within 24 hours of arriving, or untouched
  for 7 days (3 in negotiation). AI calls, edits and "follow-up set for" lines don't count; calls from personal phones and
  WhatsApp outside the FMS can't be seen, and WhatsApp counts 0 until messaging (phase 3). No score or ranking. An executive
  sees their own row and leads. Design: docs/designs/sales_performance.md.
- Lead import: business admins and sales managers import a CSV or Excel file (a Google Sheet download, or Meta's Leads Center
  export as it is) into one of their connected sources, up to 2,000 rows; same checks as a capture address, known numbers are
  noted on the lead, not copied. A Google Sheet that keeps filling up sends each new row by itself through
  an Apps Script the dashboard generates for each source when it is connected (Copy script or Download .gs file), set up once in the sheet.
- Lead sources: leads in the last 30 days, the share qualified and the last lead for every source, connected or entered by hand.
- Follow-up cycle (live): every lead knows its cycle stage (Awareness, Conversation, Conversion) and which of its
  Day 1/3/7/15/21 messages are due. "Check replies and bookings now" (admins and managers) moves leads whose stage moved on and
  closes leads marked "Not a fit" or silent three days after Day 21; anyone who may edit a lead can reopen it. Each change is one
  line in the lead's history. Every minute the database runs the same check by itself and sends each lead's due day on
  WhatsApp (template `fms_flow_<stage>_d<day>`) and e-mail through the sending mode, to at most 10 leads a minute per business, the longest
  waiting first; a day missed by more than 8 hours is skipped, not sent late. Customers who asked us to stop, Not a fit leads and
  suspended businesses are left out, and it waits while "not interested" from an AI call is not confirmed. Demo speed (admin switch)
  makes a cycle day one minute for pitches.
- WhatsApp and e-mail messages: a busy platform is asked again after 1, 5 and 30 minutes, and what still fails is one plain line on the lead's
  history, with the platform's reason kept with the message. A template that is not set up on the platform is skipped. A customer who writes STOP
  gets no automatic WhatsApp messages, AI calls or follow-ups until they write START; e-mails about a visit they booked still go.
- WhatsApp replies: a new number that writes becomes a lead (source "WhatsApp"), quietly: no welcome message, no AI call. When it names no
  project, the lead gets the first project, marked as a guess that is never named to the customer. One open task per lead holds the newest message.
- AI calls between 9 PM and 9 AM (the quiet hours of Settings) wait for the morning; test numbers are called at any hour. A call that cannot
  start, that nobody answers or whose report does not arrive leaves a task for the salesperson.
- Site visits: book a visit for a lead (the lead moves to Site visit), confirm, cancel, mark a no-show and record how it went
  (interest, note, next step, which becomes the lead's next step). Admins and managers handle every visit; an executive handles
  visits of their own leads and the ones they host. Two hours after a visit its salesperson gets a task to write down how it went, and a
  no-show leaves a task to call. Home shows this month's visits and the coming Saturday's. The
  customer is reminded on WhatsApp and e-mail the day before and 2 hours before; the customer and the host get a calendar
  invite by e-mail, taken back when the visit is cancelled, moved to another salesperson or its lead removed.
- Reports: for the last 30 days, 90 days or 12 months, the funnel (leads that reached each step), leads and bookings by week or
  month, each source's leads, share qualified and bookings, and each person's leads, completed visits and bookings, with CSV
  export. An executive sees their own leads only; the Super Admin sees the business they are viewing.
- Team invites: the business admin invites someone by name, e-mail and role; they show as "Invited" on the team page. A
  background job (`npm run job:invites -w @fms/api`) sends the e-mail through Supabase Auth and adds them to the business; the
  link lets them set a password, then they sign in (with two-step verification if their role needs it).
- Business settings: name, legal name, GSTIN, support number, office and quiet hours, languages, notification switches. The
  business admin saves them (GSTIN and support number may stay empty); everyone else can read them.
- Projects: list (gallery and table), open a project with its unit types, prices and lead/booking counts; the business admin
  adds a project with the four-step form (checked again on the server).
- Photos, videos and papers (builder projects and resale properties): the business admin adds and removes them, up to 50 MB each, as a step of New
  project and on the project's page; everyone in the business sees them. They are private files in Supabase Storage (bucket `project-media`), opened through
  links that work for an hour. The main photo is the cover of the project's own page. They are not used yet on a website or in WhatsApp messages.
  A Google Drive link can be added next to them, for more photos and videos; Google Drive decides who sees those files.
- A stopped client keeps its leads (migration 20261231000300): portals, the website form and first WhatsApp messages are saved while access is stopped.
  Nobody is contacted, no visit can be booked, and nobody of the client can sign in until access is restored.
- Demo only, until the billing database update: Plan & usage (`/plan`) for the client's admin and managers, recharge requests, renewal and the package card.
  The counts are made up there: nothing is measured yet.
- Demo only: a sample client website (`/website/sahyadri-developers`, pages in `src/data/clientSites.ts`): home page, two project pages and the enquiry form.
  It opens inside this site for now; "How the links work" on it shows the addresses on the client's own domain. Serving a real domain is not built.
- Amuwa's own people (migration 20261231000400): three levels, checked by the database. Full: everything. Billing: the list of clients (their bills once
  those are in the database), never leads, people or projects. Projects: their own clients only, also when acting on behalf. The Amuwa team page invites
  people and changes levels; one person always keeps full access. Every Amuwa person needs a second code from an authenticator app; people at a client
  still sign in with a password only.
- Packages and bills (migration 20261231000500): packages with periods, bills, payments, recharges, renewals and recharge requests, for Amuwa's full and
  billing people; the client's admin and managers see their own package, never a bill. It counts and never blocks. A client without a package is not
  counted and gets no bill; nobody gets one from the migration. WhatsApp templates count once WhatsApp took them, not the answers in a chat. AI calls
  count their time only: the price of a minute is not agreed, so nothing comes out of the calling credit yet.
- Team page: everyone in the business with role, two-step status, last sign-in and open leads; the business admin chooses how
  new leads are shared and the per-person limit. Executives can't open it.
- Full phone number: the lead's owner sees it; a manager or admin can ask for it, and each look is recorded.
- Super Admin: every business with its people, projects and this month's leads; add a business; suspend (with a reason) and
  reactivate; every person on the platform; the audit log; platform numbers (businesses, people, leads this month).
- Super Admin inside a business: read-only by default; "Act on behalf" (with a reason) allows changes for one hour, each
  recorded under the Super Admin's own name; starting and stopping are audited.

- Tasks and project updates of Amuwa's team (`/admin/work` and the Tasks & updates tab of a client; migration 20261231000600). Rules:
  `packages/shared/src/work.ts`. Project people see their own clients' tasks and Amuwa's own; billing people have no task board; a task only goes to an active
  person who can open it. No reminders are sent.
- Control panel over all clients (rules: `packages/shared/src/control.ts`; migration 20261231000600):
  - Approving an onboarding form makes the set-up tasks (due within 7 days) and can give the client to one person. The answers are on the client's page.
  - Client requests (`/requests` for the client's admin, `/admin/requests` for Amuwa): answer yes, a price or no. A price needs a started package and waits for
    the yes of the client's own admin, then goes on the bill and on the task board. No message is sent.
  - The bell (migration 20270102000100, words: `packages/shared/src/alerts.ts`): full access hears of every request, recharge and yes or no to a price; billing
    of recharges; a projects person when a client's yes gives them the work; the client's admin of every answer. In the app only, no e-mail or phone alert.
  - Feature switches (`/admin/features`): Amuwa only, chosen clients or everyone. They hide pages only; the API and timed jobs do not check them.
  - WhatsApp and e-mail accounts of a client (the "WhatsApp & e-mail" tab, migration 20270102000300, rules: `packages/shared/src/messaging.ts`): Amuwa connects
    them and sends a test to its own contacts. Keys go to Vault and never come back; a changed key keeps the address for replies.
  - A client's own logo and colour, shown in the menu, on the browser tab and at its own sign-in link (`/login?client=…`, with a random ending).

## Partly connected

- Customer 360: details, stage, notes, tasks and history are real; calling and WhatsApp say "not connected yet".
- Project page: the site visit count per project is not shown yet (see Site visits) and the project website says "not connected yet"; towers and amenities can't be edited yet.
- Lead sharing: captured leads are shared automatically ("take turns"); a lead added by hand still goes to the owner the
  person adding it picks.
- Home: AI calling says "not connected yet"; booking value is hidden until bookings carry a price.
- Lead sources: cost per lead needs ad spend from the ad accounts; "by project" sharing works like "take turns" and is not offered until
  projects have owners; Google Ads lead forms post straight to their address in Google's own format; Meta lead forms go through n8n and portals through their "CRM lead push" (`docs/deploy/lead-sources-guide.md`); a direct Meta connection waits for a Meta app approved for lead access.
- Capture addresses are for servers (portals, ad accounts, the site's own server). A secret placed in a public web page's code
  can be read by anyone, so the 3D website and website chat must post through their own server, not from the browser.
- The request limit per address trusts the forwarding header the host sets; on Vercel and Cloudflare that is the platform's
  own, but a stricter shared limit (per source, across servers) is needed before heavy traffic.
- Follow-up cycle: at demo speed the dates on the screens still count real days. "Last reply" is only known once inbound WhatsApp messages exist (phase 3); until then a reply shows as the
  lead's stage moving on.
- Reports: booking value, ad spend per booking and first-reply time show "—" until bookings carry a price, ad accounts are
  connected and messages are recorded.
- Notification switches are saved, but nothing is sent until messaging is connected (phase 3).
- Platform overview: AI minutes, the monthly trend and system status say "not connected yet".
- AI calling: setup in steps with Back and Next. Step 1, the business admin picks the voice agent provider: Bolna, Retell AI,
  Vapi, or any other provider typed by name. Step 2, they save its API key (kept in Supabase Vault, shown only as its last
  4 characters) and the phone number it calls from; picking another provider deletes the saved key. The key is not checked
  with the provider and no call is made: live calls, step 3 (teach and test) and call details are backend phase 5.
- System health (admins and managers): each active lead source (needs a look after 3 quiet days), Crocodial sync, team
  invites, and AI calling and messaging with their last call and last message; leads captured, repeats and refused enquiries in the last
  24 hours; incidents from refused enquiries, failed invites and Crocodial errors. No outside service is pinged.
- Automations: lists the rules that already run by themselves (lead sharing, repeat enquiries, Crocodial sync, the
  follow-up cycle).

## Simulated (demo mode only; "not connected yet" in real-data mode)

Project websites, platform settings, platform
integrations, inbox (WhatsApp, SMS, e-mail), the automation builder, AI calls and call details,
notifications.

## Known issues

- Password reset links work only in the browser that asked for them until the e-mail template is changed
  (`docs/deploy/plan2-switch-over.md`, step 1.4).
- Supabase's built-in e-mail sender is limited to a few messages an hour; real users need an SMTP provider.
- Invites are sent by a job in the database, once `private.connect_invites()` has run (`docs/deploy/first-client.md`); real addresses need an SMTP provider in Supabase.

## Pending from the owner

- Apply plans 2 to 5, phase 2, the follow-up cycle, site visits, reports and invites on the live project (`docs/deploy/plan2-switch-over.md`, then the later migrations in order) and switch the Vercel projects to the Next.js build
  (`docs/deploy/nextjs-switch-over.md`).
- An e-mail (SMTP) provider for password resets and invites.
- The pilot business's ad and portal accounts, to point them at their capture addresses.
- The decisions in `docs/architecture/2026-12-12-architecture-review.md`: customer and opportunity model, default follow-up
  schedule, n8n website path, where background jobs run.

## Current plan and next milestone

Backend phase 1 (core), in plans:

| Plan | What | State |
| --- | --- | --- |
| 1 | Foundation and real leads | Merged (PR #6) |
| — | Move the admin app to Next.js | Merged (PR #7) |
| 2 | Sign-in, two-step verification, real-data mode | Merged (PR #8) |
| 3 | Super Admin: businesses, people, acting for a business | Merged (PR #9) |
| 4 | Projects (unit types) and the team page | Merged (PR #10) |
| 5 | Business settings and real Home numbers (lead import waits for a screen design) | Merged (PR #11) |
| Phase 2 | Lead capture: private addresses per source, automatic assignment, real source numbers | Merged (PR #12) |
| Phase 4 (part) | Follow-up cycle on real data, tracking only (nothing sent) | Merged (PR #13) |
| Phase 6 (part) | Site visits on real data (no reminders sent) | Merged (PR #14) |
| Phase 6 (part) | Reports on real data | Merged (PR #15) |
| 3 / 4 (invites) | Team invites, sent by a queued job | Merged (PR #16) |
| Crocodial | Staff calls, recordings, remarks and follow-ups from Crocodial, synced every 10 minutes | Merged (PR #22) |
| Crocodial | Staff calls report | In review |
| Pitch demo | Live AI calls with Bolify: sending mode (Simulated or Test with test numbers), call requests, Bolify's end-of-call report, outcome rules, no-result check. API only, no screens yet | Merged (PR #31) |
| Pitch demo | WhatsApp (company platform) and e-mail (Resend) along the journey: welcome, project details, missed call, site visit, booking; automatic AI call on a new lead; WhatsApp replies and delivery updates on the lead's history. API only | Merged (PR #33) |
| Pitch demo | What the customer says on the AI call (property type, budget, location, purpose, timeline, home loan, site visit and call-back time) fills the lead's requirements, from extra fields in Bolify's end-of-call report | Merged (PR #36) |
| Pitch demo | WhatsApp through the company's automation webhook: each message is posted there as simple JSON (template, variables, number); replies and delivery updates come back in Meta's format or a simple one | Merged (PR #44) |
| Pitch demo | Real AI call, WhatsApp and e-mails for leads a person types into the FMS (a switch for the business admin, off by default); leads from the website, ads and imports stay test-only | Merged (PR #45) |
| Pitch demo | Sign-in with e-mail and password only, no authenticator code for anyone | Merged (PR #45) |
| Pitch demo | Remove a lead (owner, manager or admin) with its history, from the lead page; audited | Merged (PR #46) |
| Pitch demo | Live AI call panel: Bolify's agent sends answers during the call (an answers-only report keeps the call open), and the lead page fills them in every 3 s; a report without a number goes to the only open call; the API now passes the answers on | Merged (PR #48) |
| Pitch demo | AI calling page on real data: calls going on now and recent calls (result, summary, length), each opening its lead; replaces the old setup placeholder | Merged (PR #48) |
| Pitch demo | Follow-up cycle live: moves, closes and sends Day 1/3/7/15/21 on WhatsApp and e-mail by itself every minute, with a demo speed switch (a day becomes a minute) | Merged (PR #51) |
| Pitch demo | Inbox on real data: every lead's WhatsApp and e-mail lines and WhatsApp replies, grouped by lead (read-only; replying from the Inbox is not built) | Merged |
| Pitch demo | The AI call books the site visit when Bolify sends a clear date and time (YYYY-MM-DD HH:MM, India time); an unclear time leaves a task for the owner | Merged |
| Pitch demo | Notification bell on real data (new leads, AI call results, visits, WhatsApp replies); search box moved next to the theme button | Merged |
| Pitch demo | Public photo-led landing page for Kharghar Horizon Residency (`/kharghar-horizon`); its "Book a visit" panel creates a lead through the business's 3D website source, counted as typed in for the pitch-demo switch | Merged |
| Pitch demo | Each project stores its website link: a page builder (n8n) sets it with the project's lead source secret (`PUT /api/v1/capture/:id/website`), a business admin can edit it on the Website tab | In review |
| Pitch demo | WhatsApp sent straight through the platform's sending API can use the platform's own template names and languages (`messaging_connections.wa_templates`), so messages do not depend on the platform's workflow | In review |
| Pitch demo | Fixes from the full feature test: the notification bell loads and shows its number, System health shows AI calling and messages as they are, a booked visit becomes the lead's next step, the edit form keeps the lead's project after a reload, no simulated call buttons or unsent notification switches on real data | In review |
| Pitch demo | Site visits booked inside WhatsApp by the FMS itself: free times as a numbered list, a day by name, the project first for a new customer; questions and cancellations stay with the salesperson. Off until `messaging_connections.wa_chat` is set | Done |
| Pitch demo | Customers move their own visit inside WhatsApp: "reschedule" lists the free times, a number moves the visit, and reminders and calendar entries follow. Cancelling still goes to the salesperson | Done |
| Pitch demo | Layout fixes: long links in messages, notes and tasks wrap inside their box on every screen; the Inbox fits a phone; the last month on the Home chart is no longer cut | In review |
| Full test | Every step from a new lead to the booking was tested to find where it breaks (350 checks, 121 broke), and the breaks were fixed: lost enquiries, missed messages and calls, STOP, night calls, 20,000 leads, odd input. Needs live-update file 32, after the merge | In review |
| Visit booking | At most 2 open visits per project per hour, checked in the database for every way of booking (screen, AI call, WhatsApp, landing page); the visits screen says "That hour already has 2 visits" | Merged (PR #64) |
| Visit booking | WhatsApp panel chatbot: free times, book and chat result (`/api/v1/hooks/whatsapp/:id/:secret/slots`, `/book`, `/result`); chat results move the lead's status and give its owner a task, as AI call results do | Merged (PR #65, #66) |
| Visit booking | Landing pages: a time picker that books a free time straight away, and a "Chat with us" window that answers from the project's data and books in the chat (name, mobile, optional e-mail) | In review (PR #67) |
| Visit booking | Customer reminders, calendar invites for the customer and the host, a cancellation message, and a visit that follows its lead to a new salesperson (live-update files 26 and 27; WhatsApp needs 3 more approved templates). A visit booked in the WhatsApp chat gets the same, with a Google Calendar link in the chat instead of the e-mailed invite | In review (PR #68) |
| Landing pages | Open to customers who are not signed in; the sign-in gate had sent them to the staff sign-in page | In review (PR #68) |
| First contact | A small booking page behind a personal "Book a visit" link (`/visit/<code>`): it greets the customer, shows the week's free times and books in two taps. Customer e-mails have one design with the project's photo and a button. Needs live-update file 33, after the merge | In review |
| First contact, next | The first WhatsApp with the project's photo, "More details" and "Book a visit"; the panel's bot shows the project cards, which open the project pages; the visit confirmation with the photo, "Change time" and "Add to calendar"; one lead per customer however many projects they look at (`docs/designs/whatsapp_bot_flow.md`). Off until live-update files 34 and 35 and the two switch-on files are run; the tap on "More details" still needs a test on a phone | In review |
| Visit booking, not built | Direct Google Calendar connection, rescheduling by the buyer, a booking link, visit hours per project | Not built |
| Project websites | Website details of a builder project, as the last two steps of New project and on its Website tab (`/projects/<id>/website-details`): text, contacts, photos, floor plans and papers, saved half done, with a list of what is still missing. Needs database updates `20261229000400_project_media.sql` and then `20261230000100_project_website_details.sql`; without them the card says so. A complete project is sent to the website team from the Website tab; after that "Request a change" and every change to details or files is noted with the old and new value. The requests are only saved here: the delivery to the website team is not built | In review |

**Merged is not deployed.** As far as the repository records, the live database has only the first three migrations
(`20261212000100` to `000300`, pasted in the SQL editor), and the live Vercel project has not been switched to the Next.js build.
Nobody has confirmed either way since; check `supabase_migrations.schema_migrations` on the live project and the Vercel build
settings before applying anything (`docs/deploy/plan2-switch-over.md`).

**Next milestone:** messaging (phase 3) once the owner picks a WhatsApp provider, which also turns on sending for the follow-up
cycle; a timed daily check and scheduled invite sending once the owner picks where background jobs run; real invite and reset e-mails once
the owner picks an SMTP provider.
