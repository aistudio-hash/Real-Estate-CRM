'use client';
import dynamic from 'next/dynamic';
import type { ReactNode } from 'react';

// The shell reads browser storage (session, sidebar), so it renders in the browser only.
const Frame = dynamic(() => import('@/components/shell/Frame').then((m) => m.Frame), { ssr: false });

export default function AppLayout({ children }: { children: ReactNode }) {
  return <Frame>{children}</Frame>;
}
