'use client';
import dynamic from 'next/dynamic';
import type { ComponentType } from 'react';
import { Skeleton } from '@/components/ui/feedback';
import { isConnected, type Area } from '@/data/connected';

export type Guard = 'none' | 'business' | 'managers' | 'platform';

/**
 * One screen per route, rendered in the browser only (the screens use browser storage and were built as a single-page app),
 * and loaded on demand so each route ships only its own code, as with the old lazy routes.
 */
export function screen<P extends object>(load: () => Promise<ComponentType<P>>, guard: Guard = 'none', props?: P, area?: Area) {
  return dynamic(async () => {
    // Real-data mode: an area without a real backend shows "Not connected yet" and never loads its demo screen.
    const connected = !area || isConnected(area);
    const [Page, g] = await Promise.all([
      connected ? load() : import('@/components/domain/NotConnected').then((m) => (() => <m.NotConnected area={area!} />) as unknown as ComponentType<P>),
      import('@/components/shell/guards'),
    ]);
    const Screen = () => {
      const page = <Page {...(props ?? ({} as P))} />;
      if (guard === 'business') return <g.RequireBusiness>{page}</g.RequireBusiness>;
      if (guard === 'managers') return <g.RequireBusiness><g.ManagersOnly>{page}</g.ManagersOnly></g.RequireBusiness>;
      if (guard === 'platform') return <g.RequireRole roles={['super_admin']}>{page}</g.RequireRole>;
      return page;
    };
    return Screen;
  }, { ssr: false, loading: () => <Skeleton className="h-96" /> });
}
