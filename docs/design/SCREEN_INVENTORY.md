# Screen inventory

Statuses: Not started · Wireframe ready · High-fidelity design ready · Interactive prototype ready · Responsive verified · Accessibility reviewed · Approved

| Screen | Env | Sprint | Status |
|---|---|---|---|
| Direction comparison gallery | — | 1 | Interactive prototype ready |
| Business Admin dashboard — A / B / C | B | 1 | Interactive prototype ready (concept) |
| Lead management — A / B / C | B | 1 | Interactive prototype ready (concept) |
| Live AI qualification — A / B / C | B | 1 | Interactive prototype ready (concept) |
| Live AI qualification — mobile (A) | B | 1 | Interactive prototype ready (concept) |
| Home dashboard, Leads, Live AI qualification — D (simplified redesign) | B | 1 | **Approved** (concept; code version is now the source of truth) |
| Component showcase (`/design-system`) | B | 2 | Responsive verified · Accessibility reviewed (automated) |
| App shell: sidebar + hamburger (rail / overlay / drawer), top bar, ⌘K, mobile tab bar | B | 2 | Responsive verified · Accessibility reviewed (automated) |
| Home dashboard — D (code) | B | 2 | Responsive verified · Accessibility reviewed (automated) |
| Leads list + record drawer — D (code) | B | 2 | Responsive verified · Accessibility reviewed (automated) |
| Authentication (login, forgot/reset, recovery, MFA) | A | 3 | Responsive verified · Accessibility reviewed (automated) · simulated |
| Super Admin dashboard | A | 3 | Responsive verified · Accessibility reviewed (automated) |
| Business management (list, create, detail, suspend) | A | 3 | Responsive verified · Accessibility reviewed (automated) |
| Platform administration (users & roles, integrations, audit log, settings) | A | 3 | Responsive verified · Accessibility reviewed (automated) |
| Tasks & updates (board, project updates, client tab) | A | 9 | Interactive prototype ready (demo only, no database yet) |
| Billing & dues, client Billing tab, Amuwa team | A | 9 | Interactive prototype ready (demo only, no database yet) |
| Projects gallery/table, project workspace, create wizard | B | 3 | Responsive verified · Accessibility reviewed (automated) |
| Resale property: add (4 steps), page, edit, on hold and sold | B | 3 | Responsive verified · Accessibility reviewed (automated) |
| Customer 360° (profile, timeline, notes, tasks, requirements, owner) | B | 4 | Responsive verified · Accessibility reviewed (automated) |
| Live funnel workspace (drag-and-drop board, phone stage list) | B | 4 | Responsive verified · Accessibility reviewed (automated) |
| Add / edit lead, duplicate check, bulk assignment | B | 4 | Responsive verified · Accessibility reviewed (automated) |
| Lead sources (stats + simulated connect flow) | B | 4/7 | Responsive verified · Accessibility reviewed (automated) · simulated |
| AI calling dashboard, live call view, call detail, agent configuration | B | 5 | Responsive verified · Accessibility reviewed (automated) · simulated |
| Sales automation studio (list + step editor + test run) | B | 5 | Responsive verified · Accessibility reviewed (automated) · simulated |
| Unified inbox (WhatsApp, SMS, email, web chat; templates; translations) | B | 5 | Responsive verified · Accessibility reviewed (automated) · simulated |
| Follow-up cycle: stage-by-stage Day 1/3/7/15/21 plan, cycle steps, check now, reopen; badge on Customer 360° | B | 6 | Interactive prototype ready · spot-checked at 1440 and 390 (axe clean) · simulated |
| AI website generation studio | B | 7 | Interactive prototype ready · spot-checked at 1440, 768, 390 (axe clean) · simulated |
| Public property website + 3D + AI assistant | C | 7 | Interactive prototype ready · spot-checked at 1440, 768, 390 (axe clean) · simulated |
| Site visits & conversion | B | 7 | Interactive prototype ready · spot-checked at 1440, 768, 390 (axe clean) · simulated reminders |
| Client onboarding: public nine-step form (`/client-onboarding`) and the Super Admin's list, answers, reminder and approval | A | 9 | Real in real-data mode · looked at 1280 and 360 |
| Analytics, team, system health, settings | B | 8 | Interactive prototype ready · spot-checked at 1440, 768, 390 (axe clean) · simulated |

### Workspace refresh
- Sign-in and recovery share a new illustrated panel. On phones the form takes priority. The demo picker identifies the selected role and shows who needs MFA.
- Business Home keeps the four metrics and stage list. Tasks and calling status share a desktop column. On smaller screens the order is metrics, tasks, pipeline, calling.
- Platform and business navigation share the building mark and active state. Cards and buttons share typography and interaction feedback.

## Precision workspace • local implementation

| Screen | Review focus |
| --- | --- |
| Sign in | Short desktop viewports, mobile touch targets and inline validation. The role picker appears in demo mode only. |
| Business Home | Project comparison for managers, assignment queues for executives, stage selection and existing task actions. |
| Platform overview and business detail | Rank by monthly leads. Keep exceptions and the business switcher visible. |
| Leads and customer profile | Filter by owner, stage, project, source or overdue status. Clear selection on scope changes. Traverse sorted matches in the drawer. Show tasks and next steps before secondary detail on phones. |
| Projects and project detail | Gallery and table modes, available stock, bookings as a percentage of leads and a link to the project’s leads. |
| Project: Flats & bookings | A map of flats by floor. Status is a colour and an icon, and is named for screen readers. Late payments first. Choosing a flat opens it beside the map, or in a side sheet on a phone. |
| Project: Photos & videos | The Google Drive link of the site photos and videos, with an Open Google Drive button. Only the business admin adds or changes it. Files uploaded earlier are listed below it. On a resale property it is a card at the bottom of the page. |
| Reports and site visits | Comparable metric groups and links from sources to leads across all dates. |
| Performance | One row per person in name order, no score, ranking or colour scale. Followed-up count against that person's open leads. Neglected leads link to the lead. An executive sees only their own row. |
| Follow-up cycle | Select Awareness, Conversation or Conversion to inspect the five scheduled steps and the exit conditions. This selection only changes the displayed schedule. |
