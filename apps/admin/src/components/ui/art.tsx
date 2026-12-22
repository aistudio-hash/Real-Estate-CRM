/** Small pre-rendered 3D illustrations (scripts/dashboard-3d/render.py). Decorative only: the text beside them says it all. */
import { cn } from '@/lib/cn';
import calendar from '@/assets/dashboard-3d/calendar.webp';
import coins from '@/assets/dashboard-3d/coins.webp';
import cube from '@/assets/dashboard-3d/cube.webp';
import house from '@/assets/dashboard-3d/house.webp';
import key from '@/assets/dashboard-3d/key.webp';
import people from '@/assets/dashboard-3d/people.webp';

const ART = { calendar, coins, cube, house, key, people };
export type ArtName = keyof typeof ART;

// Next.js imports an image as { src }, Vite (tests) as a plain URL.
export const imageUrl = (m: string | { src: string }) => (typeof m === 'string' ? m : m.src);

export const Art = ({ name, className }: { name: ArtName; className?: string }) => (
  <img src={imageUrl(ART[name])} alt="" aria-hidden width={96} height={96} decoding="async" draggable={false}
    className={cn('pointer-events-none select-none object-contain', className)} />
);
