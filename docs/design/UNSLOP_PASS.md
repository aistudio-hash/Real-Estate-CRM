# UI polish pass (unslop)

A craft pass over the shared design layer, so every screen benefits. Features, content, the order of sections and the sales flow are unchanged. Before/after screenshots are in `design-preview/unslop/`.

## Direction

- **Product:** helps Indian property developers turn every enquiry into a site visit and a booking.
- **Character:** steady, exact, a little warm.
- **World:** the site office: drawing sets on stone-grey paper, the sales ledger, the Saturday site visit.
- **Moments:** the pipeline funnel on Home (the teal stage ramp) and the project covers, now drawn as a tower elevation in one muted tone per project.
- **Signature:** small figures and meta set in mono, like a site ledger (`.ledger` utility, keycaps for shortcuts).

## What changed

| Area | Change | Why |
| --- | --- | --- |
| Tokens | Neutrals retinted from blue-grey to stone (light) and graphite (dark); text, borders and surfaces all from that one ramp. The teal accent (Direction D) is kept | Calmer for long sessions; the brand colour stays the one accent |
| Tokens | Shadows smaller and neutral; cards use a hairline border, no shadow | Depth from surface steps, not drop shadows |
| Tokens | `--fms-font-mono` added | For the ledger signature |
| Type | No 700 weights anywhere: headings 600, metric figures 600, buttons and badges 500 | Hierarchy comes from size and colour |
| Badges | 6 px corners instead of pills, medium weight | Not everything is a pill; badges read as labels |
| Sidebar | 36 px rows, 4 px gaps, muted icons in one column; active row is a lifted surface with a hairline and a teal icon; counts are plain tabular text | Navigation is the densest part of the app; the accent marks only the selection |
| Top bar | "Search" without the ellipsis, narrower field, ⌘K as a keycap, no backdrop blur | Quiet chrome |
| Home | Title is the date instead of "Good morning, Kavya"; "Needs your attention" rows are divided rows, not cards inside a card | The title names the context; less nesting |
| Projects | Covers are a tower elevation drawing in one muted tone with the configuration in mono, replacing two-hue gradients | Shows something true about the product and drops the gradient |
| Sign-in | Removed the two glowing colour blobs | Decorative filler |
| Businesses | Form legends in sentence case instead of uppercase tracked labels | Readability |

Kept on purpose: the pulsing dot on live AI calls (it really is live) and skeleton loading pulses.
