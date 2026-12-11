# Design research — lessons from benchmarks

**Method and limitation.** This sprint's research draws on the publicly known interface patterns of the benchmark products. No live browsing or screenshot capture of those products was done in this session (the environment's network policy does not reach them), and no proprietary assets were copied. Lessons are stated as principles and mapped to FMS.

| Benchmark | Lesson | How FMS applies it |
|---|---|---|
| Attio | Records are the centre; tables and record pages share one data model; contextual side panels avoid page hops | Lead table + preview drawer share the same lead record; Customer 360° is the record page; drawer before navigation |
| Linear | Density with restraint; one accent; keyboard-first; motion only to explain change | J/K/X/Enter shortcuts on Leads; ⌘K everywhere; 120–250 ms motion; one accent per direction |
| Stripe | Trustworthy numbers: tabular figures, clear deltas with comparison period, plain-language labels | Monospace/tabular figures; every KPI states its comparison ("vs previous 30 days") |
| Vercel | Status as a first-class, always-visible layer | Direction B's live status bar; System Health counts in nav |
| Notion | Progressive disclosure; edit in place | Requirements editable on the call summary; drawer sections collapse on mobile |
| n8n | Workflows as visible steps with execution history and failure states | 21-day automation shown as steps with sent/replied/failed/paused states (Sprint 5) |
| ElevenLabs & voice AI | Voice state must be legible: who is speaking, listening, thinking | Waveform coloured by speaker, explicit "Saanvi speaking / Audio idle" labels |
| Premium architectural sites | Editorial type, generous imagery, restraint; 3D as a guided story | Direction A's serif display and hairline grid; public site gets its own editorial layer in Sprint 6 |

## Lessons specific to Indian real estate sales
- Budgets are spoken in lakh/crore and often as ranges with flexibility ("1.2 crore tak, thoda flexible") — the extraction model must hold *provisional* values distinct from *confirmed* ones.
- Calls are frequently code-mixed (Hindi–English, Marathi–English). Show the original utterance with an English gloss.
- Site visits cluster on weekends; Saturday load is a key planning signal.
- Lead source quality varies sharply (walk-ins/references vs portals), so sources are shown with *qualification rate*, not volume alone.
