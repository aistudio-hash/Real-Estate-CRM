# Resale properties and visit clashes: implementation plan

> **For agentic workers:** execute with superpowers:executing-plans, task by task.

**Goal:** a channel partner adds, edits and sells resale properties beside builder projects, and one salesperson is no longer booked at two
projects at once.

**Architecture:** resale is a second `kind` of `public.projects` with two side tables (facts, and owner details that executives cannot read).
All booking goes through `private.book_visit`; both the clash rule and the "is it still for sale" rule live there and in `private.visit_slots`.

**Tech stack:** Supabase Postgres (pgTAP), Hono API, Next.js admin, shared zod schemas.

**Spec:** `docs/superpowers/specs/2026-12-29-resale-properties-design.md` (approved 29 Dec 2026).

## Visit clashes (decided 29 Dec 2026, "Block for customers, warn the team")
- A clash: the host has an open visit at **another** project that starts less than 1 hour before or after. Two visits an hour at the same project stay allowed.
- Without a host, or when other visits have none: a clash when the active sales executives (everyone active if there are none) not busy elsewhere are no
  more than the other projects that have a visit without a host. This covers a business with one salesperson whose leads are unassigned.
- Customers (chat, visit page, landing page): the hour is not offered, and booking it answers `slot_full`.
- AI call: not booked; the salesperson gets a task to offer another time.
- Team (CRM screen): refused with `HOST_BUSY` and a plain sentence, then "Book anyway".
- A lead handed to someone who is busy then: the visit moves as today and leaves a task.

## Global constraints
- Builder projects behave as today. Owner details never appear in a message, public page, export, audit entry or list answer.
- The database change must work with the API that is live now: `schedule_site_visit` called without the new argument books as today.
- New migrations only; each starts with its rollback. Nothing is applied to the live database without the owner's yes.

## Review focus
1. A resale title that starts with a number ("2 BHK resale") must not swallow the reply "2" in the chat list. (Task 1)
2. The person who bought a sold property (stage booking) must still get booking messages. (Task 1)
3. Two customers booking the same person at two projects at the same moment: one wins. (Task 2)
4. A customer moving their own visit must not be blocked by that same visit. (Task 2)
5. An enquiry must never be refused because every resale property is sold. (Task 1)

## Task 1: resale in the database
Files: `supabase/migrations/20261229000100_resale_properties.sql`, `supabase/tests/resale_properties.test.sql`.
Produces: `projects.kind`; `resale_details(project_id, business_id, building, floor, condition)`; `resale_owners(project_id, business_id, name, phone_e164, note)`;
`private.can_offer(uuid) boolean`; `public.create_resale_property(jsonb) uuid`, `public.update_resale_property(uuid, jsonb)`, `public.set_resale_status(uuid, text)`
(payload keys = `resaleSchema`); changed `match_project`, `named_project`, `capture_row`, `contact_block`, `message_block`, `unknown_project`, `create_project`.
- [ ] Failing pgTAP tests: roles and businesses, owner privacy, title clash, limits, rules 4, 5, 6, review focus 1, 2, 5
- [ ] Migration; tests pass; commit

## Task 2: visit rules
Files: `supabase/migrations/20261229000200_visit_rules.sql`, `supabase/tests/visit_clashes.test.sql`, `apps/api/test/site_visits.int.test.ts`.
Produces: `private.visit_clash(business, project, at, host) text`; `visit_slots(project, from, days, host)`; `free_slots(project, host)`;
`book_visit(..., p_anyway boolean default false)` with results `host_busy` and `not_available`; `schedule_site_visit(..., p_anyway boolean default true)`.
- [ ] Failing tests: each clash rule, each channel, sold and on-hold, review focus 3 (integration) and 4
- [ ] Migration; every existing database test passes unchanged; commit

## Task 3: shared rules, API and demo data
Files: `packages/shared/src/{schemas,types}.ts`, `apps/api/src/{projects,visits}/controller.ts`, `apps/api/src/routes.ts`, `apps/admin/src/data/**`, tests beside them.
Produces: `resaleSchema`, `RESALE_STEPS`, `ResaleInput`; `ProjectDetail.kind`, `.resale?: { building, floor, condition, owner? }`; repository `createResale`, `updateResale`,
`setResaleStatus`; `VisitInput.anyway`; `POST /projects/resale`, `PUT /projects/:id/resale`, `PUT /projects/:id/resale/status`.
- [ ] Failing schema, repository and integration tests; implement; commit

## Task 4: screens
Files: `views/projects/{ProjectWizardPage,ResaleWizard,ResaleForm,ResaleDetail,ProjectsPage,ProjectDetailPage}.tsx`, `components/domain/ProjectOptions.tsx`, the pickers in
the lead form, visits and lead sources, `views/Home.tsx`, `views/visits/SiteVisitsPage.tsx`, `views/visit/VisitPage.tsx`.
- [ ] Failing screen tests: type choice, adding, owner hidden from executives, mark sold asks first, filter, picker without sold ones, clash warning then "Book anyway"
- [ ] Implement; look at each screen at phone and desktop width, light and dark; commit

## Task 5: finish
- [ ] `docs/STATUS.md`, `docs/design/SCREEN_INVENTORY.md`, `DESIGN_DECISIONS.md`, `DESIGN_PROGRESS.md`
- [ ] Merge `main`, all checks, review of the whole diff, pull request
