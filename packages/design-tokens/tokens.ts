/** JS-side tokens for logic that cannot read CSS (breakpoints, motion, chart ramps). Keep in sync with tokens.css. */
export const breakpoints = { sm: 640, md: 768, lg: 1024, xl: 1280, '2xl': 1536 } as const;

/** Layout modes used by the app shell. */
export const layout = {
  /** < md: sidebar hidden, opened as a drawer from the hamburger. */
  mobileMax: breakpoints.md - 1,
  /** md–xl: sidebar collapsed to an icon rail by default. */
  tabletMax: breakpoints.xl - 1,
  sidebarWidth: 248,
  railWidth: 72,
  topbarHeight: 60,
} as const;

export const motion = {
  hover: 0.16,
  state: 0.2,
  panel: 0.26,
  modal: 0.28,
  page: 0.32,
  enter: 0.44,
  easeOut: [0.2, 0.8, 0.2, 1] as const,
} as const;

/** Funnel stages map to --fms-stage-1 … --fms-stage-7. */
export const stageVar = (index: number) => `var(--fms-stage-${Math.min(7, Math.max(1, index + 1))})`;
