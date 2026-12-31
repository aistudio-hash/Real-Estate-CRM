import { isConnected } from '@/data/connected';
import { useBusinesses } from '@/data/queries';
import { useSession } from '@/store/session';
import { BUSINESS_NAV, BUSINESS_SECONDARY_NAV, PLATFORM_NAV, SECONDARY_NAV } from './nav';

/** Which workspace the shell shows: the platform (Super Admin) or one business. */
export function useWorkspace() {
  const { session, activeBusinessId } = useSession();
  const { data: businesses } = useBusinesses();
  const isSuper = session?.role === 'super_admin';
  const businessId = isSuper ? activeBusinessId : session?.businessId ?? null;
  const business = businesses?.find((b) => b.id === businessId);
  const mode: 'platform' | 'business' = isSuper && !businessId ? 'platform' : 'business';
  return { mode, isSuper, business, businesses: businesses ?? [], nav: mode === 'platform' ? PLATFORM_NAV : BUSINESS_NAV,
    secondary: mode === 'platform' ? SECONDARY_NAV : BUSINESS_SECONDARY_NAV.filter((i) => (i.to !== '/plan' || isConnected('billing')) && (!i.managersOnly || session?.role !== 'sales_executive')), session };
}
