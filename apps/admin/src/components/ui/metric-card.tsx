import type { ReactNode } from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Card } from './card';
import { Art, type ArtName } from './art';
import { ProgressRing, Sparkline } from './viz';

const TONE = {
  accent: 'bg-accent-subtle text-[var(--fms-chrome-muted)]',
  ai: 'bg-ai-subtle text-ai',
  success: 'bg-success-subtle text-success',
  warning: 'bg-warning-subtle text-warning',
  info: 'bg-info-subtle text-info',
  error: 'bg-error-subtle text-error',
} as const;

export function MetricCard({ label, value, delta, hint, icon, tone = 'accent', art, progress, ring, spark, className }: {
  label: string; value: ReactNode; delta?: { text: string; positive?: boolean }; hint?: ReactNode; icon?: ReactNode;
  /** A 3D illustration on the right of the card. */
  art?: ArtName;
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
  const trend = spark && <Sparkline data={spark.data} label={spark.label} width={art ? 88 : 84} height={34} className={art ? 'mt-2 h-auto max-sm:w-[68px] lg:max-xl:w-[76px]' : 'mb-1 max-sm:w-16'} />;
  return (
    <Card className={cn('metric group/metric fms-lift fms-glass-card relative flex flex-col gap-1.5 p-5 max-sm:p-4', className)}>
      <div className={cn('flex items-center gap-2.5', !art && 'justify-between')}>
        {art && icon && <Chip tone={tone}>{icon}</Chip>}
        <p className="text-sm font-medium text-fg-secondary">{label}</p>
        {!art && icon && <Chip tone={tone}>{icon}</Chip>}
      </div>
      <div className={cn('flex justify-between gap-2', art ? 'flex-1 items-start' : 'items-end gap-3')}>
        <div className="min-w-0">
          <p className="tabular text-2xl font-bold tracking-[-0.04em] max-sm:text-xl">{value}</p>
          {art && trend}
        </div>
        {art ? <span className="-my-2 -mr-1 shrink-0 self-center transition-transform duration-500 ease-[var(--fms-ease-out)] motion-safe:group-hover/metric:scale-105"><Art name={art} className="fms-float size-[88px] max-sm:size-[52px] lg:max-xl:size-16" /></span>
          : ring ? <ProgressRing value={ring.value} label={ring.label} size={44} /> : trend}
      </div>
      <div className="flex flex-wrap items-center gap-x-2 text-xs text-fg-muted">
        {delta && (
          <span className={cn('inline-flex items-center gap-0.5 font-semibold', delta.positive === false ? 'text-error' : 'text-success')}>
            <Trend className="size-3.5" aria-hidden />{delta.text}
          </span>
        )}
        {hint}
      </div>
      {progress !== undefined && (
        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-sunken" aria-hidden>
          <div className="h-full origin-left rounded-full bg-gradient-to-r from-[var(--fms-chart-1)] to-[var(--fms-highlight)] motion-safe:animate-[fms-bar_900ms_var(--fms-ease-out)_250ms_backwards]" style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
        </div>
      )}
    </Card>
  );
}

const Chip = ({ tone, children }: { tone: keyof typeof TONE; children: ReactNode }) => (
  <span className={cn('grid size-10 shrink-0 place-items-center rounded-full [&_svg]:size-5 transition-transform transition-fms group-hover/metric:scale-110', TONE[tone])} aria-hidden>{children}</span>
);
