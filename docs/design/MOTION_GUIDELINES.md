# Motion guidelines

| Use | Duration token | Notes |
|---|---|---|
| Hover / press colour | `--fms-duration-hover` 120 ms | Colour only |
| State change (toggle, check, menu fade) | `--fms-duration-state` 180 ms | |
| Sidebar width (full ↔ rail), drawers sliding in | `--fms-duration-panel` 220 ms | `ease-out` |
| Dialogs, toasts, command palette (fade + 4 px rise + 0.98 scale) | `--fms-duration-modal` 260 ms | |
| Page-level transitions | `--fms-duration-page` 300 ms | Reserved; not used yet |
| Pipeline bar fill | 500 ms | Only when data changes |
| Live-call waveform | 1.1 s loop | Only while a call is live |

**Rules**
- Motion explains a change of place or state. It is never decoration.
- Nothing moves on its own except a live call's waveform.
- `prefers-reduced-motion: reduce` collapses every animation and transition to about 0 ms (global rule in `index.css`). Skeleton pulse and waveform switch off as well.
- `motion` (Framer Motion) is installed for the richer live-call choreography in Sprint 5 (AI calling). Sprint 2 uses CSS only.
