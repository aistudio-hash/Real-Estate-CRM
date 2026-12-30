/** Correcting a builder project, and the requests the website team gets once the project was sent to them. */
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Pencil } from 'lucide-react';
import { changeLabel, projectChangeSchema, type ProjectChange, type WebsiteRequest, type WebsiteRequestStatus } from '@fms/shared/website-details';
import { env } from '@/lib/env';
import { formatINR, formatWhen } from '@/lib/format';
import { useFlats, useWebsiteDetails, useWebsiteDetailsChange } from '@/data/queries';
import { RepositoryError } from '@/data/repositories';
import type { ProjectDetail } from '@/data/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { toast } from '@/components/ui/feedback';
import { FormError, FormField } from '@/components/ui/form';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/overlay';
import { PROJECT_STATUS_LABEL } from '@/components/domain/PlatformPills';
import { SimulatedBadge } from '@/components/domain/StatusPill';
import { useCanEdit } from './WebsiteFiles';

export const wasSent = (requests: WebsiteRequest[] | undefined) => !!requests?.some((r) => r.kind === 'new');

/** "Edit project" while only the business has it; "Request a change" once the website team works from it. */
export function ProjectChangeButton({ p }: { p: ProjectDetail }) {
  const canEdit = useCanEdit();
  const info = useWebsiteDetails(p.id).data;
  const [open, setOpen] = useState(false);
  if (!canEdit || !info) return null;
  const sent = wasSent(info.requests);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}><Pencil />{sent ? 'Request a change' : 'Edit project'}</Button>
      <Dialog open={open} onOpenChange={setOpen}>{open && <ChangeDialog p={p} sent={sent} onDone={() => setOpen(false)} />}</Dialog>
    </>
  );
}

function ChangeDialog({ p, sent, onDone }: { p: ProjectDetail; sent: boolean; onDone: () => void }) {
  const save = useWebsiteDetailsChange<ProjectChange>((r, v) => r.change(p.id, v));
  // With a list of flats the prices follow that list, so there is nothing to type here.
  const flats = useFlats(p.id).data;
  const byHand = flats?.length === 0;
  const { register, handleSubmit, setError, formState: { errors } } = useForm<ProjectChange>({ resolver: zodResolver(projectChangeSchema) as never,
    defaultValues: { name: p.name, status: p.status, reraId: p.reraId, possession: p.possession, locality: p.locality, city: p.city, pincode: p.pincode ?? '', prices: p.unitTypes.map((u) => ({ id: u.id, priceLakh: u.price / 1e5 })), note: '' } });
  const submit = handleSubmit((v) => save.mutate({ ...v, prices: byHand ? v.prices : [] }, {
    onSuccess: () => { toast({ tone: 'success', title: sent ? 'Change requested' : 'Project saved', body: sent ? 'Your CRM has it already. See the Website tab for the request.' : v.name }); onDone(); },
    onError: (e) => { if (e instanceof RepositoryError && e.field) setError(e.field as keyof ProjectChange, { message: e.message }, { shouldFocus: true }); },
  }));
  return (
    <DialogContent size="lg" title={sent ? 'Request a change' : 'Edit project'}
      description={sent ? 'Your CRM changes straight away, and the website team gets a request with the old and the new details.' : 'The website team does not have this project yet, so nobody needs to be told.'}
      footer={<><DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose><Button type="submit" form="change-form" loading={save.isPending}>{sent ? 'Send request' : 'Save'}</Button></>}>
      <form id="change-form" noValidate onSubmit={submit} className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
        <div className="col-span-2 empty:hidden max-sm:col-span-1"><FormError message={save.error && !(save.error instanceof RepositoryError && save.error.field) ? save.error.message : null} /></div>
        <FormField label="Project name" error={errors.name?.message} className="col-span-2 max-sm:col-span-1">{(a) => <Input {...a} {...register('name')} />}</FormField>
        <FormField label="Sales status" error={errors.status?.message}>{(a) => <Select {...a} {...register('status')}>{Object.entries(PROJECT_STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>}</FormField>
        <FormField label="Possession" error={errors.possession?.message}>{(a) => <Input placeholder="e.g. Dec 2028" {...a} {...register('possession')} />}</FormField>
        <FormField label="RERA registration" error={errors.reraId?.message} hint="Or “Applied” if pending" className="col-span-2 max-sm:col-span-1">{(a) => <Input {...a} {...register('reraId')} />}</FormField>
        <FormField label="Locality" error={errors.locality?.message} className="col-span-2 max-sm:col-span-1">{(a) => <Input {...a} {...register('locality')} />}</FormField>
        <FormField label="City" error={errors.city?.message}>{(a) => <Input {...a} {...register('city')} />}</FormField>
        <FormField label="PIN code" error={errors.pincode?.message}>{(a) => <Input inputMode="numeric" maxLength={6} {...a} {...register('pincode')} />}</FormField>
        {byHand && p.unitTypes.map((u, i) => (
          <FormField key={u.id} label={`${u.configuration}, ${u.carpetSqft} sq ft: price (₹ lakh)`} error={errors.prices?.[i]?.priceLakh?.message}>{(a) => <Input type="number" inputMode="decimal" step="any" {...a} {...register(`prices.${i}.priceLakh`, { valueAsNumber: true })} />}</FormField>
        ))}
        {!!flats?.length && <p className="col-span-2 text-sm text-fg-secondary max-sm:col-span-1">Prices come from the list of flats. To change them, upload a new list under Flats & bookings.</p>}
        {sent && <FormField label="Note for the website team" optional error={errors.note?.message} hint="Photos, floor plans and website text are changed under Website details; the team is told about those too." className="col-span-2 max-sm:col-span-1">{(a) => <Textarea {...a} {...register('note')} />}</FormField>}
      </form>
    </DialogContent>
  );
}

const STATUS: Record<WebsiteRequestStatus, { label: string; tone: 'warning' | 'info' | 'accent' | 'success' }> = {
  queued: { label: 'Waiting to be delivered', tone: 'warning' }, sent: { label: 'Sent', tone: 'info' }, working: { label: 'Working on it', tone: 'accent' }, done: { label: 'Done', tone: 'success' },
};
const shown = (field: string, v: string) => field.startsWith('price:') ? formatINR(Number(v)) : field === 'status' ? PROJECT_STATUS_LABEL[v as keyof typeof PROJECT_STATUS_LABEL] ?? v : v === 'true' ? 'Yes' : v === 'false' ? 'No' : v || 'Empty';

export function WebsiteRequests({ requests }: { requests: WebsiteRequest[] }) {
  if (!requests.length) return null;
  return (
    <Card>
      <CardHeader title="Requests to the website team" action={<SimulatedBadge />}
        description={env.data === 'api' && requests.some((r) => r.status === 'queued') ? 'Saved here. The website team’s side is not connected yet, so please tell them yourself for now.' : undefined} />
      <CardBody className="pt-2"><ul className="flex flex-col divide-y divide-[var(--fms-border-subtle)]">{requests.map((r) => (
        <li key={r.id} className="flex flex-col gap-2 py-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><p className="text-sm font-semibold text-fg">{r.kind === 'new' ? 'New website' : 'Change'}</p><Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>
            <p className="ml-auto text-xs text-fg-muted max-sm:ml-0">{formatWhen(r.at)}{r.by && ` · ${r.by}`}</p></div>
          {r.changes.length > 0 && <dl className="flex flex-col gap-1.5 text-sm">{r.changes.map((c, i) => (
            <div key={i} className="min-w-0"><dt className="text-xs text-fg-muted">{changeLabel(c.field)}</dt>
              <dd className="line-clamp-4 break-words text-fg">{c.field !== 'files' && <><del className="text-fg-muted"><span className="sr-only">Was: </span>{shown(c.field, c.old)}</del><span aria-hidden> → </span><span className="sr-only">, now: </span></>}{shown(c.field, c.new)}</dd></div>
          ))}</dl>}
          {r.note && <p className="whitespace-pre-line break-words text-sm text-fg-secondary">“{r.note}”</p>}
        </li>
      ))}</ul></CardBody>
    </Card>
  );
}
