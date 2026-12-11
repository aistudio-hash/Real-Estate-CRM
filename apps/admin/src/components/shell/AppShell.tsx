/**
 * Responsive app shell.
 *   desktop ≥1280 — in-flow sidebar; hamburger toggles full (248) ↔ rail (72); preference persisted.
 *   tablet 768–1279 — in-flow rail; hamburger opens the full sidebar as an overlay drawer.
 *   mobile <768 — no sidebar; hamburger opens the drawer; bottom tab bar for the 4 daily destinations.
 */
import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import * as D from '@radix-ui/react-dialog';
import { Ellipsis } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useViewport } from '@/lib/useMediaQuery';
import { useUI } from '@/store/ui';
import { SheetContent } from '@/components/ui/overlay';
import { Toaster } from '@/components/ui/feedback';
import { TooltipProvider } from '@/components/ui/controls';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { CommandPalette } from './CommandPalette';
import { NAV, SECONDARY_NAV } from './nav';

export function AppShell() {
  const viewport = useViewport();
  const { sidebarCollapsed, navOpen, setNavOpen } = useUI();
  const [searchOpen, setSearchOpen] = useState(false);
  const { pathname } = useLocation();
  const title = [...NAV, ...SECONDARY_NAV].find((n) => (n.to === '/' ? pathname === '/' : pathname.startsWith(n.to)))?.label ?? 'Home';

  // Drawer never survives a resize into desktop, or a navigation.
  useEffect(() => { if (viewport === 'desktop') setNavOpen(false); }, [viewport, setNavOpen]);
  useEffect(() => { setNavOpen(false); }, [pathname, setNavOpen]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearchOpen(true); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const rail = viewport === 'tablet' || (viewport === 'desktop' && sidebarCollapsed);
  const showAside = viewport !== 'mobile';

  return (
    <TooltipProvider delayDuration={300}>
      <a href="#main" className="sr-only-focusable fixed left-3 top-3 z-[70] rounded-md bg-accent px-3 py-2 text-sm font-semibold text-on-accent">Skip to content</a>
      <div className="flex min-h-dvh">
        {showAside && (
          <aside id="app-sidebar" data-testid="sidebar" data-mode={rail ? 'rail' : 'full'}
            style={{ width: rail ? 'var(--fms-rail-width)' : 'var(--fms-sidebar-width)' }}
            className="shrink-0 border-r border-default bg-surface transition-[width] duration-[var(--fms-duration-panel)] ease-[var(--fms-ease-out)] motion-reduce:transition-none">
            <div className="sticky top-0 h-dvh"><Sidebar rail={rail} /></div>
          </aside>
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar viewport={viewport} title={title} onOpenSearch={() => setSearchOpen(true)} />
          <main id="main" tabIndex={-1} className={cn('mx-auto w-full max-w-[var(--fms-content-max)] flex-1 p-6 focus:outline-none max-lg:p-5 max-sm:px-3 max-sm:py-4', viewport === 'mobile' && 'pb-24')}>
            <Outlet />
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
      <Toaster />
    </TooltipProvider>
  );
}

function MobileTabBar({ onMore }: { onMore: () => void }) {
  const tabs = NAV.filter((n) => n.mobileTab);
  const cls = 'flex min-h-[var(--fms-touch-target)] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold';
  return (
    <nav aria-label="Quick" className="fixed inset-x-0 bottom-0 z-30 flex border-t border-default bg-surface/95 px-1 pb-[env(safe-area-inset-bottom)] backdrop-blur" data-testid="tabbar">
      {tabs.map((t) => (
        <NavLink key={t.to} to={t.to} end={t.to === '/'} className={({ isActive }) => cn(cls, isActive ? 'text-accent-subtle-fg' : 'text-fg-muted')}>
          <t.icon className="size-5" aria-hidden />{t.label}
        </NavLink>
      ))}
      <button onClick={onMore} className={cn(cls, 'text-fg-muted')}><Ellipsis className="size-5" aria-hidden />More</button>
    </nav>
  );
}
