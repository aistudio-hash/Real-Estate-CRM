/** The page of one resale property: its facts, its owner (admins and managers only), and for the admin: edit and mark as sold. */
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Lock, MapPin, Pencil } from 'lucide-react';
import { PHOTO_SOURCES } from '@fms/shared/website-details';
import { Link } from '@/lib/router';
import { env } from '@/lib/env';
import { formatCount, formatINR } from '@/lib/format';
import { useSaveResale, useSetResaleStatus, useSiteVisits, useWebsiteDetails } from '@/data/queries';
import { RepositoryError } from '@/data/repositories';
import { resaleSchema, type ResaleInput, type ResaleStatus } from '@/data/schemas';
import type { ProjectDetail } from '@/data/types';
import { actsAsBusinessAdmin, useSession } from '@/store/session';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Button, buttonVariants } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { confirmAction, toast } from '@/components/ui/feedback';
import { FormError } from '@/components/ui/form';
import { CalendarCheck, IndianRupee, KeyRound, UserPlus } from '@/components/ui/icons';
import { MetricCard } from '@/components/ui/metric-card';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/overlay';
import { PageHeader } from '@/components/ui/page-header';
import { ProjectStatusPill } from '@/components/domain/PlatformPills';
import { ProjectCover } from './ProjectCover';
import { ProjectFiles } from './WebsiteFiles';
import { ProjectMedia } from './ProjectMedia';
import { CONDITION_LABEL, LocationFields, OwnerFields, PropertyFields, resaleInputOf } from './ResaleFields';

const plural = (n: number, one: string) => `${formatCount(n)} ${one}${n === 1 ? '' : 's'}`;
const SAVED: Record<ResaleStatus, string> = { selling: 'It is for sale again', paused: 'It is on hold', sold_out: 'Marked as sold' };

export function ResaleDetail({ p }: { p: ProjectDetail }) {
  const admin = useSession((st) => env.data !== 'api' || actsAsBusinessAdmin(st));
  const executive = useSession((st) => st.session?.role === 'sales_executive');
  const main = useWebsiteDetails(p.id).data?.files.find((f) => f.kind === 'main_photo');
  const [editing, setEditing] = useState(false);
  const status = useSetResaleStatus(p.id);
  const visits = useSiteVisits();
  const coming = visits.data?.filter((v) => v.projectId === p.id && (v.status === 'scheduled' || v.status === 'confirmed') && new Date(v.at) > new Date()).length;
  const owner = executive ? undefined : p.resale?.owner;

  const change = async (to: ResaleStatus) => {
    if (to !== 'selling') {
      const open = Math.max(0, p.leads - p.bookings);
      const ok = await confirmAction({
        title: to === 'sold_out' ? `Mark ${p.name} as sold?` : `Put ${p.name} on hold?`, confirmLabel: to === 'sold_out' ? 'Mark as sold' : 'Put on hold',
        body: `It has ${plural(open, 'lead')} without a booking and ${coming === undefined ? 'maybe some coming visits' : plural(coming, 'coming visit')}. Automatic messages and AI calls to those leads stop, and nobody can book a new visit. Visits already booked stay until you cancel them. You can put it up for sale again later.`,
      });
      if (!ok) return;
    }
    status.mutate(to, {
      onSuccess: () => toast({ tone: 'success', title: SAVED[to], body: p.name }),
      onError: (e) => toast({ tone: 'error', title: 'Couldn’t change it', body: e.message }),
    });
  };

  const facts = [
    ['Type', p.configurations.join(', ')], ['Building', p.resale?.building || '—'], ['Area', `${formatCount(p.carpetSqft[0])} sq ft`], ['Floor', p.resale?.floor || '—'],
    ['Condition', p.resale ? CONDITION_LABEL[p.resale.condition] : '—'], ['Location', [p.locality, p.city, p.pincode].filter(Boolean).join(', ')],
  ];
  return (
    <div className="fms-page">
      <PageHeader crumbs={[{ label: 'Projects', to: '/projects' }]} title={<span className="flex flex-wrap items-center gap-3"><span>{p.name}</span><Badge tone="accent">Resale</Badge><ProjectStatusPill status={p.status} resale /></span>}
        description={`${p.locality}, ${p.city}`}
        actions={<>
          <Link className={buttonVariants({ variant: 'secondary' })} to={`/leads?project=${encodeURIComponent(p.id)}`}>View leads</Link>
          {admin && <Button variant="secondary" onClick={() => setEditing(true)}><Pencil />Edit</Button>}
          {admin && (p.status === 'selling'
            ? <><Button variant="secondary" loading={status.isPending} onClick={() => change('paused')}>Put on hold</Button><Button loading={status.isPending} onClick={() => change('sold_out')}>Mark as sold</Button></>
            : <><Button loading={status.isPending} onClick={() => change('selling')}>Put up for sale</Button>{p.status === 'paused' && <Button variant="secondary" loading={status.isPending} onClick={() => change('sold_out')}>Mark as sold</Button>}</>)}
        </>} />
      <div className="fms-enter relative overflow-hidden rounded-lg border border-default">
        <ProjectCover photo={main && { url: main.url, note: main.source ? PHOTO_SOURCES[main.source] : 'Main photo' }} hue={p.hue} name={p.configurations.join(' · ')} className="h-52 max-sm:h-32" />
        <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-black/75 px-2.5 py-1 text-xs text-white"><MapPin className="size-3.5" aria-hidden />{p.locality}, {p.city}</span>
      </div>
      <section className="metric-strip" aria-label="Property numbers">
        <MetricCard icon={<IndianRupee />} tone="accent" label="Asking price" value={formatINR(p.startingPrice)} />
        <MetricCard icon={<UserPlus />} tone="info" label="Leads" value={formatCount(p.leads)} />
        <MetricCard icon={<CalendarCheck />} tone="success" label="Coming visits" value={coming === undefined ? '—' : formatCount(coming)} />
        <MetricCard icon={<KeyRound />} tone="warning" label="Bookings" value={formatCount(p.bookings)} />
      </section>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card>
          <CardHeader title="Property" />
          <CardBody className="pt-3"><dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
            {facts.map(([k, v]) => <div key={k}><dt className="text-xs text-fg-muted">{k}</dt><dd className="mt-0.5 break-words font-medium text-fg">{v}</dd></div>)}
          </dl></CardBody>
        </Card>
        <Card>
          <CardHeader title="Owner" description="Only admins and managers see this." />
          <CardBody className="pt-3">
            {owner ? <dl className="flex flex-col gap-3 text-sm">
              <div><dt className="text-xs text-fg-muted">Name</dt><dd className="mt-0.5 break-words font-medium text-fg">{owner.name}</dd></div>
              <div><dt className="text-xs text-fg-muted">Phone</dt><dd className="mt-0.5"><a href={`tel:${owner.phone}`} className="tabular font-medium text-accent-subtle-fg hover:underline">{owner.phone}</a></dd></div>
              <div><dt className="text-xs text-fg-muted">Private note</dt><dd className="mt-0.5 whitespace-pre-line break-words text-fg-secondary">{owner.note || '—'}</dd></div>
            </dl> : <p className="flex items-start gap-2 text-sm text-fg-secondary"><Lock className="mt-0.5 size-4 shrink-0" aria-hidden />Ask your manager for the owner’s details.</p>}
          </CardBody>
        </Card>
      </div>
      <ProjectFiles projectId={p.id} homes={p.configurations} resale />
      <ProjectMedia projectId={p.id} />
      <Dialog open={editing} onOpenChange={setEditing}>{editing && <EditDialog p={p} onDone={() => setEditing(false)} />}</Dialog>
    </div>
  );
}

function EditDialog({ p, onDone }: { p: ProjectDetail; onDone: () => void }) {
  const save = useSaveResale(p.businessId, p.id);
  const form = useForm<ResaleInput>({ resolver: zodResolver(resaleSchema), defaultValues: resaleInputOf(p) });
  const submit = form.handleSubmit((input) => save.mutate(input, {
    onSuccess: () => { toast({ tone: 'success', title: 'Property saved', body: input.name }); onDone(); },
    onError: (e) => { if (e instanceof RepositoryError && e.field) form.setError(e.field as keyof ResaleInput, { message: e.message }, { shouldFocus: true }); },
  }));
  return (
    <DialogContent size="lg" title="Edit resale property"
      footer={<><DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose><Button type="submit" form="resale-form" loading={save.isPending}>Save</Button></>}>
      <form id="resale-form" noValidate onSubmit={submit} className="flex flex-col gap-6">
        <FormError message={save.error && !(save.error instanceof RepositoryError && save.error.field) ? save.error.message : null} />
        <PropertyFields form={form} /><LocationFields form={form} /><OwnerFields form={form} />
      </form>
    </DialogContent>
  );
}
