/**
 * Small flat pictures for the Home number cards: one outline colour and one soft turquoise fill, no shading or 3D.
 * Decorative only (the card's label says the same thing), so they are hidden from assistive tech.
 */
import type { ReactNode } from 'react';

const Art = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 48 48" fill="none" stroke="var(--fms-chart-1)" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden
    className="size-12 shrink-0 max-sm:size-10 [&_.soft]:fill-[var(--fms-highlight)] [&_.soft]:opacity-25 [&_.soft]:stroke-none">{children}</svg>
);

export const BuildingsArt = () => (
  <Art>
    <rect className="soft" x="12" y="8" width="15" height="32" rx="2" />
    <rect x="12" y="8" width="15" height="32" rx="2" />
    <path d="M27 20h7a2 2 0 0 1 2 2v18M17 15h5M17 21h5M17 27h5M17 33h5M31 27h1M31 33h1M6 40h36" />
  </Art>
);

export const PeopleArt = () => (
  <Art>
    <circle className="soft" cx="24" cy="16" r="6" />
    <path className="soft" d="M13 39c0-6.5 4.5-11 11-11s11 4.500 11 11z" />
    <circle cx="24" cy="16" r="6" />
    <path d="M13 39c0-6.500 4.500-11 11-11s11 4.500 11 11M9.500 25.500a4 4 0 1 1 3-6.700M5 36c0-3.500 2-6 5-7M38.500 25.500a4 4 0 1 0-3-6.700M43 36c0-3.500-2-6-5-7" />
  </Art>
);

export const CalendarArt = () => (
  <Art>
    <path className="soft" d="M8 14a4 4 0 0 1 4-4h24a4 4 0 0 1 4 4v6H8z" />
    <rect x="8" y="10" width="32" height="30" rx="4" />
    <path d="M8 20h32M16 6v8M32 6v8M18 30l4 4 8-9" />
  </Art>
);

export const KeyArt = () => (
  <Art>
    <circle className="soft" cx="17" cy="18" r="10" />
    <circle cx="17" cy="18" r="10" />
    <circle cx="14.500" cy="15.500" r="2.500" />
    <path d="M24 25l17 17M35 36l-4 4M39.500 40.500l-3 3" />
  </Art>
);
