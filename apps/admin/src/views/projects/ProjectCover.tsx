import { useEffect, useId, useRef, useState } from 'react';
import { useInView, useReducedMotion } from 'motion/react';
import { Pause, Play } from 'lucide-react';

// Illustrative 3D films of invented buildings, one per kind of project. How they are made: scripts/project-3d.
const films = {
  tower: { src: new URL('../../assets/project-3d/tower.mp4', import.meta.url).href, poster: new URL('../../assets/project-3d/tower.jpg', import.meta.url).href },
  highrise: { src: new URL('../../assets/project-3d/highrise.mp4', import.meta.url).href, poster: new URL('../../assets/project-3d/highrise.jpg', import.meta.url).href },
  villas: { src: new URL('../../assets/project-3d/villas.mp4', import.meta.url).href, poster: new URL('../../assets/project-3d/villas.jpg', import.meta.url).href },
  township: { src: new URL('../../assets/project-3d/township.mp4', import.meta.url).href, poster: new URL('../../assets/project-3d/township.jpg', import.meta.url).href },
};
type Film = keyof typeof films;

const ownFilm: Record<string, Film> = {
  'edb3a9a7-68d5-4dec-9626-295701124987': 'tower', // Altair Sky
  'bab1ca97-da5e-40a0-be85-0cc1f3eec9e0': 'highrise', // Kharghar Horizon
  '33030ba1-85f8-4a84-9f08-4a88d6a241dd': 'villas', // Karnala Ridge
  '05b93133-03b2-4ef2-8ace-22bb27911dc2': 'township', // Saffron Square
  p1: 'highrise', p2: 'tower', p3: 'township', p4: 'highrise', // demo projects
};
// Villas are left out: most projects are apartments, so a new one never shows the wrong kind of home by chance.
const pool: Film[] = ['highrise', 'township', 'tower'];
/** The project's film, or (for a project without one) a stable pick. */
export function filmOf(projectId: string): Film {
  const own = ownFilm[projectId];
  if (own) return own;
  let h = 0; for (const c of projectId) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return pool[h % pool.length]!;
}

/** Cards stop here, close to the building with its homes lit. Under 5 s, so they need no pause button (WCAG 2.2.2). */
const REST_AT = 3.6;

function FilmCover({ film, name, looping, className }: { film: Film; name: string; looping: boolean; className: string }) {
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const still = useReducedMotion();
  const inView = useInView(box, { amount: 0.4 });
  const [chosen, setChosen] = useState<boolean>();
  const playing = chosen ?? !still;

  useEffect(() => {
    const v = video.current;
    if (!v || !inView || !playing) return;
    const play = () => { v.play()?.catch(() => { /* the browser refused to autoplay: the poster stays */ }); };
    if (looping) { play(); return () => v.pause(); }
    // A card plays up to the close view once, and carries on while it is pointed at.
    const card = box.current?.closest('.group');
    let pointed = false;
    const enter = () => { pointed = true; play(); };
    const leave = () => { pointed = false; };
    const rest = () => { if (!pointed && v.currentTime >= REST_AT) v.pause(); };
    v.addEventListener('timeupdate', rest);
    card?.addEventListener('pointerenter', enter);
    card?.addEventListener('pointerleave', leave);
    if (v.currentTime < REST_AT) play();
    return () => {
      v.pause();
      v.removeEventListener('timeupdate', rest);
      card?.removeEventListener('pointerenter', enter);
      card?.removeEventListener('pointerleave', leave);
    };
  }, [inView, playing, looping]);

  return (
    <div ref={box} className={`relative flex items-end justify-between gap-2 overflow-hidden p-3 ${className}`}>
      <video ref={video} src={films[film].src} poster={films[film].poster} muted loop playsInline preload="none" aria-hidden tabIndex={-1}
        className="absolute inset-0 size-full object-cover" />
      <span className="relative rounded-sm bg-black/80 px-2 py-1 text-xs text-white">{name}</span>
      <span className="relative flex items-center gap-2">
        <span className="rounded-sm bg-black/80 px-2 py-1 text-xs text-white">Illustrative 3D</span>
        {looping && (
          <button type="button" onClick={() => setChosen(!playing)} aria-label={playing ? 'Pause animation' : 'Play animation'}
            className="grid size-8 place-items-center rounded-full bg-black/80 text-white transition-colors hover:bg-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
            {playing ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
          </button>
        )}
      </span>
    </div>
  );
}

/**
 * A project's cover: an illustrative 3D film when a project is named, otherwise (website previews)
 * an elevation drawing of the towers, like the front sheet of an architect's set, in one muted tone of the hue.
 * `looping` keeps the film going and adds a pause button; without it (cards) the film plays once to its close view.
 */
export function ProjectCover({ projectId, hue, name, looping = false, className = 'h-32' }: { projectId?: string; hue: number; name: string; looping?: boolean; className?: string }) {
  const id = useId();
  if (projectId) return <FilmCover film={filmOf(projectId)} name={name} looping={looping} className={className} />;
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
