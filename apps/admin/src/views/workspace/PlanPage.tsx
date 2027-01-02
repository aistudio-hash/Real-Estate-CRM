/** The client's own package: what is left, until when, and asking Amuwa for more. Bills are not shown here. */
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { POTS, priceOf, rechargeRequestSchema, renewalOf, type Pot, type RechargeRequest, type RechargeRequestInput } from '@fms/shared/billing';
import { hereLink, siteOf } from '@/data/clientSites';
import { cn } from '@/lib/cn';
import { env } from '@/lib/env';
import { Link } from '@/lib/router';
import { useAskRecharge, useClientPackage } from '@/data/queries';
import { formatDue, formatINR, todayIST } from '@/lib/format';
import { actsAsBusinessAdmin, useSession } from '@/store/session';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { EmptyState, ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { FormError, FormField } from '@/components/ui/form';
import { Input, Select } from '@/components/ui/input';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/overlay';
import { PageHeader } from '@/components/ui/page-header';
import { inUnit, PackageFacts, RenewalPill, UsageBars } from '@/components/domain/PackageUsage';
import { SimulatedBadge } from '@/components/domain/StatusPill';
import { useWorkspace } from '@/components/shell/useWorkspace';

export const REQUEST_STATE: Record<RechargeRequest['status'], { label: string; tone: 'info' | 'success' | 'neutral' }> = {
  waiting: { label: 'Waiting for Amuwa', tone: 'info' }, added: { label: 'Added', tone: 'success' }, declined: { label: 'Not added', tone: 'neutral' },
};
export const requestText = (r: Pick<RechargeRequest, 'pot' | 'quantity'>) => `${POTS[r.pot].label}: ${inUnit(r.pot, r.quantity)}`;

export function PlanPage() {
  const { business } = useWorkspace();
  const q = useClientPackage(business?.id);
  const mayAsk = useSession((s) => (env.data !== 'api' && s.session?.role === 'super_admin') || actsAsBusinessAdmin(s));
  const [asking, setAsking] = useState(false);
  if (q.isError) return <ErrorState body={q.error.message} onRetry={() => q.refetch()} />;
  if (!business || q.isPending) return <Skeleton className="h-96" />;
  if (!q.data) return <Card><EmptyState title="No package set up yet" body="Your CRM works as usual. Amuwa sets up the package, and then you see here what is left of it." /></Card>;
  const site = siteOf(business.id);
  const p = q.data, renewal = renewalOf(p.endsOn, todayIST());
  return (
    <div className="fms-page">
      <PageHeader title="Plan & usage" description="What is left of your package this month. The counts start again when it is renewed." actions={<><span className="self-center empty:hidden"><SimulatedBadge label="Demo data" /></span>{mayAsk && <Button onClick={() => setAsking(true)}>Recharge</Button>}</>} />
      <Card>
        <CardHeader title="Your package" action={<RenewalPill renewal={renewal} />}
          description={renewal.state === 'ended' ? 'It has ended. Contact Amuwa to renew it, so your CRM stays open.' : renewal.state === 'soon' ? 'It ends soon. Contact Amuwa to renew it.' : undefined} />
        <CardBody className="flex flex-col gap-6"><PackageFacts p={p} /><UsageBars usage={p.usage} />{site && <Link to={hereLink(site)} className={cn(buttonVariants({ variant: 'secondary' }), 'self-start')}>Open your website</Link>}</CardBody>
      </Card>
      <Card>
        <CardHeader title="Your recharge requests" description="Amuwa adds a recharge after agreeing the payment with you. New leads always arrive, whatever is left." />
        {!p.requests.length ? <EmptyState title="No requests yet" body="Ask for more messages, calling credit or a project page here." /> : (
          <ul className="mt-3 divide-y divide-subtle border-t border-subtle">
            {p.requests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3 max-sm:px-4">
                <span className="min-w-0 flex-1 basis-52"><span className="block text-sm font-semibold text-fg">{requestText(r)}</span><span className="block break-words text-xs text-fg-muted">{[formatDue(r.on), r.note].filter(Boolean).join(' · ')}</span>{r.reply && <span className="mt-1 block break-words text-sm text-fg-secondary">Amuwa: {r.reply}</span>}</span>
                <Badge tone={REQUEST_STATE[r.status].tone}>{REQUEST_STATE[r.status].label}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Dialog open={asking} onOpenChange={setAsking}>{asking && <AskDialog businessId={business.id} onDone={() => setAsking(false)} />}</Dialog>
    </div>
  );
}

const USUAL: Record<Pot, number> = { messages: 1_000, calls: 1_000, pages: 1 };
function AskDialog({ businessId, onDone }: { businessId: string; onDone: () => void }) {
  const ask = useAskRecharge(businessId);
  const { register, handleSubmit, watch, setValue, formState: { errors } } = useForm<RechargeRequestInput>({ resolver: zodResolver(rechargeRequestSchema), defaultValues: { pot: 'messages', quantity: USUAL.messages, note: '' } });
  const pot = watch('pot'), quantity = watch('quantity'), price = quantity > 0 ? priceOf(pot, quantity) : null, field = register('pot');
  return (
    <DialogContent title="Ask for a recharge" description="This sends a request to Amuwa. No payment is taken here."
      footer={<><DialogClose asChild><Button variant="secondary">Close</Button></DialogClose><Button type="submit" form="recharge" loading={ask.isPending}>Send request</Button></>}>
      <form id="recharge" noValidate className="flex flex-col gap-4" onSubmit={handleSubmit((v) => ask.mutate(v, { onSuccess: () => { toast({ tone: 'success', title: 'Request sent to Amuwa' }); onDone(); } }))}>
        <FormError message={ask.error?.message ?? null} />
        <FormField label="What you need" error={errors.pot?.message}>{(p) => (
          <Select {...p} {...field} onChange={(e) => { void field.onChange(e); setValue('quantity', USUAL[e.target.value as Pot]); }}>{(Object.keys(POTS) as Pot[]).map((k) => <option key={k} value={k}>{POTS[k].ask}</option>)}</Select>)}</FormField>
        <FormField label={pot === 'calls' ? 'How much credit (₹)' : pot === 'pages' ? 'How many pages' : 'How many messages'} error={errors.quantity?.message}
          hint={price === null ? 'Amuwa tells you the price first' : `Costs ${formatINR(price, { compact: false })}`}>
          {(p) => <Input type="number" inputMode="numeric" {...p} {...register('quantity', { valueAsNumber: true })} />}</FormField>
        <FormField label="Note" optional error={errors.note?.message}>{(p) => <Input {...p} {...register('note')} />}</FormField>
      </form>
    </DialogContent>
  );
}
