import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type Theme = 'light' | 'dark';

interface UIState {
  /** Desktop (≥1280): user preference — full sidebar or 72 px rail. Persisted. */
  sidebarCollapsed: boolean;
  /** Tablet overlay / mobile drawer open state. Never persisted. */
  navOpen: boolean;
  theme: Theme;
  toggleSidebar: () => void;
  setNavOpen: (open: boolean) => void;
  setTheme: (t: Theme) => void;
}

export const useUI = create<UIState>()(
  persist(
    (set) => ({
      sidebarCollapsed: false,
      navOpen: false,
      theme: (typeof document !== 'undefined' ? (document.documentElement.dataset.theme as Theme) : undefined) ?? 'light',
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      setNavOpen: (navOpen) => set({ navOpen }),
      setTheme: (theme) => {
        document.documentElement.dataset.theme = theme;
        try { localStorage.setItem('fms-theme', theme); } catch { /* private mode */ }
        set({ theme });
      },
    }),
    { name: 'fms-ui', partialize: (s) => ({ sidebarCollapsed: s.sidebarCollapsed }) },
  ),
);
