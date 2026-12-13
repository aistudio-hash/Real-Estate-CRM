import { useEffect, useState, type ReactNode } from 'react';
import { Navigate, useLocation } from '@/lib/router';
import { homeFor, useSession } from '@/store/session';
import { repositories } from '@/data/repositories';
import { env } from '@/lib/env';
import { Skeleton } from '@/components/ui/feedback';
import type { Role } from '@/data/types';

/**
 * Redirects to /login (remembering where the person was going) when there is no session.
 * Real-data mode first asks the server: the session lives in cookies, so a new tab or a reload is still signed in.
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { session, signedOut, signIn } = useSession();
  const location = useLocation();
  const [checking, setChecking] = useState(env.data === 'api' && !session && !signedOut);
  useEffect(() => {
    if (!checking) return;
    let live = true;
    repositories.auth.restore().then((s) => { if (!live) return; if (s) signIn(s); setChecking(false); });
    return () => { live = false; };
  }, [checking, signIn]);
  if (checking) return <div className="p-6"><Skeleton className="h-96" /></div>;
  if (!session) return <Navigate to="/login" replace state={signedOut ? undefined : { from: location.pathname + location.search }} />;
  return <>{children}</>;
}

/** Role gate. UI-level only: the API and the database enforce the same rule on every request. */
export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const session = useSession((s) => s.session);
  if (!session) return <Navigate to="/login" replace />;
  if (!roles.includes(session.role)) return <Navigate to={homeFor(session.role)} replace />;
  return <>{children}</>;
}

/** Business screens need a business context; a Super Admin must enter one first. */
export function RequireBusiness({ children }: { children: ReactNode }) {
  const { session, activeBusinessId } = useSession();
  if (session?.role === 'super_admin' && !activeBusinessId) return <Navigate to="/admin" replace />;
  return <>{children}</>;
}
