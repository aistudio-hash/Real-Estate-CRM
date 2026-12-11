import type { ReactNode } from 'react';
import { TrendingUp } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Card } from './card';

export function MetricCard({ label, value, delta, hint, icon, className }: {
  label: string; value: ReactNode; delta?: { text: string; positive?: boolean }; hint?: ReactNode; icon?: ReactNode; className?: string;
}) {
  return (
    <Card className={cn('flex flex-col gap-1 p-5 max-sm:p-4', className)}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-fg-secondary">{label}</p>
        {icon && <span className="text-fg-muted [&_svg]:size-4" aria-hidden>{icon}</span>}
      </div>
      <p className="tabular text-2xl font-bold tracking-tight text-fg max-sm:text-xl">{value}</p>
      <div className="flex flex-wrap items-center gap-x-2 text-xs text-fg-muted">
        {delta && (
          <span className={cn('inline-flex items-center gap-0.5 font-semibold', delta.positive === false ? 'text-error' : 'text-success')}>
            <TrendingUp className={cn('size-3.5', delta.positive === false && 'rotate-180')} aria-hidden />{delta.text}
          </span>
        )}
        {hint}
      </div>
    </Card>
  );
}
