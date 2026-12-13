import type { ReactNode } from 'react';
import { Navigate, useLocation } from '@/lib/router';
import { homeFor, useSession } from '@/store/session';
import type { Role } from '@/data/types';

/** Redirects to /login (remembering where the user was going) when there is no session. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { session, signedOut } = useSession();
  const location = useLocation();
  if (!session) return <Navigate to="/login" replace state={signedOut ? undefined : { from: location.pathname + location.search }} />;
  return <>{children}</>;
}

/** Role gate. UI-level only — a real backend must enforce the same rule on every request. */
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
