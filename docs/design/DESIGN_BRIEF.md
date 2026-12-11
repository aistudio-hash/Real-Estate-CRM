# Design brief — Real Estate FMS (working name)

**Phase:** 0 — Product design and interactive prototyping
**Current sprint:** 1 — Research and visual direction (awaiting approval)
**Ownership:** Client-owned platform; the client is Super Admin. AMUWA is the development and technical implementation partner only.

## Product in one sentence
An AI-powered sales operating system for builders, developers, brokers and channel partners that takes a buyer from first enquiry to booking — capture, AI qualification, follow-up automation, site visits, negotiation and conversion — in one connected workspace.

## Who it serves
| Environment | Primary users | Core job |
|---|---|---|
| A · Client Super Admin | Platform owner and staff | Register and govern businesses, watch usage, integrations and health |
| B · Business Workspace | Business admins, sales managers, sales executives | Run projects, leads, funnels, AI calling, automation, visits, bookings |
| C · Public Customer Experience | Property buyers | Explore a generated property website, talk to the AI assistant, enquire, book a visit |

## Design goals
1. Feel like one operating system, not a bundle of CRM modules.
2. Every screen answers *what is happening, why it matters, what to do next*.
3. Dense but calm enough for an executive's 8-hour day.
4. Make the AI visible and trustworthy: show what it heard, what it inferred, and how sure it is.
5. Ownable identity that belongs to real estate rather than to generic SaaS.

## Non-goals in Phase 0
No production database, authentication, live calling, WhatsApp sending, paid integrations or backend changes. All data is fictional and labelled as demo.

## Constraints
- Admin stack (Sprint 2+): React, Vite, TypeScript, Tailwind, customised shadcn/ui, TanStack Table, Motion, Lucide, Recharts/ECharts, Zustand where needed.
- Public site stack: Next.js, Three.js, React Three Fiber, Drei, GSAP.
- WCAG 2.2 AA. Hindi, Marathi (Devanagari) and Gujarati content support.
- INR formatting with lakh/crore, BHK configurations, carpet area.
