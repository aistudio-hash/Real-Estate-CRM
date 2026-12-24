# One approved WhatsApp message, then the bot

*   **Author:** Supriya Gupta
*   **Status:** Approved
*   **Date:** 2026-12-23

--------------------------------------------------------------------------------

## Overview

A new enquiry gets one approved WhatsApp message with the project's photo and two buttons. "Book a visit" opens our web form. "More details" starts the panel's bot: it shows the four project cards, asks which one the lead likes, and sends that project's details with the lead's own booking link. The CRM needs one database update. The bot gets shorter than it is today.

This replaces the photo-message and project-cards parts of `docs/designs/first_contact.md`. The booking page and e-mail part of that design (PR 82) stays and must be live first.

**Update, 24 December 2026.** The panel's External API steps gave errors, so the bot no longer calls the CRM. After the cards it only offers "Talk to our team"; the cards open the project pages, which book visits. `/result` stays for later use. Where this document says that the bot asks for a project, this update replaces it. The visit confirmation becomes a photo message with "Change time" and "Add to calendar" (template `fms_visit_booked_photo`, migration `20261226000100`; the calendar button's address `/calendar/<code>` passes the customer on to Google Calendar, and "Change time" opens the visit page, which can now move the visit). The two reminders and the cancellation get versions with buttons (`fms_visit_tomorrow_buttons`, `fms_visit_soon_buttons`, `fms_visit_cancelled_buttons`). With the bot on, RESCHEDULE is answered with the page's link, not a numbered list, and "Running late" is thanked and becomes a task, under the same conditions as the first message.

## The Problem

The earlier plan sent the project cards with a Marketing template, which depends on Meta's approval and delivery. The owner wants bot flows to do that work. Three things stand in the way today:

*   The CRM can send only plain text templates, without a photo or buttons.
*   The panel's bot and the CRM's own WhatsApp chat both answer words like "hi", "visit" and "stop".
*   When the bot tells the CRM which project someone likes, the CRM makes a second lead, often with another salesperson.

## Goals

*   The first WhatsApp shows the project's photo, "More details" and "Book a visit".
*   After "More details", the bot reaches the booking link with one question and one call to the CRM.
*   All new visits from this flow are booked on the web form.
*   Looking at several projects keeps one lead with one salesperson.
*   Each tap or typed word has one planned owner: the bot or the CRM. The one known overlap is listed under Open Questions.
*   Each new part can be switched off without a code change. Today's messages then go out as before.

## Non-Goals

*   WhatsApp's built-in form, and a list of times inside the panel's bot.
*   Cards for people who don't tap or write.
*   New wording for the 15 follow-up messages.
*   Real customers. They need real project details and a new template, because "Demo project, not for sale" is part of the approved text.

## Open Questions

Answered by a test on one phone, in this order:

*   **Does tapping "More details" start the bot?** The panel's help page on button payloads describes starting a flow from a template button, but not how to set it up. Our first try is the word `detail`, which the Projects flow already listens for. If that fails, ask the panel's support.
*   **Does the CRM still receive messages the bot has answered?** STOP and "Talk to our team" depend on it. If not, the bot must also call the CRM for "Talk to our team", with the existing result `call_back`, and STOP must be forwarded before this goes live.
*   **Can the bot put the CRM's answer into a message?** If not, the bot sends the public project page, which has its own booking form.
*   **Does Meta keep the template as Utility?** Check after approval.
*   **How often do both answer?** "I want to visit the project" contains a bot word (project) and a CRM word (visit). The customer then gets the cards and the booking link. Both are useful, so this is accepted for the demo.

## Critical User Journeys (CUJs)

### CUJ 1: From the first message to a visit

*   **Given**: a test phone, everything switched on, and a new lead for Saffron Square.
*   **When**: the lead taps "More details", chooses Karnala Ridge Villas, opens the link and books a time.
*   **Then**: until the booking there is one lead. The booking makes a lead for Karnala Ridge Villas with the same salesperson. The usual confirmation arrives on WhatsApp.

### CUJ 2: Straight to the form

*   **Given**: the same first message.
*   **When**: the lead taps "Book a visit".
*   **Then**: the web form opens for Saffron Square with free times, and no typing is needed.

### CUJ 3: The lead wants a person

*   **Given**: the bot has sent a project's details.
*   **When**: the lead taps "Talk to our team".
*   **Then**: the panel assigns the chat, and the salesperson gets the task "WhatsApp: wants to talk to our team", due today. Later taps don't overwrite it.

### CUJ 4: The lead types

*   **Given**: a known lead on a test phone.
*   **When**: they type one of these.
*   **Then**: one reply comes, from the side named here.

| They type | Who answers | With what |
|---|---|---|
| hi, hello | Bot | Greeting with buttons |
| price, project, details, flat | Bot | The four cards, then the question |
| I want to visit, a day name | CRM | The booking link. If the project isn't known, it asks which one first |
| reschedule | CRM | A numbered list of times, as today |
| cancel | CRM | "Our team will cancel your visit", and a task, as today |
| STOP, START | CRM | As today |
| Anything else | Nobody | A task for the salesperson, as today |

### CUJ 5: A real customer during the demo period

*   **Given**: the template is marked "test only", and a lead whose phone is not on the test list.
*   **When**: the lead is saved and may get messages.
*   **Then**: they get today's plain enquiry message.

## Technical Plan (Architecture)

```text
new lead --> CRM: photo message (or today's text)
                |-- Book a visit --> /visit/<code> --> visit booked
                |-- More details --> bot: cards --> "Which project do you like?"
                                         |
                       bot calls the CRM: /result {phone, project, interested}
                                         |
                       CRM: notes it on the lead, answers with a ready text:
                            project page + personal booking link
                                         |
                       bot sends that text + [Talk to our team]

typed words about a visit, STOP --> CRM's own chat --> booking link / new time / noted
```

### 1. The photo message

`private.send_message` already sends the "welcome" message. It uses the photo version only when all of these are true. Otherwise today's text goes out.

*   WhatsApp is sent directly (`wa_mode` is `api`).
*   `fms_enquiry_photo` is in the connection's template list (`wa_templates`).
*   The project was chosen by the lead, not guessed, and has a photo.
*   The site's address (`site_url`) is filled in.
*   The template entry has no `testOnly: true`, or the phone is on the test list.

The photo version adds the photo as the header and the lead's booking code to the "Book a visit" button. The message is still recorded as "welcome", so nobody gets both versions. The lead's history shows the text that was sent.

**Known limit:** the choice is made before sending. If Meta refuses the photo version, the CRM records the failure and doesn't try the plain text. The e-mail and the AI call still go out.

### 2. The bot's call when a project is chosen

The existing address `/result` keeps its shape. For `interested` with a project, four things change:

*   **Which lead:** the lead for that project, or one whose project was only a guess, as today. If there is none, the person's newest open lead. "Open" means not "Not a fit" and not already at booking. Only if there is none is a new lead made.
*   **History:** "WhatsApp chat: interested in Karnala Ridge Villas".
*   **Project names:** "Kharghar Horizon" is accepted for "Kharghar Horizon Residency", with the name matching the CRM's chat already uses. WhatsApp cuts list options at 24 characters, so the full name doesn't fit.
*   **Answer:** `text` is a finished message:

```text
🏡 *Karnala Ridge Villas*
📍 Panvel

📸 Homes, photos and details:
<project page>

📅 Pick a time to visit:
<personal booking link>

_Demo project, not for sale. Photo is representative._
```

A line without a value is left out. The booking link is also left out for a lead marked "Not a fit". Because the CRM writes the text, the bot needs one path for all projects instead of four copies.

Other results, such as `wrong_number`, choose the lead as they do today. The call takes the same lock per phone number as lead capture, so two calls at once can't make two leads.

### 3. Who answers what

One new switch, `wa_bot` ("the panel's bot is running"), off by default. When it is on:

*   **Taps belong to the bot.** The CRM's chat ignores them. They stay in the lead's history and make no task. "Talk to our team" is the exception and makes its own task.
*   **Greetings belong to the bot.** The CRM's chat no longer answers "hi" or "yes" with visit times.
*   **Typed words about a visit belong to the CRM.** It already understands many wordings in English and Hindi, and knows whether a visit is booked. For a new visit it now sends the booking link instead of a numbered list.
*   **RESCHEDULE, cancel, STOP and START** work as today.
*   **Typed words the bot answers**, such as "price", still leave the task "Customer replied on WhatsApp", as today. The CRM can't see whether the bot answered them.

When it is off, the CRM's chat behaves as it does now. If file 30 was run, that chat is already on.

### 4. Fewer repeated tasks

A second "interested" for the same lead updates the open task instead of adding another. This uses the existing `private.task_once` and also applies to AI calls.

### 5. The bot in the panel

The steps are for the owner and will be a copy-paste guide. In short:

| Flow | Starts with | Steps |
|---|---|---|
| Projects | The words in today's guide, including `detail` | 1. Cards. 2. "Which project do you like?" as a list, saved to `Liked project`. 3. One call to `/result` with `Liked project`; save `text` to `Bot text`. 4. Send `Bot text` with the button "Talk to our team". 5. On that button: "Thank you. Our team will contact you soon.", then Assign to Agent |
| Welcome | hi, hello, hey, namaste (exact) | Greeting with "See options" (goes to Projects) and "Talk to our team" (same ending as above) |

*   **Delete:** the Visit flow (Part 2 of today's guide), the Stop flow, and every "Pick a time" button.
*   **If the call fails:** send "Let me connect you to our team." and Assign to Agent.
*   The button must read exactly `Talk to our team`, because the CRM looks for those words.

## Alternatives Considered

### Alternative A: Cards sent by a Marketing template

*   **Pros**: leads who don't tap also see the cards.
*   **Cons**: Meta's approval and delivery limits, a waiting list and a timed job in the CRM.
*   **Reason for Rejection**: Rejected by author: wants bot flows rather than Marketing templates.

### Alternative B: WhatsApp's built-in form

*   **Pros**: the customer never leaves WhatsApp.
*   **Cons**: showing only free times needs a separate live connection for Meta.
*   **Reason for Rejection**: Rejected by author: wants the web form opened from a button.

### Alternative C: The panel's bot answers typed visit words too

*   **Pros**: one place for all new conversations, and closer to the first outline in the brief.
*   **Cons**: "change my visit time" would start the bot's visit flow while the CRM moves the visit. The bot also doesn't know who already has a visit.
*   **Reason for Rejection**: found while drafting. The CRM already understands these messages, and only its answer has to change.

### Alternative D: Switch the CRM's own chat off

*   **Pros**: no new switch.
*   **Cons**: "Reply RESCHEDULE", promised on the booking page, and the answer to STOP would no longer work.
*   **Reason for Rejection**: it breaks a promise made to the customer.

### Alternative E: A new CRM address for the booking link

*   **Pros**: `/result` stays as it is.
*   **Cons**: one more step to build in the panel, and one more public address.
*   **Reason for Rejection**: the bot already calls `/result` at that moment.

### Alternative F: "See all projects" as the button's words

*   **Pros**: says what comes next.
*   **Cons**: offers projects the lead didn't ask about, so Marketing is more likely.
*   **Reason for Rejection**: Rejected by author: chose "More details".

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Privacy**: the booking link now also passes through the panel, which already holds the customer's name, number and chat. The page shows only a first name and two digits.
*   **Demo projects**: the bot answers anyone who writes to the number, not only test phones. So every card and project text keeps the line "Demo project, not for sale".
*   **Seeing failures**: a small read-only check shows, for one test phone, whether the first message was sent and delivered, the tap arrived, the project was saved, the page was opened and a visit was booked. Bot errors are in the panel's Error Log.
*   **Rollout**: nothing changes for customers until the switch-on file is run. That file marks the template "test only".
*   **Rollback**: remove `fms_enquiry_photo` from the list to go back to the plain message, and set `wa_bot` to off to go back to the numbered list. Keep the Projects flow running, because messages already sent keep their buttons.

### Future Improvements

*   **A "More details" button on the first follow-ups**: gives silent leads another way into the bot. Decide this before those templates are submitted.
*   **A task for "opened the form but didn't book"**: the opening is already in the history.
*   **Follow-ups once per phone number**: after booking another project, a person has two leads, and both can still get follow-ups.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

### Target Files to Create/Modify

One pull request, started from `main` after PR 82 is merged.

#### 1. `supabase/migrations/20261225000100_photo_message_and_bot.sql` (Create)

*   **Type / Scope**: database update. Each changed function is copied from its newest version, as the repository does.
*   **Proposed Changes**:
    *   `messaging_connections`: add `wa_bot boolean not null default false`.
    *   `private.send_message` (from `20261224000200`): the choice in section 1, made before the "not set up yet" check. For the photo version, the request to WhatsApp has three parts: `header` with the image link, `body` with today's three values, and `button` (`sub_type` `url`, `index` `1`) with `private.visit_link(lead, project)`. `More details` is button 0 and needs no value. The recorded text gets " Pick a time to visit, or ask for more details, with the buttons below." and the project's photo note.
    *   `public.whatsapp_result` (from `20261221000200`): section 2. The exact project name or id is tried first, then `private.named_project`. An unclear name gets today's "unknown project" answer.
    *   `private.apply_contact_result` (from `20261223000300`): its one task insert becomes `private.task_once(l.id, task, null, due)`.
    *   `private.whatsapp_chat` (from `20261223000800`): with `wa_bot` on, the greeting branch is skipped. Where a new visit would get a list of times, the answer is "📅 Pick a time to visit *(project)*:" with the link below it if `site_url` is filled in, no question stays open, and no task is made. Moving a visit is unchanged.
    *   `private.whatsapp_message` (from `20261223000800`): with `wa_bot` on and message type `button` or `interactive`, `whatsapp_chat` is not called and no "Customer replied" task is made. The exact text "Talk to our team", in any case, calls `task_once` with "WhatsApp: wants to talk to our team". STOP is still read first.
    *   Rollback notes at the top, naming the earlier versions to run again.

#### 2. `supabase/tests/photo_message_and_bot.test.sql` (Create)

*   **Type / Scope**: database tests.
*   **Proposed Changes**:
    *   Photo message: the exact request; today's text for each missing condition in section 1; one message per lead; `testOnly` on and off the test list.
    *   `/result`: a second project keeps one lead and one salesperson; a guessed project moves the lead; "Not a fit" and booked leads are not reused; short name; unclear name; no site address; the text; one task after two choices.
    *   Chat with `wa_bot` on: every row of the CUJ 4 table that the CRM owns; no answer to "hi"; no answer and no task for a tap; the "Talk to our team" task survives a later tap; STOP by tap and by text.
    *   Chat with `wa_bot` off: "hi" and "visit" answer as before.

#### 3. `supabase/tests/chatbot_booking.test.sql`, `messaging.test.sql`, `ai_call*.test.sql`, `whatsapp_*.test.sql` (Modify only if needed)

*   **Type / Scope**: existing tests.
*   **Proposed Changes**: none expected, because the switch is off by default. A test that expects two equal tasks, or the old "Thanks, we've noted that." for an interested customer with a project, is updated to the new rule.

#### 4. `docs/designs/whatsapp_bot_flow.md` (Create)

*   **Type / Scope**: this document, saved after approval.

#### 5. `docs/designs/first_contact.md` and `docs/STATUS.md` (Modify)

*   **Type / Scope**: documentation.
*   **Proposed Changes**: mark sections 3 and 4 and pull requests 2 and 3 of the older design as replaced by this one. Update the "First contact, next" line in the status.

#### 6. Files for the owner, outside the repository

*   `/mnt/project-files/backend/34-live-update-photo-message-and-bot.sql` (Create): the update for the live database. It stops with a clear message if file 33 has not run.
*   `/mnt/project-files/whatsapp-bot-flow/turn-on.sql` (Create): the owner fills in the template's name and language from the panel. It adds the entry with `testOnly: true` and sets `wa_bot` and `wa_chat` to on. It stops if messages are not sent directly, if the site's address or a photo is missing, or if the template list is empty. An empty list means "all allowed", so adding one entry would block every other message.
*   `/mnt/project-files/whatsapp-bot-flow/check-one-lead.sql` (Create): the read-only check above.
*   `/mnt/project-files/whatsapp-bot-flow/build-the-bot.md` (Create): the click-by-click guide. It replaces `whatsapp-carousel/build-the-bot.md`, which gets a line at the top saying so.

No change is needed in `apps/api` or `apps/admin`: the API already passes the CRM's answer on.

### Order of work

| Step | Who | Waits for |
|---|---|---|
| 1. Submit `fms_enquiry_photo` | Owner | Nothing |
| 2. Merge PR 82, run file 33 | Owner | Nothing |
| 3. Send the approved template from the panel to one phone and tap "More details" | Owner | 1 |
| 4. Build the pull request, file 34 and the guide | Claude | Approval of this design, and 2 |
| 5. Merge, run file 34, rebuild the bot, run `turn-on.sql` | Owner | 3 and 4 |
| 6. Test on one phone | Owner | 5 |

Step 4 doesn't wait for step 3. Whatever starts the bot, the CRM's part stays the same.

### Verification Plan

*   **Compilation/Build**: `npm run typecheck`, `npm run build`.
*   **Unit Tests**: `npm test`.
*   **Database tests**: `npm run test:db`.
*   **Static Analysis & Linting**: `npm run lint`.
*   **By hand, by the owner**: CUJ 1 to 4 on one test phone, with the follow-up cycle's demo speed off, so follow-ups don't land in the middle.
*   **Done when**: CUJ 1 to 4 pass on the phone, and the database tests cover CUJ 5.

--------------------------------------------------------------------------------

*Drafted with EGM*
