# Accessibility guidelines (target: WCAG 2.2 AA)

## Built in
- **Landmarks:** skip link → `main#main`; `nav[aria-label=Main]`, `nav[aria-label=Quick]` (mobile tab bar); one `h1` (top-bar page title) per view.
- **Keyboard:**
  - Everything is reachable with Tab; ⌘/Ctrl + K opens search, with ↑ / ↓ / Enter inside it.
  - Segmented filters use arrow keys.
  - Dialogs and drawers trap focus and return it on close (Radix).
  - Table rows are opened with a real button in the first cell.
- **Focus:** a 2 px `--fms-focus` outline with 2 px offset on every interactive element (`:focus-visible`).
- **Colour:**
  - Status is always glyph + text.
  - Muted text is ≥ 4.5:1.
  - Disabled colour is used only for disabled controls.
- **Names:** icon-only buttons and rail items carry `aria-label`; the hamburger's label changes with its action ("Collapse sidebar" / "Expand sidebar" / "Open navigation").
- **Live regions:** toasts are announced politely; errors use `role="alert"`.
- **Forms:** `Field` links the label, hint and error; invalid fields set `aria-invalid`.
- **Languages:** Devanagari and Gujarati fonts are bundled, so Hindi, Marathi and Gujarati never fall back to tofu.
- **Motion:** honours reduced motion.

## Automated checks
`npm run test:visual` runs axe-core (tags wcag2a/aa, wcag21a/aa, wcag22aa) on Home, Leads and Design system at 1440 and 390 in both themes. The build fails on any violation.

## Still manual (not yet done)
- Screen-reader passes (NVDA, VoiceOver) and 200%/400% zoom review: planned before the Sprint 3 sign-off.
- axe covers roughly 30–40% of WCAG criteria. Passing it is necessary, not sufficient.
