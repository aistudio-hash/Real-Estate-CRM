# Resale properties (design)

Requested by shreya, 29 Dec 2026, for a client who is a channel partner (CP). Status: approved by shreya, 29 Dec 2026.

## What it is for
A CP sells two things: new projects on behalf of builders, and resale homes on behalf of their current owners. The CRM only knows
the first. After this change he adds both in the same place, as many resale properties as he likes, and leads, site visits and
follow-ups work for both. (Running both in one place is our reading of the goal; shreya agreed to it.)

**Resale** means one flat, house, plot or shop bought from its current owner, not from the builder. One entry = one property = one owner.

## Decided with shreya
- Resale is a choice made while adding a project.
- The automatic WhatsApp chat offers a resale property only to a buyer who already asked about that property.
- A resale property can be marked as sold.

Everything else below is our proposal, to be approved with this document.

## What people see

### Adding
"New project" first asks: **New project from a builder** or **Resale property**. The builder form stays exactly as it is.
Resale has its own steps:

| Step | Fields |
| --- | --- |
| 1. Property | Type (1, 2, 3, 4 BHK, Villa, Plot, Shop), building or society (optional for a plot), title, area in sq ft, floor (optional), condition: Vacant / Owner living there / Rented out |
| 2. Location | Locality, city, PIN code |
| 3. Price & owner | Asking price (₹ lakh), owner's name, owner's phone, private note (optional; flat number, keys, best time to call) |
| 4. Review | Everything above, then "Add resale property" |

- No RERA number, possession date or number of units.
- The title is filled in for him ("2 BHK resale, Sai Heights") and can be changed. Buyers see it in messages, so a hint says not to put
  the flat number or owner's name in it. Two properties in one business cannot share a title.
- Area from 50 sq ft (small shops) and price from ₹1 lakh; the builder form keeps its present limits.

### Projects page
- A new filter: All / Builder projects / Resale. The status filter keeps working and gains Sold.
- A resale card has a "Resale" badge and shows asking price, area and condition instead of "50 of 120 available".

### Property page
- Facts, asking price, leads, visits and bookings; "View leads" as today. No RERA, towers or units table.
- An **Owner** card: name, phone, private note.
- **Edit** (all the fields above) and a status: For sale, On hold, Sold.
- "Mark as sold" asks first, and shows how many open leads and coming visits the property has. It does not cancel visits or move leads
  by itself. It can be undone by setting the status back to For sale.

### Elsewhere
- Project pickers (new lead, new visit, lead source) list resale properties in their own group. Sold and on-hold ones cannot be picked
  for something new; existing leads keep showing them.
- "Featured properties" on Home leaves out sold resale properties and shows a resale card in the resale style.

## Rules
1. **Who may add, edit and mark sold:** the business admin, or a Super Admin acting for them, the same as projects today.
2. **Owner details:** business admins, sales managers and an acting or viewing Super Admin see them. Sales executives do not, and are
   told to ask their manager. Owner details never appear in a message, a public page, an export or a log. The database enforces this.
3. **WhatsApp chat:** the "Which project would you like to visit?" list holds builder projects only. A buyer whose lead is about a
   resale property, or who writes its full title, gets that property's free times as for any project.
4. **Resale never gets in a builder project's way.** Today the chat and lead capture recognise a project by part of its name or by place.
   For resale only the full title or its id counts, so a resale flat in Altair Sky cannot take or blur an enquiry for "Altair",
   and a resale flat in Kharghar cannot make "Kharghar" unclear.
5. **An enquiry that names nothing** goes to the first builder project, as today. Only a business with no builder project falls back
   to its first resale property that is for sale; it is marked as a guess where guesses are marked today.
6. **Sold or on hold:** no new visits can be booked, by the chat, visit link, landing page, AI call or team. Visit pages say it is no longer available and
   that the team will call. Its open leads get no automatic follow-up messages or AI calls until they are moved to another property
   or it is for sale again. A new enquiry about it is still saved, with a task for the salesperson. Reminders for visits already
   booked still go out until someone cancels them.
   These rules are for resale only; builder projects behave as today.

## Not included
Commission tracking, photo or document upload, a public page per resale property, matching buyers to properties automatically,
rentals, bulk import of properties, and editing builder projects. Until photos exist, the card uses the drawn cover, and the first
WhatsApp goes out in its version without a photo, as for any project without one.

**This would be a failure if:** builder enquiries start landing on resale flats, an owner's phone number reaches a buyer or an
executive, or a sold flat is still offered.

## Approaches considered
1. **Resale is a second kind of project (chosen).** Leads, visits, messages, calls and reports are all tied to a project, so they work for
   resale from day one. Cost: the few places that list or guess projects must be told about the new kind (rules 3 to 6).
2. **A separate Resale section with its own records.** Cleaner to look at, but every lead, visit, message and report would need a second
   path. Several times the work and a higher chance of breaking what is live.
3. **The current form with a "Resale" tick box.** Quickest, but it still demands possession and RERA, has nowhere safe for the
   owner, and leaves the chat listing every flat.

shreya left the choice to our recommendation ("go with your picks").

## How (builder's calls)
- `projects.kind`: `builder` (default, so existing rows are unchanged) or `resale`. Status reuses the stored values: `selling` = For sale,
  `paused` = On hold, `sold_out` = Sold; `pre_launch` is refused for resale.
- The home itself is one `unit_types` row with `total` 1, and `available` 1 or 0 (sold), so prices, visit pages and lists keep working. Its check constraints
  gain `Shop`, and the lower limits move down; the stricter builder limits stay in the builder's form schema and in `create_project`.
- New table `resale_details` (one row per resale project: building, floor, condition) readable by the business, and `resale_owners` (owner name,
  phone in E.164, private note) readable by admins and managers only. Separate tables, because row level security works by row, not column.
- `create_resale_property`, `update_resale_property` and `set_resale_status`: one transaction each, admin only, audited without owner details.
- One helper, `private.can_offer(project)`, answers whether a property is available; booking, calls and follow-ups ask it.
- The latest versions of `match_project`, `named_project`, `capture_row`, `whatsapp_chat`, `book_visit`, `visit_slots`, `flow_tick` and the AI-call queue are
  changed by a new migration that only adds; it carries its rollback at the top.
- Shared zod schema `resaleSchema`; the demo data set gets three resale properties, so demo mode shows the feature too.
- API: `POST /projects/resale`, `PUT /projects/:id/resale`, `PUT /projects/:id/resale/status`. Project reads gain `kind` and the resale facts; owner details
  are included only when the caller may read them.

## Checks
- Database tests: who sees owner details; another business sees nothing; each of rules 3 to 6; existing chat, capture and
  visit tests still pass unchanged.
- API and screen tests: both forms, edit, mark sold, filters, pickers. Screens checked from 360 to 1920 px, light and dark.

## Going live
One pull request for the owner to review and merge. The database change is applied to the live system only with the owner's yes,
and before the new screens go out.
