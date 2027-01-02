/** Radix-based toggles: Switch, Checkbox, Tabs, Tooltip. */
import { useEffect, useId, useRef, type ComponentProps, type ReactNode } from 'react';
import { LayoutGroup, motion, useReducedMotion } from 'motion/react';
import * as SwitchP from '@radix-ui/react-switch';
import * as CheckboxP from '@radix-ui/react-checkbox';
import * as TabsP from '@radix-ui/react-tabs';
import * as TooltipP from '@radix-ui/react-tooltip';
import { Check, Minus } from 'lucide-react';
import { cn } from '@/lib/cn';

export const Switch = ({ className, ...p }: ComponentProps<typeof SwitchP.Root>) => (
  <SwitchP.Root
    className={cn('group/sw peer inline-flex h-6 w-10 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent bg-strong transition-colors transition-fms data-[state=checked]:bg-accent disabled:cursor-not-allowed disabled:opacity-50', className)}
    {...p}>
    {/* The thumb springs across, and stretches a little while pressed, like a real toggle under a finger. */}
    <SwitchP.Thumb className="pointer-events-none block h-5 w-5 rounded-full bg-white shadow-xs transition-[width,translate] duration-[var(--fms-duration-state)] ease-[var(--fms-ease-spring)] data-[state=checked]:translate-x-4 group-active/sw:w-6 group-active/sw:data-[state=checked]:translate-x-3" />
  </SwitchP.Root>
);

export const Checkbox = ({ className, ...p }: ComponentProps<typeof CheckboxP.Root>) => (
  <CheckboxP.Root
    className={cn('grid size-[18px] shrink-0 place-items-center rounded-sm border border-strong bg-surface transition-colors transition-fms data-[state=checked]:border-accent data-[state=checked]:bg-accent data-[state=indeterminate]:border-accent data-[state=indeterminate]:bg-accent text-on-accent disabled:opacity-50', className)}
    {...p}>
    <CheckboxP.Indicator className="motion-safe:animate-[fms-pop_var(--fms-duration-state)_var(--fms-ease-spring)]">
      {p.checked === 'indeterminate' ? <Minus className="size-3.5" strokeWidth={3} /> : <Check className="size-3.5" strokeWidth={3} />}
    </CheckboxP.Indicator>
  </CheckboxP.Root>
);

export const Tabs = TabsP.Root;
export const TabsContent = TabsP.Content;
/** Segmented style: compact, used for filters; scrolls horizontally on narrow screens. */
export function TabsList({ className, ...p }: ComponentProps<typeof TabsP.List>) {
  const list = useRef<HTMLDivElement>(null), shown = useRef<Element | null>(null);
  // The open tab may be past the edge of a phone, as when a link opens it. Only when another one opens: a person may swipe the row.
  useEffect(() => {
    const row = list.current, open = row?.querySelector('[data-state=active]') ?? null;
    if (!row || !open || open === shown.current) return;
    shown.current = open;
    const r = row.getBoundingClientRect(), o = open.getBoundingClientRect();
    if (o.left < r.left || o.right > r.right) row.scrollLeft += o.left - r.left - (r.width - o.width) / 2;
  });
  return <TabsP.List ref={list} className={cn('inline-flex max-w-full gap-1 overflow-x-auto rounded-md bg-sunken p-1', className)} {...p} />;
}
export const TabsTrigger = ({ className, ...p }: ComponentProps<typeof TabsP.Trigger>) => (
  <TabsP.Trigger
    className={cn('inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-sm px-3 text-sm font-semibold text-fg-secondary transition-colors transition-fms hover:text-fg data-[state=active]:bg-surface data-[state=active]:text-fg data-[state=active]:shadow-xs', className)}
    {...p} />
);

export const TooltipProvider = TooltipP.Provider;
export function Tooltip({ content, children, side = 'right', disabled }: { content: ReactNode; children: ReactNode; side?: 'top' | 'right' | 'bottom' | 'left'; disabled?: boolean }) {
  if (disabled) return <>{children}</>;
  return (
    <TooltipP.Root>
      <TooltipP.Trigger asChild>{children}</TooltipP.Trigger>
      <TooltipP.Portal>
        <TooltipP.Content side={side} sideOffset={8} className="z-50 origin-[var(--radix-tooltip-content-transform-origin)] rounded-md bg-fg px-2 py-1 text-xs font-semibold text-surface shadow-md data-[state=delayed-open]:animate-[fms-menu-in_var(--fms-duration-state)_var(--fms-ease-out)] data-[state=instant-open]:animate-[fms-fade_var(--fms-duration-hover)_var(--fms-ease-out)]">
          {content}
        </TooltipP.Content>
      </TooltipP.Portal>
    </TooltipP.Root>
  );
}

/**
 * Segmented control for in-place filters (a radio group, not tabs — there are no tab panels).
 * Arrow keys move between options; scrolls horizontally on narrow screens instead of overflowing.
 */
export function Segmented<T extends string>({ value, onChange, options, label, className }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; label: string; className?: string;
}) {
  const group = useId();
  const still = useReducedMotion();
  const move = (dir: 1 | -1, el: HTMLElement) => {
    const i = options.findIndex((o) => o.value === value);
    const next = options[(i + dir + options.length) % options.length];
    onChange(next.value);
    (el.parentElement?.querySelector(`[data-value="${next.value}"]`) as HTMLElement | null)?.focus();
  };
  return (
    <LayoutGroup id={group}>
    <div role="radiogroup" aria-label={label} className={cn('inline-flex max-w-full gap-1 overflow-x-auto rounded-md bg-sunken p-1', className)}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} data-value={o.value}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); move(1, e.currentTarget); } if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); move(-1, e.currentTarget); } }}
            className={cn('relative isolate inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-sm px-3 text-sm font-semibold transition-colors transition-fms',
              on ? 'text-fg' : 'text-fg-secondary hover:text-fg')}>
            {/* The white thumb slides to the chosen option. */}
            {on && <motion.span layoutId="thumb" aria-hidden className="absolute inset-0 -z-10 rounded-sm bg-surface shadow-xs"
              transition={still ? { duration: 0 } : { type: 'spring', stiffness: 560, damping: 42 }} />}
            {o.label}
          </button>
        );
      })}
    </div>
    </LayoutGroup>
  );
}
