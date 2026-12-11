# Information architecture

## Environment A — Client Super Admin
- Overview (platform health, usage, alerts)
- Businesses — directory · register · detail (admins, projects, usage, access) · activate/suspend
- Users
- Projects (global) · Websites
- Integrations · AI usage · WhatsApp usage
- System health · Failed jobs · Audit logs
- Branding · Platform settings · Billing (future, marked)

## Environment B — Business Workspace
Navigation groups used in Direction A:
- **Operate:** Command center · Leads · Customers (360°) · Live funnel · Inbox
- **AI & Automation:** AI calling (dashboard, agents, live qualification) · Automation (plans, enrolments, history)
- **Property:** Projects (gallery/table, project workspace, create wizard) · Websites (AI generation studio) · Site visits (calendar/list, negotiation, bookings)
- **Insight:** Analytics · System health
- Global: business switcher, project switcher, date range, ⌘K palette, notifications, quick lead creation, profile/theme.

Object model (shared by every screen): Business → Project → Lead/Opportunity ↔ Customer → Conversations, AI calls, Automation enrolment, Site visits, Bookings. One customer can hold several project-specific opportunities.

## Environment C — Public Customer Experience
Generated property site: hero → 3D exploration → introduction → configurations → floor plans → amenities → architecture & lifestyle → location → gallery → specifications → brochure → visit booking → enquiry → contact; floating AI assistant across all sections.

## Status vocabularies kept separate (never merged into one badge)
| Dimension | Values |
|---|---|
| Funnel stage | Acquisition · Awareness · Qualification · Sales conversation · Site visit · Negotiation · Booking |
| Qualification | New · In progress · Qualified · Not qualified |
| Automation | Enrolled · Running · Paused · Failed · Completed · Exited |
| Communication | Unread · Awaiting reply · Callback requested · Opted out |
Every status carries a shape or text glyph as well as colour.
