import type { ReactNode } from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Card } from './card';
import { ProgressRing, Sparkline } from './viz';

const TONE = {
  accent: 'bg-accent-subtle text-[var(--fms-chrome-muted)]',
  ai: 'bg-ai-subtle text-ai',
  success: 'bg-success-subtle text-success',
  warning: 'bg-warning-subtle text-warning',
  info: 'bg-info-subtle text-info',
  error: 'bg-error-subtle text-error',
} as const;

export function MetricCard({ label, value, delta, hint, icon, tone = 'accent', ring, spark, art, className }: {
  label: string; value: ReactNode; delta?: { text: string; positive?: boolean }; hint?: ReactNode; icon?: ReactNode;
  /** Icon chip colour. */
  tone?: keyof typeof TONE;
  /** A 0–100 share shown as a ring beside the number (the hint states the same figure in words). */
  ring?: { value: number; label: string };
  /** A trend (oldest first) shown as a sparkline beside the number. */
  spark?: { data: number[]; label: string };
  /** A small decorative picture in the top right corner. */
  art?: ReactNode;
  className?: string;
}) {
  const Trend = delta?.positive === false ? TrendingDown : TrendingUp;
  return (
    <Card className={cn('metric group/metric fms-lift fms-glass-card relative flex flex-col gap-1.5 p-5 max-sm:p-4', className)}>
      <div className="flex items-center gap-2.5">
        {/* On a phone the picture takes the chip's place: the card is too narrow for both. */}
        {icon && <span className={art ? 'max-sm:hidden' : undefined}><Chip tone={tone}>{icon}</Chip></span>}
        <p className="text-sm font-medium text-fg-secondary">{label}</p>
        {art && <span className="ml-auto">{art}</span>}
      </div>
      <div className="mt-1 flex items-end justify-between gap-3">
        <p className={cn('tabular text-2xl font-bold tracking-[-0.04em] max-sm:text-xl', spark ? 'shrink-0' : 'min-w-0')}>{value}</p>
        {ring ? <ProgressRing value={ring.value} label={ring.label} size={44} />
          : spark ? <Sparkline data={spark.data} label={spark.label} width={120} height={48} className="mb-1 h-auto w-[120px] min-w-0 shrink max-sm:w-[72px]" /> : null}
      </div>
      <div className="flex flex-wrap items-center gap-x-2 text-xs text-fg-muted">
        {delta && (
          <span className={cn('inline-flex items-center gap-0.5 font-semibold', delta.positive === false ? 'text-error' : 'text-success')}>
            <Trend className="size-3.5" aria-hidden />{delta.text}
          </span>
        )}
        {hint}
      </div>
    </Card>
  );
}

const Chip = ({ tone, children }: { tone: keyof typeof TONE; children: ReactNode }) => (
  <span className={cn('grid size-10 shrink-0 place-items-center rounded-full [&_svg]:size-5 transition-transform transition-fms group-hover/metric:scale-110', TONE[tone])} aria-hidden>{children}</span>
);
