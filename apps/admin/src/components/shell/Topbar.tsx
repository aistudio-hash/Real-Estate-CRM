import { repositories } from '@/data/repositories';
import { useNavigate } from '@/lib/router';
import { env } from '@/lib/env';
import { Bell, Check, ChevronsUpDown, LayoutDashboard, LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, Search, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/controls';
import { Avatar, toast } from '@/components/ui/feedback';
import { stopActingIfAny } from './ActingBanner';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/overlay';
import { useUI } from '@/store/ui';
import { ROLE_LABEL, useSession } from '@/store/session';
import { initials } from '@/lib/format';
import type { Viewport } from '@/lib/useMediaQuery';
import { useWorkspace } from './useWorkspace';

export function Topbar({ viewport, title, onOpenSearch }: { viewport: Viewport; title: string; onOpenSearch: () => void }) {
  const { sidebarCollapsed, toggleSidebar, navOpen, setNavOpen, theme, setTheme } = useUI();
  const { signOut, enterBusiness } = useSession();
  const { mode, isSuper, business, businesses, session } = useWorkspace();
  const navigate = useNavigate();
  const desktop = viewport === 'desktop';
  const hamburgerLabel = desktop ? (sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar') : 'Open navigation';
  const HamburgerIcon = desktop ? (sidebarCollapsed ? PanelLeftOpen : PanelLeftClose) : Menu;
  const name = session?.name ?? '';

  return (
    <header className="sticky top-0 z-30 flex h-[var(--fms-topbar-height)] shrink-0 items-center gap-2 border-b border-default bg-surface px-4 max-sm:px-2 sm:gap-3">
      <Tooltip content={hamburgerLabel} side="bottom">
        <Button variant="ghost" size="icon" aria-label={hamburgerLabel} data-testid="hamburger"
          aria-expanded={desktop ? !sidebarCollapsed : navOpen} aria-controls={desktop ? 'app-sidebar' : 'app-nav-drawer'}
          onClick={() => (desktop ? toggleSidebar() : setNavOpen(true))}>
          <HamburgerIcon className="!size-5" />
        </Button>
      </Tooltip>

      <h1 className="min-w-0 flex-1 truncate text-md font-medium text-fg lg:flex-none">{title}</h1>

      <button onClick={onOpenSearch}
        className="mx-auto hidden h-9 w-full max-w-sm items-center gap-2 rounded-md border border-default bg-page px-3 text-sm text-fg-muted transition-colors transition-fms hover:border-strong lg:flex">
        <Search className="size-4" aria-hidden /><span className="flex-1 text-left">Search</span>
        <kbd className="rounded-sm border border-default border-b-2 bg-surface px-1.5 font-mono text-[11px]">⌘K</kbd>
      </button>
      <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Search" onClick={onOpenSearch}><Search className="!size-5" /></Button>

      {/* Workspace switcher — Super Admin moves between the platform and any business. */}
      {isSuper && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="secondary" className="max-md:hidden" data-testid="workspace-switcher">
              <span className="max-w-44 truncate">{mode === 'platform' ? 'Platform' : business?.name}</span><ChevronsUpDown className="text-fg-muted" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-64">
            <DropdownMenuItem onSelect={async () => { if (!(await stopActingIfAny())) return; enterBusiness(null); navigate('/admin'); }}>
              <LayoutDashboard />Platform overview{mode === 'platform' && <Check className="ml-auto !text-accent" />}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Open a business workspace</DropdownMenuLabel>
            {businesses.filter((b) => b.status === 'active').map((b) => (
              <DropdownMenuItem key={b.id} onSelect={async () => { if (!(await stopActingIfAny())) return; enterBusiness(b.id); navigate('/'); }}>
                <span className="truncate">{b.name}</span>{business?.id === b.id && <Check className="ml-auto !text-accent" />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      <Tooltip content={theme === 'dark' ? 'Light theme' : 'Dark theme'} side="bottom">
        <Button variant="ghost" size="icon" aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
          {theme === 'dark' ? <Sun className="!size-5" /> : <Moon className="!size-5" />}
        </Button>
      </Tooltip>
      <Button variant="ghost" size="icon" aria-label={env.data === 'api' ? 'Notifications (not connected yet)' : 'Notifications, 4 unread'} className="relative max-[359px]:hidden">
        <Bell className="!size-5" />{env.data !== 'api' && <span className="absolute right-2.5 top-2.5 size-2 rounded-full bg-error ring-2 ring-surface" aria-hidden />}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="rounded-full" aria-label={`${initials(name)} — ${name}, account menu`} data-testid="account-menu">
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
