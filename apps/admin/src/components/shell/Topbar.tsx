import { Bell, ChevronsUpDown, LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, Search, Settings, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/controls';
import { Avatar } from '@/components/ui/feedback';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/overlay';
import { projects } from '@/data/mock/dataset';
import { useUI } from '@/store/ui';
import type { Viewport } from '@/lib/useMediaQuery';

export function Topbar({ viewport, title, onOpenSearch }: { viewport: Viewport; title: string; onOpenSearch: () => void }) {
  const { sidebarCollapsed, toggleSidebar, navOpen, setNavOpen, theme, setTheme } = useUI();
  const desktop = viewport === 'desktop';
  const hamburgerLabel = desktop ? (sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar') : 'Open navigation';
  const HamburgerIcon = desktop ? (sidebarCollapsed ? PanelLeftOpen : PanelLeftClose) : Menu;

  return (
    <header className="sticky top-0 z-30 flex h-[var(--fms-topbar-height)] shrink-0 items-center gap-2 border-b border-default bg-surface/95 px-4 backdrop-blur max-sm:px-2 sm:gap-3">
      <Tooltip content={hamburgerLabel} side="bottom">
        <Button variant="ghost" size="icon" aria-label={hamburgerLabel} data-testid="hamburger"
          aria-expanded={desktop ? !sidebarCollapsed : navOpen} aria-controls={desktop ? 'app-sidebar' : 'app-nav-drawer'}
          onClick={() => (desktop ? toggleSidebar() : setNavOpen(true))}>
          <HamburgerIcon className="!size-5" />
        </Button>
      </Tooltip>

      <h1 className="min-w-0 flex-1 truncate text-md font-semibold text-fg lg:flex-none">{title}</h1>

      {/* Search: full field on ≥ lg, icon on smaller screens. Both open the command palette. */}
      <button onClick={onOpenSearch}
        className="mx-auto hidden h-10 w-full max-w-md items-center gap-2 rounded-md border border-default bg-page px-3 text-sm text-fg-muted transition-colors transition-fms hover:border-strong lg:flex">
        <Search className="size-4" aria-hidden /><span className="flex-1 text-left">Search leads, projects, pages…</span>
        <kbd className="rounded-sm border border-default px-1.5 text-xs">⌘K</kbd>
      </button>
      <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Search" onClick={onOpenSearch}><Search className="!size-5" /></Button>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="secondary" className="max-md:hidden"><span className="max-w-40 truncate">{projects[0].name}</span><ChevronsUpDown className="text-fg-muted" /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuLabel>Projects</DropdownMenuLabel>
          {projects.map((p) => <DropdownMenuItem key={p.id}>{p.name}<span className="ml-auto text-xs text-fg-muted">{p.locality.split(',').pop()?.trim()}</span></DropdownMenuItem>)}
        </DropdownMenuContent>
      </DropdownMenu>

      <Tooltip content={theme === 'dark' ? 'Light theme' : 'Dark theme'} side="bottom">
        <Button variant="ghost" size="icon" aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
          {theme === 'dark' ? <Sun className="!size-5" /> : <Moon className="!size-5" />}
        </Button>
      </Tooltip>
      <Button variant="ghost" size="icon" aria-label="Notifications, 4 unread" className="relative max-[359px]:hidden">
        <Bell className="!size-5" /><span className="absolute right-2.5 top-2.5 size-2 rounded-full bg-error ring-2 ring-surface" aria-hidden />
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="rounded-full" aria-label="KR — Kavya Rao, account menu"><Avatar name="Kavya Rao" tone="accent" /></button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuLabel>Kavya Rao · Business admin</DropdownMenuLabel>
          <DropdownMenuItem><Settings />Settings</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem><LogOut />Sign out (demo)</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}
