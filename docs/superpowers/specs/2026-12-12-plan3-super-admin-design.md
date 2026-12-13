# Plan 3: Super Admin — businesses, people, acting for a business (short design)

Builds on plan 2 (PR #8). The owner asked for every remaining plan to be built overnight, one pull request each; this one
follows the backend design (§5.2: "Super Admin — the platform and every business, read-only by default; changes inside a
business only after switching on act on behalf, and each such change is audited under the Super Admin's own name").

## What the Super Admin gets in real-data mode
- **Businesses:** the real list with people, projects and this month's leads; a business's page; add a business; suspend
  (reason required) and reactivate. Every change is in the audit log.
- **People:** every person on the platform with role, status, business, two-step on/off and last sign-in.
- **Audit log:** real events across the platform.
- **Overview numbers:** active and suspended businesses, people, leads this month. AI minutes and uptime stay "not connected".
- **Opening a business:** shows its workspace **read-only** (leads, pipeline, projects, team).
- **Acting on behalf:** a button on that workspace asks for a reason and then allows changes for one hour (or until stopped).
  Every change shows the Super Admin's own name in history and audit; starting and stopping are audited as warnings.
- Integrations and platform settings stay "not connected yet".

## How (builder's calls)
- `acting_sessions` table (one row per Super Admin, expires after one hour, no direct access). `private.my_business_id()` and
  `private.my_role()` return the business and `business_admin` while acting, so every existing policy and function applies
  unchanged; nothing else in row level security is loosened. Starting requires a verified two-step session and an active business.
- Read-only viewing: the screens send the business being viewed as `X-Business-Id`; the API uses it only for a Super Admin and
  only to narrow reads. Writes without acting are refused by the database (`403 ACT_ON_BEHALF_REQUIRED`).
- Platform lists come from security-definer functions that check the caller's real role is `super_admin` and not acting.
- New business fields: legal name, plan, owner name and e-mail, languages, suspension reason.

## Approaches considered
1. **Acting through the existing helpers (chosen):** one change point, all current permission tests keep proving the rules.
2. A separate "super admin" branch in every write policy: more policies to get wrong.
3. Short-lived impersonation tokens: needs the service key in a request path, which the project forbids.

## Left out
Invites (waiting on the owner's choice), platform settings and integrations (not connected), editing a person's role (plan 4,
team management).
