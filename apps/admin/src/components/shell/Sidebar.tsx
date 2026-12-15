import { BrandMark } from '@/components/ui/Architecture';
import { env } from '@/lib/env';
import { useId } from 'react';
import { LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { NavLink, isActivePath, useLocation } from '@/lib/router';
import { cn } from '@/lib/cn';
import { Tooltip } from '@/components/ui/controls';
import type { NavItem } from './nav';
import { useWorkspace } from './useWorkspace';

function Item({ item, rail, onNavigate }: { item: NavItem; rail: boolean; onNavigate?: () => void }) {
  const Icon = item.icon;
  const active = isActivePath(useLocation().pathname, item.to, item.end);
  const still = useReducedMotion();
  return (
    <li>
      <Tooltip content={item.badge && env.data !== 'api' ? `${item.label} · ${item.badge}` : item.label} disabled={!rail}>
        <NavLink to={item.to} end={item.end} onClick={onNavigate} aria-label={rail ? item.label : undefined}
          // A plain string, styled through NavLink's own "active" class: the tooltip's Slot turns a class function into text.
          className={cn(
            'group relative isolate flex h-9 items-center gap-2.5 rounded-md text-sm transition-colors transition-fms',
            rail ? 'mx-auto w-10 justify-center' : 'px-2.5',
            'text-fg-secondary hover:bg-hover hover:text-fg',
            '[&.active]:font-semibold [&.active]:text-accent-subtle-fg [&.active]:hover:bg-transparent [&.active>svg]:text-accent',
          )}>
          {/* One highlight shared by every item: it glides to the page you open. */}
          {active && (
            <motion.span layoutId="nav-active" aria-hidden className="absolute inset-0 -z-10 rounded-md bg-selected"
              transition={still ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 40, mass: 0.8 }}>
              {!rail && <span className="absolute inset-y-2 -left-3 w-[3px] rounded-r-full bg-accent" />}
            </motion.span>
          )}
          <Icon className="size-[18px] shrink-0 text-fg-muted transition-[transform,color] transition-fms motion-safe:group-hover:scale-110" aria-hidden />
          {!rail && <span className="flex-1 truncate transition-transform transition-fms motion-safe:group-hover:translate-x-0.5">{item.label}</span>}
          {!rail && item.badge && env.data !== 'api' && (
            <span className={cn('tabular text-xs', item.badgeTone === 'ai' ? 'text-ai' : 'text-fg-muted')}>{item.badge}</span>
          )}
          {rail && item.badgeTone === 'ai' && env.data !== 'api' && <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-ai ring-2 ring-surface" aria-hidden />}
        </NavLink>
      </Tooltip>
    </li>
  );
}

/** Consecutive items that share a group become one titled section. */
const sections = (items: NavItem[]) => items.reduce<[string | undefined, NavItem[]][]>((out, i) => {
  const last = out[out.length - 1];
  if (last && last[0] === i.group) last[1].push(i); else out.push([i.group, [i]]);
  return out;
}, []);

/** One sidebar, two densities: full (248 px, labels) and rail (72 px, icons + tooltips). */
export function Sidebar({ rail = false, onNavigate, className }: { rail?: boolean; onNavigate?: () => void; className?: string }) {
  const { mode, business, nav, secondary } = useWorkspace();
  const title = mode === 'platform' ? 'FMS Platform' : business?.name ?? 'Workspace';
  const subtitle = mode === 'platform' ? 'Super Admin' : 'Funnel workspace';
  // The two sidebars (in-flow and drawer) can exist at once; each keeps its own moving highlight.
  const group = useId();
  return (
    <LayoutGroup id={group}>
    <div className={cn('flex h-full flex-col overflow-y-auto bg-surface', className)}>
      {/* Brand block shares the top bar's chrome colour, so the two read as one header. */}
      <div className={cn('flex h-[var(--fms-topbar-height)] shrink-0 items-center gap-2.5 border-b border-[var(--fms-chrome-border)] bg-[var(--fms-chrome)] text-[var(--fms-chrome-fg)]', rail ? 'justify-center' : 'px-5')}>
        <span className={cn('grid size-8 place-items-center rounded-md text-sm font-semibold shadow-[0_6px_16px_-6px_var(--fms-accent)]', mode === 'platform' ? 'bg-fg text-surface' : 'bg-gradient-to-br from-accent to-[var(--fms-accent-hover)] text-on-accent')} aria-hidden><BrandMark /></span>
        {!rail && (
          <span className="min-w-0 leading-tight motion-safe:animate-[fms-fade_var(--fms-duration-panel)_var(--fms-ease-out)]">
            <span className="block truncate text-sm font-semibold">{title}</span>
            <span className="block text-xs text-[var(--fms-chrome-muted)]">{subtitle}</span>
          </span>
        )}
      </div>
      <nav aria-label="Main" className="flex-1 px-3 py-3">
        {sections(nav).map(([heading, items], n) => (
          <div key={heading ?? n} className={cn(n > 0 && (rail ? 'mt-2 border-t border-subtle pt-2' : 'mt-4'))}>
            {heading && !rail && <p className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-muted">{heading}</p>}
            <ul className="flex flex-col gap-1">{items.map((i) => <Item key={i.to} item={i} rail={rail} onNavigate={onNavigate} />)}</ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-default px-3 py-3">
        {!rail && secondary.length > 0 && <p className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-muted">{mode === 'platform' ? 'Tools' : 'Management'}</p>}
        <ul className="flex flex-col gap-1">{secondary.map((i) => <Item key={i.to} item={i} rail={rail} onNavigate={onNavigate} />)}</ul>
        {!rail && <p className="px-2.5 pt-3 text-xs text-fg-muted">{env.data === 'api' ? 'Real data · some areas not connected yet' : 'Demo data · integrations simulated'}</p>}
      </div>
    </div>
    </LayoutGroup>
  );
}
