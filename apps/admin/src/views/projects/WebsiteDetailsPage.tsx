/**
 * Website details of one project: what the website team needs to build its page. May be saved half done; nothing is published or sent.
 * With ?step=photos or ?step=details it is the last two steps of adding a new project.
 */
import { useEffect, useState } from 'react';
import { useForm, type UseFormReturn } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Check, ChevronDown, Circle } from 'lucide-react';
import { missingForWebsite, websiteDetailsSchema, WEBSITE_CHECKS, WEBSITE_GROUPS, type ProjectWebsiteInfo, type WebsiteDetails, type WebsiteText } from '@fms/shared/website-details';
import { Link, useNavigate, useParams, useSearchParams } from '@/lib/router';
import { cn } from '@/lib/cn';
import { formatINR } from '@/lib/format';
import { useProject, useWebsiteDetails, useWebsiteDetailsChange } from '@/data/queries';
import { RepositoryError } from '@/data/repositories';
import type { ProjectDetail } from '@/data/types';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { confirmAction, ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { FormError, FormField } from '@/components/ui/form';
import { Input, Textarea } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { WebsiteRequests, wasSent } from './ProjectChange';
import { useCanEdit, WebsiteFiles } from './WebsiteFiles';
import { NEW_PROJECT_STEPS, WizardSteps } from './WizardSteps';

type Form = UseFormReturn<WebsiteDetails>;
type AnyField = { key: WebsiteText; label: string; type?: 'long' | 'url' | 'map' | 'phone' | 'date'; hint?: string; example?: string };
const BAR = 'sticky bottom-0 z-10 max-md:bottom-[calc(4.5rem+env(safe-area-inset-bottom))] flex flex-wrap items-center justify-end gap-3 rounded-lg border border-default bg-surface p-3 shadow-md';
const EMPTY = websiteDetailsSchema.parse({}) as WebsiteDetails;

export function WebsiteDetailsPage() {
  const { id = '' } = useParams();
  const project = useProject(id), info = useWebsiteDetails(id);
  if (project.isPending || info.isPending) return <Skeleton className="h-96" />;
  if (project.isError) return <ErrorState body={project.error.message} onRetry={() => project.refetch()} />;
  if (!info.data) return <div className="flex flex-col items-center gap-3"><ErrorState body={info.error?.message} onRetry={() => info.refetch()} /><Link to={`/projects/${id}`} className={buttonVariants({ variant: 'secondary' })}>Open the project</Link></div>;
  if (!project.data || project.data.kind === 'resale') return <ErrorState title="Project not found" />;
  return <Details key={id} p={project.data} info={info.data} />;
}

function Details({ p, info }: { p: ProjectDetail; info: ProjectWebsiteInfo }) {
  const canEdit = useCanEdit();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const step = canEdit && ['photos', 'details'].includes(params.get('step') ?? '') ? params.get('step') : null;
  const save = useWebsiteDetailsChange<WebsiteDetails>((r, v) => r.save(p.id, v));
  // Read once: a later refresh (after a photo, say) must not wipe what is being typed.
  const form = useForm<WebsiteDetails>({ resolver: zodResolver(websiteDetailsSchema) as never,
    defaultValues: { ...EMPTY, description: p.developerNote ?? '', amenities: p.amenities.join('\n'),
      reraPending: !/\d{5}/.test(p.reraId), ...info.details } });
  const { register, handleSubmit, setError, reset, watch, formState: { errors, isDirty } } = form;
  const sent = wasSent(info.requests);
  const [allOpen, setAllOpen] = useState(false);
  const missing = missingForWebsite(watch(), info.files);
  const filled = (fields: readonly AnyField[]) => fields.filter((f) => watch(f.key)?.trim()).length;

  useEffect(() => {
    if (!isDirty) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [isDirty]);

  const submit = handleSubmit((v) => save.mutate(v, {
    onSuccess: () => { reset(v); const n = missingForWebsite(v, info.files).length; toast({ tone: 'success', title: 'Website details saved', body: n ? `${n} still missing for the website team. Add them any time on the Website tab.` : 'Everything the website team needs is here.' }); if (step) navigate(`/projects/${p.id}`); },
    onError: (e) => { if (e instanceof RepositoryError && e.field) setError(e.field as keyof WebsiteDetails, { message: e.message }, { shouldFocus: true }); },
  }), () => setAllOpen(true)); // a wrong field may be in a closed part

  return (
    <div className="fms-page">
      <PageHeader crumbs={[{ label: 'Projects', to: '/projects' }, { label: p.name, to: `/projects/${p.id}` }]} title={step ? 'New project' : 'Website details'}
        description={step ? `${p.name} is saved. Add what you have now; the rest can be added later on its Website tab.` : sent ? 'The website team has this project. What you change here, photos too, goes to them as a request.' : 'What the website team needs to build this project’s page. Save it half done and come back any time. Nothing is published from here.'} />
      {step && <WizardSteps steps={NEW_PROJECT_STEPS} step={step === 'photos' ? 4 : 5} />}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className={cn('flex min-w-0 flex-col gap-4', !step && 'max-lg:order-2')}>
          {step !== 'details' && <WebsiteFiles projectId={p.id} files={info.files} homes={p.configurations} canEdit={canEdit} />}
          {step === 'photos' && (
            <div className={BAR}>
              <Link to={`/projects/${p.id}`} className={cn(buttonVariants({ variant: 'ghost' }), 'mr-auto')}>Finish later</Link>
              <Button type="button" onClick={() => { setParams({ step: 'details' }); window.scrollTo(0, 0); }}>Continue</Button>
            </div>
          )}
          {step !== 'photos' && <form noValidate onSubmit={submit} className="flex flex-col gap-4" aria-label="Website details">
            <fieldset disabled={!canEdit} className="flex min-w-0 flex-col gap-4">
              {WEBSITE_GROUPS.map((g) => (
                'needed' in g ? (
                  <Card key={g.title}><CardHeader title={g.title} />
                    <CardBody className="grid grid-cols-2 gap-4 pt-3 max-sm:grid-cols-1">{g.fields.map((f) => <Field key={f.key} f={f} form={form} />)}</CardBody></Card>
                ) : (
                  <Card key={g.title}><details open={allOpen || undefined} className="group">
                    <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg p-5 text-md font-semibold text-fg max-sm:p-4 [&::-webkit-details-marker]:hidden">
                      <span className="min-w-0">{g.title} <span className="text-sm font-normal text-fg-muted">(optional{filled(g.fields) ? `, ${filled(g.fields)} of ${g.fields.length} filled` : ''})</span></span>
                      <ChevronDown className="ml-auto size-5 shrink-0 text-fg-muted transition-transform group-open:rotate-180" aria-hidden />
                    </summary>
                    <CardBody className="grid grid-cols-2 gap-4 pt-0 max-sm:grid-cols-1">{g.fields.map((f) => <Field key={f.key} f={f} form={form} />)}</CardBody>
                  </details></Card>
                )
              ))}
              <Card><CardHeader title="Please confirm" /><CardBody className="flex flex-col gap-3 pt-3">
                <Tick label="This project is not registered with MahaRERA yet" hint="A project that needs registration may not be advertised before it is registered." {...register('reraPending')} />
                <Tick label="We may use these photos, and the details are correct" {...register('rightsConfirmed')} />
              </CardBody></Card>
            </fieldset>
            <FormError message={save.error && !(save.error instanceof RepositoryError && save.error.field) ? save.error.message : null} />
            {canEdit && (
              <div className={BAR}>
                {step && <Button type="button" variant="ghost" onClick={() => { setParams({ step: 'photos' }); window.scrollTo(0, 0); }}>Back</Button>}
                <p role="status" className="mr-auto text-sm text-fg-secondary">{Object.keys(errors).length ? 'Check the marked fields' : isDirty ? 'Not saved yet' : ''}</p>
                <Button type="submit" loading={save.isPending}>{step ? 'Save and finish' : sent ? 'Save and tell the website team' : 'Save details'}</Button>
              </div>
            )}
          </form>}
        </div>
        <div className={cn('flex min-w-0 flex-col gap-4', !step && 'max-lg:order-1')}>
          <Card><CardHeader title={missing.length ? 'Still missing' : 'Everything is here'} description={missing.length ? 'The website team can start when these are here.' : 'The website team has what it needs.'} />
            {missing.length > 0 && <CardBody className="pt-3"><ul className="flex flex-col gap-2 text-sm text-fg-secondary">{missing.map((m) => <li key={m} className="flex gap-2"><Circle className="mt-1 size-3 shrink-0" aria-hidden />{m}</li>)}</ul></CardBody>}
          </Card>
          <Card><CardHeader title="Already on the project" description="These go to the website team too." /><CardBody className="pt-3"><dl className="flex flex-col gap-2 text-sm">
            {[['Name', p.name], ['MahaRERA number', p.reraId || '—'], ['Possession', p.possession || '—'], ['Location', [p.locality, p.city, p.pincode].filter(Boolean).join(', ')],
              ['Homes', p.unitTypes.map((u) => `${u.configuration}, ${u.carpetSqft} sq ft, from ${formatINR(u.price)}`).join('\n') || '—']].map(([k, v]) => (
              <div key={k}><dt className="text-xs text-fg-muted">{k}</dt><dd className="whitespace-pre-line break-words font-medium text-fg">{v}</dd></div>))}
          </dl></CardBody></Card>
        </div>
      </div>
    </div>
  );
}

function Field({ f, form: { register, formState: { errors } } }: { f: AnyField; form: Form }) {
  const long = f.type === 'long';
  return (
    <FormField label={f.label} hint={f.hint} error={errors[f.key]?.message} className={long ? 'col-span-2 max-sm:col-span-1' : 'min-w-0'}>
      {(a) => long ? <Textarea placeholder={f.example} {...a} {...register(f.key)} />
        : <Input type={f.type === 'phone' ? 'tel' : f.type === 'map' ? 'url' : f.type ?? 'text'} placeholder={f.example ?? (f.type === 'url' || f.type === 'map' ? 'https://' : undefined)} {...a} {...register(f.key)} />}
    </FormField>
  );
}

function Tick({ label, hint, ...input }: { label: string; hint?: string } & ReturnType<Form['register']>) {
  return (
    <label className="flex cursor-pointer items-start gap-3 text-sm text-fg">
      <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-[var(--fms-accent)]" {...input} />
      <span>{label}{hint && <span className="block text-xs text-fg-muted">{hint}</span>}</span>
    </label>
  );
}

/** On the project's Website tab: how far the details are, and the way in. */
export function WebsiteDetailsCard({ projectId }: { projectId: string }) {
  const q = useWebsiteDetails(projectId);
  const canEdit = useCanEdit();
  const left = q.data ? missingForWebsite(q.data.details, q.data.files).length : 0;
  const sent = wasSent(q.data?.requests);
  const send = useWebsiteDetailsChange<void>((r) => r.send(projectId));
  const ask = async () => {
    if (!await confirmAction({ title: 'Send this project to the website team?', body: 'They build its page from these details and photos. After this, use “Request a change”.', confirmLabel: 'Send' })) return;
    send.mutate(undefined, { onSuccess: () => toast({ tone: 'success', title: 'Request saved', body: 'You can follow it here on the Website tab.' }), onError: (e) => toast({ tone: 'error', title: 'Couldn’t send it', body: e.message }) });
  };
  return (
    <><Card><CardBody className="flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-3"><h2 className="font-semibold">Website details</h2>
          {q.data && (left ? <Badge tone="warning">{WEBSITE_CHECKS - left} of {WEBSITE_CHECKS} ready</Badge> : <Badge tone="success"><Check aria-hidden />Complete</Badge>)}</div>
        <p className="mt-1 text-sm text-fg-secondary">{q.isError ? q.error.message : 'Photos, floor plans, amenities and contact numbers for the website team.'}</p>
      </div>
      {q.data && <div className="flex flex-wrap gap-2"><Link to={`/projects/${projectId}/website-details`} className={buttonVariants({ variant: left ? 'primary' : 'secondary' })}>{!canEdit ? 'View details' : left ? 'Fill in details' : 'Change details'}</Link>
        {canEdit && !left && !sent && <Button loading={send.isPending} onClick={ask}>Send to website team</Button>}</div>}
    </CardBody></Card>
    {q.data && <WebsiteRequests requests={q.data.requests} />}</>
  );
}
