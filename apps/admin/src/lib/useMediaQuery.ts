import { useSyncExternalStore } from 'react';
import { layout } from '@fms/design-tokens';

export function useMediaQuery(query: string) {
  return useSyncExternalStore(
    (cb) => { const m = window.matchMedia(query); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

export type Viewport = 'mobile' | 'tablet' | 'desktop';
/** mobile < 768 ≤ tablet < 1280 ≤ desktop — the three shell modes. */
export function useViewport(): Viewport {
  const isMobile = useMediaQuery(`(max-width: ${layout.mobileMax}px)`);
  const isTablet = useMediaQuery(`(max-width: ${layout.tabletMax}px)`);
  return isMobile ? 'mobile' : isTablet ? 'tablet' : 'desktop';
}
