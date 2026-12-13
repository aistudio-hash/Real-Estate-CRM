# Plan 4: projects and team (short design)

Builds on plan 3 (PR #9). Owner asked for every remaining plan, one pull request each.

## What a business gets in real-data mode
- **Projects:** the real list and project pages; the existing four-step wizard creates a project with its unit types (BHK,
  carpet area, price, how many). Status, RERA number, possession and PIN code are stored. Lead and booking counts come from
  real leads. Towers, amenities and the description show as empty until a project editor exists.
- **Team:** everyone in the business with role, status, two-step on/off, last sign-in and open leads; how new leads are shared
  (take turns, by project, manually) and the open-lead limit, saved for the business.
- Only a business admin (or a Super Admin acting on behalf) creates projects and changes team settings; managers and executives read.
- Not connected yet: project websites, site visits on project pages, invites (waiting on the owner's choice).

## How (builder's calls)
- `projects` gains status, RERA id, possession, PIN code, amenities, description; new `unit_types` table, same row level
  security as projects (read: the business; write: its admin), restrictive two-step policy like every table.
- `create_project(...)` runs as the caller (security invoker), so the existing policies decide; it inserts the project and its
  unit types in one transaction and writes an audit row.
- `businesses` gains `assignment_rule` and `max_open_leads`; `save_team_settings` (admin only, audited).
- `business_team()` (security definer, business admins and managers of that business) adds e-mail, two-step and last sign-in,
  which live in Supabase Auth's own tables.
- Automatic lead sharing itself (using the rule) arrives with lead capture (phase 2); the setting is stored now.

## Approaches considered
1. Functions for multi-row writes, plain policies for reads (chosen): one transaction, no loosened policies.
2. Separate API calls per unit type: partial projects if one fails.
