'use client';
import dynamic from 'next/dynamic';
import type { ReactNode } from 'react';

// The shell reads browser storage (session, sidebar), so it renders in the browser only.
const Frame = dynamic(() => import('@/components/shell/Frame').then((m) => m.Frame), {
  ssr: false,
  // Without this a slow connection shows an empty page until the app has arrived.
  loading: () => <p role="status" className="fms-opening">Opening…</p>,
});

export default function AppLayout({ children }: { children: ReactNode }) {
  return <Frame>{children}</Frame>;
}
