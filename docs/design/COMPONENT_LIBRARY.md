# Component library

Every component is shown in its states on `/design-system`, in both themes.

| Component | File | Variants / states | Accessibility notes |
|---|---|---|---|
| Button | `ui/button.tsx` | primary, secondary, ghost, ai, destructive, link · sm/md/lg/icon/icon-sm · hover, focus-visible, disabled, loading | `aria-busy` while loading; icon buttons require `aria-label` |
| Badge | `ui/badge.tsx` | neutral, accent, ai, success, warning, error, info, outline | Pair with a glyph when it conveys status |
| Card, CardHeader, CardBody | `ui/card.tsx` | Padding tightens below 640 px | Header renders a real `h2`/`h3` |
| Input, SearchField, Select, Field | `ui/input.tsx` | default, hover, focus, invalid, disabled; search with shortcut hint | `Field` wires the label, hint and error through `aria-describedby` / `aria-invalid` |
| Switch, Checkbox | `ui/controls.tsx` | on/off, indeterminate, disabled | Radix: keyboard and ARIA built in |
| Tabs | `ui/controls.tsx` | Segmented-style tab list with panels | Use only when there are panels |
| Segmented | `ui/controls.tsx` | In-place filter | `radiogroup` with roving tabindex and arrow keys |
| Tooltip | `ui/controls.tsx` | top/right/bottom/left | Supplementary only; rail items also carry `aria-label` |
| Dialog, Sheet, DropdownMenu | `ui/overlay.tsx` | Dialog sm/md/lg; Sheet left/right | Focus trap, Escape, focus return (Radix) |
| Avatar, Skeleton, EmptyState, ErrorState, Pagination, Toast | `ui/feedback.tsx` | Toast success/info/error, auto-dismiss after 5 s, max 3 | Toasts in a polite live region; ErrorState `role="alert"` |
| MetricCard | `ui/metric-card.tsx` | Coloured cap (mint for the first in a row); with delta (up/down), pill and hint | Delta has an arrow and colour |
| DataTable | `ui/data-table.tsx` | Sort, row select, pagination, loading, empty; **card list below 768 px** | `<caption>`, `aria-sort`, and a real button in each row |
| QualificationPill, AutomationPill, SimulatedBadge | `domain/StatusPill.tsx` | All statuses | Glyph + text |
| TrendCard, StageBars, SoldGauge, NeedsYou, SourceRing | `views/home/Overview.tsx` | Home's overview charts, on real data | Each chart states its numbers in text or a label; drawing animation stops under reduced motion |
| Waveform, ConversationBubble, ExtractionField | `domain/LiveCall.tsx` | Waveform active/idle; field pending, provisional (heard) or confirmed | Waveform is `aria-hidden`; certainty is text, not just colour |
| AppShell, Sidebar, Topbar, CommandPalette | `shell/` | See RESPONSIVE_GUIDELINES.md | Skip link, labelled landmarks, `aria-expanded` on the hamburger |

## Added in Sprint 3
| Component | File | Notes |
|---|---|---|
| FormField, PasswordInput, FormError | `ui/form.tsx` | react-hook-form bindings: label, id, `aria-invalid`, `aria-describedby`, error icon + text; show/hide password with `aria-pressed`; form-level error is `role="alert"` |
| PageHeader | `ui/page-header.tsx` | Title, description, actions, breadcrumb `nav` |
| TrendChart | `domain/TrendChart.tsx` | Recharts line chart: validated tokens, legend + direct end labels, crosshair tooltip, chart/table toggle, `role="img"` summary |
| HealthPill, BusinessStatusPill, RoleBadge, UserStatusPill, MfaPill, SeverityPill, ProjectStatusPill | `domain/PlatformPills.tsx` | Glyph + text for every status |
| ProjectCover | `pages/projects/ProjectCover.tsx` | Generated skyline art per project hue (no stock photography) |
| AuthLayout | `pages/auth/AuthLayout.tsx` | Brand panel from 1024 px; single column on tablet and phone |
| RequireAuth, RequireRole, RequireBusiness | `shell/guards.tsx` | Route guards (UI only — the backend must enforce the same rules) |

## Added in Sprint 4
| Component | File | Notes |
|---|---|---|
| Textarea | `ui/input.tsx` | Same field styling as Input, resizable |
| DataTable (updated) | `ui/data-table.tsx` | Selection on phone cards (24 px checkboxes); `onSelectionChange` fires after commit |
| LeadFormSheet + `useLeadForm` | `domain/LeadFormSheet.tsx`, `store/leadForm.ts` | One add/edit sheet for the app; duplicate warning with a deliberate "Add anyway" |
| StageStepper | `domain/StageStepper.tsx` | Ordered list with `aria-current="step"`; compact progress bar on phones |
| LeadTimeline | `domain/LeadTimeline.tsx` | Filters, note composer (Ctrl + Enter), simulated badges, AI-captured chips |
| MoveStageMenu + `useMoveWithFeedback` | `domain/MoveStageMenu.tsx` | Accessible alternative to dragging; optimistic move with rollback toast |
| ExtractionField (updated) | `domain/LiveCall.tsx` | `emptyText` prop ("Not captured yet" on the profile, "Listening…" on live calls) |

## Added in Sprint 5
| Component | File | Notes |
|---|---|---|
| ToggleRow (moved) | `ui/form.tsx` | Shared label + hint + switch row |
| ChannelBadge, CHANNEL | `domain/ChannelBadge.tsx` | Icon + text per channel; icon-only variant keeps a screen-reader label |
| ConversationBubble (updated) | `domain/LiveCall.tsx` | `lang` prop; translation tagged `lang="en"` |
| `langOf` | `lib/lang.ts` | Picks `hi`/`mr`/`gu` from the script and the lead's language |
| Inbox panes, Bubble, Composer, LeadContext | `pages/inbox/InboxPage.tsx` | Template picker (unapproved disabled), suggested reply, window warning, simulated status |
| LiveCard, CallView | `pages/calling/` | Replay clock with Pause; captured details pending → heard → confirmed |
| StepCard, AddStepMenu, step helpers | `pages/automations/` | In-place step fields, up/down/remove, plain-language `describe()` |
| Button (updated) | `ui/button.tsx` | Disabled ghost buttons stay transparent |
