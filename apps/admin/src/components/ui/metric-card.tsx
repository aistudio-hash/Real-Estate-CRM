import type { ReactNode } from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Card } from './card';
import { ProgressRing, Sparkline } from './viz';

const TONE = {
  accent: 'bg-accent-subtle text-accent',
  ai: 'bg-ai-subtle text-ai',
  success: 'bg-success-subtle text-success',
  warning: 'bg-warning-subtle text-warning',
  info: 'bg-info-subtle text-info',
  error: 'bg-error-subtle text-error',
} as const;

export function MetricCard({ label, value, delta, hint, icon, tone = 'accent', artwork, progress, ring, spark, className }: {
  label: string; value: ReactNode; delta?: { text: string; positive?: boolean }; hint?: ReactNode; icon?: ReactNode; artwork?: ReactNode;
  /** Optional 0–100 share drawn as a thin bar under the number (the hint already states it in words). */
  progress?: number;
  /** Icon chip colour. */
  tone?: keyof typeof TONE;
  /** A 0–100 share shown as a ring beside the number (the hint states the same figure in words). */
  ring?: { value: number; label: string };
  /** A trend (oldest first) shown as a sparkline beside the number. */
  spark?: { data: number[]; label: string };
  className?: string;
}) {
  const Trend = delta?.positive === false ? TrendingDown : TrendingUp;
  return (
    <Card className={cn('metric group/metric fms-lift relative flex flex-col gap-1.5 overflow-hidden p-5 max-sm:p-4', artwork && 'relative isolate overflow-hidden border-transparent bg-[var(--fms-navy)] text-white', className)}>
      {artwork && <div className="pointer-events-none absolute inset-0 -z-10">{artwork}</div>}
      <div className="flex items-center justify-between gap-2">
        <p className={cn('text-sm font-medium', !artwork && 'text-fg-secondary')}>{label}</p>
        {icon && <span className={cn('grid size-9 shrink-0 place-items-center rounded-md [&_svg]:size-[18px]', artwork ? 'bg-white/10 text-white' : TONE[tone], 'transition-transform transition-fms group-hover/metric:scale-110')} aria-hidden>{icon}</span>}
      </div>
      <div className="flex items-end justify-between gap-3">
        <p className="tabular min-w-0 text-2xl font-semibold tracking-[-0.04em] max-sm:text-xl">{value}</p>
        {ring ? <ProgressRing value={ring.value} label={ring.label} size={44} />
          : spark ? <Sparkline data={spark.data} label={spark.label} width={84} height={30} className="mb-1 max-sm:w-16" /> : null}
      </div>
      <div className={cn('flex flex-wrap items-center gap-x-2 text-xs', artwork ? 'text-white' : 'text-fg-muted')}>
        {delta && (
          <span className={cn('inline-flex items-center gap-0.5 font-medium', artwork ? 'text-white' : delta.positive === false ? 'text-error' : 'text-success')}>
            <Trend className="size-3.5" aria-hidden />{delta.text}
          </span>
        )}
        {hint}
      </div>
      {progress !== undefined && (
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-sunken" aria-hidden>
          <div className="h-full origin-left rounded-full bg-gradient-to-r from-accent to-[var(--fms-highlight)] motion-safe:animate-[fms-bar_900ms_var(--fms-ease-out)_250ms_backwards]" style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
        </div>
      )}
    </Card>
  );
}
