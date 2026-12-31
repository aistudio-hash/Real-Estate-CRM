/** Tells the client's admin in time: the package ends soon or has ended, or messages or calling credit run low. */
import { POTS, renewalOf, runningLow } from '@fms/shared/billing';
import { useClientPackage } from '@/data/queries';
import { formatDue, todayIST } from '@/lib/format';
import { Link, useLocation } from '@/lib/router';
import { useSession } from '@/store/session';
import { useWorkspace } from './useWorkspace';

export function PackageBanner() {
  const { mode, business } = useWorkspace();
  const role = useSession((s) => s.session?.role);
  const { pathname } = useLocation();
  const shown = mode === 'business' && (role === 'business_admin' || role === 'super_admin') && pathname !== '/plan';
  const p = useClientPackage(shown ? business?.id : undefined).data;
  if (!shown || !p) return null;
  const r = renewalOf(p.endsOn, todayIST()), low = (['messages', 'calls'] as const).filter((k) => runningLow(p.usage[k])).map((k) => POTS[k].label);
  const text = [r.state === 'ended' ? `Your package ended on ${formatDue(p.endsOn)}.` : r.state === 'soon' ? `Your package ends on ${formatDue(p.endsOn)}.` : '', low.length ? `Running low: ${low.join(' and ')}.` : ''].filter(Boolean).join(' ');
  if (!text) return null;
  return (
    <div role="status" className="border-b border-warning-border bg-warning-subtle">
      <div className="mx-auto flex max-w-[var(--fms-content-max)] flex-wrap items-center gap-x-3 gap-y-1 px-6 py-2 text-sm max-lg:px-5 max-sm:px-3">
        <p className="min-w-0 flex-1 basis-52 text-fg-secondary">{text}</p>
        <Link to="/plan" className="font-semibold text-accent-subtle-fg underline underline-offset-4">See plan & usage</Link>
      </div>
    </div>
  );
}
