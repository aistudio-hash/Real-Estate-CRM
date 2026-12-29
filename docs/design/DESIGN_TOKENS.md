# Design tokens: Direction D (approved)

**Source of truth:** `packages/design-tokens/tokens.css` (CSS variables) and `tokens.ts` (JS values for logic).
Tailwind utilities are mapped to these variables in `apps/admin/src/styles/index.css` (`@theme inline`). Components use semantic utilities such as `bg-surface`, `text-fg-muted` and `border-default`, never raw hex. Dark mode works by setting `data-theme="dark"` on `<html>`.

## Colour
> The colours and radii below are the first Direction D set. The current mint, black and deep green values (D80) are in `tokens.css`.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--fms-bg-page` | #F6F7F9 | #0C111D | App background |
| `--fms-bg-surface` | #FFFFFF | #161B26 | Cards, sidebar, top bar |
| `--fms-bg-raised` | #FFFFFF | #1F242F | Dialogs, menus, drawers |
| `--fms-bg-sunken` | #EEF0F3 | #0F141F | Tracks, segmented controls, skeletons |
| `--fms-bg-hover` / `-selected` | #F2F4F7 / #E7F4F1 | #1F242F / #0F2E29 | Row and option states |
| `--fms-border` / `-strong` / `-subtle` | #E4E7EC / #D0D5DD / #F0F2F5 | #2A303C / #3B4250 / #1F242F | Dividers, inputs |
| `--fms-text` | #101828 | #F5F5F6 | Primary text |
| `--fms-text-secondary` | #475467 | #CECFD2 | Supporting text |
| `--fms-text-muted` | #667085 (4.8:1 on white) | #94969C | Captions, hints |
| `--fms-text-disabled` | #98A2B3 | #61646C | Disabled controls only; never informational text |
| `--fms-accent` | #0E7C66 | #3CCBA9 | Primary actions, active navigation, focus ring |
| `--fms-ai` | #175CD3 | (dark set) | Anything the AI did or is doing |
| `--fms-success` / `warning` / `error` | #067647 / #B54708 / #B42318 | (dark set) | Status, always paired with a glyph |
| `--fms-stage-1 … 7` | #C6E7DF → #0A5C4C | darker ramp | Funnel: a single-hue sequential ramp |
| `--fms-chart-1` / `-2` | #0A8F6F / #175CD3 | #2BB593 / #3E9BF0 | Categorical chart series (validated: CVD ΔE ≥ 20 light, ≥ 14 dark; chroma; ≥ 3:1) |
| `--fms-chart-grid` | #EEF0F3 | #2A303C | Recessive chart gridlines |

Contrast was verified by axe-core in both themes on Home, Leads and Design system (see VISUAL_QA_REPORT.md, Sprint 2).

## Typography
One family: **Plus Jakarta Sans Variable** (self-hosted via `@fontsource`). Tabular numerals are on globally.
Fallbacks are **Noto Sans Devanagari** (Hindi, Marathi) and **Noto Sans Gujarati**, loaded at 400 and 600.

| Token | Size | Use |
|---|---|---|
| `text-2xl` | 30 / Bold | Greeting, metric values |
| `text-xl` | 24 / Bold | Page titles |
| `text-lg` | 20 / Semibold | Dialog and drawer titles |
| `text-md` | 16 / Semibold | Card titles, top-bar title |
| `text-base` | 14 / Regular | Body, tables, forms |
| `text-sm` | 13 | Secondary lines, buttons |
| `text-xs` | 12 | Captions, badges, timestamps |

## Space, radius, elevation
- **Spacing:** 4-pt scale (4, 8, 12, 16, 20, 24, 32, 40). Card padding is 20 (16 below 640 px). Page padding is 24 / 20 / 12.
- **Radius:** sm 6 (badges, menu items), md 8 (controls), lg 12 (cards), xl 16 (dialogs).
- **Shadows:** xs on cards, md on popovers, lg on dialogs, drawers and toasts.

## Layout
| Token | Value |
|---|---|
| Sidebar / rail | 248 / 72 px |
| Top bar | 60 px |
| Content max width | 1280 px |
| Drawer | 440 px (capped at 100vw − 48 px) |
| Modals | 400 / 560 / 720 px |
| Minimum touch target | 44 px |
| Breakpoints (`tokens.ts`) | sm 640 · md 768 · lg 1024 · xl 1280 · 2xl 1536 |

## Motion
hover 120 ms · state 180 ms · panel 220 ms · modal 260 ms · page 300 ms. Easing is `cubic-bezier(.2,.8,.2,1)`. All motion collapses under `prefers-reduced-motion`. See MOTION_GUIDELINES.md.
