import { useState } from 'react';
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

export const acting = createActing(createApiClient(env.apiUrl));
/** Leaving or switching a business ends acting on the server too, not just on screen. */
export function stopActingIfAny() {
  if (env.data === 'api' && useSession.getState().actingUntil) void acting.stop().catch(() => {});
}
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false });

/**
 * Real-data mode, a Super Admin inside a business: says whether they are only looking (read-only) or acting on behalf,
 * and starts or stops acting. Every change while acting is recorded under the Super Admin's own name.
 */
export function ActingBanner() {
  const { session, activeBusinessId, actingUntil, setActing } = useSession();
  const business = useBusinesses().data?.find((b) => b.id === activeBusinessId);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  if (env.data !== 'api' || session?.role !== 'super_admin' || !activeBusinessId) return null;
  const name = business?.name ?? 'this business';
  const isActing = !!actingUntil && new Date(actingUntil) > new Date();

  const start = async () => {
    setBusy(true); setError(undefined);
    try { setActing((await acting.start(activeBusinessId, reason)).until); setOpen(false); setReason(''); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const stop = async () => {
    await acting.stop().catch((e: Error) => toast({ tone: 'error', title: 'Couldn’t stop acting', body: e.message }));
    setActing(null);
  };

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
