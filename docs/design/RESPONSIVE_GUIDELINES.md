# Responsive guidelines

## Shell modes and the hamburger
| Viewport | Sidebar | Hamburger (top-left) | Extra |
|---|---|---|---|
| **Desktop ≥ 1280** | In-flow, 248 px | Toggles full ↔ 72 px icon rail (`PanelLeftClose`/`Open` icon). The choice persists in localStorage (`fms-ui`). | Rail items show tooltips |
| **Tablet 768–1279** | In-flow 72 px rail | Opens the full sidebar as a left drawer over the content (`Menu` icon) | Drawer closes on Escape, backdrop click or navigation |
| **Mobile < 768** | Hidden | Opens the left drawer | Bottom tab bar: Home, Leads, Inbox, AI calling, More (More opens the drawer) |

The drawer also closes automatically if the window grows into desktop width. The hamburger reports `aria-expanded` and `aria-controls`.

## Content rules
- **KPIs:** 4 columns at ≥ 1280, 2 columns below that (including phones, with compact type).
- **Home:** pipeline and attention sit side by side at ≥ 1024. Below that they stack, with **attention first**.
- **Tables → cards below 768 px.** The same data and the same click target; there is no horizontal page scroll.
- **Filters** (segmented) scroll horizontally inside their own container on narrow screens.
- **Top bar:** full search field at ≥ 1024, a search icon below that; the project switcher hides below 768; notifications hide below 360.
- **Drawers:** 440 px, capped at viewport minus 48 px. Dialogs: viewport minus 32 px on phones.
- **Touch targets:** at least 44 px for tab-bar items and drawer navigation. The attention check circles have an enlarged hit area.

## Verified widths
1920 · 1440 · 1280 · 1024 · 768 · 390 · 360, in light and dark. `npm run test:visual` fails if any page scrolls horizontally.
