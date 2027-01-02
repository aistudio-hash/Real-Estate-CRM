/**
 * Who is signed in, as the screens see it. In the demo this is the whole (simulated) session; in real-data mode the real
 * session lives in httpOnly cookies on the server and this is only its description. Kept in sessionStorage.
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
  /** True right after a sign-out, so the sign-in page doesn't offer to "return" to the page the person just left. */
  signedOut: boolean;
  /** Real-data mode: a Super Admin acting on behalf of activeBusinessId until this time (ISO); null = read-only. */
  actingUntil: string | null;
  setActing: (until: string | null) => void;
  signIn: (s: Session) => void;
  signOut: () => void;
  setChallenge: (c: SessionState['challenge']) => void;
  enterBusiness: (id: ID | null) => void;
}

export const useSession = create<SessionState>()(
  persist(
    (set) => ({
      session: null, activeBusinessId: null, challenge: null, signedOut: false, actingUntil: null,
      signIn: (session) => set({ session, challenge: null, signedOut: false, actingUntil: null, activeBusinessId: session.role === 'super_admin' ? null : session.businessId }),
      signOut: () => set({ session: null, challenge: null, activeBusinessId: null, signedOut: true, actingUntil: null }),
      setChallenge: (challenge) => set({ challenge }),
      enterBusiness: (activeBusinessId) => set({ activeBusinessId, actingUntil: null }),
      setActing: (actingUntil) => set({ actingUntil }),
    }),
    { name: 'fms-session', storage: createJSONStorage(() => sessionStorage), partialize: (s) => ({ session: s.session, activeBusinessId: s.activeBusinessId, challenge: s.challenge, actingUntil: s.actingUntil }) },
  ),
);

export const ROLE_LABEL: Record<Role, string> = {
  super_admin: 'Amuwa', business_admin: 'Business admin', sales_manager: 'Sales manager', sales_executive: 'Sales executive',
};
/** Amuwa's people by their level, everybody else by their role. */
export const roleName = (s: Session) => (s.role === 'super_admin' ? `Amuwa, ${{ full: 'full access', billing: 'billing', projects: 'projects' }[s.access ?? 'full']}` : ROLE_LABEL[s.role]);
/** Where each role lands after sign-in. */
export const homeFor = (role: Role, access?: Session['access']) => (role !== 'super_admin' ? '/' : access === 'projects' ? '/admin/businesses' : '/admin');

/** Amuwa's own people: their level (everything unless it says less). null for a client's people. */
export const amuwaAccess = (s: Pick<SessionState, 'session'>) => (s.session?.role === 'super_admin' ? s.session.access ?? 'full' : null);
/** False only for an Amuwa person on "projects" and a client that is not theirs. */
// Real data: the database sends only their own clients, also one they got after signing in, which this list does not know yet.
export const seesClient = (s: Pick<SessionState, 'session'>, id: ID) => amuwaAccess(s) !== 'projects' || s.session?.simulated === false || !!s.session?.clientIds?.includes(id);

/** Whether the screens offer business-admin changes: the business admin, or a Super Admin acting on behalf (the server checks again). */
export const actsAsBusinessAdmin = (s: Pick<SessionState, 'session' | 'actingUntil'>, now = Date.now()) =>
  s.session?.role === 'business_admin' || (s.session?.role === 'super_admin' && !!s.actingUntil && Date.parse(s.actingUntil) > now);
