import { useId } from 'react';
import { env } from '@/lib/env';

import aaranya from '../../../public/demo-projects/aaranya.jpg';
import crest from '../../../public/demo-projects/crest.jpg';
import greens from '../../../public/demo-projects/greens.jpg';
import skyline from '../../../public/demo-projects/skyline.jpg';
import altair from '../../../public/project-thumbs/altair.jpg';
import horizon from '../../../public/project-thumbs/horizon.jpg';
import karnala from '../../../public/project-thumbs/karnala.jpg';
import saffron from '../../../public/project-thumbs/saffron.jpg';

// Next.js imports an image as { src }, Vite (tests) as a plain URL.
const url = (m: string | { src: string }) => (typeof m === 'string' ? m : m.src);

// The four fictional demo projects keep their own photos in the demo only.
const demoCovers: Record<string, string> = { p1: url(aaranya), p2: url(crest), p3: url(greens), p4: url(skyline) };
// Real projects: the representative stock photos their landing pages already use (none are photos of the project).
const realCovers: Record<string, string> = {
  'edb3a9a7-68d5-4dec-9626-295701124987': url(altair),
  'bab1ca97-da5e-40a0-be85-0cc1f3eec9e0': url(horizon),
  '33030ba1-85f8-4a84-9f08-4a88d6a241dd': url(karnala),
  '05b93133-03b2-4ef2-8ace-22bb27911dc2': url(saffron),
};
const pool = [url(saffron), url(horizon), url(karnala), url(altair), url(aaranya), url(crest), url(greens), url(skyline)];
/** The project's landing page photo, or (for a project without one) a stable pick from the representative set. */
export function coverOf(projectId: string) {
  const own = realCovers[projectId] ?? (env.data !== 'api' ? demoCovers[projectId] : undefined);
  if (own) return own;
  let h = 0; for (const c of projectId) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return pool[h % pool.length];
}

/**
 * A project's cover: a representative property photo when a project is named, otherwise (website previews)
 * an elevation drawing of the towers, like the front sheet of an architect's set, in one muted tone of the hue.
 */
export function ProjectCover({ projectId, hue, name, photo, className = 'h-32' }: { projectId?: string; photo?: { url: string; note: string }; hue: number; name: string; className?: string }) {
  const id = useId();
  const cover = photo?.url ?? (projectId ? coverOf(projectId) : undefined);
  if (cover) return (
    <div className={`flex items-end justify-between gap-2 bg-cover bg-center p-3 ${className}`}
      style={{ backgroundImage: `url("${cover}")` }}>
      <span className="rounded-sm bg-black/80 px-2 py-1 text-xs text-white">{name}</span>
      <span className="rounded-sm bg-black/80 px-2 py-1 text-xs text-white">{photo?.note ?? 'Representative photo'}</span>
    </div>
  );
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
