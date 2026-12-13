# Design decisions log

| # | Decision | Rationale | Status |
|---|---|---|---|
| D1 | Sprint 1 concepts built on a live design canvas, not yet in the React/Vite app | Fast side-by-side comparison of three genuinely different directions before committing code; the repository was empty | Done |
| D2 | One shared demo dataset (Sahyadri Developers; Aaranya Residences, Seawoods Crest, Ulwe Greens, Panvel Skyline; 12 named leads; executives Kavya, Siddharth, Neha; AI agent Saanvi) | Screens must tell one consistent story; becomes the mock repository contract in Sprint 2 | Done |
| D3 | Funnel stage, qualification, automation and communication are separate status dimensions | Brief requires telling apart *why* a lead is stuck | Proposed |
| D4 | Extracted values carry provisional vs confirmed state | Spoken budgets/timelines are often hedged; trust requires showing certainty | Proposed |
| D5 | Single-hue sequential encoding for funnel and source charts; no multi-hue categorical palettes yet | Stages are ordered magnitude, not categories; avoids rainbow funnels | Proposed |
| D6 | Status never by colour alone — glyph (■ ◧ □ ✕ ✓ ◌) plus text | WCAG 1.4.1 | Proposed |
| D7 | Recommend Direction A, with B's dark surfaces for live calling | See DESIGN_DIRECTIONS.md | Superseded by D11 |
| D8 | Typeface changed to Plus Jakarta Sans (single family) | Client asked for a different font; one family simplifies the system | **Approved** |
| D9 | Home dashboard limited to four figures, pipeline and five attention items | Client asked for a simpler dashboard; secondary analytics move to Reports | **Approved** (client: "go with D") |
| D10 | Plain-language stage labels mapped 1:1 to brief stages | Easier for sales executives; reversible | Proposed |
| D11 | **Direction D approved** as the product direction | Client approval, Sprint 1 review round 2 | Approved |
| D12 | Hamburger in the top bar controls the sidebar: desktop toggles full ↔ rail (persisted), tablet opens an overlay drawer over a rail, mobile opens a drawer | Client asked for a hamburger to hide the side panel; keeps one control across all sizes | Built, verified |
| D13 | Mobile gets a bottom tab bar (Home, Leads, Inbox, AI calling, More) in addition to the drawer | Thumb reach on phones; the four daily destinations shouldn't need two taps | Built |
| D14 | Tables become card lists below 768 px; tasks move above the overview below 1024 px | No horizontal scrolling on phones; what needs the user comes first | Built |
| D15 | Components hand-built in the shadcn pattern (Radix + cva) instead of via the shadcn CLI | CLI registry unreachable from the build environment; outcome is the same owned code | Done |
| D16 | Code app is now the design source of truth; canvas boards are frozen as Sprint 1 history | Avoids two diverging sources | Done |
| D17 | Lead filters use a segmented radio group, not tabs | Tabs without panels are invalid ARIA (found by axe) | Done |
| D18 | Server state through TanStack Query hooks (`data/queries.ts`) over the repository layer | Caching, loading/error states and invalidation behave as they will against a real API; swapping in the API changes only the repositories | Done |
| D19 | Forms use react-hook-form with zod schemas (`data/schemas.ts`); repositories re-validate with the same schemas | One definition of valid input for the UI and the data boundary | Done |
| D20 | Authentication is simulated: fictional demo accounts, fixed demo MFA code, session in sessionStorage, guards in the UI only | The brief excludes real auth in this phase; a real backend must enforce every role rule server-side | Done |
| D21 | Super Admin works in a "Platform" workspace and can step into any active business through the top-bar switcher | The client owns the platform and needs to see each business as its admin does | Done |
| D22 | Chart series use dedicated tokens `--fms-chart-1/2`, validated for colour-blind separation, chroma and contrast in both themes; the brand accent failed the chroma check for chart use | Brand colours are not automatically good series colours | Done |
| D23 | Live preview is a hash-routed build with relative asset URLs; normal builds keep history routing and absolute URLs | Static preview hosting has no URL rewrites; the QA suite caught relative URLs breaking deep links | Done |
| D24 | Vitest + Testing Library for unit and component tests; the Playwright script stays for visual, accessibility and end-to-end checks | Fast logic tests plus real-browser checks | Done |
| D25 | Pipeline drag and drop uses dnd-kit with a "Move to…" menu on every card; phones get a stage picker and a list instead of a board | Dragging can't be the only way to move a lead (WCAG 2.5.7), and a seven-column board doesn't fit a phone | Done |
| D26 | Mouse drags start anywhere on a card; touch drags need a 200 ms press so swiping still scrolls; keyboard drags start from a grip button | Keeps tablets scrollable and avoids a card acting as a button that wraps links | Done |
| D27 | Drops go to the column under the pointer, with a narrow auto-scroll edge | QA showed the board auto-scrolling and dropping a lead into "Booked" by mistake | Done |
| D28 | Stage moves are optimistic and roll back with a reason; a "Not a fit" lead can't move past Qualifying until requalified | The board feels instant, and the rule is enforced in the data layer, not only the UI | Done |
| D29 | Adding a lead checks the number against existing leads and names the possible match; "Add anyway" is a deliberate second step | Duplicate leads waste calls and confuse ownership | Done |
| D30 | Requirements show certainty: "Heard" (from an AI call) vs "Confirmed"; saving the edit form confirms them | Provisional AI extraction must never look like confirmed customer data | Done |
| D31 | Lead sources live in a business-only secondary nav, not the eight daily destinations; webhook addresses are placeholders on example.com and secrets are never shown | Set-up pages are occasional; integrations are simulated in this phase | Done |
| D32 | Every outgoing message is stored with status "Simulated · not sent"; every call view carries a "Simulated call" label | The brief forbids real messages and calls in this phase, and the UI must never imply otherwise | Done |
| D33 | WhatsApp's 24-hour reply window is shown on each conversation; after it closes, only approved templates can be sent, and unapproved templates are visible but disabled | Mirrors WhatsApp Business rules so the real integration won't surprise users | Done |
| D34 | Non-English messages and transcripts show the original script with an English translation underneath, with a Translate switch; text is tagged `lang="hi"`, `"mr"` or `"gu"` | Teams read mixed-language conversations; screen readers and fonts need the right language | Done |
| D35 | AI-suggested replies are offered, never sent automatically, and labelled "AI, simulated" | A person stays in control of what customers receive | Done |
| D36 | The live call view replays transcript and captured details in real time, with a Pause control | Auto-updating content needs a way to stop it (WCAG 2.2.2) | Done |
| D37 | The agent must say it is an AI before anything else, calls are limited to 09:00–21:00, and Do Not Disturb numbers are skipped by default | Honest disclosure and telecom calling rules are built into the validation, not left to policy | Done |
| D38 | Automation steps are edited in place and reordered with up/down buttons, not drag and drop; a test run walks a sample lead through and sends nothing | Keyboard- and touch-friendly by default; safe to try | Done |
| D39 | Rules enforced in the data layer: no check as the first step, a wait between two AI calls, a stage required for stage triggers, and no switching on with unapproved templates | The same rules hold when a real backend replaces the mock | Done |
| D40 | Automations live in the business secondary nav next to Lead sources | Set-up work, not a daily destination; the eight main destinations stay unchanged | Done |
| D41 | Follow-ups run stage by stage: three cycle stages (Awareness, Conversation, Conversion) laid over the seven funnel steps, each with its own Day 1/3/7/15/21 | Taken from the Sales Admin project, which already works this way; the funnel stays the single place a stage changes, the cycle only follows it | Done |
| D42 | Silent Awareness and Conversation leads close 3 days after Day 21 and can be reopened; Conversion (booked) leads never close and are handed to a person | Nobody is messaged forever, and a buyer who paid is never dropped by a timer | Done |
| D43 | Follow-up cycle lives in the business secondary nav above Automations | Set-up and monitoring, not a daily destination | Done |
| D44 | The public property site is a public route of the admin app (`/site/:projectId`) with a CSS 3D building, not a separate Next.js + Three.js app | No new framework without the owner's yes; the prototype shows the experience, the build phase picks the real 3D stack | Done |
| D45 | The website "AI" and the property assistant answer only from the project record and hand anything else to the sales team | A buyer must never be told a price, date or amenity the developer did not enter | Done |
| D46 | A website enquiry always becomes a lead (source "3D website"), even for a known number; a visit booked there moves the lead to Site visit | No enquiry is lost; duplicates are merged by a person from Customer 360° | Done |
| D47 | Funnel report shows each step against the step before, not only against all leads | Shows exactly where leads are lost; the bar still shows the share of all leads | Done |
| D48 | Business quiet hours must cover 21:00 to 09:00 | Indian telemarketing rules; the AI agent and follow-ups must never call late at night whatever a business sets | Done |
| D49 | Team, System health and Settings live in the business secondary nav | Occasional set-up pages; the eight daily destinations stay unchanged | Done |
| D50 | Backend stack: Hono on Cloudflare Workers, Supabase (PostgreSQL, Auth) in Mumbai, Cloudflare R2 | Same stack and lessons as the AI CRM; Supabase cloud now, self-host later (owner) | Done |
| D51 | The database is the security boundary: row level security per business and role; the API queries with the caller's own token | Even an API bug cannot show one business another's data | Done |
| D52 | Full phone number only for the lead's owner; managers and admins use an audited "show number" | Owner decision; salespeople need the number to call, everyone else sees it masked | Done |
| D53 | Timeline and audit rows written by database triggers in the same statement as the change | No path can change a lead without its history | Done |
| D54 | The admin app runs on Next.js 16 (App Router): one route file per screen, screens unchanged as client components, the Hono API served under `/api/v1` by the same app | Owner decision (12 Dec): a production stack with server-checked sign-in and one deployment for screens and API; a page-by-page port keeps the approved screens identical | Done |
| D55 | The shareable static preview is a static export of the demo with every demo id pre-rendered, replacing D23's hash-routed build | Next.js routes use normal URLs; pre-rendering the demo ids keeps deep links and refreshes working without URL rewrites | Done |
| D56 | Keep Plus Jakarta Sans and the four Home metrics. Use an original architectural drawing on sign-in and the new leads card, and place calling status below tasks on wide screens. | Establish a real estate identity while keeping the pipeline readable and the mobile task list first. The drawing is decorative and conveys no data. | Proposed |
| D57 | Use Precision for the shared CRM, Estate for properties and Command for queues. | Monthly metrics and project totals stay in separate sections. Queue links keep their filters, the customer drawer follows the sorted list and changing the scope clears selection. The demo uses labelled illustrations. Real records retain elevations until authorised photography is available. | Local implementation |
