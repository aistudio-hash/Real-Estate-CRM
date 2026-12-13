# Follow-up cycle on real data (no sending) — design

**Why.** The follow-up cycle screen (Day 1/3/7/15/21 per stage) only worked in the demo. With real leads it said
"not connected". The owner wants the whole system built; messaging needs a WhatsApp provider choice, so this step makes
the *bookkeeping* real and sends nothing.

**What changes**
- Each real lead now carries its place in the cycle: stage (Awareness, Conversation, Conversion), when that stage's Day 1
  is due (next 09:00 India time), last reply time, and when and why it closed. New leads start at Awareness (or the stage
  that matches their funnel step).
- "Check replies and bookings now" runs the same rules as the demo (`decideFlow` in `packages/shared/src/flow.ts`),
  inside the database (`run_follow_up_cycle`), for the caller's own business. Only a business admin or sales manager can run it.
  A lead whose funnel step moved on moves to the next cycle stage; a lead marked "Not a fit", or silent three days after
  Day 21, closes. Each change writes one honest line in the lead's history ("Follow-ups: moved to Conversation ·
  Now in conversation"), never a message.
- "Reopen follow-ups" restarts a closed lead at its funnel stage (`reopen_follow_ups`). Refused for "Not a fit" leads
  and leads still running. Anyone who may edit the lead can reopen it.
- These changes do not count as lead activity and do not write "Updated lead" audit lines for every lead.
- In real-data mode the badges say "Day 3 due", not "Day 3 sent", and the page says messages are not sent yet.

**Not in this step (owner decisions)**
- Sending the messages (phase 3: provider choice), the outbox and the timed scheduler (pg_cron or Vercel/Cloudflare cron).
- "Last reply" is only filled in once inbound messages exist (phase 3); until then a reply is shown by moving the lead's stage.
- The original Day 1/3/5/7/10 (AI call)/15/21 schedule: see the architecture review; the approved flow is unchanged.

**Approaches considered.** (1) Run the rules in the API with the user's session, row by row — two copies of the timing
rules are avoided but the run is not atomic and hits row limits. (2) Run them in one database function — atomic, works
for any number of leads, and a scheduler can call it later. Chosen: (2); the pgTAP tests pin the same cases as the shared
unit tests so the two copies cannot drift unnoticed.
