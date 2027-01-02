/** What clients ask for, in one list. Amuwa answers; accepted work becomes a task for the team. */
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { mayWorkFor } from '@fms/shared/billing';
import { REQUEST_PAY_DAYS, REQUEST_WORK_DAYS, requestReplySchema, type AmuwaRequest, type RequestReplyInput, type RequestStage } from '@fms/shared/control';
import { Link } from '@/lib/router';
import { useAllRequests, useWorkPeople, useBusinesses, useRequestChange } from '@/data/queries';
import { MessageCircle } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Segmented } from '@/components/ui/controls';
import { EmptyState, ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { FormError, FormField } from '@/components/ui/form';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/overlay';
import { PageHeader } from '@/components/ui/page-header';
import { RequestBody } from '@/components/domain/RequestParts';
import { SimulatedBadge } from '@/components/domain/StatusPill';
import { onField } from './ClientBilling';

const TABS = { new: ['new'], price: ['price'], working: ['working'], closed: ['done', 'declined', 'refused'] } satisfies Record<string, RequestStage[]>;
type Tab = keyof typeof TABS;
const LABEL: Record<Tab, string> = { new: 'New', price: 'Waiting for client', working: 'In progress', closed: 'Closed' };

export function ClientRequestsPage() {
  const q = useAllRequests(), clients = useBusinesses();
  const [tab, setTab] = useState<Tab>('new'), [answering, setAnswering] = useState<AmuwaRequest | null>(null);
  const of = (t: Tab) => q.data?.filter((r) => (TABS[t] as RequestStage[]).includes(r.stage)) ?? [];
  const name = (id: string) => clients.data?.find((c) => c.id === id)?.name ?? '…';
  return (
    <div className="fms-page">
      <PageHeader title="Client requests" description={<>Features, changes, problems and add-ons clients ask for. <SimulatedBadge label="Demo data" /></>} />
      <p className="text-sm text-fg-secondary">Extra messages, calling credit and project pages are under <Link to="/admin/billing" className="font-semibold text-accent-subtle-fg">Billing &amp; dues</Link>. Website changes are under <Link to="/admin/website-requests" className="font-semibold text-accent-subtle-fg">Website requests</Link>.</p>
      <Segmented label="Show" value={tab} onChange={setTab} className="self-start max-sm:flex-wrap" options={(Object.keys(TABS) as Tab[]).map((value) => ({ value, label: `${LABEL[value]} (${of(value).length})` }))} />
      {q.isError ? <ErrorState body={q.error.message} onRetry={() => q.refetch()} /> : !q.data ? <Skeleton className="h-60" />
        : !of(tab).length ? <Card><EmptyState icon={<MessageCircle />} title={tab === 'new' ? 'Nothing new' : 'Nothing here'} /></Card> : (
          <ul className="flex flex-col gap-4">{of(tab).map((r) => (
            <li key={r.id}><Card><CardBody className="flex flex-col gap-3">
              <RequestBody r={r} client={name(r.businessId)} />
              {r.stage === 'new' && <Button size="sm" className="self-start" aria-label={`Answer: ${r.title}`} onClick={() => setAnswering(r)}>Answer</Button>}
              {r.taskId && <Link to={`/admin/businesses/${r.businessId}?tab=work`} className="self-start text-sm font-semibold text-accent-subtle-fg">See the task</Link>}
            </CardBody></Card></li>
          ))}</ul>
        )}
      <Dialog open={!!answering} onOpenChange={(o) => !o && setAnswering(null)}>{answering && <AnswerDialog r={answering} client={name(answering.businessId)} onDone={() => setAnswering(null)} />}</Dialog>
    </div>
  );
}

const DONE = { accept: 'Accepted. It is on the task board now', price: 'Price sent to the client’s Requests page', decline: 'Declined' };
function AnswerDialog({ r, client, onDone }: { r: AmuwaRequest; client: string; onDone: () => void }) {
  const team = useWorkPeople();
  const [banner, setBanner] = useState<string | null>(null);
  const reply = useRequestChange((repo, v: RequestReplyInput) => repo.reply(r.id, v));
  const { register, handleSubmit, setError, watch, formState: { errors } } = useForm<RequestReplyInput>({ resolver: zodResolver(requestReplySchema), defaultValues: { answer: 'accept', price: null, reply: '', assigneeId: null } });
  const answer = watch('answer');
  if (team.isError) return <DialogContent title={r.title}><ErrorState body={team.error.message} onRetry={() => team.refetch()} /></DialogContent>;
  return (
    <DialogContent title={r.title} description={`From ${client}. No message is sent: they read your answer on their Requests page.`}
      footer={<><DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose><Button type="submit" form="answer" loading={reply.isPending}>Send answer</Button></>}>
      <form id="answer" noValidate className="flex flex-col gap-4" onSubmit={handleSubmit((v) => reply.mutate({ ...v, price: v.answer === 'price' ? v.price : null }, { onSuccess: () => { toast({ tone: 'success', title: DONE[v.answer] }); onDone(); }, onError: onField(setError, setBanner) }))}>
        <FormError message={banner} />
        <FormField label="Your answer">{(p) => <Select {...p} {...register('answer')}><option value="accept">Yes, no extra cost</option><option value="price">Yes, for a price</option><option value="decline">No</option></Select>}</FormField>
        {answer === 'price' && <FormField label="Price with GST (₹)" error={errors.price?.message} hint={`Work starts when the client says yes. It then goes on their bill, to pay within ${REQUEST_PAY_DAYS} days.`}>
          {(p) => <Input type="number" inputMode="numeric" {...p} {...register('price', { setValueAs: (v) => (v === '' || v === null ? null : Number(v)) })} />}</FormField>}
        <FormField label={answer === 'decline' ? 'Why not' : 'Message to the client'} optional={answer !== 'decline'} error={errors.reply?.message}>{(p) => <Textarea {...p} {...register('reply')} />}</FormField>
        {answer !== 'decline' && <FormField label="Who does it" hint={`${answer === 'price' ? `They get the task when the client says yes, due ${REQUEST_WORK_DAYS} days later. ` : ''}Only people who work with this client are listed.`} error={errors.assigneeId?.message}>{(p) => (
          <Select {...p} {...register('assigneeId', { setValueAs: (v) => v || null })}><option value="">{answer === 'price' ? 'Choose a person' : 'Choose later'}</option>{(team.data ?? []).filter((m) => mayWorkFor(m, r.businessId)).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select>)}</FormField>}
      </form>
    </DialogContent>
  );
}
