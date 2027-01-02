import { amuwaMayOpen } from '@fms/shared/billing';
import { featureOpen } from '@fms/shared/control';
import { env } from '@/lib/env';
import { isConnected } from '@/data/connected';
import { useBusinesses, useFeatures } from '@/data/queries';
import { amuwaAccess, useSession } from '@/store/session';
import { BUSINESS_NAV, BUSINESS_SECONDARY_NAV, PLATFORM_NAV, SECONDARY_NAV } from './nav';

/** Demo only: the sample leads, calls and visits belong to one client. Every other client must not see them. */
const SAMPLE_CLIENT = 'b1';
export const useNoSamples = () => useSession((s) => {
  const id = s.session?.role === 'super_admin' ? s.activeBusinessId : s.session?.businessId;
  return env.data !== 'api' && !!id && id !== SAMPLE_CLIENT;
});

/** Which workspace the shell shows: the platform (Super Admin) or one business. */
export function useWorkspace() {
  const { session, activeBusinessId } = useSession();
  const { data: businesses } = useBusinesses();
  const noSamples = useNoSamples();
  const isSuper = session?.role === 'super_admin';
  const businessId = isSuper ? activeBusinessId : session?.businessId ?? null;
  const business = businesses?.find((b) => b.id === businessId);
  const mode: 'platform' | 'business' = isSuper && !businessId ? 'platform' : 'business';
  const access = amuwaAccess({ session });
  const seller = session?.role === 'sales_executive', admin = isSuper || session?.role === 'business_admin';
  const rules = useFeatures().data;
  const canOpen = (path: string) => !businessId || featureOpen(rules, path, businessId, isSuper);
  return { mode, isSuper, business, businesses: businesses ?? [], session,
    /** Amuwa's billing people work from the control panel only. */
    mayEnter: access === 'full' || access === 'projects',
    /** False for a page of a feature this client doesn't have. */
    canOpen,
    nav: mode === 'platform' ? PLATFORM_NAV.filter((i) => amuwaMayOpen(access!, i.to)) : BUSINESS_NAV.filter((i) => canOpen(i.to)).map((i) => (noSamples ? { ...i, badge: undefined } : i)),
    // The client's admin gets an admin panel; a manager reads some of the same pages; a salesperson has neither.
    secondary: mode === 'platform' ? SECONDARY_NAV : BUSINESS_SECONDARY_NAV
      .filter((i) => canOpen(i.to) && (i.to !== '/plan' || isConnected('billing')) && (i.to !== '/requests' || isConnected('requests')) && (!i.managersOnly || !seller) && (!i.adminsOnly || admin))
      .map((i) => (i.group === 'Admin panel' && !admin ? { ...i, group: 'Management' } : i)) };
}
