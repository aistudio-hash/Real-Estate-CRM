import type { ReactNode } from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Card } from './card';

export function MetricCard({ label, value, delta, hint, icon, artwork, className }: {
  label: string; value: ReactNode; delta?: { text: string; positive?: boolean }; hint?: ReactNode; icon?: ReactNode; artwork?: ReactNode; className?: string;
}) {
  const Trend = delta?.positive === false ? TrendingDown : TrendingUp;
  return (
    <Card className={cn('metric flex flex-col gap-1.5 p-5 max-sm:p-4', artwork && 'relative isolate overflow-hidden border-transparent bg-[var(--fms-navy)] text-white', className)}>
      {artwork && <div className="pointer-events-none absolute inset-0 -z-10">{artwork}</div>}
      <div className="flex items-center justify-between gap-2">
        <p className={cn('text-sm font-medium', !artwork && 'text-fg-secondary')}>{label}</p>
        {icon && <span className={cn('grid size-9 shrink-0 place-items-center rounded-md [&_svg]:size-[18px]', artwork ? 'bg-white/10 text-white' : 'bg-accent-subtle text-accent')} aria-hidden>{icon}</span>}
      </div>
      <p className="tabular text-2xl font-semibold tracking-[-0.04em] max-sm:text-xl">{value}</p>
      <div className={cn('flex flex-wrap items-center gap-x-2 text-xs', artwork ? 'text-white' : 'text-fg-muted')}>
        {delta && (
          <span className={cn('inline-flex items-center gap-0.5 font-medium', artwork ? 'text-white' : delta.positive === false ? 'text-error' : 'text-success')}>
            <Trend className="size-3.5" aria-hidden />{delta.text}
          </span>
        )}
        {hint}
      </div>
    </Card>
  );
}
