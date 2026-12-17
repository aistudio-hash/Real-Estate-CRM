'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { createQueryClient } from '@/data/queries';
import { setAuthFailureHandler, type AuthFailure } from '@/data/api/client';
import { useSession } from '@/store/session';
import { TooltipProvider } from '@/components/ui/controls';
import { Confirmer, Toaster } from '@/components/ui/feedback';

const REASON: Record<AuthFailure, string> = {
  UNAUTHENTICATED: 'expired', ACCOUNT_SUSPENDED: 'suspended', BUSINESS_SUSPENDED: 'business_suspended', MFA_REQUIRED: '',
};

/**
 * Keeps cached data tied to who is signed in and which business they are in: signing out, switching person or
 * switching business empties the cache, so nothing from one context is ever shown in another.
 */
export function bindCacheToSession(queryClient: QueryClient) {
  return useSession.subscribe((now, before) => {
    if (now.session?.userId !== before.session?.userId || now.activeBusinessId !== before.activeBusinessId || now.actingUntil !== before.actingUntil) queryClient.clear();
  });
}

/**
 * The server no longer accepts this session: forget it here too (or sign-in would send the person straight back) and start
 * again at sign-in, with the reason. Two-step verification needed: sign-in leads to it.
 */
export function onAuthFailure(code: AuthFailure) {
  useSession.getState().signOut();
  window.location.assign(REASON[code] ? `/login?${REASON[code]}=1` : '/login');
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(createQueryClient);
  useEffect(() => bindCacheToSession(queryClient), [queryClient]);
  useEffect(() => setAuthFailureHandler(onAuthFailure), []);
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={300}>
        {children}
        <Toaster />
        <Confirmer />
      </TooltipProvider>
    </QueryClientProvider>
  );
}
