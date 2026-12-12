import { Check } from 'lucide-react';
import { STAGES } from '@/data/stages';
import type { FunnelStage } from '@/data/types';
import { cn } from '@/lib/cn';

/** Where a lead is in the funnel. Full stepper from md up; a compact "3 of 7" bar on phones. */
export function StageStepper({ stage }: { stage: FunnelStage }) {
  const current = STAGES.findIndex((s) => s.id === stage);
  return (
    <div>
      <ol aria-label="Funnel stage" className="flex gap-1 max-md:hidden">
        {STAGES.map((s, i) => {
          const done = i < current; const now = i === current;
          return (
            <li key={s.id} aria-current={now ? 'step' : undefined} className="min-w-0 flex-1">
              <span className={cn('block h-1.5 rounded-full', done ? 'bg-accent' : now ? 'bg-accent' : 'bg-sunken')} aria-hidden />
              <span className={cn('mt-1.5 flex items-center gap-1 truncate text-xs', now ? 'font-semibold text-fg' : done ? 'text-fg-secondary' : 'text-fg-muted')}>
                {done && <Check className="size-3 shrink-0 text-accent-subtle-fg" aria-hidden />}
                {s.label}{done && <span className="sr-only"> (done)</span>}{now && <span className="sr-only"> (current)</span>}
              </span>
            </li>
          );
        })}
      </ol>
      <div className="md:hidden">
        <p className="text-sm"><span className="font-semibold text-fg">{STAGES[current].label}</span> <span className="text-fg-muted">· stage {current + 1} of {STAGES.length}</span></p>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-sunken" role="progressbar" aria-label="Funnel progress" aria-valuemin={1} aria-valuemax={STAGES.length} aria-valuenow={current + 1} aria-valuetext={`${STAGES[current].label}, stage ${current + 1} of ${STAGES.length}`}>
          <span className="block h-full rounded-full bg-accent" style={{ width: `${((current + 1) / STAGES.length) * 100}%` }} />
        </div>
      </div>
    </div>
  );
}
