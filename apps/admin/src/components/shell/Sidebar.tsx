import { NavLink } from 'react-router-dom';
import { cn } from '@/lib/cn';
import { Tooltip } from '@/components/ui/controls';
import { SECONDARY_NAV, type NavItem } from './nav';
import { useWorkspace } from './useWorkspace';

function Item({ item, rail, onNavigate }: { item: NavItem; rail: boolean; onNavigate?: () => void }) {
  const Icon = item.icon;
  return (
    <li>
      <Tooltip content={item.badge ? `${item.label} · ${item.badge}` : item.label} disabled={!rail}>
        <NavLink to={item.to} end={item.end} onClick={onNavigate} aria-label={rail ? item.label : undefined}
          className={({ isActive }) => cn(
            'group relative flex h-10 items-center gap-3 rounded-md text-sm font-medium transition-colors transition-fms',
            rail ? 'mx-auto w-11 justify-center' : 'px-3',
            isActive ? 'bg-accent-subtle text-accent-subtle-fg' : 'text-fg-secondary hover:bg-hover hover:text-fg',
          )}>
          <Icon className="size-[18px] shrink-0" aria-hidden />
          {!rail && <span className="flex-1 truncate">{item.label}</span>}
          {!rail && item.badge && (
            <span className={cn('tabular rounded-full px-1.5 text-xs font-semibold', item.badgeTone === 'ai' ? 'bg-ai-subtle text-ai' : 'text-fg-muted group-aria-[current=page]:text-accent-subtle-fg')}>{item.badge}</span>
          )}
          {rail && item.badgeTone === 'ai' && <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-ai ring-2 ring-surface" aria-hidden />}
        </NavLink>
      </Tooltip>
    </li>
  );
}

/** One sidebar, two densities: full (248 px, labels) and rail (72 px, icons + tooltips). */
export function Sidebar({ rail = false, onNavigate, className }: { rail?: boolean; onNavigate?: () => void; className?: string }) {
  const { mode, business, nav } = useWorkspace();
  const title = mode === 'platform' ? 'FMS Platform' : business?.name ?? 'Workspace';
  const subtitle = mode === 'platform' ? 'Super Admin' : 'Funnel workspace';
  return (
    <div className={cn('flex h-full flex-col bg-surface', className)}>
      <div className={cn('flex h-[var(--fms-topbar-height)] shrink-0 items-center gap-2.5', rail ? 'justify-center' : 'px-5')}>
        <span className={cn('grid size-8 place-items-center rounded-md text-sm font-bold', mode === 'platform' ? 'bg-fg text-surface' : 'bg-accent text-on-accent')} aria-hidden>{title[0]}</span>
        {!rail && (
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-sm font-bold text-fg">{title}</span>
            <span className="block text-xs text-fg-muted">{subtitle}</span>
          </span>
        )}
      </div>
      <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 py-2">
        <ul className="flex flex-col gap-0.5">{nav.map((i) => <Item key={i.to} item={i} rail={rail} onNavigate={onNavigate} />)}</ul>
      </nav>
      <div className="border-t border-subtle px-3 py-3">
        <ul className="flex flex-col gap-0.5">{SECONDARY_NAV.map((i) => <Item key={i.to} item={i} rail={rail} onNavigate={onNavigate} />)}</ul>
        {!rail && <p className="px-3 pt-3 text-xs text-fg-muted">Demo data · integrations simulated</p>}
      </div>
    </div>
  );
}
