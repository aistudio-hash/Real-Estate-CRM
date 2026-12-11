# Visual directions — Sprint 1

Live canvas (private until shared): https://claude.ai/artifact/KHQVEcvAz2tLe593C6Lred — page **Comparison gallery** switches between directions; pages **A**, **B**, **C** hold each direction's screens. Screenshots: `design-preview/sprint-1/`.

Every direction was built as working screens on the same demo dataset: Business Admin dashboard, Lead management, Live AI qualification (plays a simulated Hindi–English call). Direction A also has a 390 px mobile live-qualification screen.

## A — Architectural Precision (recommended)
- **Palette:** page #F5F3EE · surface #FFFFFF · rule #DDD8CD · text #1B1C1E · muted #63666B · accent #1F4E8C · AI #3B3F8F · success #2F6B3F · warning #8A5A00 · error #A3352B
- **Type:** Newsreader (display, titles) · IBM Plex Sans (UI) · IBM Plex Mono (figures) · IBM Plex Sans Devanagari (Hindi/Marathi) · Noto Sans Gujarati fallback
- **Navigation:** grouped left sidebar with business switcher; breadcrumb + search + project/date controls in the top bar
- **Signature moves:** briefing sentence instead of a KPI wall; KPI strip as one ruled band; funnel as a stepped section drawing with dimension lines carrying conversion; AI extraction as a numbered specification sheet (italic = provisional, ✓ = confirmed)
- **Strengths:** ownable, real-estate-native; calm for long table sessions; clean light/dark token story
- **Weaknesses:** serif titles need discipline at small sizes; hairline layouts demand precise QA; reads less instantly "AI" in a demo

## B — Intelligence Command Center
- **Palette:** page #0B111C · surface #111A28 · rule #24324A · text #E7ECF3 · muted #8F9BAE · live/AI teal #3CC6B5 · data blue #6EA8FF · success #5BD49A · warning #E8B04B · error #F2797C
- **Type:** Geist + Geist Mono · Noto Sans Devanagari fallback
- **Navigation:** icon rail + persistent live status bar (calls, WhatsApp queue, integrations, retries)
- **Signature moves:** funnel flow bands; "Live now" call list with mini waveforms; centred agent stage with a large speaker-coloured waveform; extraction cards that light up when a value is heard
- **Strengths:** strongest live-call demo; real-time state legible at a glance
- **Weaknesses:** dark tables tire long sessions; drift risk toward glow; light theme would be a rebuild

## C — Modern Enterprise Minimalism
- **Palette:** page #F7F7F8 · surface #FFFFFF · rule #E5E5E8 · text #111214 · muted #62666E · accent evergreen #24564A · AI #4A4F9C
- **Type:** Inter with tabular figures · Noto Sans Devanagari fallback
- **Navigation:** horizontal top navigation, saved views as tabs, compact 38 px rows
- **Signature moves:** inline KPI sentence; ranked stage table with conversion, median time and stuck columns plus split detail pane; working personal task queue; extraction as a form that fills with ticks
- **Strengths:** fastest for routine work; easiest to build and keep consistent
- **Weaknesses:** generic, could be any CRM; little pull for owners; AI moments feel like form filling

## Recommendation
Build on **A**, and reserve B's dark treatment for the live-calling surfaces (A's dark theme derives from B). Carry C's compact row density option and saved-view tabs into A's Lead management.
