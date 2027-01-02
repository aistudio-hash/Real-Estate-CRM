/** Real WhatsApp, e-mail and AI calls to customers: Amuwa (the Super Admin) turns them on, the business can turn them off at any time. */
import { useState } from 'react';
import { useCustomerMessages, useSetRealMessages } from '@/data/queries';
import type { CustomerMessages } from '@/data/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { FormError } from '@/components/ui/form';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/overlay';
import { SimulatedBadge } from '@/components/domain/StatusPill';
import { useSession } from '@/store/session';

const STATE: Record<CustomerMessages['mode'], { label: string; tone: 'neutral' | 'warning' | 'success'; says: string }> = {
  simulated: { label: 'Off', tone: 'neutral', says: 'Nothing goes to customers. Each message is only noted on the lead.' },
  test: { label: 'Test', tone: 'warning', says: 'Only your test numbers and test e-mail addresses are reached, and leads typed in by hand if that is set up.' },
  live: { label: 'On', tone: 'success', says: 'Every new lead gets real messages, follow-ups and, when AI calling is connected, calls.' },
};

export function CustomerMessagesCard() {
  const q = useCustomerMessages(true), set = useSetRealMessages();
  const superAdmin = useSession((s) => s.session?.role === 'super_admin');
  const [asking, setAsking] = useState<'on' | 'off' | null>(null);
  if (q.isError) return <div className="mt-4"><ErrorState body={q.error.message} onRetry={() => q.refetch()} /></div>;
  if (!q.data) return <Skeleton className="mt-4 h-40" />;
  const { mode, whatsapp, email } = q.data, on = mode === 'live', connected = !!(whatsapp || email);
  return (
    <Card className="mt-4">
      <CardHeader title="Messages to customers" action={<span className="flex items-center gap-2"><SimulatedBadge /><Badge tone={STATE[mode].tone}>{STATE[mode].label}</Badge></span>} description={STATE[mode].says} />
      <CardBody className="flex flex-col gap-4">
        <dl className="grid grid-cols-2 gap-4 text-sm max-sm:grid-cols-1">
          {([['WhatsApp', whatsapp && ''], ['E-mail', email]] as const).map(([k, v]) => <div key={k}><dt className="text-xs text-fg-muted">{k}</dt><dd className="mt-0.5 break-words font-medium text-fg">{v === null ? 'Not connected' : ['Connected', v].filter(Boolean).join(' · ')}</dd></div>)}
        </dl>
        {!on && superAdmin && <Button className="self-start" disabled={!connected} onClick={() => setAsking('on')}>Turn on real messages</Button>}
        {!on && (!superAdmin || !connected) && <p className="text-sm text-fg-secondary">{connected ? 'Amuwa turns on real messages for you.' : 'Connect WhatsApp or e-mail first. Amuwa does this with you.'}</p>}
        {mode !== 'simulated' && <Button variant="destructive" className="self-start" onClick={() => setAsking('off')}>Turn off all messages</Button>}
      </CardBody>
      <Dialog open={!!asking} onOpenChange={(o) => { if (!o) { setAsking(null); set.reset(); } }}>
        <DialogContent size="sm" title={asking === 'on' ? 'Turn on real messages?' : 'Turn off all messages?'}
          description={asking === 'off' ? 'From now on customers get no WhatsApp, e-mail or AI call from here. New leads still come in.' : 'Real customers will be reached. Leads that are here already, and leads from a file, get no automatic first message, follow-up or call.'}
          footer={<><DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose>
            <Button variant={asking === 'on' ? 'primary' : 'destructive'} loading={set.isPending} onClick={() => set.mutate(asking === 'on', { onSuccess: () => { setAsking(null); toast({ tone: 'success', title: asking === 'on' ? 'Real messages are on' : 'Messages are off' }); } })}>{asking === 'on' ? 'Turn on' : 'Turn off'}</Button></>}>
          <FormError message={set.error?.message} />
        </DialogContent>
      </Dialog>
    </Card>
  );
}
