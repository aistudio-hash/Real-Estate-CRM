# Sales team Performance page

*   **Author:** aistudio-hash
*   **Status:** Proposed
*   **Date:** 2026-12-14

--------------------------------------------------------------------------------

## Overview

A new **Performance** page in the admin menu shows how each sales executive is working their assigned leads. For a chosen period (today, last 7 days or last 30 days, India time), it lists one row per person with plain counts: leads received, open leads, leads followed up, call attempts, stage moves forward, completed site visits and bookings. Below the table, a **Needs attention** list names the specific leads that have gone clearly neglected, with a link to each lead.

The page gives no score, ranking, target or penalty. Business admins and managers see every row. A sales executive sees only their own row and their own flagged leads.

## The Problem

The owner cannot tell today whether each salesperson is actually following up on the leads assigned to them. The Reports page has a staff calls table from Crocodial (calls, connected calls, talk time, leads never called), but:

*   It counts only Crocodial calls. Notes, remarks, stage moves and site visits are not tied back to the person.
*   It lists Crocodial staff, not team members, so anyone not set up in Crocodial is missing.
*   It cannot say *which* leads are slipping, only totals.

The obvious shortcut, the lead's "last activity" time, gives wrong answers. Reassigning a lead resets it, and Crocodial calls never update it, so a neglected lead can look fresh and a lead called daily can look untouched.

The owner also wants the team to have room to work without strict deadlines. So the page has to answer "is this person working properly?" without turning into a scoreboard. It does that by showing each person's numbers against their own workload ("touched 38 of 42 open leads"), and by flagging leads, not people, only when neglect is clear.

## Goals

*   For each active sales team member and the chosen period (1, 7 or 30 days, starting at midnight India time), show:
    *   **New leads received**: leads created or assigned to them in the period, counted for their current owner.
    *   **Open leads now**: leads they own that are not at Booking, not marked "Not a fit" and not closed by the follow-up cycle.
    *   **Leads followed up**: distinct leads with at least one real follow-up by this person in the period. This is the headline number, shown as "X of Y open leads".
    *   **Connected calls**, **call attempts** (outgoing Crocodial calls not answered) and **notes**, as smaller columns.
    *   **Stage moves forward** made by this person.
    *   **Completed site visits** hosted by this person, with AI-booked visits counted and labelled "booked by AI".
    *   **Bookings made in this period** (moves to the Booking stage) on leads they own.
*   A **real follow-up** is one of these, done by a named person: an answered Crocodial call, a note written in the app, a Crocodial remark, a Crocodial "Follow-up done" line, or a WhatsApp message once messaging exists. AI calls, edits, assignments, lead creation and "Follow-up set for" lines never count.
*   A **Needs attention** list flags a lead when:
    *   it is new and has had no real follow-up within 24 hours, or
    *   it is open and has had no real follow-up for 7 days (3 days in Negotiation).

    The clock starts at the latest of: the lead's creation, its latest assignment, and its latest real follow-up. Leads marked "Not a fit", leads closed by the follow-up cycle, and leads with an upcoming site visit are never flagged.
*   The page states plainly what counts: "Calls through Crocodial, and notes and messages recorded in the FMS."
*   Crocodial staff not matched to a team member are shown as "not matched", with a link to the matching screen, so their missing calls are visible.
*   The same visibility rule as the staff calls report: business admins and managers see all rows, sales executives see their own, and the Super Admin sees a chosen business.
*   The page works in demo mode, with loading, empty and error states.

## Non-Goals

*   Scores, rankings, "best first" sorting, colour scales, targets, daily deadlines, alerts or penalties.
*   Building AI calling, or counting AI calls as an executive's follow-ups.
*   Capturing calls from personal phones or personal WhatsApp.
*   Rebuilding exactly who owned a lead at every past moment. Outcomes go to the current owner.
*   Changing or removing the Reports page's Staff calls card.
*   New chart libraries, frameworks or database tables.

## Open Questions

*   **Crocodial missed-call values**: the sync stores Crocodial's `call_type` text as given, defaulting to `outgoing`. The plan counts a call attempt only when `call_type` starts with `outgoing`. This must be checked against real Crocodial data before release. If Crocodial uses other words, only the one filter in the database function changes.

## Critical User Journeys (CUJs)

### CUJ 1: Owner checks the week

*   **Given**: A business admin is signed in, and the team has worked leads through Crocodial and the app over the last 7 days.
*   **When**: They open Performance from the menu and pick "7 days".
*   **Then**: They see one row per team member in name order, each with "leads followed up X of Y open" and the other counts, and a Needs attention list of the specific leads untouched past the limits, each linking to the lead.

### CUJ 2: Executive sees their own slipping leads

*   **Given**: A sales executive owns 40 open leads, two of which have had no follow-up for 8 days.
*   **When**: They open Performance.
*   **Then**: They see only their own row and those two leads in Needs attention. They cannot see anyone else's numbers or leads.

### CUJ 3: A reassigned lead is not blamed on the new owner

*   **Given**: A lead untouched for 10 days is reassigned from Ravi to Priya today.
*   **When**: The admin opens Performance.
*   **Then**: The lead is not flagged, because its clock restarted at the assignment. If Priya hasn't followed it up 7 days from now, it will be flagged under her.

### CUJ 4: Unmatched Crocodial caller

*   **Given**: An executive makes calls through Crocodial, but their Crocodial account is not matched to their FMS profile.
*   **When**: The admin opens Performance.
*   **Then**: A "not matched" row shows those calls with a link to the matching screen, so the executive's work is not silently missing.

## Technical Plan (Architecture)

The page follows the same path as the existing staff calls report, end to end. That report already solves period handling, India time, business scoping and "executive sees own row", so the plan copies it rather than inventing a new shape.

```text
 Performance page (admin, /performance)
        │  usePerformance(days)            ← React Query hook, keyed ['performance', days]
        ▼
 ReportRepository.performance(days)        ← API client in real mode; mock data in demo mode
        │  GET /api/v1/reports/performance?days=1|7|30
        ▼
 API route (apps/api, Hono)                ← checks days, passes the caller's token and viewed business
        │  rpc('team_performance_report', { p_days, p_business })
        ▼
 Postgres function (security definer)      ← all counting happens here, in one call
   reads: profiles, leads, timeline_events, crocodial_calls, crocodial_staff, site_visits
   returns: { rows: [...per person], unmatched: [...Crocodial staff], attention: [...flagged leads] }
```

### 1. The database function: `public.team_performance_report(p_days int, p_business uuid) returns jsonb`

This is the only real logic, and it lives in one new migration. It copies the guard lines of `crocodial_call_report` word for word:

*   **Business**: the Super Admin passes the business they are viewing. Everyone else gets their own business, whatever they pass.
*   **Executive**: `mine` is set to the caller's id when their role is `sales_executive`, and every part of the result is filtered by it.
*   **Period**: the start is midnight India time, `(p_days - 1)` days ago. Only 1, 7 and 30 are accepted.
*   **Errors**: an inactive caller or a caller with no business gets error `42501`, and an unknown period gets `22023`.

Inside, it builds three parts.

**a. Real follow-ups in the period.** This is one internal list. Each item records who did it, on which lead, and when.

*   From `timeline_events`: kept when `actor_id` is set and `at >= start`, and one of these is true:
    *   `kind = 'note'` and the title is not like `'Follow-up set for%'`
    *   `kind = 'whatsapp'`
*   From `crocodial_calls`: kept when `connected` is true and `call_at >= start`. The person comes through `crocodial_staff.profile_id`.

AI calls (`ai_call`), edits, assignments, lead creation and stage lines are left out by the kind filter. Lines with no person (automation, the cycle job) are left out by `actor_id is not null`.

**b. One row per person.** Rows come from active profiles in the business whose role is `sales_executive` or `sales_manager`, plus any `business_admin` who owns at least one open lead. This settles the earlier question about who gets a row: admins who don't sell don't appear as empty rows. Each row holds:

| Field | How it is counted |
| --- | --- |
| `newLeads` | Leads they own now that were created or assigned in the period, using the latest `assignment` line or `created_at` |
| `openLeads` | Leads they own now where stage ≠ booking, qualification ≠ not_qualified and `flow_closed_at` is null |
| `followedUp` | Distinct leads in list (a) for this person |
| `connected` | Count of their connected `crocodial_calls` in the period |
| `attempts` | Count of their `crocodial_calls` in the period where connected is false and `call_type` starts with `outgoing` |
| `notes` | Count of their note lines in list (a) |
| `movedForward` | Their `stage` lines in the period where the new stage ranks after the old one (from `meta`) |
| `visits` / `aiVisits` | Their hosted `site_visits` (`owner_id`) with status completed and visit time `at` in the period, and how many of those were `booked_via = 'AI call'` |
| `bookings` | Leads they own with a `stage` line to booking in the period |

Rows are sorted by name.

**c. The Needs attention list.** For each open lead (the same filter as `openLeads`), the function works out when the lead was last touched. That is the latest of three times:

*   the lead's `created_at`
*   its latest `assignment` timeline line
*   its latest real follow-up at any time, with no period limit

The lead is flagged when either is true:

*   It has never had a real follow-up and is more than 24 hours old, counted from creation or assignment.
*   More than 7 days have passed since it was last touched, or more than 3 days when the stage is `negotiation`.

Leads with a site visit whose status is `scheduled` or `confirmed` and whose time is in the future are skipped. Each flagged item returns the lead id, the customer name, the owner's name, the stage, the days since it was last touched, and the reason (`new_not_contacted` or `untouched`). The list is sorted with the longest-untouched lead first.

**Unmatched Crocodial staff.** Crocodial staff with no `profile_id` are listed with their call counts for the period, as `crocodial_call_report` already does today.

**Speed.** One new index, `timeline_events (business_id, at)`, makes the period scan a range read. The latest-touch lookup per open lead uses the existing `(lead_id, at desc)` index. For a business with a few thousand open leads, this should finish well under a second. That is an estimate. It gets checked with `explain analyze` on seed data during implementation.

### 2. API

There is one new handler, `performanceReport`, in `apps/api/src/reports/`, registered as `GET /api/v1/reports/performance`. It is a copy of `callReport`: it checks `days`, calls the function with the caller's token, turns `42501` into a 403, and returns the JSON as is.

### 3. Shared type

`PerformanceReport` covers `{ rows: PerformanceRow[]; unmatched: UnmatchedStaffRow[]; attention: AttentionLead[] }`. It goes next to `StaffCallRow` in the admin data layer, following that type.

### 4. Admin app

*   **Data**: `ReportRepository` gets an optional `performance?(days)` method, implemented in `data/api/reports.ts`. The demo repository returns mock data built from the existing demo dataset, so the page also works in demo mode.
*   **Route and menu**: `app/(app)/performance/page.tsx` renders a new `Performance` screen from `screens.tsx`. A **Performance** item goes into `BUSINESS_NAV` after Reports. Sales executives see the item too, since they see their own row. This makes nine daily menu items where the code's comment says eight, so the comment is updated.
*   **Page** (`views/performance/PerformancePage.tsx`):
    *   a `PageHeader` with the line stating what counts
    *   the 1 / 7 / 30-day switcher already used by the staff calls card (`Segmented`)
    *   the people table, in name order
    *   the unmatched Crocodial rows with a link to the matching screen
    *   the Needs attention list, where each lead links to its lead page

    It reuses `Table`, `Card`, `Avatar` and the empty, loading and error states the Reports page uses. It does not use colour scales and has no totals row.

### 5. Security and privacy

All filtering happens inside the database function, using the caller's own token. The API adds no permission logic of its own, so an executive can't widen what they see by changing the request. The function returns names and lead ids only. Phone numbers are not included.

### 6. Rollout and rollback

The change adds one migration (the function and the index), one API route and one page. No existing table, function or screen changes behaviour. Rollback means dropping the function and the index, and removing the route and the menu item.

## Alternatives Considered

### Alternative A: A "Follow-ups" card on the Reports page

*   **Pros**: Reuses the Reports period switcher and layout. No new route, menu item or screen file, so fewer files that often conflict between branches.
*   **Cons**: Reports already counts bookings and visits from *leads added* in the period. A card counting those *made* in the period puts two different numbers for the same person on one page. Reports also gets longer.
*   **Reason for Rejection**: Rejected by author: the owner wants Performance as its own menu page, which also keeps the two meanings of "bookings" on separate pages.

### Alternative B: Extend `crocodial_call_report`

*   **Pros**: One function instead of two, and its guards already exist.
*   **Cons**: Its rows come from Crocodial staff, so anyone not set up in Crocodial is missing. Adding notes, stages, visits and neglect would change a function the Reports page depends on.
*   **Reason for Rejection**: Rejected by author: a new function lists every team member and leaves the existing report unchanged.

### Alternative C: Use `leads.last_activity_at` for neglect

*   **Pros**: One indexed column, the simplest query.
*   **Cons**: Any edit to a lead resets it, including reassignment, so neglect gets hidden. Crocodial calls never update it, so a lead called daily looks untouched. Making the Crocodial sync update it would add one "Updated lead" audit line for every call.
*   **Reason for Rejection**: Rejected by author: it is wrong in both directions. Neglect is worked out from history instead.

### Alternative D: Read answered or missed calls from the timeline copy

*   **Pros**: All follow-ups would come from one table.
*   **Cons**: The timeline line for a call is written once, on the first sync, and never updated, so a call's result can be out of date there.
*   **Reason for Rejection**: Rejected by author: `crocodial_calls.connected` is kept current, so calls are read from there.

### Alternative E: Store neglect flags on the lead

*   **Pros**: Reading the page would be a plain lookup.
*   **Cons**: It needs a scheduled job and a new column, and the flags go stale between runs.
*   **Reason for Rejection**: Rejected by author: working the flags out when the page loads is cheap at this scale and never stale.

### Alternative F: Strict follow-up deadlines by stage

*   **Pros**: A precise rule: first contact within 1 hour, then every 2 days, daily in negotiation.
*   **Cons**: It pressures the team and flags many leads that are fine.
*   **Reason for Rejection**: Rejected by author: the owner wants to give the team buffer. Only the loose limits remain (24 hours for a new lead, 7 days, or 3 in negotiation).

### Alternative G: A single performance score or ranking

*   **Pros**: One number per person, easy to compare.
*   **Cons**: Any score rewards whatever it counts, such as call volume, and invites padding. It turns the page into a scoreboard.
*   **Reason for Rejection**: Rejected by author: the page shows plain counts against each person's own workload, and flags leads, not people.

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Security & Privacy**: The database function is the only place that filters rows. It uses the caller's token, so row level security and the role check both apply. It returns customer names and lead ids, never phone numbers. An executive's response contains only their own row and their own flagged leads, and the pgTAP tests prove it.
*   **Performance**: There is one request per page load, and the database does all the counting. The new `(business_id, at)` index on `timeline_events` keeps the period scan bounded. The target is under 1 second for 5,000 open leads on seed data, measured with `explain analyze`.
*   **Rollout & Rollback**: Additive only, with no changes to existing tables. Rollback: `drop function public.team_performance_report(int, uuid); drop index public.timeline_events_business_at_idx;`, then revert the app commit.

### Future Improvements

*   Record the old and new owner ids on assignment timeline lines, so "assigned in this period" is exact even after several reassignments.
*   Show each executive their own flagged leads on Home, in "needs your attention".
*   Count WhatsApp follow-ups once messaging (backend phase 3) writes `whatsapp` lines with a person.
*   Check the AI call exclusion again once live AI calling (phase 5) exists.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

This is one pull request into `main`, on a branch `claude/performance-page`, following `AGENTS.md`.

### Target Files to Create/Modify

#### 1. `supabase/migrations/20261214000500_team_performance_report.sql` (Create)

*   **Type / Scope**: Postgres migration.
*   **Proposed Changes**:
    *   `create index timeline_events_business_at_idx on public.timeline_events (business_id, at);`
    *   `create function public.team_performance_report(p_days int, p_business uuid) returns jsonb`, with `language plpgsql stable security definer set search_path = ''`.
        *   The guard block is copied from `crocodial_call_report`: the `b`, `mine` and `start` variables, the `is_active` check and the `p_days in (1, 7, 30)` check.
        *   The body follows Technical Plan section 1. It uses CTEs `fu` (real follow-ups in the period), `touch` (latest real follow-up per lead, any time), `assigned` (latest assignment line per lead), `people`, `open_leads`, and the three output arrays.
        *   The stage order for "moved forward" is acquisition < awareness < qualification < sales_conversation < site_visit < negotiation < booking. It is an `array_position` over a literal array, the same order as `leads.stage`.
    *   The result is `jsonb_build_object('rows', …, 'unmatched', …, 'attention', …)`.
        *   Row keys: `profileId`, `name`, `role`, `newLeads`, `openLeads`, `followedUp`, `connected`, `attempts`, `notes`, `movedForward`, `visits`, `aiVisits`, `bookings`.
        *   Unmatched keys: `employeeId`, `name`, `calls`, `connected`.
        *   Attention keys: `leadId`, `customerName`, `ownerId`, `ownerName`, `stage`, `daysUntouched`, `reason`.
    *   `revoke execute … from public, anon; grant execute … to authenticated;`
    *   A rollback line in the header comment, as in the other migrations.

#### 2. `/mnt/project-files/backend/9-live-update-performance.sql` (Create, project files, not the repository)

*   **Type / Scope**: A hand-run SQL file for the live database, following files 3 to 8.
*   **Proposed Changes**: The same SQL as file 1, plus the `supabase_migrations.schema_migrations` insert used by the earlier live-update files.

#### 3. `supabase/tests/performance_report.test.sql` (Create)

*   **Type / Scope**: pgTAP test, in the style of `crocodial_report.test.sql` and `reports.test.sql`.
*   **Proposed Changes**: Sets up a known set of leads, timeline lines, Crocodial calls and visits for business A, then checks:
    *   An executive gets one row (their own), and only their own leads in `attention`.
    *   A manager and a business admin get every row. A user from business B gets nothing from A.
    *   Lines that don't count as follow-ups: an `ai_call` line, an `edit` line, an `assignment` line, a "Follow-up set for" note, and a line with no person.
    *   `followedUp` counts distinct leads: two notes and a connected call on one lead count as 1.
    *   An unanswered outgoing call counts in `attempts`, and an unanswered incoming one does not.
    *   Neglect:
        *   A new lead with no follow-up for 30 hours is flagged `new_not_contacted`.
        *   An open lead untouched for 8 days is flagged, and one untouched for 6 days is not.
        *   A negotiation lead untouched for 4 days is flagged.
        *   A lead untouched for 10 days but reassigned today is not flagged.
        *   A "Not a fit" lead, a lead closed by the cycle and a lead with an upcoming visit are not flagged.
    *   `aiVisits` counts a completed visit with `booked_via = 'AI call'`.
    *   An unknown period raises `22023`, and an inactive user raises `42501`.

#### 4. `apps/api/src/reports/performance.ts` (Create)

*   **Type / Scope**: Hono handler.
*   **Proposed Changes**: `performanceReport(c)` is a copy of `callReport`, calling `rpc('team_performance_report', { p_days, p_business: caller.viewBusinessId ?? null })`. It returns 422 for a bad `days`, 403 for `42501`, and otherwise `ok(c, data)`.

#### 5. `apps/api/src/routes.ts` (Modify)

*   **Proposed Changes**: Import `performanceReport` and add `app.get('/api/v1/reports/performance', performanceReport);` next to the existing `/reports/calls` route.

#### 6. `apps/api/test/reports.int.test.ts` (Modify)

*   **Type / Scope**: API integration test.
*   **Proposed Changes**: Add cases for `GET /api/v1/reports/performance`: `days=7` returns `{ rows, unmatched, attention }`, `days=5` returns 422, and an executive's response has one row.

#### 7. `apps/admin/src/data/repositories.ts` (Modify)

*   **Proposed Changes**: In the Reports block, add `performance?(days: 1 | 7 | 30): Promise<PerformanceReport>;` to `ReportRepository`, and the `PerformanceRow`, `UnmatchedStaffRow`, `AttentionLead` and `PerformanceReport` interfaces next to `StaffCallRow`. In the demo repositories, add `performance: (days) => delay(performanceDemo(days, …))`.

#### 8. `apps/admin/src/data/mock/performance.ts` (Create)

*   **Type / Scope**: Demo data builder.
*   **Proposed Changes**: A pure function `performanceDemo(days, leads, members, visits)` that builds a `PerformanceReport` from the existing demo dataset, using the same rules in simplified form. Demo mode then shows realistic rows and a few flagged leads. Existing mock records are not changed.

#### 9. `apps/admin/src/data/api/reports.ts` (Modify)

*   **Proposed Changes**: Add `performance: (days) => api<PerformanceReport>(\`/reports/performance${query({ days: String(days) })}\`)`.

#### 10. `apps/admin/src/data/queries.ts` (Modify)

*   **Proposed Changes**: Add `usePerformance(days)` next to `useCallReport`, with query key `['reports', 'performance', days]` and `placeholderData: keepPreviousData`.

#### 11. `apps/admin/src/views/performance/PerformancePage.tsx` (Create)

*   **Type / Scope**: Screen.
*   **Proposed Changes**:
    *   A `PageHeader` titled "Performance". Its description reads "How each person is working their leads. Counts calls through Crocodial and notes recorded in the FMS." It adds "Your own leads." for an executive, and "Demo data." in demo mode.
    *   A `Segmented` period control with Today / 7 days / 30 days. The default is 7 days.
    *   A people table, in name order, with these columns: Person, Followed up ("38 of 42"), New leads, Connected calls, Attempts, Notes, Moved forward, Site visits (with "2 by AI" beneath when non-zero), Bookings made. On narrow screens it becomes stacked cards, as the Reports team table does.
    *   An "Unmatched in Crocodial" block, shown only when there are rows, linking to `/sources`, where the Crocodial matching card is.
    *   A "Needs attention" card listing the flagged leads, each with customer name, owner, stage, "untouched 9 days" or "not contacted yet", and a link to `/leads/<id>`. Its empty state reads "No lead has gone untouched past the limits."
    *   Loading, empty and error states, as on `ReportsPage`. There is no colour scale and no totals row.

#### 12. `apps/admin/src/views/performance/PerformancePage.test.tsx` (Create)

*   **Type / Scope**: Vitest + Testing Library.
*   **Proposed Changes**: Renders with the demo repository and checks the table rows and the "X of Y" text. Checks that the Needs attention links point to lead pages, that switching the period refetches, and the empty state.

#### 13. `apps/admin/src/data/mock/performance.test.ts` (Create)

*   **Type / Scope**: Unit test.
*   **Proposed Changes**: Tests `performanceDemo` on a small fixture: distinct-lead counting, the 24-hour, 7-day and 3-day limits, and the three exclusions.

#### 14. `apps/admin/src/screens.tsx` (Modify)

*   **Proposed Changes**: `export const Performance = screen(() => import('@/views/performance/PerformancePage').then((m) => m.PerformancePage), 'business', undefined, 'reports');`, next to `Reports`. It uses the `reports` area, which is already connected.

#### 15. `apps/admin/app/(app)/performance/page.tsx` (Create)

*   **Proposed Changes**: A route file that renders `<Performance />`, the same as `reports/page.tsx`.

#### 16. `apps/admin/src/components/shell/nav.ts` (Modify)

*   **Proposed Changes**: Add `{ to: '/performance', label: 'Performance', icon: Gauge }` to `BUSINESS_NAV` after Reports, importing `Gauge` from `lucide-react`. Update the "eight destinations" comment to nine.

#### 17. `docs/STATUS.md`, `docs/design/SCREEN_INVENTORY.md` (Modify)

*   **Proposed Changes**: Add a Performance entry under what is real, saying what counts, what does not (personal phones and WhatsApp), and that WhatsApp shows 0 until phase 3. Add the screen to the inventory.

#### 18. `docs/designs/sales_performance.md` (Create)

*   **Proposed Changes**: This design document.

### Verification Plan

*   **Compilation/Build**: `npm run typecheck`, `npm run build`
*   **Unit Tests**: `npm test`, including the new page test and the demo-builder test.
*   **Static Analysis & Linting**: `npm run lint`
*   **Database**: `npm run db:reset && npm run test:db`, so the new pgTAP file and every existing one pass. Run `explain analyze` on the function with 5,000 seeded open leads and record the time in the pull request.
*   **E2E/Integration**: The API integration tests in `apps/api/test/reports.int.test.ts`. Open the page in demo mode at 360 px and 1440 px, and check keyboard focus and the links to lead pages.
*   **Before release**: Check Crocodial's real `call_type` values against the `outgoing` filter (see Open Questions).

*Drafted with EGM*
