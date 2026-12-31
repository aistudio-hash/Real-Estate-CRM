import { repositories } from '@/data/repositories';
import { useNavigate } from '@/lib/router';
import { env } from '@/lib/env';
import { Check, ChevronsUpDown, LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, Search, Sun } from 'lucide-react';
import { Bell, LayoutDashboard } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/controls';
import { Avatar, toast } from '@/components/ui/feedback';
import { stopActingIfAny } from './ActingBanner';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/overlay';
import { useUI } from '@/store/ui';
import { homeFor, ROLE_LABEL, useSession } from '@/store/session';
import { initials } from '@/lib/format';
import type { Viewport } from '@/lib/useMediaQuery';
import { useWorkspace } from './useWorkspace';
import { NotificationBell } from './NotificationBell';

export function Topbar({ viewport, title, onOpenSearch }: { viewport: Viewport; title: string; onOpenSearch: () => void }) {
  const { sidebarCollapsed, toggleSidebar, navOpen, setNavOpen, theme, setTheme } = useUI();
  const { signOut, enterBusiness } = useSession();
  const { mode, isSuper, business, businesses, session, mayEnter } = useWorkspace();
  const navigate = useNavigate();
  const desktop = viewport === 'desktop';
  const hamburgerLabel = desktop ? (sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar') : 'Open navigation';
  const HamburgerIcon = desktop ? (sidebarCollapsed ? PanelLeftOpen : PanelLeftClose) : Menu;
  const name = session?.name ?? '';
  // Icon buttons on the app chrome (ocean blue in light, white in dark).
  const onNavy = 'text-[var(--fms-chrome-muted)] hover:bg-[var(--fms-chrome-hover)] hover:text-[var(--fms-chrome-fg)]';

  return (
    <header className="sticky top-0 z-30 flex h-[var(--fms-topbar-height)] shrink-0 items-center gap-2 border-b border-[var(--fms-chrome-border)] bg-[var(--fms-chrome)]/80 px-4 text-[var(--fms-chrome-fg)] backdrop-blur-md max-sm:px-2 sm:gap-3">
      <Tooltip content={hamburgerLabel} side="bottom">
        <Button variant="ghost" size="icon" className={onNavy} aria-label={hamburgerLabel} data-testid="hamburger"
          aria-expanded={desktop ? !sidebarCollapsed : navOpen} aria-controls={desktop ? 'app-sidebar' : 'app-nav-drawer'}
          onClick={() => (desktop ? toggleSidebar() : setNavOpen(true))}>
          <HamburgerIcon className="!size-5 transition-transform transition-fms" />
        </Button>
      </Tooltip>

      <h1 key={title} className="min-w-0 flex-1 truncate text-md font-semibold motion-safe:animate-[fms-fade_var(--fms-duration-page)_var(--fms-ease-out)] lg:flex-none">{title}</h1>

      <button onClick={onOpenSearch}
        className="ml-auto hidden h-9 w-full max-w-sm items-center gap-2 rounded-full border border-[var(--fms-chrome-border)] bg-[var(--fms-chrome-field)] px-3.5 text-sm text-[var(--fms-chrome-muted)] transition-[color,border-color,box-shadow] transition-fms hover:border-strong hover:text-[var(--fms-chrome-fg)] hover:shadow-xs lg:flex">
        <Search className="size-4" aria-hidden /><span className="flex-1 text-left">Search leads, projects, pages…</span>
        <kbd className="rounded-sm border border-[var(--fms-chrome-border)] bg-[var(--fms-chrome)] px-1.5 font-mono text-[11px]">⌘K</kbd>
      </button>
      <Button variant="ghost" size="icon" className={`lg:hidden ${onNavy}`} aria-label="Search" onClick={onOpenSearch}><Search className="!size-5" /></Button>

      {/* Workspace switcher — Super Admin moves between the platform and any business. */}
      {isSuper && mayEnter && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="border border-[var(--fms-chrome-border)] bg-[var(--fms-chrome-field)] text-[var(--fms-chrome-fg)] hover:bg-[var(--fms-chrome-hover)] hover:text-[var(--fms-chrome-fg)] max-md:hidden" data-testid="workspace-switcher">
              <span className="max-w-44 truncate">{mode === 'platform' ? 'Amuwa' : business?.name}</span><ChevronsUpDown className="text-[var(--fms-chrome-muted)]" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-64">
            <DropdownMenuItem onSelect={async () => { if (!(await stopActingIfAny())) return; enterBusiness(null); navigate(homeFor('super_admin', session?.access)); }}>
              <LayoutDashboard />Amuwa control panel{mode === 'platform' && <Check className="ml-auto !text-accent" />}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Open a client’s workspace</DropdownMenuLabel>
            {businesses.filter((b) => b.status === 'active').map((b) => (
              <DropdownMenuItem key={b.id} onSelect={async () => { if (!(await stopActingIfAny())) return; enterBusiness(b.id); navigate('/'); }}>
                <span className="truncate">{b.name}</span>{business?.id === b.id && <Check className="ml-auto !text-accent" />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      <Tooltip content={theme === 'dark' ? 'Light theme' : 'Dark theme'} side="bottom">
        <Button variant="ghost" size="icon" className={onNavy} aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
          {theme === 'dark' ? <Sun key="sun" className="!size-5 motion-safe:animate-[fms-pop_var(--fms-duration-panel)_var(--fms-ease-spring)]" /> : <Moon key="moon" className="!size-5 motion-safe:animate-[fms-pop_var(--fms-duration-panel)_var(--fms-ease-spring)]" />}
        </Button>
      </Tooltip>
      {env.data === 'api' ? <NotificationBell className={`max-[359px]:hidden ${onNavy}`} /> : (
        <Button variant="ghost" size="icon" aria-label="Notifications, 4 unread" className={`fms-bell relative max-[359px]:hidden ${onNavy}`}>
          <Bell className="!size-5" /><span className="fms-dot absolute right-2.5 top-2.5 size-2 rounded-full bg-[#ef5a4c] ring-2 ring-[var(--fms-chrome)]" aria-hidden />
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="rounded-full ring-2 ring-[var(--fms-chrome-border)] transition-shadow transition-fms hover:ring-accent" aria-label={`${initials(name)} — ${name}, account menu`} data-testid="account-menu">
            <Avatar name={name || '?'} tone={isSuper ? 'neutral' : 'accent'} />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-60">
          <div className="px-2.5 py-2">
            <p className="truncate text-sm font-medium text-fg">{name}</p>
            <p className="truncate text-xs text-fg-muted">{session?.email}</p>
            <p className="mt-1 text-xs text-fg-muted">{session ? ROLE_LABEL[session.role] : ''} · {session?.simulated === false ? 'signed in' : 'simulated session'}</p>
          </div>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={async () => {
            // Real-data mode ends the session on the server first; the screen forgets it either way.
            await repositories.auth.signOut().catch((e: Error) => toast({ tone: 'info', title: 'Signed out on this device', body: e.message }));
            signOut(); navigate('/login', { replace: true });
          }}><LogOut />Sign out</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}
