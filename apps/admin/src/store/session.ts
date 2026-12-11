/**
 * Simulated session. Stored in sessionStorage so closing the tab signs out.
 * Real authentication (server sessions, httpOnly cookies, real MFA) is out of scope for the prototype.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { ID, Role, Session } from '@/data/types';

interface SessionState {
  session: Session | null;
  /** Super Admin can step into a business workspace; null = platform view. */
  activeBusinessId: ID | null;
  /** Pending MFA challenge between the password and code steps. */
  challenge: { id: string; maskedEmail: string } | null;
  signIn: (s: Session) => void;
  signOut: () => void;
  setChallenge: (c: SessionState['challenge']) => void;
  enterBusiness: (id: ID | null) => void;
}

export const useSession = create<SessionState>()(
  persist(
    (set) => ({
      session: null, activeBusinessId: null, challenge: null,
      signIn: (session) => set({ session, challenge: null, activeBusinessId: session.role === 'super_admin' ? null : session.businessId }),
      signOut: () => set({ session: null, challenge: null, activeBusinessId: null }),
      setChallenge: (challenge) => set({ challenge }),
      enterBusiness: (activeBusinessId) => set({ activeBusinessId }),
    }),
    { name: 'fms-session', storage: createJSONStorage(() => sessionStorage) },
  ),
);

export const ROLE_LABEL: Record<Role, string> = {
  super_admin: 'Super Admin', business_admin: 'Business admin', sales_manager: 'Sales manager', sales_executive: 'Sales executive',
};
/** Where each role lands after sign-in. */
export const homeFor = (role: Role) => (role === 'super_admin' ? '/admin' : '/');
