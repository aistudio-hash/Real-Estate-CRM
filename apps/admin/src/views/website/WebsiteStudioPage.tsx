/**
 * AI website studio for one project: generate a draft (simulated AI: copy is templated from the project record),
 * edit the headline, sections and languages, preview, publish. The public page lives at /site/:projectId.
 */
import { useEffect, useState } from 'react';
import { Link, useParams } from '@/lib/router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Check, ExternalLink, Eye, LoaderCircle, Sparkles } from 'lucide-react';
import { Globe, History, MessageSquareText } from '@/components/ui/icons';
import { useGenerateWebsite, useProject, usePublishWebsite, useSaveWebsite, useWebsite } from '@/data/queries';
import { websiteSchema, type WebsiteInput } from '@/data/schemas';
import { ALL_SECTIONS, SECTION_LABEL } from '@/data/website';
import type { ProjectDetail, ProjectWebsite, WebsiteTone } from '@/data/types';
import { formatCount, formatWhen } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Checkbox, Segmented } from '@/components/ui/controls';
import { EmptyState, ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { FormField } from '@/components/ui/form';
import { Input, Textarea } from '@/components/ui/input';
import { MetricCard } from '@/components/ui/metric-card';
import { PageHeader } from '@/components/ui/page-header';
import { SimulatedBadge } from '@/components/domain/StatusPill';
import { ProjectCover } from '../projects/ProjectCover';

const TONES: { value: WebsiteTone; label: string }[] = [{ value: 'Family', label: 'Family' }, { value: 'Premium', label: 'Premium' }, { value: 'Investor', label: 'Investor' }];
const LANGS = ['English', 'Hindi', 'Marathi', 'Gujarati'] as const;
const GEN_STEPS = ['Reading the project details', 'Writing the headline and copy', 'Laying out the sections', 'Checking prices and RERA details'];

export function WebsiteStudioPage() {
  const { id = '' } = useParams();
  const projectQ = useProject(id);
  const siteQ = useWebsite(id);
  if (projectQ.isPending || siteQ.isPending) return <Skeleton className="h-96" />;
  if (projectQ.isError || siteQ.isError) return <ErrorState body={(projectQ.error ?? siteQ.error)?.message} onRetry={() => { projectQ.refetch(); siteQ.refetch(); }} />;
  const p = projectQ.data;
  if (!p) return <Card><EmptyState title="Project not found" action={<Link to="/projects" className={buttonVariants({ variant: 'secondary' })}>Back to projects</Link>} /></Card>;
  return <Studio p={p} site={siteQ.data} />;
}

function Studio({ p, site }: { p: ProjectDetail; site: ProjectWebsite | null }) {
  const generate = useGenerateWebsite();
  const publish = usePublishWebsite();
  const [tone, setTone] = useState<WebsiteTone>(site?.tone ?? 'Family');
  const [step, setStep] = useState(-1);
  // The steps are theatre for the demo; the draft itself comes back from the repository after the last one.
  useEffect(() => {
    if (step < 0) return;
    const t = window.setTimeout(() => {
      if (step < GEN_STEPS.length - 1) { setStep(step + 1); return; }
      generate.mutate({ projectId: p.id, tone }, {
        onSuccess: () => toast({ tone: 'success', title: 'Draft ready', body: 'Review it, then publish. Simulated AI.' }),
        onError: (e) => toast({ tone: 'error', title: 'Couldn’t generate', body: e.message }),
        onSettled: () => setStep(-1),
      });
    }, 600);
    return () => window.clearTimeout(t);
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps -- runs once per step
  const run = () => setStep(0);
  const generating = step >= 0 || generate.isPending;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader crumbs={[{ label: 'Projects', to: '/projects' }, { label: p.name, to: `/projects/${p.id}` }]}
        title={<span className="flex flex-wrap items-center gap-3">Website studio{site && <Badge tone={site.status === 'published' ? 'success' : 'warning'}>{site.status === 'published' ? <Check aria-hidden /> : null}{site.status === 'published' ? 'Published' : 'Draft'}</Badge>}</span>}
        description={<>Generate the property website for {p.name}, check it, then publish. <SimulatedBadge label="Simulated AI" /></>}
        actions={site && <>
          <Link to={`/site/${p.id}`} target="_blank" rel="noopener" className={buttonVariants({ variant: 'secondary' })}><ExternalLink />Open public page<span className="sr-only"> (opens in a new tab)</span></Link>
          <Button loading={publish.isPending} onClick={() => publish.mutate(p.id, { onSuccess: () => toast({ tone: 'success', title: 'Website published', body: `/site/${p.id} · simulated, nothing is hosted` }), onError: (e) => toast({ tone: 'error', title: 'Couldn’t publish', body: e.message }) })}>
            <Globe />{site.status === 'published' ? 'Publish changes' : 'Publish'}
          </Button>
        </>} />

      {site && (
        <section className="grid grid-cols-3 gap-4 max-lg:grid-cols-2 max-sm:gap-3" aria-label="Website numbers">
          <MetricCard icon={<Eye />} tone="info" label="Visits, last 30 days" value={formatCount(site.visits30d)} />
          <MetricCard icon={<MessageSquareText />} tone="success" ring={site.visits30d ? { value: (site.enquiries30d / site.visits30d) * 100, label: "Visits that enquired" } : undefined} label="Enquiries, last 30 days" value={formatCount(site.enquiries30d)} hint={site.visits30d ? `${((site.enquiries30d / site.visits30d) * 100).toFixed(1)}% of visits` : undefined} />
          <MetricCard icon={<History />} label="Last changed" value={<span className="text-lg">{formatWhen(site.updatedAt)}</span>} className="max-lg:col-span-2" />
        </section>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-5 max-lg:grid-cols-1">
        <div className="flex flex-col gap-5">
          <Card>
            <CardHeader title={site ? 'Generate again' : 'Generate the website'} description="The AI writes only from the project details you entered: homes, prices, possession, amenities." />
            <CardBody className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-semibold text-fg">Who is it for?</span>
                <Segmented label="Tone of the website" value={tone} onChange={setTone} options={TONES} />
              </div>
              {generating && (
                <ol className="flex flex-col gap-2 text-sm" aria-live="polite" aria-label="Generation progress">
                  {GEN_STEPS.map((s, i) => (
                    <li key={s} className={i <= step || generate.isPending ? 'flex items-center gap-2 text-fg' : 'flex items-center gap-2 text-fg-muted'}>
                      {i < step || generate.isPending ? <Check className="size-4 text-success" aria-hidden /> : i === step ? <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : <span className="size-4" aria-hidden />}
                      {s}{i < step || generate.isPending ? <span className="sr-only"> (done)</span> : null}
                    </li>
                  ))}
                </ol>
              )}
              <Button variant="ai" className="self-start" loading={generating} onClick={run}><Sparkles />{site ? 'Regenerate draft' : 'Generate with AI'}</Button>
              {site && <p className="text-xs text-fg-muted">Regenerating replaces the headline, tagline and sections below.</p>}
            </CardBody>
          </Card>
          {site && <EditForm key={site.updatedAt} p={p} site={site} />}
        </div>
        {site ? <Preview p={p} site={site} /> : <Card><EmptyState icon={<Globe />} title="No website yet" body="Pick who it is for and generate a draft. You can change everything before publishing." /></Card>}
      </div>
    </div>
  );
}

function EditForm({ p, site }: { p: ProjectDetail; site: ProjectWebsite }) {
  const save = useSaveWebsite();
  const { register, control, handleSubmit, formState: { errors, isDirty } } = useForm<WebsiteInput>({
    resolver: zodResolver(websiteSchema),
    defaultValues: { tone: site.tone, headline: site.headline, tagline: site.tagline, sections: site.sections, languages: site.languages },
  });
  const onSubmit = handleSubmit((input) => save.mutateAsync({ projectId: p.id, input })
    .then(() => toast({ tone: 'success', title: 'Draft saved', body: site.status === 'published' ? 'Publish to put the changes live.' : undefined }))
    .catch((e: Error) => toast({ tone: 'error', title: 'Couldn’t save', body: e.message })));
  const toggle = (list: string[], v: string, on: boolean) => (on ? [...list, v] : list.filter((x) => x !== v));

  return (
    <Card>
      <CardHeader title="Edit the draft" />
      <CardBody>
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          <FormField label="Headline" error={errors.headline?.message}>{(a) => <Input {...a} {...register('headline')} />}</FormField>
          <FormField label="Tagline" optional error={errors.tagline?.message}>{(a) => <Textarea {...a} rows={2} {...register('tagline')} />}</FormField>
          <Controller control={control} name="sections" render={({ field }) => (
            <fieldset className="flex flex-col gap-2" aria-describedby={errors.sections ? 'sections-err' : undefined}>
              <legend className="mb-1 text-sm font-semibold text-fg">Sections on the page</legend>
              <div className="grid grid-cols-2 gap-2 max-sm:grid-cols-1">
                {ALL_SECTIONS.map((s) => (
                  <label key={s} className="flex min-h-9 items-center gap-2 text-sm text-fg-secondary">
                    <Checkbox checked={field.value.includes(s)} onCheckedChange={(v) => field.onChange(toggle(field.value, s, v === true))} />{SECTION_LABEL[s]}
                  </label>
                ))}
              </div>
              {errors.sections && <p id="sections-err" className="text-xs font-medium text-error">{errors.sections.message}</p>}
            </fieldset>
          )} />
          <Controller control={control} name="languages" render={({ field }) => (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-semibold text-fg">Languages</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {LANGS.map((l) => (
                  <label key={l} className="flex min-h-9 items-center gap-2 text-sm text-fg-secondary">
                    <Checkbox checked={field.value.includes(l)} onCheckedChange={(v) => field.onChange(toggle(field.value, l, v === true))} />{l}
                  </label>
                ))}
              </div>
              {errors.languages && <p className="text-xs font-medium text-error">{errors.languages.message}</p>}
            </fieldset>
          )} />
          <Button type="submit" variant="secondary" className="self-start" loading={save.isPending} disabled={!isDirty}>Save draft</Button>
        </form>
      </CardBody>
    </Card>
  );
}

/** A small, non-interactive picture of the public page; the real one opens from "Open public page". */
function Preview({ p, site }: { p: ProjectDetail; site: ProjectWebsite }) {
  return (
    <Card className="self-start overflow-hidden">
      <CardHeader title="Preview" description={`${site.sections.length} sections · ${site.languages.join(', ')}`} />
      <div className="m-5 overflow-hidden rounded-md border border-default max-sm:m-4" aria-label="Website preview">
        <div className="relative">
          <ProjectCover hue={p.hue} name="" className="h-36" />
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-4 text-white">
            <p className="text-lg font-bold leading-tight">{site.headline}</p>
            {site.tagline && <p className="mt-1 line-clamp-2 text-xs text-white/85">{site.tagline}</p>}
          </div>
        </div>
        <ol className="flex flex-col divide-y divide-subtle text-sm">
          {site.sections.filter((s) => s !== 'hero').map((s) => (
            <li key={s} className="flex items-center justify-between gap-2 px-4 py-2.5"><span className="text-fg-secondary">{SECTION_LABEL[s]}</span>{s === 'assistant' && <Badge tone="ai">AI</Badge>}</li>
          ))}
        </ol>
      </div>
    </Card>
  );
}
