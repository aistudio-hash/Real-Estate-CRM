/**
 * Responsive app shell.
 *   desktop ≥1280 — in-flow sidebar; hamburger toggles full (248) ↔ rail (72); preference persisted.
 *   rail — hovering it opens the full sidebar over the page until the pointer leaves.
 *   tablet 768–1279 — in-flow rail; hamburger opens the full sidebar as an overlay drawer.
 *   mobile <768 — no sidebar; hamburger opens the drawer; bottom tab bar for the 4 daily destinations.
 */
import { useEffect, useRef, useState } from 'react';
import { ActingBanner } from './ActingBanner';
import { NavLink, useLocation } from '@/lib/router';
import type { ReactNode } from 'react';
import * as D from '@radix-ui/react-dialog';
import { Ellipsis } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useViewport } from '@/lib/useMediaQuery';
import { useUI } from '@/store/ui';
import { SheetContent } from '@/components/ui/overlay';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { CommandPalette } from './CommandPalette';
import { LeadFormSheet } from '@/components/domain/LeadFormSheet';
import { titleFor } from './nav';
import { useWorkspace } from './useWorkspace';

export function AppShell({ children }: { children: ReactNode }) {
  const viewport = useViewport();
  const { sidebarCollapsed, navOpen, setNavOpen } = useUI();
  const [searchOpen, setSearchOpen] = useState(false);
  const { pathname } = useLocation();
  const title = titleFor(pathname);

  // Drawer never survives a resize into desktop, or a navigation.
  useEffect(() => { if (viewport === 'desktop') setNavOpen(false); }, [viewport, setNavOpen]);
  useEffect(() => { setNavOpen(false); }, [pathname, setNavOpen]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearchOpen(true); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const rail = viewport === 'tablet' || (viewport === 'desktop' && sidebarCollapsed);
  // A short wait before opening, so passing the pointer over the rail doesn't flash the full sidebar.
  const [peek, setPeek] = useState(false);
  const peekTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const hover = (on: boolean) => { clearTimeout(peekTimer.current); if (on) peekTimer.current = setTimeout(() => setPeek(true), 120); else setPeek(false); };
  useEffect(() => { clearTimeout(peekTimer.current); setPeek(false); }, [pathname, rail]);
  const open = rail && peek;
  const showAside = viewport !== 'mobile';

  return (
    <>
      <a href="#main" className="sr-only-focusable fixed left-3 top-3 z-[70] rounded-md bg-accent px-3 py-2 text-sm font-semibold text-on-accent">Skip to content</a>
      <div className="precision flex min-h-dvh bg-page">
        {showAside && (
          <aside id="app-sidebar" data-testid="sidebar" data-mode={rail ? 'rail' : 'full'}
            style={{ width: rail ? 'var(--fms-rail-width)' : 'var(--fms-sidebar-width)' }}
            onMouseEnter={() => rail && hover(true)} onMouseLeave={() => hover(false)}
            className="relative z-40 shrink-0 border-r border-default bg-surface transition-[width] duration-[var(--fms-duration-panel)] ease-[var(--fms-ease-out)] motion-reduce:transition-none">
            <div className={cn('sticky top-0 h-dvh', open && 'w-[var(--fms-sidebar-width)] border-r border-default shadow-xl')}><Sidebar rail={rail && !open} /></div>
          </aside>
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar viewport={viewport} title={title} onOpenSearch={() => setSearchOpen(true)} />
          <ActingBanner />
          <main id="main" tabIndex={-1} className={cn('mx-auto w-full max-w-[var(--fms-content-max)] flex-1 p-6 focus:outline-none max-lg:p-5 max-sm:px-4 max-sm:py-4', viewport === 'mobile' && 'pb-24')}>
            {/* Each page eases in when you arrive; nothing moves while you work on it. */}
            <div key={pathname} className="fms-page">{children}</div>
          </main>
        </div>
      </div>

      {/* Tablet + mobile drawer */}
      <D.Root open={navOpen && viewport !== 'desktop'} onOpenChange={setNavOpen}>
        <SheetContent side="left" title="Navigation" hideTitle width="var(--fms-sidebar-width)">
          <div id="app-nav-drawer" data-testid="nav-drawer" className="h-full"><Sidebar onNavigate={() => setNavOpen(false)} /></div>
        </SheetContent>
      </D.Root>

      {viewport === 'mobile' && <MobileTabBar onMore={() => setNavOpen(true)} />}
      <CommandPalette open={searchOpen} onOpenChange={setSearchOpen} />
      <LeadFormSheet />
    </>
  );
}

function MobileTabBar({ onMore }: { onMore: () => void }) {
  const tabs = useWorkspace().nav.filter((n) => n.mobileTab);
  const cls = 'relative flex min-h-[var(--fms-touch-target)] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors transition-fms motion-safe:active:scale-95 [&>svg]:transition-transform [&>svg]:transition-fms';
  return (
    <nav aria-label="Quick" className="fms-glass fixed inset-x-0 bottom-0 z-30 flex border-t border-default px-1 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_-18px_rgb(15_27_45/.35)]" data-testid="tabbar">
      {tabs.map((t) => (
        <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => cn(cls, isActive ? 'text-fg [&>svg]:-translate-y-px [&>svg]:text-accent before:absolute before:inset-x-5 before:top-0 before:h-0.5 before:rounded-b-full before:bg-accent motion-safe:before:animate-[fms-fade_var(--fms-duration-state)_var(--fms-ease-out)]' : 'text-fg-muted')}>
          <t.icon className="size-6" aria-hidden />{t.label}
        </NavLink>
      ))}
      <button onClick={onMore} className={cn(cls, 'text-fg-muted')}><Ellipsis className="size-5" aria-hidden />More</button>
    </nav>
  );
}
