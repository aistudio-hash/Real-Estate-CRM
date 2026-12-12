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
        const active = selected === s.id;
        return (
          <li key={s.id}>
            <button onClick={() => onSelect?.(s.id)} aria-pressed={active}
              className={cn('grid w-full grid-cols-[minmax(96px,128px)_1fr_auto] items-center gap-3 rounded-md px-2 py-2 text-left text-sm transition-colors transition-fms hover:bg-hover max-sm:grid-cols-[88px_1fr_auto] max-sm:gap-2',
                active && 'bg-selected')}>
              <span className={cn('truncate font-medium', active ? 'text-fg' : 'text-fg-secondary')} title={s.formal}>{s.label}</span>
              <span className="h-2.5 overflow-hidden rounded-full bg-sunken" aria-hidden>
                <span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.max(2, max ? (n / max) * 100 : 0)}%`, background: stageVar(i) }} />
              </span>
              <span className="tabular w-24 text-right max-sm:w-auto">
                <span className="font-semibold text-fg">{formatCount(n)}</span>
                {!!prev && <span className="ml-1.5 text-xs text-fg-secondary max-sm:hidden">{Math.round((n / prev) * 100)}%</span>}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
