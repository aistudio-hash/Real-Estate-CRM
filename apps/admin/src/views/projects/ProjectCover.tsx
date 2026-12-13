import { useId } from 'react';

/**
 * Generated cover art (no stock photos in the prototype): an elevation drawing of the towers,
 * like the front sheet of an architect's set, in one muted tone of the project's hue.
 */
export function ProjectCover({ hue, name, className = 'h-32' }: { hue: number; name: string; className?: string }) {
  const id = useId();
  // [x, width, height] in a 260 × 80 drawing, drawn on the right so the label has calm space; ground line at y = 72.
  const towers = [[132, 16, 22], [152, 22, 38], [178, 18, 30], [200, 24, 46], [228, 16, 26]];
  return (
    <div className={`relative overflow-hidden bg-[hsl(var(--h)_22%_90%)] dark:bg-[hsl(var(--h)_14%_18%)] ${className}`}
      style={{ ['--h' as string]: hue }} aria-hidden>
      <svg viewBox="0 0 260 80" preserveAspectRatio="xMaxYMax meet" className="absolute inset-0 size-full overflow-visible">
        <defs>
          <pattern id={`${id}w`} width="6" height="6" patternUnits="userSpaceOnUse">
            <rect x="1.5" y="1.5" width="3" height="3" className="fill-[hsl(var(--h)_22%_90%)] dark:fill-[hsl(var(--h)_14%_18%)]" />
          </pattern>
        </defs>
        {towers.map(([x, w, h]) => (
          <g key={x}>
            <rect x={x} y={72 - h} width={w} height={h} className="fill-[hsl(var(--h)_22%_46%)] dark:fill-[hsl(var(--h)_18%_40%)]" />
            <rect x={x + 2} y={72 - h + 4} width={w - 4} height={h - 8} fill={`url(#${id}w)`} opacity={0.7} />
          </g>
        ))}
        <line x1="-2000" x2="260" y1="72.5" y2="72.5" strokeWidth="1" className="stroke-[hsl(var(--h)_22%_46%)] dark:stroke-[hsl(var(--h)_18%_40%)]" />
      </svg>
      <span className="ledger absolute left-3 top-2.5 text-[11px] text-[hsl(var(--h)_26%_26%)] dark:text-[hsl(var(--h)_18%_82%)]">{name}</span>
    </div>
  );
}
