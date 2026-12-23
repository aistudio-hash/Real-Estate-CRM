/** The property picture in Home's welcome banner: a different one from heroPhotos.ts on every load or refresh. */
import { useEffect, useState } from 'react';
import { cn } from '@/lib/cn';
import { HERO_PHOTOS, pickHero } from './heroPhotos';

const LAST = 'fms-hero-photo';
const readLast = () => { try { return localStorage.getItem(LAST); } catch { return null; /* private mode */ } };

export function HeroPhoto() {
  const [photo, setPhoto] = useState(() => pickHero(HERO_PHOTOS, readLast()));
  const [shown, setShown] = useState(false);
  useEffect(() => { try { localStorage.setItem(LAST, photo.id); } catch { /* private mode */ } }, [photo]);
  // A picture that fails falls back to the first one; if that fails too the banner stays plain navy.
  const fallBack = () => { if (photo !== HERO_PHOTOS[0]) setPhoto(HERO_PHOTOS[0]); };

  return (
    <img key={photo.id} src={photo.src} alt="" fetchPriority="high" onError={fallBack} onLoad={() => setShown(true)}
      // A cached picture can finish loading before React attaches onLoad.
      ref={(el) => { if (el?.complete && el.naturalWidth) setShown(true); }}
      style={{ objectPosition: photo.position }} className={cn('size-full object-cover', shown ? 'opacity-100' : 'opacity-0')} />
  );
}
