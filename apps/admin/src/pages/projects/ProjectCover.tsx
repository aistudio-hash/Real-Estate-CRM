/** Generated cover art (no stock photos in the prototype): a stylised skyline in the project's hue. */
export function ProjectCover({ hue, name, className = 'h-32' }: { hue: number; name: string; className?: string }) {
  const towers = [[8, 58], [20, 34], [34, 48], [50, 22], [64, 40], [78, 30], [90, 52]];
  return (
    <div className={`relative overflow-hidden ${className}`} style={{ background: `linear-gradient(160deg, hsl(${hue} 55% 62%), hsl(${hue + 25} 55% 30%))` }} aria-hidden>
      <svg viewBox="0 0 100 60" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-3/4 w-full">
        {towers.map(([x, top], i) => <rect key={i} x={x - 5} y={top} width={10} height={60 - top} rx={1} fill={`hsl(${hue + 25} 45% ${18 + (i % 3) * 5}% / .55)`} />)}
      </svg>
      <span className="absolute bottom-2 left-3 text-[11px] font-semibold uppercase tracking-wider text-white/80">{name}</span>
    </div>
  );
}
