# First contact that looks good: photo message, project cards, booking page and e-mails

*   **Author:** Supriya Gupta
*   **Status:** Approved (first part built). Sections 3 and 4 and pull requests 2 and 3 are replaced by `whatsapp_bot_flow.md`
*   **Date:** 2026-12-23

--------------------------------------------------------------------------------

## Overview

A new lead gets a WhatsApp with a photo of the project they asked about. One to three minutes later a second WhatsApp shows all the projects as cards. "Book a visit" opens a small page on the phone, where the lead picks a free time. Customer e-mails get one designed look. The work is sized for a client demo on test phones.

## The Problem

Today a new lead gets one plain-text WhatsApp and one plain-text e-mail. Neither has a photo or a button. The only place to pick a visit time is a long project page. In a sales demo, the working automation looks unfinished.

## Goals

*   The enquiry WhatsApp shows the right project's photo.
*   The project cards leave within 5 minutes of the lead being added, or not at all.
*   A lead books a visit from WhatsApp without typing their name or number.
*   Every customer e-mail uses one design, keeps its plain-text version, and keeps its calendar attachment.
*   While the projects are placeholders, the cards and the photo message reach only phones on the test list.
*   The photo message and the cards can each be turned off without a code change. Today's messages then go out as before.

## Non-Goals

*   Redesigning the other WhatsApp messages. Each needs its own approval from Meta.
*   Cards for imported leads, for people who first wrote on WhatsApp, or for people who booked on the website.
*   Changing a visit from the page. The existing WhatsApp chat does that when the customer replies RESCHEDULE.
*   A photo upload screen, a template editor, or a new design for the salesperson's own e-mails.
*   Pictures through the company-automation sending route ("webhook" mode).

## Open Questions

*   **Does the panel accept photos and cards from the CRM?** Tested by hand after approval, before that part is built.
*   **Which sending route is live?** This design needs the direct route ("api" mode).
*   **Does Meta keep the photo message as Utility?** If not, submit it again without "See all projects".
*   **Should the AI call ring in this scene of the demo?** It starts together with the first message. No code changes for this.

## Critical User Journeys (CUJs)

### CUJ 1: A new lead books from the cards

*   **Given**: a test phone, both templates approved and turned on, and a lead added for Saffron Square.
*   **When**: the lead opens the second WhatsApp, taps "Book a visit" on the Karnala Ridge card, picks a time and taps Book.
*   **Then**: the visit is in the CRM on a lead for Karnala Ridge, with the same salesperson as the first lead. The usual confirmation goes to the lead's WhatsApp.

### CUJ 2: The cards are held back

*   **Given**: Meta does not deliver the cards.
*   **When**: the lead taps "Book a visit" or "See all projects" on the first message.
*   **Then**: the booking page opens, or the panel's bot sends its own cards. The lead's history says the cards did not arrive, without telling the salesperson to call.

### CUJ 3: Someone else opens the link

*   **Given**: the lead forwarded the message.
*   **When**: a friend opens the link and taps "Not you?".
*   **Then**: the page shows the normal form, and the friend books under their own name. The page never showed the lead's full name or number.

### CUJ 4: A real customer is typed in during the demo period

*   **Given**: "real contacts for typed-in leads" is on, and the phone is not on the test list.
*   **When**: the lead is saved.
*   **Then**: they get today's plain enquiry message. They get no demo photo message and no cards.

## Technical Plan (Architecture)

```text
new lead saved
  |-- at once: first WhatsApp (photo version, or today's text) + designed e-mail + AI call
  |-- a row in "cards due" (not for imports or quiet leads)
        |
     every minute: has the first WhatsApp gone out? -- yes --> send the cards
                   older than 5 minutes, visit booked, --------> drop the row
                   or cards already sent to this phone

"Book a visit" --> /visit/<code> --> API --> database: code -> lead + project --> book_visit (exists)
```

### 1. The personal link

*   Each link belongs to one lead and one project: `https://real-estate.amuwacorporation.com/visit/<code>`. The code is 32 random characters. It stops working 30 days after the last message that carried it.
*   One lead and project always reuse the same code, so the WhatsApp, the cards and the e-mail open the same page.
*   Codes are kept in the closed `private` part of the database, which neither the app nor visitors can read. They are stored as they are, because the same link goes into several messages.
*   The page's own calls send the code in the request body, so the API's log does not record it.

### 2. The booking page

*   One page serves all projects. The name, place, photo and free times come from the CRM.
*   The page shows the first name and the last two digits of the number. The server never sends more than that.
*   It shows the free times of the next 7 days, one day at a time. Today's booking form shows only the next 10 free hours.

| What happens | What the page shows |
|---|---|
| Link works | Days, times and one Book button |
| Booked | The day, time and project, and "We have sent you a WhatsApp" only if that message was accepted for sending |
| Time was just taken | "That time was just taken", with fresh times |
| A visit is already booked | Its day and time, and "To change it, reply RESCHEDULE on WhatsApp" |
| No free times | "Our team will call you to fix a time", and a task for the salesperson |
| Link is too old, or "Not you?" | The normal form with name and number, for the same project |
| Code is unknown | "This link doesn't work. Open it again from your WhatsApp message." |
| No connection | "No connection. Try again.", with a Try again button |

*   Opening the page books nothing. The first opening adds "Opened the visit page for (project)" to the lead's history.
*   Booking for another project finds that person's lead for it, or makes one quietly with the same salesperson. "One visit at a time" is checked across all leads with the same phone number.

### 3. The first WhatsApp with a photo

*   A new approved template, `fms_enquiry_photo`, sits beside today's `fms_enquiry_received`.
*   The photo version is used only when the template is turned on for the business, the project has a photo and, if it is marked "test only", the phone is on the test list. Otherwise today's message goes out.
*   The off switch is the existing list of template names on the WhatsApp connection (`wa_templates`): remove the entry and the photo version stops.

### 4. The project cards

*   When a lead is saved, the existing new-lead step adds a "cards due" row. It does this only if the cards template is turned on, and not for imports.
*   A job runs every minute and handles up to 10 rows. It waits until the first WhatsApp is accepted, then sends the cards.
*   It drops the row without sending if 5 minutes have passed, the first WhatsApp failed or was skipped, the phone got cards in the last 30 days, or a visit is coming up. The existing rules for STOP, "Not a fit" and test phones still apply.
*   If the platform is busy, the usual later tries stop after 5 minutes for this message.
*   The list of cards and their order is kept with the template's entry, because the order must match what Meta approved.

### 5. The e-mails

*   One small function builds the e-mail: company name, photo, heading, the existing text, a button, and the "Demo project, not for sale" line.
*   Buttons:

| E-mail | Button |
|---|---|
| Welcome, project details, follow-ups before booking a home | Book a visit |
| Visit cancelled | Pick another time |
| Visit confirmed, visit reminders | See the project (if it has a website link) |
| Home booked, and follow-ups after it | None |

*   Without a photo or a site address, the e-mail leaves that part out.

### 6. Photos and the demo line

*   Each project gets two new fields: a photo link and a short note under the photo. For the four demo projects the note is "Demo project, not for sale. Photo is representative."
*   The four photos are the 1200 x 628 pictures already prepared for the cards.
*   For a lead whose project is only a guess, no project photo is shown, because the messages do not name that project either.

### Templates to submit to Meta

**fms_enquiry_photo** (Utility, English, image header)

```text
Hi {{1}}, thank you for your enquiry about {{2}}. Our team at {{3}} will call you shortly to understand what you are looking for. You can also pick a time to visit.

Demo project, not for sale. Photo is representative.
```

Buttons, in this order: quick reply `See all projects`; website `Book a visit` with `https://real-estate.amuwacorporation.com/visit/{{1}}`.

**fms_projects_cards** (Marketing, English, carousel with 4 image cards)

```text
Hi {{1}}, here are our four projects in Navi Mumbai and Panvel. Swipe to see them, then pick a time to visit the one you like.

Reply STOP if you don't want these messages.
```

Cards in this order: Kharghar Horizon Residency, Saffron Square, Karnala Ridge Villas, Altair Sky Residences. Card texts and photos are those in the project file `whatsapp-carousel/templates-to-submit.md`. Each card has two website buttons: `View project` with that project's page, then `Book a visit` with `https://real-estate.amuwacorporation.com/visit/{{1}}`.

An approved link cannot be changed without a new approval, so this address is final once submitted.

## Alternatives Considered

### Alternative A: A plain link, where people type their name and number

*   **Pros**: less to build, and nothing private in the link.
*   **Cons**: more typing, and the CRM cannot tell who opened the page.
*   **Reason for Rejection**: Rejected by author: the approved plan has a personal link. The form stays as the page's fallback.

### Alternative B: The project's name in the link, with one code per lead

*   **Pros**: the address is easier to read.
*   **Cons**: each new project needs its name fixed in code and in the template.
*   **Reason for Rejection**: one code for each lead and project gives all cards the same address, and new projects need no code. This was decided while drafting.

### Alternative C: Send the cards at once

*   **Pros**: no waiting job.
*   **Cons**: WhatsApp may show the cards before the thank-you.
*   **Reason for Rejection**: the order is part of how the demo looks.

### Alternative D: Quick-reply buttons on the cards, answered by the bot

*   **Pros**: the bot knows who tapped, and booking stays in the chat.
*   **Cons**: there is no page.
*   **Reason for Rejection**: Rejected by author: the owner wants a separate booking page.

### Alternative E: The booking form on the existing project pages

*   **Pros**: it works today.
*   **Cons**: the pages are long, and the form shows only the next 10 free hours.
*   **Reason for Rejection**: Rejected by author: the owner wants a small, separate page.

### Alternative F: The panel's automation sends the pictures

*   **Pros**: possible if the direct route refuses them.
*   **Cons**: the CRM's WhatsApp visit chat works only on the direct route.
*   **Reason for Rejection**: kept only as a way out if the hand test fails.

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Privacy**: someone with a forwarded link can book a visit in the lead's name. They cannot see the full name, number or any other data. The confirmation goes to the lead's own phone, so the lead would notice.
*   **Abuse**: opening is limited to 60 and booking to 5 a minute per internet address, as on the project pages.
*   **Accessibility**: works at 360 px, by keyboard and with a screen reader. Text contrast meets WCAG AA.
*   **Rollout**: three pull requests, each with its own live-update file and rollback steps. Nothing new is sent until the template entries are added.
    1.  Booking page, links, photos and e-mail design. No approval needed.
    2.  Photo message, after the hand test.
    3.  Project cards, after the hand test.
*   **Rollback**: remove a template entry to stop the photo message or the cards. Cards already waiting are then dropped. The e-mail design goes back by running the previous function again.

### Future Improvements

*   **Record "View project" taps**: only "Book a visit" openings are recorded now.
*   **Real projects**: a new cards template with RERA numbers, a daily limit, night hours and customers' agreement.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

### Target Files to Create/Modify

#### Pull request 1: booking page, links, photos and e-mails

1.  `supabase/migrations/20261224000100_visit_links.sql` (Create)
    *   `projects`: add `photo_url` (https only, up to 500 characters) and `photo_note` (up to 200), both optional. `messaging_connections`: add `site_url` (https only, optional).
    *   Table `private.visit_links`: `code` (key), `lead_id` and `project_id` (removed with their lead or project, unique together), `expires_at`, `opened_at`.
    *   `private.visit_link(lead, project)`: returns the current code. Makes one if there is none, and lets it work for another 30 days.
    *   `public.open_visit_link(code)`: returns `ok`, `expired` or `unknown`. `ok` has the project's public facts, first name, last two digits, free times from `private.visit_slots`, and any coming visit. `expired` has only the project's facts and id. The first `ok` writes the history line.
    *   `public.book_visit_link(code, slot)`: takes a lock on the phone number, checks for a coming visit on any lead with that number, finds or makes the lead with `private.chat_lead`, gives a new lead the same owner, then calls `private.book_visit` as a public booking marked "WhatsApp". A repeat of the same booking answers "booked" again. When there are no free times, it leaves one task.
    *   Only the two public functions may be called without sign-in. Every other new function and the table are closed.
2.  `supabase/migrations/20261224000200_email_design.sql` (Create)
    *   `private.email_html(...)`: table-based HTML with inline styles, 600 px wide, all values escaped, links only to https addresses.
    *   `private.message_content`: copied from its newest version, plus which button each message has.
    *   `private.send_message`: copied from its newest version. Only the e-mail's HTML line changes.
3.  `supabase/tests/visit_links.test.sql` (Create): unknown, expired and working codes; no full name or number in any answer; booking for the own project and another project; same salesperson; one visit per phone number; full hour; double tap; "Not a fit"; no access to the table.
4.  `supabase/tests/lead_access_speed.test.sql` (Modify): the two new functions a visitor may call. The e-mail checks are in `visit_links.test.sql`; the existing message tests pass unchanged.
5.  `apps/api/src/booking/controller.ts` (Modify): `openVisitLink` and `bookVisitLink`. They accept only a 32-character code and a slot.
6.  `apps/api/src/app.ts` (Modify): `POST /api/v1/visit/open` (60 a minute) and `POST /api/v1/visit/book` (5 a minute).
7.  `apps/api/test/app.test.ts` (Modify): both routes and bad input.
8.  `apps/admin/app/visit/[code]/page.tsx` (Create): the public route, hidden from search engines, and with no referrer so the code is not passed to other sites.
9.  `apps/admin/src/views/visit/VisitPage.tsx` (Create): the page and its states. The normal form uses the existing `useLandingSlots`, `bookVisit` and `phoneE164`.
10. `apps/admin/src/views/visit/VisitPage.test.tsx` (Create): every row of the state table above.
11. `apps/admin/src/views/landing/shared.tsx` (Modify): share the existing grouping of times by day. No change on the project pages.
12. `apps/admin/proxy.ts` (Modify): add `visit` to the pages open without sign-in. The existing test finds every new customer page by itself.
13. `apps/admin/public/message-photos/` (Create): the four 1200 x 628 photos.
14. `docs/STATUS.md`, `docs/design/SCREEN_INVENTORY.md`, `docs/design/DESIGN_PROGRESS.md` (Modify): the new page and what is live.

#### Pull request 2: photo message

15. `supabase/migrations/20261224000300_enquiry_photo.sql` (Create): `private.send_message` gets the image header and link button for the welcome message, with the rules in section 3. `private.whatsapp_message` no longer makes a "Customer replied" task for the exact words "See all projects". The tap stays in the lead's history.
16. `supabase/tests/enquiry_photo.test.sql` (Create): turned on, turned off, no photo, test only, guessed project, simulated mode, and the exact request that passed the hand test.

#### Pull request 3: project cards

17. `supabase/migrations/20261224000400_project_cards.sql` (Create)
    *   Table `private.project_cards_due` (`lead_id`, `created_at`).
    *   `private.journey_new_lead`: adds the row after the existing steps. Imports are recognised by the setting `import_leads` already uses.
    *   `private.project_cards_tick` and an every-minute job, with the rules in section 4.
    *   `private.message_content` and `private.send_message`: the cards message.
    *   `private.messages_tick`: no later try for cards after 5 minutes.
    *   `private.whatsapp_status`: for cards, the history line says they were not delivered and the first message still stands.
18. `supabase/tests/project_cards.test.sql` (Create): order, 5-minute limit, once per phone, imports, quiet leads, STOP, booked visit, test phones, turned off while waiting, and two runs sending once.

#### Outside the repository

19. `/mnt/project-files/backend/33-…`, `34-…`, `35-…` (Create): one live-update file per pull request, with a check that the one before has run. File 33 also fills in the four photo links, the notes and the site address.
20. `/mnt/project-files/demo-polish/turn-on-photo-and-cards.sql` and `check-one-lead.sql` (Create): the first adds the two template entries, marked test only. The second shows what was sent to a test lead, what arrived and why not.

### Verification Plan

*   **Compilation/Build**: `npm run typecheck`, `npm run build`.
*   **Unit Tests**: `npm test`.
*   **Database tests**: `npm run test:db`.
*   **Static Analysis & Linting**: `npm run lint`.
*   **Looks**: the booking page at 360, 390 and 1280 px, and the e-mail in Gmail on a phone.
*   **By hand, by the owner**: send one photo message and one set of cards from the panel's sending address to a team phone. Then run CUJ 1 once on a phone like the client's.
*   **Done when**: CUJ 1 to 4 pass on test phones.

--------------------------------------------------------------------------------

*Drafted with EGM*
