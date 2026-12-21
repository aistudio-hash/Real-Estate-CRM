# Site-visit booking from WhatsApp, landing pages and Crocodial calls (client demo)

*   **Author:** Supriya Gupta (aistudio-hash)
*   **Status:** Proposed
*   **Date:** 2026-12-21

--------------------------------------------------------------------------------

## Overview

This design lets a buyer book a site visit from any of the places they talk to us, and keeps the CRM as the one record of every visit and every lead's status. The places are:

*   **WhatsApp:** the chatbot that already runs in the company's WhatsApp automation panel.
*   **The project landing pages:** a slot picker and the existing question-answering assistant.
*   **Crocodial calls:** a salesperson sends the buyer a booking link during the call.

The panel's chatbot does the chatting. The CRM decides which times are free, makes the booking, and changes the lead's status from what the buyer says in the chat.

The work is sized for a **client demo**: it must show the full journey working end to end, safely, on real phones. It is not yet tuned for high traffic or abuse.

## The Problem

Today a buyer who wants to see a project runs into four failures, all confirmed by the owner:

1.  **Buyers don't get a reply.** A WhatsApp message from a number the CRM doesn't know is saved and then ignored. A message from a known number only creates a task, which waits for a person.
2.  **Visits agreed on WhatsApp never reach the CRM.** A time agreed in a chat stays in the chat.
3.  **Visit times clash.** The CRM has no visit hours and no limit per hour. Two buyers can be given the same slot. Even with a limit, the current lock is per lead, so two buyers tapping the last place at the same moment would both get it.
4.  **Lead status doesn't follow the conversation.** Only the AI call records a result (interested, call back, not interested). What a buyer says to the chatbot changes nothing in the CRM.

The landing pages also can't book a real time. Their form offers only "This weekend" or "Next week".

The proposed solution:

*   Every project gets visit hours and a limit per slot.
*   Every booking, from any channel, goes through one booking function that cannot overbook.
*   The panel's chatbot asks the CRM for free times, books through it, and reports what the buyer said. The CRM turns that into a stage change and a task.

## Goals

*   **One booking path.** Bookings made from the CRM screen, by the AI call, by the WhatsApp chatbot, through the booking link and from the landing page all go through the same function. No slot ever holds more than 2 visits, even when two buyers book at the same moment.
*   **Visit hours for the demo.** Every project is open 10 AM to 6 PM India time, every day, in 1-hour slots, with at most 2 visits per slot.
*   **No silent failures.** When a booking is refused (slot full, outside hours, lead already has a visit), the buyer is offered the next free times. If no person is in the loop, the lead's owner also gets a task.
*   **WhatsApp booking.** In the panel chatbot, a buyer can see free times for a project, pick one, and get a confirmation. The visit appears in the CRM as "Booked via WhatsApp".
*   **Status from the chat.** When the chatbot learns that the buyer is interested, wants a call back, is not interested, has a budget or location mismatch, gave a wrong number, or bought elsewhere, the lead's stage and next task change within a minute.
*   **First message always answered.** A buyer who messages first on WhatsApp becomes a lead and gets the chatbot's reply. They do **not** also get the welcome template or an automatic AI call.
*   **Booking from a Crocodial call.** On the lead page, a salesperson taps "Send booking link". The buyer gets a WhatsApp message with a link and books a free time on a simple page.
*   **Landing page booking.** The landing page form offers real free times, and the existing assistant answers questions about price, location, amenities and possession.
*   **Confirmations per visit.** Every new or moved visit gets its own confirmation, including a second visit after a cancellation.
*   **Demo-safe rollout.** Everything runs in the existing modes (Simulated, then Test numbers, then Live), so the demo can't message or call real buyers by surprise.

## Non-Goals

*   Changing Crocodial itself.
*   A WhatsApp chatbot built inside the CRM. The panel's chatbot is used.
*   Reading typed times such as "Saturday 11 baje". The buyer taps a slot; anything else becomes a task, as today.
*   Per-project visit-hours screens, closed days, and checking one host's diary across projects.
*   Visit reminders (the day before, and 2 hours before).
*   Spam limits, AI spend caps, and phone confirmation for anonymous landing page bookings.
*   AI answers for questions the existing keyword assistant can't match.
*   Hindi templates. The approved English templates are used. The panel chatbot can reply in Hindi or Hinglish on its own.
*   Result buttons for salespeople after Crocodial calls, and the end-of-day list of calls without a result.
*   Bringing chats typed by hand in the panel inbox into the CRM.

## Open Questions

*   **Slot buttons from an API answer:** can the panel chatbot turn the answer of an "External API Call" into a list of buttons? If not, the bot sends the booking link instead of showing slots in the chat. *To ask the vendor.*
*   **Slow or failed calls:** what does the panel chatbot do when our address is slow or returns an error? *To ask the vendor.*
*   **Handover:** can a hand-off to an agent also make an "External API Call", so the CRM knows a person has taken over? *To ask the vendor.*
*   **Which project an unknown WhatsApp buyer is about:** a buyer who messages first has no project. For the demo, the chatbot asks the buyer to pick a project first.
*   **Who owns a lead that starts on WhatsApp:** answered while drafting. It uses the same rule as landing page leads, `private.assign_captured(business)`.

## Critical User Journeys (CUJs)

### CUJ 1: Buyer books on WhatsApp

*   **Given**: The buyer has never contacted us. The panel chatbot is connected to the CRM, and the business is in Test numbers mode with the buyer's phone on the test list.
*   **When**: The buyer messages "Hi", picks "Aaranya Residences", taps "Book a visit", and then taps "Sat 21 Dec, 11 AM".
*   **Then**:
    *   A lead exists with source WhatsApp, with no welcome template and no AI call sent.
    *   It has a visit at 11 AM, "Booked via WhatsApp".
    *   The stage is Site visit.
    *   The buyer gets the confirmation.
    *   The 11 AM slot now shows 1 of 2 places taken.

### CUJ 2: Slot fills while the buyer is choosing

*   **Given**: The 11 AM slot has 1 place left. Two buyers are looking at it.
*   **When**: Both tap 11 AM within the same second.
*   **Then**:
    *   One booking succeeds.
    *   The other buyer is told the time was just taken and offered the next 3 free times.
    *   The slot never shows 3 visits.

### CUJ 3: Chat changes the lead's status

*   **Given**: A lead in stage Contacted is chatting with the panel bot.
*   **When**: The buyer taps "Call me later".
*   **Then**:
    *   The lead's timeline shows "Asked for a call back (WhatsApp chat)".
    *   The owner gets a call-back task.
    *   Within a minute, the sales queue shows the lead as waiting for a call back.

### CUJ 4: Salesperson books during a Crocodial call

*   **Given**: A salesperson is on a Crocodial call with a buyer whose lead is open in the CRM on their phone.
*   **When**: The salesperson taps "Send booking link". The buyer opens the WhatsApp message and picks a time on the booking page.
*   **Then**:
    *   The visit appears on the lead as "Booked via Booking link", with the salesperson as host.
    *   The buyer gets the confirmation.

### CUJ 5: Buyer books from the landing page

*   **Given**: A buyer is on the Aaranya landing page.
*   **When**: The buyer asks the assistant "What is the price of 2 BHK?", then fills in their name and phone and picks a free time.
*   **Then**:
    *   The assistant answers from the project's stored prices.
    *   A lead is created or matched by phone.
    *   A visit is booked "Booked via Website".
    *   The buyer sees the confirmation on the page and on WhatsApp.

### CUJ 6: AI call books a full slot

*   **Given**: The 4 PM slot is full.
*   **When**: The AI call's report says the buyer agreed to come at 4 PM.
*   **Then**:
    *   No visit is created.
    *   The owner gets a task: "AI call agreed 4 PM, slot full, offer another time".
    *   Today this booking would be dropped with no trace once a limit exists.

## Technical Plan (Architecture)

### Shape of the system

```text
 WhatsApp buyer                Landing page buyer          Salesperson (Crocodial call)
      │                               │                              │
      ▼                               ▼                              ▼
 Panel chatbot               Landing page (React)         CRM lead page → "Send booking link"
 "External API Call"                  │                              │ (WhatsApp template with link)
      │                               │                              ▼
      │                               │                     Booking page (public, per-lead link)
      ▼                               ▼                              │
 ┌────────────────────────── Hono API: public addresses ────────────────────────────┐
 │ /hooks/whatsapp/:id/:secret/slots | /book | /result   /landing/:projectId/slots   │
 │                                                       /landing/:projectId/book    │
 │                                                       /book/:token (slots, book)  │
 └───────────────────────────────────────┬───────────────────────────────────────────┘
                                         ▼  (database functions, checked by secret or token)
        ┌──────────────────── private.book_visit (one core) ───────────────────┐
 CRM screen ── schedule_site_visit ──►│ checks → lock "slot:project:hour" → count < 2 → insert or move │
 AI call report ── ai_call_book_visit ►│ → timeline line → stage to Site visit → returns a result code   │
        └──────────────────────────────────────────────────────────────────────┘
                                         │ insert or move fires
                                         ▼
                         site visit confirmation (per visit), as today

 Panel chatbot /result ──► private.apply_contact_result (shared with AI calls) → timeline, stage, task
```

### 1. Visit hours (demo rule)

One rule for every project, in one database function `private.visit_slots(project, from, to)`. It returns each hour from 10:00 to 17:00 India time, every day, with `capacity = 2` and `taken` = the number of the project's visits in that hour with status scheduled or confirmed. A slot is "free" when `taken < 2` and it starts at least 1 hour from now. It offers the next 7 days.

The hours and the limit are constants in that one function. `shortcut: one rule for all projects, move to a per-project settings row when a client asks for different hours`.

### 2. One core booking function (decision A: the lock lives in the function)

`private.book_visit(lead, project, at, host, booked_via, actor, move_visit)` does the whole booking, in this order:

1.  **Checks**, each returning a result code instead of raising an error:
    *   `not_a_fit`: the lead is marked "Not a fit".
    *   `outside_hours`: the time is not a whole hour between 10:00 and 17:00 India time.
    *   `too_soon`: less than 1 hour from now.
    *   `has_visit`: the lead already has an upcoming visit and this is not a move.
2.  **Locks** "slot:project:hour" (`pg_advisory_xact_lock`). This is what stops two buyers taking the last place at once. It keeps the existing per-lead lock too, so one buyer double-tapping can't book twice.
3.  **Counts** the scheduled and confirmed visits in that project and hour. If 2 or more, returns `slot_full` with the next 3 free slots.
4.  **Inserts** the visit. For a move, it updates `at` on the existing visit instead.
5.  **Writes** the timeline line.
6.  **Moves** the stage to Site visit, if it is earlier.
7.  **Returns** `booked` with the visit id.

Who calls it:

*   **`public.schedule_site_visit`** (CRM screen) keeps its exact signature and grants, so the API and admin need no change. It becomes a thin door: it checks that the person may edit the lead, then calls the core. Any code other than `booked` becomes the same kind of error the screen shows today. `slot_full` gets the hint `SLOT_FULL`, and the visits controller maps it to a 409 with the next free times.
*   **`private.ai_call_book_visit`** (AI call trigger) stops inserting directly and calls the core with `booked_via = 'AI call'`. Any refusal becomes a task for the owner, for example "AI call agreed Sat 4 PM, slot full. Offer another time". Its catch-all stays only for unexpected errors, and those now also leave a task.
*   **The chatbot, landing page and booking-link doors** (sections 4 to 6) call it with their own `booked_via`.

**Known limit of decision A:** a path that writes `site_visits` without calling the core skips the rule. After this change, no such path remains. A comment on the table says so.

### 3. Confirmations per visit

Today a message type goes to a lead only once, ever. The rule lives in two places that must change together, in the same migration:

*   the unique index `messages_once_idx (lead_id, channel, template)`;
*   the early `if exists` check in `private.send_message`.

The change:

*   `messages` gets nullable `site_visit_id` and `visit_at` columns.
*   The index becomes two partial indexes. Messages not tied to a visit stay once per lead. Visit messages are once per visit and time (`site_visit_id`, `visit_at`), so a retry never sends twice.
*   The visit trigger fires on insert and on a change of `at`, and passes the visit id.
*   A moved visit gets a fresh confirmation, because its new time makes a new key. A second visit after a cancellation gets one too, because it is a new visit.

### 4. The panel chatbot's three addresses

These reuse the secret WhatsApp address the panel already has (`/api/v1/hooks/whatsapp/:id/:secret`), with three new endpoints under it. The secret is checked as a hash in the database, exactly as `receive_whatsapp_event` does today. No new secret is needed, and the panel already holds it.

| Address | Panel sends (JSON) | CRM answers (JSON) |
|---|---|---|
| `POST …/slots` | `phone`, `project` (name or id) | `project`, `slots: [{id, label}]` (up to 10, label like "Sat 21 Dec, 11 AM"), `text` (the same list as one message) |
| `POST …/book` | `phone`, `name` (optional), `project`, `slot` (an id from `/slots`) | `result` (booked / slot_full / has_visit / …), `text` (a ready-to-send sentence for the buyer), `slots` (next free times, when not booked) |
| `POST …/result` | `phone`, `project` (optional), `result` (one of the list below), `note` (optional) | `result: "applied"` |

Design rules for these addresses:

*   **Every answer carries `text`,** a sentence the bot can send as is. The bot then works even if the panel can't build buttons from a list (open question). In that case the bot shows `text` and asks the buyer to reply with a number, or falls back to sending the booking link.
*   **Unknown phone numbers.** On the first call for an unknown phone, the CRM creates the lead the same way a landing page lead is created: same owner rule (`private.assign_captured`), source "WhatsApp", project from the request. It sets a quiet flag for that insert (`fms.quiet`), which the new-lead journey checks so it skips the welcome template, the welcome e-mail and the automatic AI call. `/slots` alone does not create a lead. Only `/book` and `/result` do, so a buyer who only looks makes no lead.
*   **Answer within 5 seconds.** These are single database calls. They never wait on WhatsApp, the AI or e-mail. The confirmation goes out afterwards through the existing message queue.
*   **Same request twice.** `/book` with the same phone and slot after a success answers `booked` again instead of `has_visit`, because the panel may retry.

**Chat results** (the `result` field) map to what already exists:

| Chat result | Stage change | Task for the owner |
|---|---|---|
| `interested` | New, Contacted → Qualifying | "WhatsApp: interested. Offer a visit" (today) |
| `call_back` | New → Contacted | "WhatsApp: asked for a call back" (tomorrow); communication status becomes "Call back requested" |
| `not_interested` | none | "WhatsApp: not interested. Confirm before closing" (today) |
| `budget_mismatch`, `location_mismatch` | none; reason saved on the lead | "WhatsApp: [reason]. Keep for another project?" (today) |
| `wrong_number` | qualification → Not a fit | none; the follow-up cycle closes it |
| `bought_elsewhere` | qualification → Not a fit | none |

The AI call's `private.apply_ai_call` is split. Its "timeline, stage, task" part becomes `private.apply_contact_result(lead, result, channel, note)`, used by both AI calls and the chatbot. AI calls keep the same behaviour for their four results.

### 5. Booking link (for Crocodial calls and anyone outside the chat)

*   A new table `booking_links (token_hash, lead_id, expires_at)`. The token is 32 random bytes, stored only as a hash, the same as lead source secrets.
*   It lasts 7 days. Sending a new link replaces the old one.
*   **"Send booking link"** on the lead page calls `POST /api/v1/leads/:id/booking-link`. This makes the token and sends a new WhatsApp template, `fms_pick_a_time`, with the link as its button. The template needs Meta approval before the demo. Until then, the link is shown in the CRM to copy and paste.
*   **The booking page** `/book/:token` (public, in the admin app) shows the project's free slots and books through the core with `booked_via = 'Booking link'` and the lead's owner as host. An unknown or expired token shows "This link has expired. Reply on WhatsApp and we'll send a new one."

### 6. Landing pages

*   **Slot picker.** The visit form asks the CRM for free slots (`GET /api/v1/landing/:projectId/slots`). It sends the chosen slot to a new `POST /api/v1/landing/:projectId/book`. That endpoint captures or matches the lead exactly like `capture_landing_lead` does, then books with `booked_via = 'Website'`. A lead created with a booked visit skips the automatic AI call, because the visit is already booked. The old enquiry form keeps working unchanged.
*   **Assistant.** The existing `assistantAnswer` (keyword answers from the project's facts) is shown on the `views/landing/*` pages, with its "loan" answer removed. It stays in the browser for the demo: it needs nothing from the server, because the page already has the project's facts.

### 7. New values

`booked_via` gains `WhatsApp`, `Website` and `Booking link`. `leads.source` gains `WhatsApp` (`Website chat` already exists). These are changed in the database checks, `packages/shared/src/types.ts` and the admin labels together, before anything writes them.

### 8. Safety for the demo

*   All sending still goes through the existing modes (Simulated, then Test numbers, then Live).
*   The quiet flag means a demo phone that messages first never gets a surprise AI call.
*   The per-slot lock is tested by booking the last place from two sessions at once.

## Alternatives Considered

### Alternative A: A slot table with a counter (option B in drafting)

*   **Pros**: Showing free times is one quick read per slot.
*   **Cons**: Every cancel, move and no-show must also lower the counter. If one path forgets, the counter drifts, and a slot looks full when it isn't, or free when it's full.
*   **Reason for Rejection**: Rejected by author: the lock in the booking function (option A) is the smaller change for a demo, and the free-slot count is cheap at demo volume.

### Alternative B: A rule on the visits table itself (option C in drafting)

*   **Pros**: No path can skip it, including future imports or scripts.
*   **Cons**: The rule is hidden from someone reading the booking code. A refusal arrives as an error that every caller must catch. The AI-call trigger swallows every error today.
*   **Reason for Rejection**: Rejected by author: option A was chosen. Its known limit (a path that writes visits directly skips the rule) is closed by routing the AI-call booking through the core function.

### Alternative C: A new WhatsApp chatbot built inside the CRM

*   **Pros**: The CRM would control every reply, and the bot's rules could be tested.
*   **Cons**: The CRM can only ask the panel to send fixed templates, so typed replies may not be possible. Moving to Meta directly would likely take the number off the panel and cut off the panel inbox the salespeople use.
*   **Reason for Rejection**: Rejected by author: the panel already has a chatbot, and its "External API Call" step can call the CRM.

### Alternative D: Keep slot and status rules inside the panel's chatbot

*   **Pros**: No new CRM addresses are needed.
*   **Cons**: The rules would live in a tool the CRM can't test. The landing page and salespeople would follow different rules, and clashes would return.
*   **Reason for Rejection**: Rejected in review: the panel bot only asks the CRM and reports to it.

### Alternative E: A separate "last result" status field on the lead

*   **Pros**: One obvious place to read the latest result.
*   **Cons**: A lead already has a stage, a fit tag, an automation status, a communication status (with "call back requested") and a follow-up cycle. A seventh status would duplicate these, and visits already hold their own hot/warm/cold result.
*   **Reason for Rejection**: Rejected in review: chat results reuse the AI call's existing step, which changes the stage, the communication status and the task.

### Alternative F: Let the bot read typed times ("Saturday 11 baje")

*   **Pros**: Buyers can type freely.
*   **Cons**: Reading Hindi and Hinglish dates is a large job, and mistakes would book the wrong time.
*   **Reason for Rejection**: Rejected in review: the buyer taps or picks a slot. Anything else becomes a task, as today.

### Alternative G: Hold a slot for a few minutes while the buyer decides

*   **Pros**: A buyer never sees "just taken".
*   **Cons**: Needs holds that expire, plus cleanup, plus another state to show.
*   **Reason for Rejection**: Rejected in review: at demo volume, re-checking at the moment of booking and offering the next 3 free times is enough.

### Alternative H: Ask "How did your call go?" after each Crocodial sync

*   **Pros**: It captures salesperson call results without changing Crocodial.
*   **Cons**: The call log arrives up to 10 minutes late, when the salesperson is on the next call.
*   **Reason for Rejection**: Rejected in review, and left out of the demo. Result buttons on the lead page come later.

### Alternative I: Build a new landing page chatbot

*   **Pros**: Free choice of design.
*   **Cons**: Duplicates the existing `assistantAnswer`, which already answers from project facts.
*   **Reason for Rejection**: Rejected in review: the existing assistant is reused on the landing pages.

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Security:**
    *   The chatbot addresses use the existing WhatsApp hook id and secret, which the database checks as a hash.
    *   Booking-link tokens are stored only as hashes, last 7 days, and a new link replaces the old one.
    *   Landing page booking reuses the per-IP rate limit (5 a minute, as the enquiry form).
    *   No new function is granted to `anon` except through these checked doors.
*   **Speed:** every public address is one database call and answers within 5 seconds, so the panel's "External API Call" doesn't time out.
*   **Rollout and rollback:**
    *   Two migration files. Each has a rollback note at the top, the house style.
    *   Rollback order for messages: mark per-visit duplicates as `skipped`, then restore the old index.
    *   Rollback for `booked_via`: change the new values to `Executive` first.
    *   Sending stays behind the existing Simulated / Test numbers / Live modes.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

Two database migrations, then the API, then the screens. Every new database rule gets a pgTAP test (repository rule in `AGENTS.md` 0.4). The live-update copies for the Supabase SQL editor follow the existing numbering in `/mnt/project-files/backend/`.

### Target Files to Create/Modify

#### Database

#### 1. `supabase/migrations/20261221000100_visit_booking.sql` (Create)

*   **Type / Scope**: Postgres migration (booking core).
*   **Proposed Changes**:
    *   `private.visit_slots(p_project uuid, p_from date, p_days int default 7) returns table (slot_at timestamptz, label text, taken int, free boolean)`. Covers 10:00 to 17:00 India time, hourly, capacity 2. Only `scheduled` and `confirmed` visits count. A slot must start at least 1 hour from now. Constants: `shortcut: one rule for all projects, move to a per-project settings row when a client asks for different hours`.
    *   `private.book_visit(p_lead uuid, p_project uuid, p_at timestamptz, p_host uuid, p_via text, p_actor uuid, p_move uuid default null) returns table (result text, visit_id uuid)`. Result is `booked | slot_full | outside_hours | too_soon | has_visit | not_a_fit`. Steps, in order:
        1.  The checks.
        2.  `pg_advisory_xact_lock(hashtext('visit:'||lead))`.
        3.  `pg_advisory_xact_lock(hashtext('slot:'||project||':'||p_at))`.
        4.  The count.
        5.  Insert, or update `at` when `p_move` is set.
        6.  `private.visit_log`.
        7.  Stage moves to `site_visit` if earlier.
    *   A repeat of the same lead, slot and project after a success returns `booked` with the existing visit id, so a retry does not fail.
    *   `public.schedule_site_visit(uuid, uuid, date, text, uuid)` keeps its signature and grants. It is `create or replace`, so no new overload appears. It keeps its permission and field checks, then calls the core with `'Executive'`. It raises on refusals with hints `SLOT_FULL`, `OUTSIDE_HOURS` and `FIELD:leadId` (has_visit), and keeps today's wording for has_visit.
    *   `private.ai_call_book_visit()` replaces its direct insert (file 19, lines 57-62) with the core call. Any result other than `booked` inserts an owner task, for example "AI call agreed <time>: slot full. Offer another time". The `when others` handler also inserts a task, not only a warning.
    *   `site_visits.booked_via` check gains `'WhatsApp', 'Website', 'Booking link'`. `leads.source` check (if any) gains `'WhatsApp'`.
    *   `messages` gets `site_visit_id uuid references site_visits on delete set null` and `visit_at timestamptz`.
    *   `messages_once_idx` is replaced by `messages_once_lead_idx (lead_id, channel, template) where status <> 'skipped' and site_visit_id is null` and `messages_once_visit_idx (site_visit_id, channel, template, visit_at) where status <> 'skipped' and site_visit_id is not null`.
    *   `private.send_message` takes the visit id and time from `extra` (`visitId`, `visitAt`). Its early "already sent" check uses the same two keys.
    *   `private.journey_site_visit()` passes `visitId` and `visitAt`. The trigger becomes `after insert or update of at`.
    *   `private.journey_new_lead()` returns early when `current_setting('fms.quiet', true) = '1'`.
    *   A comment on `site_visits`: "Insert or move visits only through private.book_visit (the slot limit lives there)."
    *   Rollback note at the top, and a `schema_migrations` row.

#### 2. `supabase/migrations/20261221000200_chatbot_and_booking_links.sql` (Create)

*   **Type / Scope**: Postgres migration (doors into the core).
*   **Proposed Changes**:
    *   **`private.apply_contact_result(p_lead uuid, p_result text, p_channel text, p_note text)`.** This is the timeline, stage and task part moved out of `private.apply_ai_call`. It is shared between AI calls and the chatbot.
        *   `private.apply_ai_call` now calls it, with unchanged behaviour for `interested`, `call_back`, `not_interested` and `unknown`.
        *   It adds `budget_mismatch`, `location_mismatch`, `wrong_number` and `bought_elsewhere`, per the table in Technical Plan section 4.
        *   `call_back` also sets `communication = 'callback_requested'`.
        *   The reason goes in `leads.requirements->>'closeReason'`.
    *   **`private.whatsapp_lead(p_business uuid, p_phone text, p_name text, p_project uuid, p_create boolean) returns public.leads`.**
        *   Finds the lead by business, phone and project. If none exists and `p_create` is true, it inserts one with source `'WhatsApp'` and owner `private.assign_captured(business)`.
        *   The insert runs inside `set_config('fms.quiet','1',true)` … `set_config('fms.quiet','',true)`.
    *   **The three chatbot doors.** Each checks the hook id and secret as `receive_whatsapp_event` does, returns `'refused'` on a bad secret, and resolves the project by id or by case-insensitive name within the business:
        *   `public.whatsapp_slots(p_hook uuid, p_secret text, p_payload jsonb) returns jsonb`. Shape: `{result, project, slots:[{id,label}], text}`. The slot `id` is the ISO time.
        *   `public.whatsapp_book(p_hook uuid, p_secret text, p_payload jsonb) returns jsonb`. Calls the core with `'WhatsApp'` and the lead's owner as host. Returns `{result, text, slots}`.
        *   `public.whatsapp_result(p_hook uuid, p_secret text, p_payload jsonb) returns jsonb`. Validates `result` against the list, then calls `apply_contact_result` with channel `'WhatsApp chat'`.
    *   Each door writes one row to `whatsapp_events`, with result `slots | booked | slot_full | result_applied | invalid`, so every chatbot call can be traced.
    *   **Booking links.** `create table public.booking_links (lead_id uuid primary key references leads on delete cascade, business_id uuid not null, token_hash text not null unique, expires_at timestamptz not null, created_by uuid)`. Row level security is on, with no policies, so it is reachable only through the functions.
        *   `public.create_booking_link(p_lead uuid) returns text`. Uses `private.editable_lead`. Makes a 32-byte token, upserts the row with a 7-day expiry, then calls `private.send_message(lead, 'whatsapp', 'pick_a_time', {link})`. It returns the raw token once.
        *   `public.booking_link_slots(p_token text) returns jsonb` and `public.booking_link_book(p_token text, p_slot timestamptz) returns jsonb`. Book uses `'Booking link'`, with the lead's owner as host. An unknown or expired token returns `{result:'expired'}`.
    *   **Landing doors.**
        *   `public.landing_slots(p_project uuid) returns jsonb`.
        *   `public.book_landing_visit(p_project uuid, p_payload jsonb) returns jsonb`. It does the same capture as `capture_landing_lead` (shared through a `private.capture_landing` helper split out of it), and the insert runs under `fms.quiet` so no AI call is placed. It then books with `'Website'`.
    *   **New template `pick_a_time`** in `send_message`'s template list. WhatsApp name: `fms_pick_a_time`, params `[name, project, link]`. Also an e-mail version.
    *   **Grants.** The `whatsapp_*`, `booking_link_*`, `landing_slots` and `book_landing_visit` functions are granted to `anon`. `create_booking_link` is granted to `authenticated`.
    *   Rollback note at the top, and a `schema_migrations` row.

#### 3. `/mnt/project-files/backend/24-live-update-visit-booking.sql` and `/mnt/project-files/backend/25-live-update-chatbot-and-booking-links.sql` (Create)

*   **Type / Scope**: Copies for the Supabase SQL editor (house practice).
*   **Proposed Changes**: The same SQL as items 1 and 2, each wrapped in `begin; … select 'done'; commit;` with the "run after file 23" line.

#### 4. `supabase/tests/visit_booking.test.sql` (Create)

*   **Type / Scope**: pgTAP.
*   **Proposed Changes**:
    *   **Slots:** `visit_slots` lists 8 slots a day, and a slot with 2 visits shows as not free.
    *   **Refusals:** a 3rd booking returns `slot_full` with free slots. 9:00 returns `outside_hours`. A time 30 minutes from now returns `too_soon`. A second upcoming visit returns `has_visit`. Moving a visit frees its old slot.
    *   **Screen booking:** `schedule_site_visit` raises with `SLOT_FULL` and keeps its old error for has_visit.
    *   **Retries:** the same request twice returns `booked` once and creates one visit.
    *   **Confirmations:** a moved visit queues a second confirmation, a second visit after a cancel queues its own confirmation, and a repeat on the same visit and time queues nothing.
    *   **Quiet leads:** an insert under `fms.quiet` queues no welcome message and no AI call.

#### 5. `supabase/tests/chatbot_booking.test.sql` (Create)

*   **Type / Scope**: pgTAP.
*   **Proposed Changes**:
    *   **Secret:** a wrong secret returns `refused` from all three chatbot doors.
    *   **Slot lookups:** `whatsapp_slots` with a project name returns slots and `text`, and creates no lead.
    *   **Booking:** `whatsapp_book` for an unknown phone creates a quiet lead (source WhatsApp, an owner, no AI call) and a visit `booked_via = 'WhatsApp'`.
    *   **Chat results:**
        *   `whatsapp_result` `call_back` sets `communication = 'callback_requested'` and adds a task due tomorrow.
        *   `wrong_number` sets Not a fit.
        *   An unknown result returns `invalid`.
    *   **Booking links:**
        *   `create_booking_link` queues `pick_a_time`.
        *   `booking_link_book` books with `'Booking link'`.
        *   An expired token returns `expired`.
    *   **Landing page:** `book_landing_visit` creates the lead without an AI call and books with `'Website'`.
    *   **AI calls:** `apply_ai_call` still gives the same stage and task for its four results.

#### 6. `supabase/tests/ai_call_books_visit.test.sql`, `supabase/tests/messaging.test.sql`, `supabase/tests/site_visits.test.sql` (Modify)

*   **Type / Scope**: pgTAP.
*   **Proposed Changes**:
    *   **`ai_call_books_visit`:** add "AI call into a full slot creates a task and no visit".
    *   **`messaging`:** update any assertion that a lead gets `site_visit` only once. It is now once per visit and time.
    *   **`site_visits`:** existing test times must fall within 10:00 to 17:00 on the hour. Move any that don't.

#### API

#### 7. `apps/api/src/booking/controller.ts` (Create)

*   **Type / Scope**: Hono controller (public doors).
*   **Proposed Changes**:
    *   **Chatbot doors.** `whatsappSlots`, `whatsappBook` and `whatsappResult` check the id is a UUID and the secret is 64 hex characters, as `callingController.whatsappEvent` does.
        *   The body is parsed with zod: `phone` (string or number, at most 40), `name` (at most 200), `project` (at most 120), `slot` (ISO time), `result` (enum), `note` (at most 500).
        *   Each calls its database function with the anon key, answers 401 on `refused` and 200 with the function's JSON otherwise.
    *   **Landing doors.** `landingSlots` and `landingBook` take `projectId` from the path. `landingBook` reuses the `capturePayload` fields plus `slot`.
    *   **Link doors.** `linkSlots` and `linkBook` take the token from the path. The token must be 64 hex characters, otherwise the answer is the `expired` result.

#### 8. `apps/api/src/app.ts` (Modify)

*   **Type / Scope**: Public route table.
*   **Proposed Changes**: Register the public routes next to the existing hooks:
    *   `POST /api/v1/hooks/whatsapp/:id/:secret/slots|book|result` (`ipRateLimit(600)`).
    *   `GET /api/v1/landing/:projectId/slots` (`ipRateLimit(60)`).
    *   `POST /api/v1/landing/:projectId/book` (`ipRateLimit(5)`).
    *   `GET /api/v1/book/:token/slots` and `POST /api/v1/book/:token` (`ipRateLimit(30)`).

#### 9. `apps/api/src/routes.ts` and `apps/api/src/visits/controller.ts` (Modify)

*   **Type / Scope**: Signed-in routes.
*   **Proposed Changes**:
    *   Add `POST /api/v1/leads/:id/booking-link` → `visitsController.bookingLink`. It calls `create_booking_link` and returns `{ link: <site>/book/<token>, sent: true }`.
    *   In `fromDb`, map hint `SLOT_FULL` to 409 `SLOT_FULL` (field `time`) and `OUTSIDE_HOURS` to 422 (field `time`).

#### 10. `apps/api/test/site_visits.int.test.ts` (Modify) and `apps/api/test/booking_hooks.int.test.ts` (Create)

*   **Type / Scope**: Integration tests.
*   **Proposed Changes**:
    *   **Signed-in screen:** a full slot gives 409 `SLOT_FULL`, and the booking-link endpoint returns a link.
    *   **Chatbot doors:** a bad secret gives 401, and slots, book and result each work once.
    *   **Concurrency:** two simultaneous `book` calls for the last place give exactly one `booked`.
    *   **Landing book:** returns booked.
    *   **Expired link:** returns `expired`.

#### Shared

#### 11. `packages/shared/src/types.ts` (Modify)

*   **Type / Scope**: Shared types.
*   **Proposed Changes**:
    *   `SiteVisit['bookedVia']` adds `'WhatsApp' | 'Website' | 'Booking link'`.
    *   `LeadSource` adds `'WhatsApp'`.
    *   New `VisitSlot = { id: string; label: string }`.
    *   New `ContactResult` union matching the database list.

#### Admin app

#### 12. `apps/admin/src/views/landing/shared.tsx` (Modify)

*   **Type / Scope**: Landing page form.
*   **Proposed Changes**:
    *   Replace the `VISITS` choices with a slot picker that loads `GET /api/v1/landing/:projectId/slots`. Keep a "Just send the prices" choice, which posts to the old enquiry address as today.
    *   Choosing a slot posts to `/book` and shows the confirmation.
    *   On `slot_full`, show the returned free slots in place.
    *   Add a `LandingAssistant` component that uses `assistantAnswer`.

#### 13. `apps/admin/src/views/landing/AltairLandingPage.tsx`, `HorizonLandingPage.tsx`, `KarnalaLandingPage.tsx`, `SaffronLandingPage.tsx` (Modify)

*   **Type / Scope**: Landing pages.
*   **Proposed Changes**: Render `LandingAssistant` with the page's project facts. No other change.

#### 14. `apps/admin/src/data/website.ts` and `apps/admin/src/data/sprint7.test.ts` (Modify)

*   **Type / Scope**: Assistant answers.
*   **Proposed Changes**:
    *   Remove the "loan" branch (line 39), so loan questions get the "pass to the sales team" answer.
    *   Update the test.

#### 15. `apps/admin/src/views/leads/Customer360Page.tsx` (Modify)

*   **Type / Scope**: Lead page.
*   **Proposed Changes**:
    *   Add a "Send booking link" button next to booking a visit. It calls the mutation, shows "Sent on WhatsApp", and shows the link with a copy button. The copy button is the fallback until the `fms_pick_a_time` template is approved.
    *   The schedule dialog shows "That hour is full" with the next free times on a 409 `SLOT_FULL`.

#### 16. `apps/admin/src/data/repositories.ts`, `apps/admin/src/data/api/visits.ts`, `apps/admin/src/data/queries.ts` (Modify)

*   **Type / Scope**: Data layer.
*   **Proposed Changes**:
    *   Add `sendBookingLink(leadId): Promise<{ link: string }>` to the visits repository interface.
        *   API version: calls the new endpoint.
        *   Mock version: returns a labelled simulated link.
    *   Add the matching `useSendBookingLink` mutation.
    *   The mock `schedule` refuses a 3rd visit in an hour, so demo mode shows the same behaviour.

#### 17. `apps/admin/app/book/[token]/page.tsx`, `apps/admin/src/views/booking/BookingPage.tsx`, `apps/admin/src/screens.tsx` (Create, Create, Modify)

*   **Type / Scope**: Public booking page.
*   **Proposed Changes**:
    *   A no-sign-in page that loads `/api/v1/book/:token/slots` and lists the slots by day as buttons. It books with `POST /api/v1/book/:token` and shows the confirmation, or "This link has expired. Reply on WhatsApp and we'll send a new one."
    *   Registered in `screens.tsx` with no role, like `PublicSite`.

#### 18. `apps/admin/src/views/landing/ProjectLandingPages.test.tsx` and `apps/admin/src/views/booking/BookingPage.test.tsx` (Modify, Create)

*   **Type / Scope**: Component tests.
*   **Proposed Changes**:
    *   **Landing pages:** the form shows slots and books.
    *   **Booking page:** shows slots, books, shows the expired message, and shows the next free times on `slot_full`.

#### Docs and demo setup

#### 19. `/mnt/project-files/pitch-demo/panel-chatbot-booking-setup.md` (Create)

*   **Type / Scope**: Setup guide for the panel chatbot.
*   **Proposed Changes**:
    *   Step-by-step for the panel's bot builder: which "External API Call" node goes where (slots, book, result), the request bodies, and which response fields to map (`text`, `slots`).
    *   The fallback if lists can't be built from the answer.
    *   The three vendor questions.

#### 20. `/mnt/project-files/pitch-demo/whatsapp-templates.md` and `whatsapp-automation-spec.md` (Modify)

*   **Type / Scope**: Templates and spec.
*   **Proposed Changes**:
    *   Add the `fms_pick_a_time` template text, with a URL button, to submit to Meta.
    *   Add the three chatbot addresses to the spec.

#### 21. `docs/STATUS.md` (Modify)

*   **Type / Scope**: Status doc.
*   **Proposed Changes**: Record slot booking, the chatbot doors, booking links and chat results as real. Keep "reminders" as not built.

### Verification Plan

*   **Compilation/Build**: `npm run typecheck`, `npm run build`.
*   **Unit Tests**: `npm test` (admin component tests and API unit tests).
*   **Database tests**: `npm run db:reset && npm run test:db` (pgTAP: all existing tests plus the two new files).
*   **Static Analysis & Linting**: `npm run lint`.
*   **Integration**: `apps/api/test/*.int.test.ts` against the local Supabase, including the two-at-once booking test.
*   **Demo run (manual, Test numbers mode)**: walk through CUJs 1 to 6 with a test phone. Each of the following is checked on screen:
    *   the lead's source and owner;
    *   no AI call for the WhatsApp-first lead;
    *   the visit and its "booked via";
    *   the slot count;
    *   the timeline line and task for each chat result.

--------------------------------------------------------------------------------

<!-- Provenance: Indicates initial structural drafting via EGM. -->

*Drafted with EGM*
