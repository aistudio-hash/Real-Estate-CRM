import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Eye, ShieldAlert } from 'lucide-react';
import { env } from '@/lib/env';
import { createApiClient } from '@/data/api/client';
import { createActing } from '@/data/api/platform';
import { useBusinesses } from '@/data/queries';
import { useSession } from '@/store/session';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/overlay';
import { FormField } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/feedback';

const api = createApiClient(env.apiUrl, undefined, { quietAuth: true });
export const acting = createActing(api);
type Me = { businessId: string | null; actingUntil: string | null };

/**
 * Leaving or switching a business ends acting on the server first; false (with a message) if the server didn't confirm,
 * so the screen never names one business while the server acts for another.
 */
export async function stopActingIfAny(): Promise<boolean> {
  if (env.data !== 'api' || !useSession.getState().actingUntil) return true;
  try { await acting.stop(); useSession.getState().setActing(null); return true; }
  catch (e) { toast({ tone: 'error', title: 'Couldn’t stop acting', body: (e as Error).message }); return false; }
}
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false });

/**
 * Real-data mode, a Super Admin inside a business: says whether they are only looking (read-only) or acting on behalf,
 * and starts or stops acting. Every change while acting is recorded under the Super Admin's own name.
 */
export function ActingBanner() {
  const { session, activeBusinessId, actingUntil, setActing } = useSession();
  const superAdmin = env.data === 'api' && session?.role === 'super_admin';
  // The server is the truth about acting (another tab, an expired hour, a reload): keep the screen in step with it.
  const me = useQuery({ queryKey: ['me', 'acting'], queryFn: () => api<Me>('/me'), enabled: superAdmin, refetchInterval: 60_000 });
  const serverUntil = me.data?.actingUntil ?? null;
  const serverBusiness = serverUntil ? me.data?.businessId ?? null : null;
  useEffect(() => {
    if (!me.data) return;
    const mine = serverBusiness && serverBusiness === activeBusinessId ? serverUntil : null;
    if (mine !== actingUntil) setActing(mine);
  }, [me.data, serverBusiness, serverUntil, activeBusinessId, actingUntil, setActing]);
  const businesses = useBusinesses(); // refused while acting (platform lists wait), so the name may fall back to "this business"
  const business = businesses.data?.find((b) => b.id === activeBusinessId);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  if (!superAdmin) return null;
  // Acting for a business other than the one on screen (or while on the platform pages): the only safe step is to stop.
  if (serverBusiness && serverBusiness !== activeBusinessId) return (
    <div role="status" data-testid="acting-banner" className="border-b border-warning-border bg-warning-subtle">
      <div className="mx-auto flex max-w-[var(--fms-content-max)] flex-wrap items-center gap-3 px-6 py-2 text-sm max-lg:px-5 max-sm:px-3">
        <ShieldAlert className="size-4 shrink-0 text-warning" aria-hidden />
        <p className="min-w-0 flex-1 text-fg-secondary">You’re still acting on behalf of another business. Stop acting to continue here.</p>
        <Button size="sm" variant="secondary" onClick={async () => { await acting.stop().catch(() => {}); setActing(null); await me.refetch(); }}>Stop acting</Button>
      </div>
    </div>
  );
  if (!activeBusinessId) return null;
  const name = business?.name ?? 'this business';
  const isActing = !!actingUntil && new Date(actingUntil) > new Date();

  const start = async () => {
    setBusy(true); setError(undefined);
    try { setActing((await acting.start(activeBusinessId, reason)).until); setOpen(false); setReason(''); void me.refetch(); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const stop = async () => { if (await stopActingIfAny()) void me.refetch(); };

  return (
    <div role="status" data-testid="acting-banner" className={isActing ? 'border-b border-warning-border bg-warning-subtle' : 'border-b border-subtle bg-sunken'}>
      <div className="mx-auto flex max-w-[var(--fms-content-max)] flex-wrap items-center gap-3 px-6 py-2 text-sm max-lg:px-5 max-sm:px-3">
        {isActing ? <ShieldAlert className="size-4 shrink-0 text-warning" aria-hidden /> : <Eye className="size-4 shrink-0 text-fg-muted" aria-hidden />}
        <p className="min-w-0 flex-1 text-fg-secondary">
          {isActing
            ? <>Acting on behalf of <b className="text-fg">{name}</b> until {timeOf(actingUntil!)}. Every change is recorded under your name.</>
            : <>Viewing <b className="text-fg">{name}</b> read-only.</>}
        </p>
        {isActing
          ? <Button size="sm" variant="secondary" onClick={stop}>Stop acting</Button>
          : <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>Act on behalf</Button>}
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent size="sm" title={`Act on behalf of ${name}?`}
          description="You can change this business’s data for one hour. Each change, and your reason, goes into the audit log under your name."
          footer={<><DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose><Button onClick={start} loading={busy}>Start acting</Button></>}>
          <FormField label="Reason" error={error}>{(a) => <Input {...a} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Fixing lead owners at the admin’s request" />}</FormField>
        </DialogContent>
      </Dialog>
    </div>
  );
}
