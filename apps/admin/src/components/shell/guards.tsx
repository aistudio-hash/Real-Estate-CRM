import { useEffect, useState, type ReactNode } from 'react';
import { Lock, Users } from 'lucide-react';
import { Link, Navigate, useLocation } from '@/lib/router';
import { featureAt, FEATURES } from '@fms/shared/control';
import { amuwaMayOpen } from '@fms/shared/billing';
import { amuwaAccess, homeFor, seesClient, useSession } from '@/store/session';
import { repositories } from '@/data/repositories';
import { useFeatures } from '@/data/queries';
import { env } from '@/lib/env';
import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState, Skeleton } from '@/components/ui/feedback';
import { formatCount } from '@/lib/format';
import type { Role } from '@/data/types';
import { useNoSamples, useWorkspace } from './useWorkspace';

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
  const session = useSession((s) => s.session), { pathname } = useLocation();
  if (!session) return <Navigate to="/login" replace />;
  const access = amuwaAccess({ session });
  if (!roles.includes(session.role) || (access && pathname.startsWith('/admin') && !amuwaMayOpen(access, pathname))) return <Navigate to={homeFor(session.role, session.access)} replace />;
  return <>{children}</>;
}

/** Business screens need a business context; a Super Admin must enter one first. */
export function RequireBusiness({ children }: { children: ReactNode }) {
  const { session, activeBusinessId } = useSession();
  const noSamples = useNoSamples(), { pathname } = useLocation();
  const { canOpen } = useWorkspace(), feature = featureAt(pathname), loadingRules = useFeatures().isLoading;
  // Amuwa's billing people never open a client's leads; its project people only those of their own clients.
  if (session?.role === 'super_admin' && (!activeBusinessId || session.access === 'billing' || !seesClient({ session }, activeBusinessId))) return <Navigate to={homeFor(session.role, session.access)} replace />;
  if (feature && loadingRules) return <Skeleton className="h-96" />;
  if (feature && !canOpen(pathname)) return <NotIncluded feature={FEATURES[feature].label} />;
  if (noSamples && !/^\/(plan|projects|requests)(\/|$)/.test(pathname)) return <NoSamples />;
  return <>{children}</>;
}

function NotIncluded({ feature }: { feature: string }) {
  const admin = useSession((s) => s.session?.role === 'business_admin');
  return (
    <Card>
      <EmptyState icon={<Lock />} title={`${feature} is not part of your plan`} body={admin ? 'Ask Amuwa if you would like to have it.' : 'Ask your admin if you need it.'}
        action={<Link to={admin ? '/requests' : '/'} className={buttonVariants({ variant: 'secondary' })}>{admin ? 'Ask Amuwa' : 'Back to Home'}</Link>} />
    </Card>
  );
}

/** Demo only, see useNoSamples. */
function NoSamples() {
  const { business: b } = useWorkspace();
  return (
    <Card>
      <EmptyState icon={<Users />} title={b ? `${b.name}: ${formatCount(b.leadsThisMonth)} leads this month` : 'No sample data'}
        body="Each client sees only its own data. The demo has sample leads, calls and visits for Sahyadri Developers only, so there is nothing to open here."
        action={<Link to="/plan" className={buttonVariants({ variant: 'secondary' })}>See plan & usage</Link>} />
    </Card>
  );
}

/** Pages about the whole team: a salesperson who types the address reads why there is nothing to see. */
export function ManagersOnly({ children }: { children: ReactNode }) {
  const seller = useSession((s) => s.session?.role === 'sales_executive');
  if (!seller) return <>{children}</>;
  return (
    <Card>
      <EmptyState icon={<Users />} title="This page is for managers" body="Ask your manager if you need something from it."
        action={<Link to="/" className={buttonVariants({ variant: 'secondary' })}>Back to Home</Link>} />
    </Card>
  );
}
