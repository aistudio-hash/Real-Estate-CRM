import { env } from '@/lib/env';
import { isConnected } from '@/data/connected';
import { useBusinesses } from '@/data/queries';
import { useSession } from '@/store/session';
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
  return { mode, isSuper, business, businesses: businesses ?? [], nav: mode === 'platform' ? PLATFORM_NAV : noSamples ? BUSINESS_NAV.map((i) => ({ ...i, badge: undefined })) : BUSINESS_NAV,
    secondary: mode === 'platform' ? SECONDARY_NAV : BUSINESS_SECONDARY_NAV.filter((i) => (i.to !== '/plan' || isConnected('billing')) && (!i.managersOnly || session?.role !== 'sales_executive')), session };
}
