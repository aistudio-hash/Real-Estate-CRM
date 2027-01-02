/** The client's side: ask Amuwa for something, follow it, and say yes or no to a price. */
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, ShieldAlert } from 'lucide-react';
import { REQUEST_KIND, REQUEST_PAY_DAYS, REQUEST_STAGE, requestSchema, type ClientRequest, type RequestInput } from '@fms/shared/control';
import { Link } from '@/lib/router';
import { formatINR } from '@/lib/format';
import { useMyRequests, useRequestChange } from '@/data/queries';
import { useSession } from '@/store/session';
import { MessageCircle } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { EmptyState, ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { FormError, FormField } from '@/components/ui/form';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/overlay';
import { PageHeader } from '@/components/ui/page-header';
import { RequestBody } from '@/components/domain/RequestParts';
import { SimulatedBadge } from '@/components/domain/StatusPill';
import { useWorkspace } from '@/components/shell/useWorkspace';

export function RequestsPage() {
  const { business } = useWorkspace();
  const role = useSession((s) => s.session?.role), admin = role === 'business_admin'; // Amuwa reads it here and answers from its own page
  const q = useMyRequests(business?.id);
  const [asking, setAsking] = useState(false), [agreeing, setAgreeing] = useState<{ r: ClientRequest; yes: boolean } | null>(null);
  if (!admin && role !== 'super_admin') return <Card><EmptyState icon={<ShieldAlert />} title="This page is for your admin" body="Ask your admin if you need something from Amuwa." /></Card>;
  if (q.isError) return <ErrorState body={q.error.message} onRetry={() => q.refetch()} />;
  if (!business || !q.data) return <Skeleton className="h-96" />;
  return (
    <div className="fms-page">
      <PageHeader title="Requests" description="Ask Amuwa for a new feature, a change or help with a problem." actions={<><span className="self-center empty:hidden"><SimulatedBadge label="Demo data" /></span>{admin && <Button onClick={() => setAsking(true)}><Plus />New request</Button>}</>} />
      <p className="text-sm text-fg-secondary">Need more messages, calling credit or a project page? Ask under <Link to="/plan" className="font-semibold text-accent-subtle-fg">Plan &amp; usage</Link>.</p>
      {!q.data.length ? <Card><EmptyState icon={<MessageCircle />} title="No requests yet" body="Tell us what would help your team. We answer here." /></Card> : (
        <ul className="flex flex-col gap-4">{q.data.map((r) => (
          <li key={r.id}><Card><CardBody className="flex flex-col gap-3">
            <RequestBody r={r} stage={r.stage === 'new' ? 'Sent to Amuwa' : r.stage === 'price' ? 'Waiting for your yes' : REQUEST_STAGE[r.stage]} />
            {admin && r.stage === 'price' && <div className="flex flex-wrap gap-2">
              <Button size="sm" aria-label={`Yes to the price: ${r.title}`} onClick={() => setAgreeing({ r, yes: true })}>Yes, go ahead</Button>
              <Button size="sm" variant="secondary" aria-label={`No to the price: ${r.title}`} onClick={() => setAgreeing({ r, yes: false })}>No, thanks</Button>
            </div>}
          </CardBody></Card></li>
        ))}</ul>
      )}
      <Dialog open={asking} onOpenChange={setAsking}>{asking && <AskDialog businessId={business.id} onDone={() => setAsking(false)} />}</Dialog>
      <Dialog open={!!agreeing} onOpenChange={(o) => !o && setAgreeing(null)}>{agreeing && <DecideDialog {...agreeing} onDone={() => setAgreeing(null)} />}</Dialog>
    </div>
  );
}

function DecideDialog({ r, yes, onDone }: { r: ClientRequest; yes: boolean; onDone: () => void }) {
  const decide = useRequestChange((repo) => repo.decide(r.businessId, r.id, yes));
  const price = formatINR(r.price ?? 0, { compact: false });
  return (
    <DialogContent size="sm" title={yes ? `Say yes to ${price}?` : 'Say no to this price?'}
      description={yes ? `Amuwa starts the work. ${price}, GST included, goes on your bill, to pay within ${REQUEST_PAY_DAYS} days. No payment is taken here.` : 'Amuwa does not do this work. You can ask again later.'}
      footer={<><DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose><Button loading={decide.isPending} onClick={() => decide.mutate(undefined, { onSuccess: () => { toast({ tone: 'success', title: yes ? 'Amuwa can start now' : 'Amuwa knows you don’t want it' }); onDone(); } })}>{yes ? 'Yes, go ahead' : 'Say no'}</Button></>}>
      <FormError message={decide.error?.message ?? null} />
    </DialogContent>
  );
}

function AskDialog({ businessId, onDone }: { businessId: string; onDone: () => void }) {
  const ask = useRequestChange((repo, v: RequestInput) => repo.ask(businessId, v));
  const { register, handleSubmit, formState: { errors } } = useForm<RequestInput>({ resolver: zodResolver(requestSchema), defaultValues: { kind: 'feature', title: '', details: '' } });
  return (
    <DialogContent title="Ask Amuwa" description="If it costs extra, we tell you the price first and wait for your yes."
      footer={<><DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose><Button type="submit" form="ask" loading={ask.isPending}>Send request</Button></>}>
      <form id="ask" noValidate className="flex flex-col gap-4" onSubmit={handleSubmit((v) => ask.mutate(v, { onSuccess: () => { toast({ tone: 'success', title: 'Request sent to Amuwa' }); onDone(); } }))}>
        <FormError message={ask.error?.message ?? null} />
        <FormField label="What kind">{(p) => <Select {...p} {...register('kind')}>{Object.entries(REQUEST_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>}</FormField>
        <FormField label="What do you need" error={errors.title?.message}>{(p) => <Input autoComplete="off" {...p} {...register('title')} />}</FormField>
        <FormField label="More about it" optional hint="Don’t write passwords here" error={errors.details?.message}>{(p) => <Textarea rows={4} {...p} {...register('details')} />}</FormField>
      </form>
    </DialogContent>
  );
}
