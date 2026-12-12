# Phase 2: lead capture

Backend phase 2 (see the backend design, section 9). Owner's instruction: build the remaining plans overnight, one pull request each,
providers simulated, nothing merged or deployed.

## Why

Leads should arrive by themselves from the website, ads and property portals, land with the right person, and show up in Lead
sources with real numbers, so the team stops copying enquiries in by hand.

## Goals

- **One private address per source:** the business admin adds a source (99acres, MagicBricks, Housing.com, Meta Ads, Google Ads,
  3D website, website chat) and gets its address and secret key. The key is shown once and stored only as a hash.
- **Receiving:** `POST /api/v1/capture/<source id>` with `Authorization: Bearer <secret>` and a small JSON body (name, phone,
  optional e-mail, project, message).
  - The phone is cleaned to +91 form.
  - A phone already in the business does not create a second lead: the existing lead's history gets "Enquired again via <source>".
  - Otherwise a new lead is created with that source, in the right project (by name; otherwise the source's default project;
    otherwise the business's first project).
- **Automatic assignment:** with "take turns", each new captured lead goes to the active sales executive with the fewest open
  leads under the business's limit (the one who got a lead least recently wins a tie). "Manually" leaves it unassigned. "By
  project" leaves it unassigned until projects have owners (no owner field exists yet).
- **Raw payloads kept 30 days** in `capture_events` for replay and support, with the outcome (created, duplicate, refused).
- **Lead sources numbers, real:** leads in the last 30 days, the share qualified, and the last lead, for every source including
  those the team enters by hand (walk-in, reference).

## Non-goals

- Provider-specific connectors (Meta Lead Ads signature, Google Ads lead form keys, portal e-mail parsing): they need the pilot
  business's ad and portal accounts. The generic address is what each of them is pointed at, through their webhook setting or a
  small relay, when the accounts exist.
- Cost per lead (needs ad spend from the ad accounts).
- No message is sent to a captured lead (messaging is phase 3).

## Approaches

1. **A database function checks the secret and creates the lead, callable without signing in (chosen).** The secret's hash is the
   only key; no service key is needed in the request path (AGENTS.md rule), and row level security stays intact for everyone else.
2. The API uses the service key to insert: simpler SQL, but puts the all-powerful key in the path of an outside request. Rejected.
3. A queue (outbox) that receives first and creates later: right for heavy traffic, but background jobs are not set up yet. Later.

## Decided

- Secret: 32 random bytes, hex, shown once; stored as SHA-256; compared inside the database.
- Rate limit: the existing per-address limit applies; payloads over 1 MB are refused by the existing body limit.
- Captured leads are written as "Lead capture" in the history, not as a person.

## Left to the builder

Exact wording on the sources page, the shape of the "add a source" dialog within the existing design.
