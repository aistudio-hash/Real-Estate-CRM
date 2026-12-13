# Plan 5: business settings and real Home numbers

Backend phase 1, plan 5. Builds on plan 4. Owner's instruction: build the remaining plans overnight, one pull request each,
providers simulated, nothing merged or deployed.

## Why

After plan 4 a business can add projects and see its team, but its Home page and Settings page still say "not connected yet".
Plan 5 makes both real so a business admin can run a day from real numbers.

## Goals

- **Business settings, real:** display name, legal name, GSTIN, support phone, office hours, quiet hours, languages and the
  three notification switches. The business admin saves them; managers and executives read them. The same rules as the demo
  form (GSTIN shape, quiet hours covering 21:00–09:00) are checked on the server and in the database.
- **Home, real:**
  - new leads this month with the change against last month;
  - qualified leads this month;
  - bookings this month with the conversion rate;
  - the pipeline counts by stage;
  - a sample of leads in the chosen stage;
  - "Needs your attention", built from real tasks (overdue and due today) and new unassigned leads. Ticking an item that is
    a task marks the task done for real.
- Numbers count every lead of the business (in the database, not limited by row caps), whoever is looking.

## Non-goals

- Site visits and AI calling on Home say "not connected yet" (later phases).
- The booking value stays hidden until bookings carry a price.
- No notification is actually sent; the switches are stored for when messaging is connected.
- Lead import (CSV) is out: it needs a new screen that the approved design does not have. Recorded as a pending decision.

## Approaches

1. **Database functions for the numbers, the API passes them through (chosen).** One `dashboard_summary()` and one
   `dashboard_attention()`, both checked by `is_active()`. Counts are exact and cheap.
2. Count in the API from lead rows: wrong for executives (they can only read some leads) and capped at 1,000 rows. Rejected;
   plan 4's review found exactly this.
3. A materialised summary table refreshed by a job: needs background jobs, which are not set up yet. Later, if needed.

## Decided

- Settings live on `businesses` as new columns; `save_business_settings` is security definer, business admin only, audited.
- Attention: tasks of the caller (all tasks of the business for admins and managers), open, due today or earlier, plus leads
  created in the last 3 days with no owner (admins and managers only). At most 20 items, overdue first.
- The Home page header shows today's real date in real-data mode.

## Left to the builder

Exact copy for the "not connected yet" cards, ordering inside the same urgency.
