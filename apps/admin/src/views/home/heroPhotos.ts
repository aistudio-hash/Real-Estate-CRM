/**
 * Pictures for Home's welcome banner: 3D architectural renders, stored in the project at 1500 × 810.
 * To add one, put the file in src/assets/hero and add a line here. `position` is the CSS object-position that keeps the
 * building in view when the banner crops the picture. The first one is the fallback. Sources: docs/design/DESIGN_PROGRESS.md.
 */
import oceanVilla from '@/assets/hero/ocean-villa.webp';
import glassHouse from '@/assets/hero/glass-house.webp';
import gardenPool from '@/assets/hero/garden-pool.webp';
import poolsideVilla from '@/assets/hero/poolside-villa.webp';
import contemporaryDuplex from '@/assets/hero/contemporary-duplex.webp';
import classicMansion from '@/assets/hero/classic-mansion.webp';
import palmMansion from '@/assets/hero/palm-mansion.webp';
import lakesideMansion from '@/assets/hero/lakeside-mansion.webp';
import gardenBungalow from '@/assets/hero/garden-bungalow.webp';
import gardenEstate from '@/assets/hero/garden-estate.webp';
import courtyardApartments from '@/assets/hero/courtyard-apartments.webp';
import residentialComplex from '@/assets/hero/residential-complex.webp';

// Next.js imports an image as { src }, Vite (tests) as a plain URL.
const url = (i: string | { src: string }) => (typeof i === 'string' ? i : i.src);

export const HERO_PHOTOS = [
  { id: 'ocean-villa', src: url(oceanVilla), position: '50% 8%' },
  { id: 'glass-house', src: url(glassHouse), position: '50% 8%' },
  { id: 'garden-pool', src: url(gardenPool), position: '50% 70%' },
  { id: 'poolside-villa', src: url(poolsideVilla), position: '50% 20%' },
  { id: 'contemporary-duplex', src: url(contemporaryDuplex), position: '50% 12%' },
  { id: 'classic-mansion', src: url(classicMansion), position: '50% 15%' },
  { id: 'palm-mansion', src: url(palmMansion), position: '50% 12%' },
  { id: 'lakeside-mansion', src: url(lakesideMansion), position: '50% 12%' },
  { id: 'garden-bungalow', src: url(gardenBungalow), position: '50% 50%' },
  { id: 'garden-estate', src: url(gardenEstate), position: '50% 35%' },
  { id: 'courtyard-apartments', src: url(courtyardApartments), position: '50% 15%' },
  { id: 'residential-complex', src: url(residentialComplex), position: '50% 30%' },
];
export type HeroPicture = (typeof HERO_PHOTOS)[number];

/** A random picture that is not the previous one (unless it is the only one). */
export function pickHero(photos: HeroPicture[], last: string | null, random = Math.random): HeroPicture {
  const others = photos.filter((p) => p.id !== last);
  const pool = others.length ? others : photos;
  return pool[Math.floor(random() * pool.length)];
}
