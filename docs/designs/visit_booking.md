# Site-visit booking from WhatsApp, landing pages and Crocodial calls (client demo)

*   **Author:** Supriya Gupta (aistudio-hash)
*   **Status:** Proposed (revised after review)
*   **Date:** 2026-12-21

--------------------------------------------------------------------------------

## Overview

This design lets a buyer book a site visit from the places they talk to us, and keeps the CRM as the one record of every visit and every lead's status. The places are:

*   **WhatsApp:** the chatbot that already runs in the company's WhatsApp automation panel.
*   **The project landing pages:** a chat window on every landing page that answers questions about that project and books a visit in the chat, plus a time picker in the visit form.
*   **Crocodial calls:** while on the call, the salesperson books the visit on the CRM's visits screen.

The panel's chatbot does the chatting. The CRM decides which times are free, makes the booking, and changes the lead's status from what the buyer says in the chat.

The work is sized for a **client demo**: it must show the full journey working end to end, safely, on test phones. It is not yet tuned for high traffic or abuse.

### Terms used in this document

*   **The panel:** the third-party WhatsApp automation service the company already uses. It holds the WhatsApp number, the inbox salespeople reply from, and a no-code chatbot builder. Its builder has an "External API Call" step that can call a web address and read the answer. See `/mnt/project-files/pitch-demo/whatsapp-automation-spec.md`.
*   **Crocodial:** the phone app salespeople call buyers from. The CRM already pulls its call logs every 10 minutes. This design does not change it.
*   **Endpoint:** a web address the CRM answers on. A **public endpoint** needs no sign-in and is protected by a secret or a rate limit instead.
*   **Slot:** one hour, on the hour, at one project. A slot holds at most 2 visits.
*   **Owner:** the salesperson a lead belongs to. A visit's **host** is the person who shows the buyer round. For every booking in this design, the host is the lead's owner unless the salesperson picks someone else on the screen.
*   **Stage** is where a lead is in the sales journey: New (`acquisition`), Contacted (`awareness`), Qualifying (`qualification`), Site visit (`site_visit`), and later stages. **Fit** (`qualification` column, shown as "Not a fit" when `not_qualified`) is a separate tag. **Communication status** is a third field, for example "Call back requested".

## The Problem

Today a buyer who wants to see a project runs into four failures, all confirmed by the owner:

1.  **Buyers don't get a reply.** A WhatsApp message from a number the CRM doesn't know is saved and then ignored. A message from a known number only creates a task, which waits for a person.
2.  **Visits agreed on WhatsApp never reach the CRM.** A time agreed in a chat stays in the chat.
3.  **Visit times clash.** The CRM has no limit per hour, so two buyers can be booked into the same hour with the same host. The only lock today is per lead, so even with a limit, two buyers booking the last place at the same moment would both get it.
4.  **Lead status doesn't follow the conversation.** Only the AI call records a result (interested, call back, not interested). What a buyer says to the chatbot changes nothing in the CRM.

The landing pages also can't book a real time. Their form offers only "This weekend", "Next week" or "Just send the prices".

## Goals

*   **One booking path.** Every booking made from the CRM screen, by the AI call, by the WhatsApp chatbot and from a landing page goes through one database function. No booking made through that function puts a 3rd visit in a slot, even when two people book at the same moment.
*   **Visit hours for public booking.** The chatbot and the landing pages offer only whole hours from 10 AM to 5 PM (the last start), India time, every day, at least 1 hour ahead, for the next 7 days, with at most 2 visits per slot. The CRM screen and the AI call keep today's time rules and only gain the 2-per-hour limit.
*   **Refusals are reported.** When a booking is refused (slot full, outside hours, lead already has a visit, lead marked Not a fit):
    *   on WhatsApp and the landing page, the buyer is told why and offered the next free times;
    *   on the CRM screen, the salesperson sees "That hour already has 2 visits";
    *   for the AI call, the lead's owner gets a task.
*   **WhatsApp booking.** In the panel chatbot, a buyer can see free times for a project, pick one, and get a confirmation. The visit appears in the CRM as "Booked via WhatsApp".
*   **Status from the chat.** When the chatbot reports that the buyer is interested, wants a call back, is not interested, has a budget or location mismatch, gave a wrong number, or bought elsewhere, the lead's stage, fit, communication status and next task change at once, as listed in Technical Plan §5.
*   **A buyer who books or reports a result on WhatsApp becomes a lead.** They get the chatbot's reply, but **not** the welcome template, the welcome e-mail or an automatic AI call.
*   **Booking from a Crocodial call.** The salesperson books on the visits screen during the call. The 2-per-hour limit protects that booking too.
*   **Landing page chat and booking.** Every landing page has a chat window for its project. It answers questions about price, location, amenities and possession from the project's data in the CRM, and books a visit inside the chat: it shows the free times as buttons, asks for name and phone, and confirms. The visit form also offers real free times.
*   **A confirmation for every visit.** Each new visit gets its own confirmation, including a second visit booked after a cancellation.
*   **Demo-safe.** All sending stays in the existing sending modes: Simulated, or Test numbers. Leads made by these new paths are never "entered by hand", so the "live for typed leads" switch never applies to them. They only ever reach phones on the test list.

## Non-Goals

*   Changing Crocodial itself.
*   A WhatsApp chatbot built inside the CRM. The panel's chatbot is used.
*   A booking link sent to the buyer. The salesperson books on the screen during the call instead.
*   Rescheduling. To change a visit, cancel it, then book again.
*   Reading typed times such as "Saturday 11 baje". The buyer picks a listed time. Anything else becomes a task, as today.
*   Per-project visit hours, closed days, and checking one host's diary across projects.
*   Visit hours on the CRM screen and for AI calls.
*   Visit reminders (the day before, and 2 hours before). Built later, in `20261222000100_visit_reminders.sql`.
*   Spam limits, AI spend caps, and phone confirmation for anonymous landing page bookings.
*   AI answers for questions the existing keyword assistant can't match.
*   Hindi templates. The approved English templates are used. The panel chatbot can reply in Hindi or Hinglish on its own.
*   Result buttons for salespeople after Crocodial calls, and an end-of-day list of calls without a result.
*   Bringing chats typed by hand in the panel inbox into the CRM.

## Open Questions

All three go to the panel's vendor. The design works whatever the answers are.

*   **Buttons from an API answer:** can the panel chatbot turn the answer of an "External API Call" into a list of buttons? If not, the bot sends the ready-made `text` (a numbered list) and the buyer replies with a number.
*   **Slow or failed calls:** what does the panel chatbot do when our endpoint is slow or returns an error? The plan assumes it follows a fallback branch, which hands the buyer to a person.
*   **Handover:** can a hand-off to an agent also make an "External API Call", so the CRM knows a person has taken over? Until then, the CRM is not told.

Settled while drafting:

*   **Which project an unknown buyer is about:** the chatbot asks the buyer to pick a project first. If it sends a name the CRM doesn't know, the CRM answers with the list of project names (§4).
*   **Who owns a lead that starts on WhatsApp:** the same rule as landing page leads, `private.assign_captured(business)`.

## Critical User Journeys (CUJs)

### CUJ 1: Buyer books on WhatsApp

*   **Given**: The buyer has never contacted us. The panel chatbot is connected to the CRM, and the business is in Test numbers mode with the buyer's phone on the test list.
*   **When**: The buyer messages "Hi", picks "Aaranya Residences", taps "Book a visit", and then picks "Sat 26 Dec, 11 AM".
*   **Then**:
    *   A lead exists with source WhatsApp, the name from the chat (or "WhatsApp customer"), and an owner. No welcome template, welcome e-mail or AI call was sent.
    *   It has a visit at 11 AM, "Booked via WhatsApp".
    *   The stage is Site visit.
    *   The buyer gets the chatbot's "booked" sentence at once, and the visit confirmation template shortly after.
    *   The 11 AM slot now shows 1 of 2 places taken.

### CUJ 2: Slot fills while the buyer is choosing

*   **Given**: The 11 AM slot has 1 place left. Two buyers are looking at it.
*   **When**: Both pick 11 AM within the same second.
*   **Then**:
    *   One booking succeeds.
    *   The other buyer is told the time was just taken and offered the next free times.
    *   The slot never holds 3 visits.

### CUJ 3: Chat changes the lead's status

*   **Given**: A lead in stage Contacted is chatting with the panel bot. The panel is set up not to forward messages its bot handled to the CRM's reply endpoint (see the setup guide), so the chat doesn't also create "Customer replied" tasks.
*   **When**: The buyer taps "Call me later".
*   **Then**, at once:
    *   The lead's timeline shows "WhatsApp chat: asked for a call back".
    *   The communication status is "Call back requested".
    *   The owner gets a call-back task due tomorrow.

### CUJ 4: Salesperson books during a Crocodial call

*   **Given**: A salesperson is on a Crocodial call with a buyer. The 4 PM slot at Aaranya already has 2 visits.
*   **When**: The salesperson opens Site visits in the CRM, picks the lead, and tries 4 PM, then 5 PM.
*   **Then**:
    *   At 4 PM the dialog says "That hour already has 2 visits. Pick another time."
    *   At 5 PM the visit is booked "Booked via Executive", and the buyer gets the confirmation.

### CUJ 5: Buyer books from the landing page

*   **Given**: A buyer is on the Altair landing page.
*   **When**: The buyer opens the chat window, asks "What is the price of a Sky Residence?", taps "Book a visit", picks a free time, and types their name and phone.
*   **Then**:
    *   The chat answers from the project's unit prices in the CRM.
    *   The chat shows only that project's free times.
    *   A lead is created, or matched by phone and project.
    *   A visit is booked "Booked via 3D website".
    *   The buyer sees the confirmation on the page, and gets the confirmation template on WhatsApp.
    *   No AI call is placed.

### CUJ 6: AI call agrees a time in a full slot

*   **Given**: The 4 PM slot is full.
*   **When**: The AI call's final report says the buyer agreed to come at 4 PM.
*   **Then**:
    *   No visit is created.
    *   The owner gets a task: "AI call agreed Sat 26 Dec 4 PM, but that hour is full. Offer another time".

## Technical Plan (Architecture)

### Shape of the system

```text
 WhatsApp buyer               Landing page buyer             Salesperson (on a Crocodial call)
      |                              |                                  |
      v                              v                                  v
 Panel chatbot                Landing page (React)               CRM visits screen
 "External API Call"                 |                                  |
      |                              |                                  |
      v                              v                                  v
 +---------------- Hono API: public endpoints ----------------+   signed-in API
 | /hooks/whatsapp/:id/:secret/slots | /book | /result         |   (unchanged)
 | /landing/:projectId/slots | /landing/:projectId/book        |        |
 +-----------------------------+------------------------------+        |
                               | database functions, each checking      |
                               | a secret or a project id               |
                               v                                        v
 AI call report --> ai_call_book_visit --> private.book_visit <-- schedule_site_visit
                                                 |
                                                 | lead lock -> slot lock -> count -> insert
                                                 v
                                 visit confirmation, one per visit

 Panel chatbot /result --> private.apply_contact_result (shared with AI calls)
                           --> stage, fit, communication status, task
```

### 1. Visit hours (public booking only)

One rule for every project, in one database function `private.visit_slots(project, from, days)`:

*   It lists each whole hour from 10:00 to 17:00 India time (17:00 is the last start), every day, for the next 7 days.
*   Each slot has `taken`: the number of the project's visits in that hour with status scheduled or confirmed, counted on the hour in India time. A slot holds 2.
*   A slot is **free** when `taken < 2` and it starts at least 1 hour from now.

The public endpoints offer the next 10 free slots in time order. The hours and the limit are constants in this one function, marked `shortcut: one rule for all projects, move to a per-project settings row when a client asks for different hours`.

### 2. One core booking function

`private.book_visit(lead, project, at, host, booked_via, actor_name, title, public)` does the whole booking. It returns a result code instead of raising an error. The steps run in this order, so that a check can never be passed by two bookings at once:

1.  **Checks that need no lock:**
    *   `not_a_fit`: the lead's fit is Not a fit.
    *   Only when `public` is true: `outside_hours` (not a whole hour from 10:00 to 17:00 India time) and `too_soon` (less than 1 hour from now).
2.  **Lead lock:** `pg_advisory_xact_lock(hashtext('visit:' || lead))`, the same lock `schedule_site_visit` takes today. One buyer double-tapping waits here.
3.  **Repeat and existing visit:**
    *   If the lead already has a scheduled visit at this project in the same hour, return `booked` with that visit. A retry from the panel then succeeds instead of failing.
    *   Otherwise, if the lead has any upcoming visit, return `has_visit`.
4.  **Slot lock:** `pg_advisory_xact_lock(hashtext('slot:' || project), <hour number>)`, where the hour number is the start of the hour in India time, counted in hours since 1970. Every time inside one hour gets the same lock, whatever the session's time zone.
5.  **Count** the scheduled and confirmed visits in that project and hour. If 2 or more, return `slot_full`.
6.  **Write:** insert the visit, write the timeline line, and move the stage to Site visit if it is earlier. Return `booked` with the visit id.

Every path takes the lead lock before the slot lock, and holds at most one of each, so two bookings can't wait on each other forever.

**Timeline line.** `book_visit` writes it, with the title and actor name its caller passes: the screen keeps today's "Site visit booked for <date> at <time>" with the signed-in person, the AI call keeps "Site visit booked on the AI call for …" with actor "AI call", and the chatbot and landing page pass "WhatsApp chatbot" and "Landing page".

Who calls it:

*   **`public.schedule_site_visit`** (CRM screen) keeps its exact signature and grants, so the API and the admin's other screens need no change. It keeps its permission and field checks, then calls the core with `public = false`. Refusals become errors with hints:
    *   `has_visit` keeps today's wording and hint `FIELD:leadId`;
    *   `not_a_fit` keeps hint `NOT_A_FIT`;
    *   `slot_full` gets the new hint `SLOT_FULL`, which the visits API turns into a 409. The error can't carry free times, so the dialog shows the message and the salesperson picks another time.
*   **`private.ai_call_book_visit`** (the trigger on AI call reports) stops inserting directly and calls the core with `public = false` and `booked_via = 'AI call'`. The trigger fires twice per call, once on the live report and once on the final one, so:
    *   `booked`: done, as today.
    *   `has_visit`: nothing, as today.
    *   `slot_full` or `not_a_fit`: an owner task, only on the final report (`result = 'applied'`). Example: "AI call agreed Sat 26 Dec 4 PM, but that hour is full. Offer another time".
    *   Its catch-all for unexpected errors stays as it is.
*   **The chatbot and landing page functions** (§4 and §6) call it with `public = true`.

Today, the moment a limit exists, an AI-call booking into a full hour would be dropped with no trace. The task above is what prevents that.

**Known limit:** a path that writes `site_visits` without calling the core skips the limit. After this change no such path remains. A comment on the table says so. A database trigger as a backstop was considered and rejected (Alternative B).

### 3. A confirmation for every visit

Today a message type goes to a lead only once, ever. The rule lives in two places that change together, in the same migration:

*   the unique index `messages_once_idx (lead_id, channel, template)`;
*   the early "already sent" check in `private.send_message` (latest version in `supabase/migrations/20261217000200_live_for_typed_leads.sql`).

The change:

*   `messages` gets a nullable `site_visit_id` column that is deleted with its visit.
*   The index becomes two:
    *   messages not tied to a visit stay once per lead, channel and template;
    *   visit messages are once per visit, channel and template, so a retry never sends twice, and WhatsApp and e-mail don't block each other.
*   The visit trigger passes the visit id. A second visit after a cancellation is a new visit, so it gets its own confirmation.

### 4. The panel chatbot's three endpoints

These sit under the secret WhatsApp address the panel already uses (`/api/v1/hooks/whatsapp/:id/:secret`). The secret is checked as a hash in the database, exactly as `receive_whatsapp_event` does today, so no new secret is needed.

| Endpoint | Panel sends (JSON) | CRM answers (JSON) |
|---|---|---|
| `POST …/slots` | `phone`, `project` (name or id) | `result`, `project`, `slots: [{id, label}]`, `text` |
| `POST …/book` | `phone`, `name` (optional), `project`, `slot` (an `id` from `/slots`) | `result`, `text`, `slots` (next free times, when not booked) |
| `POST …/result` | `phone`, `project` (optional), `result`, `note` (optional) | `result`, `text` |

*   A slot `id` is its start time (ISO 8601). A `label` looks like "Sat 26 Dec, 11 AM".
*   **Every answer carries `text`**, a sentence the bot can send as it is. The bot works even if the panel can't build buttons from a list.
*   **Answers come within 5 seconds.** Each endpoint is one database call. It never waits on WhatsApp, the AI or e-mail. The confirmation goes out afterwards through the existing message queue.

**Result codes and the `text` for each:**

| Endpoint | `result` | `text` (example) |
|---|---|---|
| `/slots` | `slots` | "Free visit times at Aaranya Residences: 1. Sat 26 Dec, 11 AM 2. … Reply with a number." |
| `/slots`, `/book` | `no_slots` | "There are no free visit times in the next 7 days. A salesperson will call you to fix a time." |
| any | `unknown_project` | "Which project would you like to visit? Aaranya Residences, Altair, …" (also `projects: [names]`) |
| `/book` | `booked` | "Your visit to Aaranya Residences is booked for Sat 26 Dec, 11 AM. See you there!" |
| `/book` | `slot_full` | "Sorry, Sat 26 Dec, 11 AM was just taken. Free times: 1. … Reply with a number." |
| `/book` | `outside_hours`, `too_soon` | "That time isn't available. Free times: 1. … Reply with a number." |
| `/book` | `has_visit` | "You already have a visit booked for <label>. To change it, ask to talk to our team." |
| `/book` | `not_a_fit` | "Thank you. Our team will get in touch with you." |
| `/result` | `applied` | "Thanks, we've noted that." |
| any | `invalid` | "Sorry, something went wrong. Please try again." |

HTTP status: 401 with `{result: "refused"}` for a bad secret; 400 with `result: "invalid"` and `text` for a body that fails validation; 200 for everything else.

**Making the lead.** `/slots` never creates a lead, so a buyer who only looks makes none. `/book`, and `/result` with a project, create the lead for an unknown phone through the existing `private.capture_row`, which already normalises the phone, checks the fields and locks per phone:

*   It uses a per-business lead source named "WhatsApp", so the lead's source is WhatsApp and its owner comes from `private.assign_captured`.
*   A missing or too-short name becomes "WhatsApp customer".
*   The call runs with a new quiet flag (`fms.quiet`) set, and cleared right after. The new-lead journey checks the flag and skips the welcome template, the welcome e-mail and the AI call.
*   `/result` with no project uses the newest lead for that phone in the business. If there is none, it answers `invalid`.

**Trace.** Each call writes one row to `whatsapp_events`. Its `result` check gains `slots`, `booked`, `not_booked` and `invalid`. For `not_booked`, the `error` column holds the code, for example `slot_full`. `/result` uses the existing `applied`.

### 5. Status from chat results

`private.apply_ai_call` is split. The stage, fit, communication and task part moves into `private.apply_contact_result(lead, result, channel, note)`, used by AI calls and the chatbot. Each caller still writes its own timeline line:

*   AI calls: unchanged (kind `ai_call`, actor "AI calling", "AI call: <label>", with the call details).
*   Chatbot: kind `whatsapp`, actor "WhatsApp chatbot", title "WhatsApp chat: <label>", body = `note`.

What each result does. "Today" means AI calls already do this, and keep doing exactly this.

| Result | From | Stage | Fit / reason | Communication | Owner task (due) |
|---|---|---|---|---|---|
| `interested` | AI, chat | New or Contacted → Qualifying, unless Not a fit (today) | — | — | "<AI call/WhatsApp>: interested. Propose a site visit" (today) |
| `call_back` | AI, chat | New → Contacted (today) | — | chat only: "Call back requested" | "<…>: asked to be called back" (tomorrow) |
| `not_interested` | AI, chat | New → Contacted (today) | — | — | "<…>: not interested. Confirm before closing" (today) |
| `unknown` | AI only | — | — | — | "AI call: outcome unclear. Listen to the recording" (today) |
| `budget_mismatch`, `location_mismatch` | chat | New → Contacted | reason saved in `requirements.closeReason` | — | "WhatsApp: budget doesn't match. Keep for another project?" (today) |
| `wrong_number`, `bought_elsewhere` | chat | — | Not a fit; reason saved | — | none |

AI calls keep their exact behaviour. The only additions are the chat rows and the chat-only communication change.

### 6. Landing pages

*   **Time picker.** The visit form loads `GET /api/v1/landing/:projectId/slots`, which answers `{slots, facts}`. The buyer picks a time, and the form posts name, phone, home and slot to `POST /api/v1/landing/:projectId/book`.
    *   That function finds the project's "3D website" lead source as `capture_landing_lead` does, and calls `private.capture_row` under the quiet flag. It then books with `booked_via = '3D website'`.
    *   A lead the booking makes gets the visit confirmation but no AI call, because the visit is already booked. A repeat buyer gets no "enquire again" AI call either.
    *   If a new lead's booking is refused, the page shows the free times, and the owner gets a task: "Landing page: wanted a visit, none booked yet. Call back" (today). A buyer who leaves the page is therefore still followed up.
*   **"Just send the prices"** stays and posts to today's enquiry endpoint, unchanged.
*   **Chat window.** Every landing page shows a "Chat with us" button that opens a small chat for that page's project. It is the same on all four pages (one shared component, coloured by the page's own colours).
    *   A typed question is answered by the existing `assistantAnswer` (below). An answer that suggests a visit, or the "Book a visit" button in the chat, starts booking.
    *   Booking in the chat: the chat shows the next free times as buttons, then asks for name, phone and e-mail (optional, so the confirmation can go there too), then posts to the same `POST /api/v1/landing/:projectId/book` as the form. It shows the "booked" message, or the free times again on a refusal.
    *   Nothing new is needed in the database or the API: the chat uses the two landing endpoints above.
*   **Assistant facts.** The same slots answer carries `facts`: the project's name, locality, city, possession, RERA number, amenities, and unit types with carpet area, price and homes available. These come from the CRM's `projects` and `unit_types` tables, so the assistant answers from what the developer entered. The page shows the existing `assistantAnswer` over these facts, with its "loan" answer removed (loan questions go to the sales team).

### 7. New values

*   `site_visits.booked_via` gains `WhatsApp`. Landing bookings reuse the existing `3D website`.
*   `lead_sources.name` gains `WhatsApp`. Each business gets one WhatsApp lead source, made the first time the chatbot creates a lead. Its secret is the hash of a random value nobody keeps, because the chatbot uses the WhatsApp hook's secret instead.
*   `leads.source` is free text, so it needs no database change. `LEAD_SOURCES` and `LeadSource` in `packages/shared` gain `WhatsApp`.
*   The admin labels and shared types change in the first phase, before anything writes the new values.

### 8. Risks and mitigations

| Risk | Mitigation |
|---|---|
| The panel can't build buttons from our answer, or times out | Every answer carries `text`. The bot shows a numbered list, and on a timeout follows its fallback branch to a person. |
| Anyone can book on a public landing page | Accepted for the demo. The per-IP rate limit is 5 a minute, and messages only go to test numbers. |
| The chatbot secret travels in the address | Existing practice for this hook. It is checked as a hash and can be replaced from Settings. |
| A future path writes `site_visits` directly and skips the limit | A comment on the table. A database trigger was rejected (Alternative B). |
| The free times shown are stale by the time the buyer picks | `book_visit` checks again under the slot lock and offers fresh times. |
| Chatbot taps also arrive at the reply endpoint and create "Customer replied" tasks | Setup: the panel doesn't forward messages its bot handled. |
| A demo phone that messages first gets a surprise AI call | The quiet flag, tested in pgTAP. |
| An unexpected error inside the AI-call booking trigger | Logged as a warning, as today. Accepted for the demo. |

## Alternatives Considered

### Alternative A: A slot table with a counter

*   **Pros**: Listing free times is one quick read per slot.
*   **Cons**: Every cancel and no-show must also lower the counter. If one path forgets, the counter drifts, and a slot looks full when it isn't, or free when it's full. It adds a table and its upkeep.
*   **Reason for Rejection**: The lock in the booking function (the chosen design) gives the same guarantee with no stored counter to keep right. Counting at most 2 rows is cheap.

### Alternative B: The limit as a trigger on the visits table (alone, or as a backstop to the chosen design)

*   **Pros**: No path can skip it, including future imports and scripts.
*   **Cons**:
    *   A refusal arrives as an error that every caller must catch, and the AI-call trigger would need to tell it apart from other errors.
    *   Many existing pgTAP tests insert visits directly as setup data, and would start failing on hours they fill.
    *   As a backstop, the limit would live in two places that must agree.
*   **Reason for Rejection**: All writes go through one function after this change, so the trigger's extra safety doesn't justify the broken test setup and the duplicated rule.

### Alternative C: A new WhatsApp chatbot built inside the CRM

*   **Pros**: The CRM would control every reply, and the bot's rules could be tested.
*   **Cons**: The CRM can only ask the panel to send fixed templates, so free-text replies may not be possible. Moving to Meta directly would likely take the number off the panel and cut off the inbox the salespeople use.
*   **Reason for Rejection**: The panel already has a chatbot, and its "External API Call" step can call the CRM.

### Alternative D: Keep slot and status rules inside the panel's chatbot

*   **Pros**: No new CRM endpoints.
*   **Cons**: The rules would live in a tool the CRM can't test. The landing page and the salespeople would follow different rules, and clashes would return.
*   **Reason for Rejection**: Clashes are the problem being solved. The panel bot only asks the CRM and reports to it.

### Alternative E: A separate "last result" status field on the lead

*   **Pros**: One obvious place to read the latest result.
*   **Cons**: A lead already has a stage, a fit tag, an automation status, a communication status and a follow-up cycle. Another status would duplicate them.
*   **Reason for Rejection**: Chat results reuse the AI call's existing step, which already changes the stage and the task.

### Alternative F: Let the bot read typed times ("Saturday 11 baje")

*   **Pros**: Buyers can type freely.
*   **Cons**: Reading Hindi and Hinglish dates well is a large job, and mistakes would book the wrong time.
*   **Reason for Rejection**: A listed choice is exact and enough for the demo. Anything else becomes a task, as today.

### Alternative G: Hold a slot for a few minutes while the buyer decides

*   **Pros**: A buyer never sees "just taken".
*   **Cons**: Needs holds that expire, cleanup, and another state to show.
*   **Reason for Rejection**: At demo volume, checking again at the moment of booking and offering fresh times is enough.

### Alternative H: A booking link the salesperson sends during the call

*   **Pros**: The buyer picks a time on their own phone.
*   **Cons**: A new table, tokens, a public page, a template Meta hasn't approved yet, and a public route the admin's static build can't serve as it is.
*   **Reason for Rejection**: Booking on the visits screen during the call already works and is protected by the same limit. The link can come later.

### Alternative I: Ask "How did your call go?" after each Crocodial sync

*   **Pros**: Captures salesperson call results without changing Crocodial.
*   **Cons**: The call log arrives up to 10 minutes late, when the salesperson is on the next call.
*   **Reason for Rejection**: Too late to be useful. Result buttons on the lead page come later.

### Alternative J: An AI model behind the landing page chat

*   **Pros**: Answers questions the keyword assistant can't match.
*   **Cons**: Needs a model, its cost and limits, and checks that it answers only from project data.
*   **Reason for Rejection**: For the demo, the chat window uses the existing keyword `assistantAnswer`, which answers only from project data and hands anything else to a person. A model can replace it later behind the same chat window.

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Security:**
    *   The chatbot endpoints use the existing WhatsApp hook id and secret, which the database checks as a hash.
    *   Landing page booking reuses the per-IP rate limit (5 a minute, as the enquiry form).
    *   Only the new public functions are granted to `anon`, and each checks a secret or an existing project.
    *   The landing `facts` are what the landing page already shows publicly: no lead, owner or business data.
*   **Speed:** every public endpoint is one database call and answers within 5 seconds, so the panel's call doesn't time out.
*   **Sending:** stays in Simulated or Test numbers mode. These leads are never entered by hand, so they can't reach a real buyer.
*   **Rollout and rollback:**
    *   Two migration files, each with a rollback note at the top (house style).
    *   Messages rollback: mark the extra visit confirmations as `skipped`, then restore the old index.
    *   `booked_via` rollback: change `WhatsApp` to `Executive` first.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

Five phases. Each phase ends with a check that must pass before the next starts. Every new database rule gets a pgTAP test (repository rule, `AGENTS.md` 0.4). The copies for the Supabase SQL editor continue the numbering in `/mnt/project-files/backend/`.

### Phase 1: New values and the booking core

Check: `npm run db:reset && npm run test:db`, then `npm run typecheck`.

#### 1. `packages/shared/src/types.ts` and `packages/shared/src/schemas.ts` (Modify)

*   **Type / Scope**: Shared types and rules.
*   **Proposed Changes**:
    *   `SiteVisit['bookedVia']` adds `'WhatsApp'`.
    *   `LeadSource` and `LEAD_SOURCES` add `'WhatsApp'`.
    *   New `VisitSlot = { id: string; label: string }`, `ContactResult` (the result list in Technical Plan §5) and `LandingFacts`.
    *   `visitTime` is unchanged.
    *   Any admin label map keyed on `bookedVia` or source gets "WhatsApp".

#### 2. `supabase/migrations/20261221000100_visit_booking.sql` (Create)

*   **Type / Scope**: Postgres migration (booking core).
*   **Proposed Changes**:
    *   `private.visit_slots(p_project uuid, p_from timestamptz, p_days int default 7) returns table (slot_at timestamptz, label text, taken int, free boolean)`, as in Technical Plan §1.
    *   `private.book_visit(p_lead uuid, p_project uuid, p_at timestamptz, p_host uuid, p_via text, p_actor text, p_title text, p_public boolean) returns table (result text, visit_id uuid)`, with the steps in Technical Plan §2:
        *   The slot lock is `pg_advisory_xact_lock(hashtext('slot:' || p_project::text), (extract(epoch from date_trunc('hour', p_at at time zone 'Asia/Kolkata')) / 3600)::int)`.
        *   The count uses the same `date_trunc` expression.
    *   `public.schedule_site_visit(uuid, uuid, date, text, uuid)`: `create or replace` with the same signature and grants, so no new overload appears. It keeps its checks, calls the core with `'Executive'`, `public = false` and the signed-in person's name, and raises on refusals with the hints in Technical Plan §2.
    *   `private.ai_call_book_visit()`: the direct insert (`/mnt/project-files/backend/19-live-update-ai-call-books-visit.sql`, lines 57-62, and its migration) becomes the core call, with the result handling in §2. The trigger and its `live`/`applied` condition are unchanged.
    *   `site_visits.booked_via` check gains `'WhatsApp'`.
    *   `messages` gets `site_visit_id uuid references public.site_visits on delete cascade`.
    *   `messages_once_idx` is replaced by:
        *   `messages_once_lead_idx (lead_id, channel, template) where status <> 'skipped' and site_visit_id is null`;
        *   `messages_once_visit_idx (site_visit_id, channel, template) where status <> 'skipped' and site_visit_id is not null`.
    *   `private.send_message`, copied from `20261217000200_live_for_typed_leads.sql`, reads `extra ->> 'visitId'`, writes `site_visit_id` in all three of its inserts, and uses the matching key in its early "already sent" check.
    *   `private.journey_site_visit()` passes `visitId`. The trigger stays `after insert`.
    *   `private.journey_new_lead()` returns early when `current_setting('fms.quiet', true) = '1'`. Its `shortcut:` comment is updated to name the quiet exception.
    *   A comment on `site_visits`: "Insert visits only through private.book_visit (the 2-per-hour limit lives there)."
    *   Rollback note at the top.

#### 3. `supabase/tests/visit_booking.test.sql` (Create)

*   **Type / Scope**: pgTAP.
*   **Proposed Changes**:
    *   **Slots:** 8 slots a day from 10:00 to 17:00; a slot with 2 visits is not free; a slot less than 1 hour away is not free.
    *   **Refusals:** a 3rd booking in an hour returns `slot_full`, including at 11:00 and 11:30 in the same hour. With `public = true`, 09:00 returns `outside_hours` and 30 minutes from now returns `too_soon`. With `public = false`, 09:30 books. A second upcoming visit returns `has_visit`. A Not a fit lead returns `not_a_fit`.
    *   **Retries:** the same lead, project and hour twice returns `booked` both times with one visit.
    *   **Time zone:** a booking made with the session time zone set to UTC counts in the same hour as one made in India time.
    *   **Screen booking:** `schedule_site_visit` raises with `SLOT_FULL` and keeps its old error for `has_visit`.
    *   **AI calls:** into a full hour, no visit, and one owner task after the `applied` report (none after `live`). Into an existing visit, no task.
    *   **Confirmations:** with both WhatsApp and e-mail connected, a visit queues one of each; a second visit after a cancel queues its own; a repeat on the same visit queues nothing.
    *   **Quiet leads:** an insert under `fms.quiet` queues no welcome message and no AI call, and the flag is clear afterwards.

#### 4. `supabase/tests/ai_call_books_visit.test.sql`, `supabase/tests/messaging.test.sql` (Modify)

*   **Type / Scope**: pgTAP.
*   **Proposed Changes**:
    *   Any assertion that a lead gets `site_visit` only once becomes once per visit.
    *   Existing AI-call booking tests keep passing unchanged. Any test that puts a 3rd visit into one hour gets a different hour.

#### 5. `/mnt/project-files/backend/24-live-update-visit-booking.sql` (Create)

*   **Type / Scope**: Copy for the Supabase SQL editor (house practice).
*   **Proposed Changes**: The SQL of item 2, wrapped in `begin; … commit; select 'done' as result;`, with "Run after file 23".

### Phase 2: Chatbot, landing and chat-result functions

Check: `npm run db:reset && npm run test:db`.

#### 6. `supabase/migrations/20261221000200_chatbot_and_landing_booking.sql` (Create)

*   **Type / Scope**: Postgres migration (the public functions that call the core).
*   **Proposed Changes**:
    *   **`private.apply_contact_result(p_lead uuid, p_result text, p_channel text, p_note text)`**: the stage, fit, communication and task part of `private.apply_ai_call`, with the rows in Technical Plan §5. `private.apply_ai_call` keeps its update of `ai_calls` and its timeline line, then calls it with channel `'ai_call'`.
    *   **New values:** `whatsapp_events.result` check gains `'slots', 'booked', 'not_booked', 'invalid'`. `lead_sources.name` check gains `'WhatsApp'`, and a WhatsApp source row is made per business the first time it is needed.
    *   **`private.whatsapp_hook(p_hook uuid, p_secret text) returns public.messaging_connections`**: the secret check that `receive_whatsapp_event` does, split out so the three functions below share it.
    *   **`private.chat_lead(p_business uuid, p_project projects, p_phone text, p_name text, p_create boolean) returns uuid`**: finds the lead by business, normalised phone and project. When `p_create` is true and there is none, calls `private.capture_row` with the WhatsApp source, the fallback name and `fms.quiet` set, then clears the flag.
    *   **The three chatbot functions**, each `(p_hook uuid, p_secret text, p_payload jsonb) returns jsonb`, granted to `anon`. Each resolves the project by id or by name (ignoring case) within the business, writes one `whatsapp_events` row, and answers with the result codes and `text` in Technical Plan §4:
        *   `public.whatsapp_slots`: never creates a lead.
        *   `public.whatsapp_book`: calls the core with `'WhatsApp'`, the lead's owner as host, actor "WhatsApp chatbot" and `public = true`. When not booked, it adds the next 10 free slots.
        *   `public.whatsapp_result`: checks `result` against the chat list, writes the timeline line, then calls `apply_contact_result` with channel `'whatsapp'`.
    *   **Landing functions**, granted to `anon`:
        *   `public.landing_slots(p_project uuid) returns jsonb`: `{slots, facts}`, where `facts` holds only the public project and unit-type fields listed in Technical Plan §6.
        *   `public.book_landing_visit(p_project uuid, p_payload jsonb) returns jsonb`: as in Technical Plan §6.
    *   Rollback note at the top.

#### 7. `supabase/tests/chatbot_booking.test.sql` (Create)

*   **Type / Scope**: pgTAP.
*   **Proposed Changes**:
    *   **Secret:** a wrong secret returns `refused` from all three chatbot functions.
    *   **Slots:** `whatsapp_slots` with a project name returns slots and `text`, and creates no lead. An unknown name returns `unknown_project` with the project names.
    *   **Booking:** `whatsapp_book` for an unknown phone with no name creates a quiet lead (source WhatsApp, name "WhatsApp customer", an owner, no AI call) and a visit booked via WhatsApp. A full slot returns `slot_full` with free slots. Every call leaves one `whatsapp_events` row.
    *   **Chat results:** each chat result gives the stage, fit, communication and task in Technical Plan §5. `/result` with no project and no lead returns `invalid`. An unknown result returns `invalid`.
    *   **AI calls:** `apply_ai_call` gives the same stage and task as before for its four results.
    *   **Landing:** `book_landing_visit` creates the lead with no AI call and books via `3D website`. A repeat buyer gets no AI call. A refused booking for a new lead leaves the owner task. `landing_slots` returns facts and no lead data.

#### 8. `/mnt/project-files/backend/25-live-update-chatbot-and-landing-booking.sql` (Create)

*   **Type / Scope**: Copy for the Supabase SQL editor.
*   **Proposed Changes**: The SQL of item 6, with the same wrapping, and "Run after file 24".

### Phase 3: API

Check: `npm test`, then `apps/api/test/*.int.test.ts` against the local Supabase.

#### 9. `apps/api/src/booking/controller.ts` (Create)

*   **Type / Scope**: Hono controller for the public endpoints.
*   **Proposed Changes**:
    *   **Chatbot.** `whatsappSlots`, `whatsappBook` and `whatsappResult` check that the id is a UUID and the secret is 64 hex characters, as `callingController.whatsappEvent` does.
        *   The body is checked with zod: `phone` (string or number, at most 40), `name` (at most 200), `project` (at most 120), `slot` (ISO time), `result` (the chat list), `note` (at most 500).
        *   A failed check answers 400 with `{result: 'invalid', text}`. `refused` answers 401. Anything else answers 200 with the function's JSON.
    *   **Landing.** `landingSlots` and `landingBook` take `projectId` from the path. `landingBook` reuses the `capturePayload` fields, plus `slot` and `home`.

#### 10. `apps/api/src/app.ts` (Modify)

*   **Type / Scope**: Public route table.
*   **Proposed Changes**: Register, next to the existing hooks:
    *   `POST /api/v1/hooks/whatsapp/:id/:secret/slots`, `/book` and `/result` (`ipRateLimit(600)`, as the existing hook);
    *   `GET /api/v1/landing/:projectId/slots` (`ipRateLimit(60)`);
    *   `POST /api/v1/landing/:projectId/book` (`ipRateLimit(5)`).

#### 11. `apps/api/src/visits/controller.ts` (Modify)

*   **Type / Scope**: Signed-in visits endpoints.
*   **Proposed Changes**: In `fromDb`, map hint `SLOT_FULL` to 409 `SLOT_FULL` with field `time`. `NOT_A_FIT` and `FIELD:` keep their mapping.

#### 12. `apps/api/test/site_visits.int.test.ts` (Modify) and `apps/api/test/booking_hooks.int.test.ts` (Create)

*   **Type / Scope**: Integration tests.
*   **Proposed Changes**:
    *   **Screen:** a full hour gives 409 `SLOT_FULL`.
    *   **Chatbot:** a bad secret gives 401, a bad body gives 400 with `text`, and slots, book and result each work once.
    *   **Two at once:** two simultaneous `book` calls for the last place give exactly one `booked`.
    *   **Landing:** slots and book work.
    *   Each test books a time a fixed number of days ahead and cancels its visits afterwards, so re-runs don't fill the hours.

### Phase 4: Screens

Check: `npm test`, `npm run lint`, `npm run build`.

#### 13. `apps/admin/src/views/landing/shared.tsx` (Modify)

*   **Type / Scope**: Shared landing page pieces.
*   **Proposed Changes**:
    *   `VISITS` is removed. A new `VisitPicker` loads `GET /api/v1/landing/:projectId/slots` and shows the free times grouped by day, plus "Just send the prices".
    *   The form state changes from `visit: string` to `slot: VisitSlot | 'prices'`.
    *   Choosing a time posts to `/book` and shows the confirmation. On `slot_full` and the other refusals, it shows the returned free times in place.
    *   "Just send the prices" posts to today's enquiry endpoint, as now.
    *   New `LandingChat`: a "Chat with us" button that opens a chat window for the page's project. It answers typed questions with `assistantAnswer` over the `facts` from the slots answer, and books a visit in the chat (free-time buttons, then name, phone and optional e-mail, then `/book`), as in Technical Plan §6.

#### 14. `apps/admin/src/views/landing/AltairLandingPage.tsx`, `KarnalaLandingPage.tsx`, `SaffronLandingPage.tsx` (Modify)

*   **Type / Scope**: Landing pages that use the shared form.
*   **Proposed Changes**: Replace the `visit` state and its `VISITS[…]` defaults with the new `slot` state. The "prices" buttons set `'prices'`. Render `LandingChat`.

#### 15. `apps/admin/src/views/landing/HorizonLandingPage.tsx` and `HorizonLandingPage.test.tsx` (Modify)

*   **Type / Scope**: The landing page with its own form.
*   **Proposed Changes**:
    *   Its own `VISITS` and `EnquiryForm` switch to the shared `VisitPicker`. The confirmation step names the booked time.
    *   Render `LandingChat`.
    *   The test: the "prices" path posts to the enquiry endpoint as today, and picking a time posts to `/book`.

#### 16. `apps/admin/src/views/landing/ProjectLandingPages.test.tsx` (Modify)

*   **Type / Scope**: Component tests for the other three pages.
*   **Proposed Changes**: The form shows times and books. A `slot_full` answer shows the free times. The chat answers a price question from the facts, and books a visit in the chat.

#### 17. `apps/admin/src/data/website.ts` and `apps/admin/src/data/sprint7.test.ts` (Modify)

*   **Type / Scope**: Assistant answers.
*   **Proposed Changes**: Remove the "loan" branch, so loan questions get the "pass to the sales team" answer. `assistantAnswer` accepts `LandingFacts` as well as `ProjectDetail` (the fields it reads are the same). Update the test.

#### 18. `apps/admin/src/views/SiteVisitsPage.tsx` (Modify)

*   **Type / Scope**: The visits screen's `ScheduleDialog`.
*   **Proposed Changes**: On a 409 `SLOT_FULL`, show "That hour already has 2 visits. Pick another time." next to the time field, and keep the dialog open. (As built: no change was needed. The dialog already shows a server error with a `field` next to that field, and the API sends `field: 'time'`.)

#### 19. `apps/admin/src/data/repositories.ts` (Modify)

*   **Type / Scope**: Demo data layer (`SiteVisitRepository`).
*   **Proposed Changes**: The mock `schedule` refuses a 3rd scheduled or confirmed visit in the same project and hour with the same `SLOT_FULL` error, so demo mode behaves like the real one.

### Phase 5: Setup and records

Check: the manual demo run in the Verification Plan.

#### 20. `/mnt/project-files/pitch-demo/panel-chatbot-booking-setup.md` (Create)

*   **Type / Scope**: Setup guide for the panel chatbot.
*   **Proposed Changes**:
    *   Step by step for the panel's bot builder: where each "External API Call" step goes (slots, book, result), its request body, and which answer fields to map (`text`, `slots`, `result`).
    *   Turn off forwarding of bot-handled messages to the CRM's reply endpoint.
    *   The numbered-list fallback if buttons can't be built from the answer.
    *   The three vendor questions.

#### 21. `/mnt/project-files/pitch-demo/whatsapp-automation-spec.md` (Modify)

*   **Type / Scope**: Automation spec.
*   **Proposed Changes**: Add the three chatbot endpoints and their result codes to the spec, and the chat results to its status section.

#### 22. `docs/STATUS.md` (Modify)

*   **Type / Scope**: Status doc.
*   **Proposed Changes**: Record slot booking, the chatbot endpoints, landing page booking and chat results as built. Keep reminders, rescheduling and the booking link as not built.

### Verification Plan

*   **Build:** `npm run typecheck`, `npm run build`.
*   **Unit tests:** `npm test` (admin component tests and API unit tests).
*   **Database tests:** `npm run db:reset && npm run test:db` (all existing pgTAP tests plus the two new files).
*   **Lint:** `npm run lint`.
*   **Integration:** `apps/api/test/*.int.test.ts` against the local Supabase, including the two-at-once booking test.
*   **Demo run (manual, Test numbers mode):** walk through CUJs 1 to 6 with a test phone, and check on screen:
    *   the lead's source and owner;
    *   no welcome message or AI call for the WhatsApp-first lead;
    *   each visit and its "booked via";
    *   the slot count;
    *   the timeline line, communication status and task for each chat result.

--------------------------------------------------------------------------------

<!-- Provenance: Indicates initial structural drafting via EGM. -->

*Drafted with EGM. Revised after the consolidated review of 2026-12-21.*
