import type { ReactNode } from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { cn } from '@/lib/cn';
import { ProgressRing, Sparkline } from './viz';

/** A number card: icon and label on a coloured cap, the figure on a panel below. The first card of a row is mint (.fms-cap in index.css). */
export function MetricCard({ label, value, delta, pill, hint, icon, ring, spark, className }: {
  label: string; value: ReactNode; delta?: { text: string; positive?: boolean }; hint?: ReactNode; icon?: ReactNode;
  /** A short related figure in a tag beside the number. */
  pill?: string;
  /** A 0–100 share shown as a ring beside the number (the hint states the same figure in words). */
  ring?: { value: number; label: string };
  /** A trend (oldest first) shown as a sparkline beside the number. */
  spark?: { data: number[]; label: string };
  className?: string;
}) {
  const Trend = delta?.positive === false ? TrendingDown : TrendingUp;
  return (
    <div className={cn('metric fms-cap fms-lift flex min-w-0 flex-col rounded-xl p-1 shadow-md', className)}>
      <div className="flex items-center gap-2.5 px-2 py-2">
        {icon && <span className="fms-cap-icon grid size-9 shrink-0 place-items-center rounded-full [&_svg]:size-[18px]" aria-hidden>{icon}</span>}
        <p className="min-w-0 text-sm font-medium">{label}</p>
      </div>
      <div className="flex flex-1 flex-col justify-center rounded-lg bg-surface px-3.5 py-3 text-fg">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <p className={cn('tabular text-2xl font-bold tracking-[-0.04em] max-sm:text-xl', spark ? 'shrink-0' : 'min-w-0')}>{value}</p>
          {delta && (
            <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold', delta.positive === false ? 'bg-error-subtle text-error' : 'bg-accent-subtle text-accent-subtle-fg')}>
              <Trend className="size-3" aria-hidden />{delta.text}
            </span>
          )}
          {pill && <span className="rounded-full bg-accent-subtle px-2 py-0.5 text-[11px] font-semibold text-accent-subtle-fg">{pill}</span>}
          {ring ? <ProgressRing value={ring.value} label={ring.label} size={44} />
            : spark ? <Sparkline data={spark.data} label={spark.label} width={120} height={48} className="h-auto w-[120px] min-w-0 shrink max-sm:w-[72px]" /> : null}
        </div>
        {hint && <p className="mt-0.5 text-xs text-fg-muted">{hint}</p>}
      </div>
    </div>
  );
}
