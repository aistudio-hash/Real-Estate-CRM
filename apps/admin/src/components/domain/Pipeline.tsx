/** Funnel as a horizontal bar list: readable at every width, keyboard-selectable, no chart library needed. */
import { STAGES } from '@/data/stages';
import type { FunnelStage } from '@/data/types';
import { formatCount } from '@/lib/format';
import { cn } from '@/lib/cn';
import { stageVar } from '@fms/design-tokens';

export function Pipeline({ counts, selected, onSelect }: { counts: Record<FunnelStage, number>; selected?: FunnelStage; onSelect?: (s: FunnelStage) => void }) {
  const max = Math.max(...Object.values(counts));
  return (
    <ul className="flex flex-col gap-1" aria-label="Pipeline by stage">
      {STAGES.map((s, i) => {
        const n = counts[s.id];
        const prev = i > 0 ? counts[STAGES[i - 1].id] : null;
        const ratio = prev ? Math.round((n / prev) * 100) : null;
        const comparison = ratio === null ? '' : `, ${ratio}% of the previous stage count`;
        const active = selected === s.id;
        return (
          <li key={s.id}>
            <button onClick={() => onSelect?.(s.id)} aria-pressed={active}
              aria-label={`${s.label}, ${formatCount(n)} ${n === 1 ? 'lead' : 'leads'}${comparison}`}
              className={cn('grid w-full grid-cols-[minmax(96px,128px)_1fr_auto] items-center gap-3 min-h-11 rounded-md px-2 py-2 text-left text-sm transition-colors transition-fms hover:bg-hover max-sm:grid-cols-[88px_1fr_auto] max-sm:gap-2',
                active && 'bg-selected shadow-[inset_3px_0_var(--fms-accent)]')}>
              <span className={cn('truncate font-medium', active ? 'font-semibold text-accent-subtle-fg' : 'text-fg-secondary')} title={s.formal}>{s.label}</span>
              <span className="h-3 overflow-hidden rounded-full bg-sunken" aria-hidden>
                <span className="motion-safe:animate-[fms-bar_400ms_ease-out] origin-left block h-full rounded-full transition-[width] duration-500" style={{ width: `${max ? (n / max) * 100 : 0}%`, background: stageVar(i) }} />
              </span>
              <span className="tabular flex min-w-28 max-sm:min-w-12 justify-end items-center text-right">
                <span className="font-semibold text-fg">{formatCount(n)}</span>
                <span className="w-14 text-xs text-fg-secondary max-sm:hidden">{ratio !== null && `${ratio}%`}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
