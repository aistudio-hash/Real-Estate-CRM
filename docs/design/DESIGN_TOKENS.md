# Design tokens — candidate set (pending direction approval)

Final tokens are produced in Sprint 2 from the approved direction. Below is the candidate semantic set for Direction A (light) with Direction B values as the dark-theme starting point. All text pairs listed were chosen to meet 4.5:1 on their intended surface; formal measurement happens in Sprint 2.

| Token | A light | Dark (from B) |
|---|---|---|
| color.bg.page | #F5F3EE | #0B111C |
| color.bg.surface | #FFFFFF | #111A28 |
| color.bg.subtle | #FBFAF7 | #0E1622 |
| color.bg.selected | #EEF2F8 | #16263D |
| color.border.default | #DDD8CD | #24324A |
| color.border.subtle | #E6E2D9 | #1E2A3F |
| color.text.primary | #1B1C1E | #E7ECF3 |
| color.text.secondary | #3A3C40 | #B4BFCE |
| color.text.muted | #63666B | #8F9BAE |
| color.accent | #1F4E8C | #6EA8FF |
| color.ai | #3B3F8F | #3CC6B5 |
| color.success | #2F6B3F | #5BD49A |
| color.warning | #8A5A00 | #E8B04B |
| color.error | #A3352B | #F2797C |
| color.focus | #1F4E8C (2px ring, 2px offset) | #6EA8FF |

Funnel stages use a single sequential blue ramp (light → dark toward Booking) rather than seven hues; stage identity always comes from its label.

| Type role | A |
|---|---|
| Display / page title | Newsreader 400, 28–30 px |
| Section heading | IBM Plex Sans 600, 15 px |
| Body | IBM Plex Sans 400, 14–15 px / 1.55 |
| Table | IBM Plex Sans 400, 13 px, 44 px rows (38 px compact) |
| Label / overline | IBM Plex Sans 600, 11 px, +0.08em |
| Figures | IBM Plex Mono 500, tabular |

Radius: 0 for structure, 2 px maximum for controls (architectural square corners). Motion: 120 ms hover, 200 ms drawers, 300 ms value reveal, 1.6 s field highlight fade; all disabled under `prefers-reduced-motion`.
