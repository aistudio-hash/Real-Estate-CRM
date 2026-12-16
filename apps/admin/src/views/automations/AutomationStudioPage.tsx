/**
 * Automation studio: a vertical list of steps under a trigger. Steps are edited in place,
 * reordered with up/down buttons (no drag needed), and a simulated test run walks a sample lead
 * through the flow. Validation is automationSchema, the same rules the data layer enforces.
 */
import { useEffect, useState } from 'react';
import { Link, useParams } from '@/lib/router';
import { useFieldArray, useForm, useWatch, type Control, type UseFormRegister } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowDown, ArrowUp, FlaskConical, Plus, Trash2, TriangleAlert, Zap } from 'lucide-react';
import { Workflow } from '@/components/ui/icons';
import { useAutomation, useSaveAutomation, useTeam, useTemplates, useToggleAutomation } from '@/data/queries';
import { automationSchema, type AutomationInput } from '@/data/schemas';
import { RepositoryError } from '@/data/repositories';
import { STAGES } from '@/data/stages';
import type { Automation, AutomationStep, AutomationTrigger } from '@/data/types';
import { formatCount } from '@/lib/format';
import { cn } from '@/lib/cn';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Switch } from '@/components/ui/controls';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/overlay';
import { FormError, FormField } from '@/components/ui/form';
import { EmptyState, Skeleton, toast } from '@/components/ui/feedback';
import { SimulatedBadge } from '@/components/domain/StatusPill';
import { describe, newStep, STEP_META, TRIGGER_LABEL } from './steps';

export function AutomationStudioPage() {
  const { id = '' } = useParams();
  const { data, isPending } = useAutomation(id);
  if (isPending) return <Skeleton className="h-96" />;
  if (!data) return <EmptyState icon={<Workflow />} title="Automation not found" action={<Link to="/automations" className={buttonVariants({ variant: 'secondary' })}>Back to automations</Link>} />;
  return <Studio key={data.id} a={data} />;
}

const toForm = (a: Automation): AutomationInput => ({ name: a.name, description: a.description, trigger: a.trigger, triggerStage: a.triggerStage ?? '', steps: a.steps });

function Studio({ a }: { a: Automation }) {
  const save = useSaveAutomation();
  const toggle = useToggleAutomation();
  const { data: templates = [] } = useTemplates();
  const { data: team = [] } = useTeam();
  const [formError, setFormError] = useState<string | null>(null);
  const [run, setRun] = useState<number | null>(null);
  const { register, control, handleSubmit, reset, formState: { errors, isDirty } } = useForm<AutomationInput>({ resolver: zodResolver(automationSchema), defaultValues: toForm(a) });
  const steps = useFieldArray({ control, name: 'steps', keyName: '_key' });
  const values = useWatch({ control }) as AutomationInput;
  const liveSteps = (values.steps ?? []) as AutomationStep[];
  const trigger = values.trigger as AutomationTrigger;
  const unapproved = liveSteps.filter((s) => s.kind === 'whatsapp' && !templates.find((t) => t.id === s.templateId)?.approved);

  // Simulated test run: highlight each step for 600 ms (under 5 s total for typical flows).
  useEffect(() => {
    if (run === null) return;
    if (run >= liveSteps.length) { const h = setTimeout(() => setRun(null), 1200); return () => clearTimeout(h); }
    const h = setTimeout(() => setRun((r) => (r === null ? null : r + 1)), 600);
    return () => clearTimeout(h);
  }, [run, liveSteps.length]);

  const submit = handleSubmit((v) => {
    setFormError(null);
    save.mutate({ id: a.id, input: v }, {
      onSuccess: (saved) => { reset(toForm(saved)); toast({ tone: 'success', title: 'Automation saved', body: saved.name }); },
      onError: (e) => setFormError(e instanceof RepositoryError ? e.message : 'Couldn’t save. Try again.'),
    });
  }, () => setFormError('Some steps need attention — see the highlighted fields.'));
  const insert = (at: number, kind: AutomationStep['kind']) => steps.insert(at, newStep(kind) as AutomationInput['steps'][number]);
  const stepsError = (errors.steps as { message?: string; root?: { message?: string } } | undefined);

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5 pb-24" aria-label="Automation editor">
      <nav aria-label="Breadcrumb" className="text-sm text-fg-muted"><Link to="/automations" className="hover:text-fg hover:underline">Automations</Link> ›</nav>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <label htmlFor="auto-name" className="sr-only">Automation name</label>
          <input id="auto-name" {...register('name')} aria-invalid={errors.name ? true : undefined}
            className="w-full rounded-md border border-transparent bg-transparent px-1 py-0.5 text-xl font-semibold tracking-tight text-fg hover:border-default focus-visible:border-default focus-visible:outline-2 focus-visible:outline-focus" />
          {errors.name && <p className="px-1 text-xs font-medium text-error">{errors.name.message}</p>}
          <p className="px-1 text-sm text-fg-secondary">Runs automatically for every matching lead. <SimulatedBadge label="Simulated — nothing is sent" /></p>
        </div>
        <label className="flex items-center gap-2 text-sm font-medium text-fg">
          {a.enabled ? 'On' : 'Off'}
          <Switch checked={a.enabled} aria-label={`Automation ${a.enabled ? 'on' : 'off'}`} disabled={isDirty}
            onCheckedChange={(v) => toggle.mutate({ id: a.id, enabled: v }, { onSuccess: () => toast({ tone: 'success', title: v ? 'Automation on' : 'Automation paused' }), onError: (e) => toast({ tone: 'error', title: 'Couldn’t turn it on', body: e.message }) })} />
        </label>
        <Button type="button" variant="secondary" disabled={run !== null || liveSteps.length === 0} onClick={() => setRun(0)}><FlaskConical />Test run</Button>
      </div>
      {isDirty && <p className="text-xs text-fg-muted">Save your changes before switching the automation on or off.</p>}
      <FormError message={formError} />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <ol className="flex flex-col" aria-label="Steps" data-testid="flow">
          <li className="relative pb-6">
            <Connector />
            <Card className="p-4">
              <div className="flex items-center gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-on-accent" aria-hidden><Zap className="size-4" /></span>
                <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2">
                  <FormField label="Starts when">{(p) => <Select {...p} {...register('trigger')}>{(Object.keys(TRIGGER_LABEL) as AutomationTrigger[]).map((t) => <option key={t} value={t}>{TRIGGER_LABEL[t]}</option>)}</Select>}</FormField>
                  {trigger === 'stage_changed' && <FormField label="Stage" error={errors.triggerStage?.message}>{(p) => <Select {...p} {...register('triggerStage')}><option value="">Pick a stage</option>{STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</Select>}</FormField>}
                </div>
              </div>
            </Card>
          </li>
          {steps.fields.map((f, i) => (
            <li key={f._key} className="relative pb-6">
              <Connector />
              <StepCard index={i} count={steps.fields.length} control={control} register={register} active={run === i}
                errors={(errors.steps as Record<number, Record<string, { message?: string }>> | undefined)?.[i]}
                onMove={(to) => steps.move(i, to)} onRemove={() => steps.remove(i)} />
              <div className="relative z-[1] mt-3 flex justify-center"><AddStepMenu label={`Add a step after step ${i + 1}`} compact onPick={(k) => insert(i + 1, k)} /></div>
            </li>
          ))}
          {steps.fields.length === 0 && <li className="pb-4"><AddStepMenu label="Add the first step" onPick={(k) => insert(0, k)} /></li>}
          <li><p className="flex items-center gap-2 text-sm font-medium text-fg-muted"><span className="size-2 rounded-full bg-fg-muted" aria-hidden />End</p></li>
        </ol>

        <aside className="flex flex-col gap-5 xl:sticky xl:top-[calc(var(--fms-topbar-height)+24px)] xl:self-start">
          {(stepsError?.message || stepsError?.root?.message) && <div role="alert" className="flex gap-2 rounded-md border border-error/30 bg-error-subtle p-3 text-sm text-error"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />{stepsError.message ?? stepsError.root?.message}</div>}
          {unapproved.length > 0 && <div className="flex gap-2 rounded-md border border-warning/40 bg-warning-subtle p-3 text-sm text-fg"><TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />A WhatsApp step uses a template that isn’t approved yet. You can save, but it can’t be switched on.</div>}
          <Card>
            <CardHeader title="What happens" />
            <CardBody>
              <ol className="list-decimal space-y-1.5 pl-5 text-sm text-fg-secondary" aria-live="polite" data-testid="summary">
                <li className="marker:text-fg-muted">When {TRIGGER_LABEL[trigger]?.toLowerCase()}{trigger === 'stage_changed' && values.triggerStage ? ` (${STAGES.find((s) => s.id === values.triggerStage)?.label})` : ''}</li>
                {liveSteps.map((s, i) => <li key={i} className={cn('marker:text-fg-muted', run === i && 'font-semibold text-fg')}>{s?.kind ? describe(s, templates, team) : '…'}</li>)}
              </ol>
              {run !== null && <p role="status" className="mt-3 text-xs font-medium text-ai">{run >= liveSteps.length ? 'Test run finished — Rohan Deshmukh (sample) reached the end. Nothing was sent.' : `Test run: step ${run + 1} of ${liveSteps.length} for Rohan Deshmukh (sample)…`}</p>}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Performance" description="Demo numbers" />
            <CardBody>
              <dl className="grid grid-cols-2 gap-3 text-sm">
                {([['Enrolled', formatCount(a.stats.enrolled)], ['In progress', formatCount(a.stats.active)], ['Completed', formatCount(a.stats.completed)], ['Exited early', `${a.stats.exitedPct}%`]] as const).map(([k, v]) => (
                  <div key={k}><dt className="text-xs text-fg-muted">{k}</dt><dd className="tabular text-lg font-semibold text-fg">{v}</dd></div>
                ))}
              </dl>
            </CardBody>
          </Card>
        </aside>
      </div>

      {isDirty && (
        <div role="region" aria-label="Unsaved changes" className="fixed inset-x-0 bottom-0 z-20 border-t border-default bg-raised/95 px-4 py-3 shadow-lg backdrop-blur max-md:bottom-[60px]">
          <div className="mx-auto flex max-w-[var(--fms-content-max)] items-center justify-end gap-2">
            <span className="mr-auto text-sm text-fg-secondary">Unsaved changes</span>
            <Button type="button" variant="secondary" onClick={() => reset(toForm(a))}>Discard</Button>
            <Button type="submit" loading={save.isPending}>Save automation</Button>
          </div>
        </div>
      )}
    </form>
  );
}

const Connector = () => <span className="absolute left-[33px] top-4 bottom-0 w-px bg-default max-sm:left-[29px]" aria-hidden />;

function AddStepMenu({ onPick, label, compact }: { onPick: (k: AutomationStep['kind']) => void; label: string; compact?: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {compact ? <Button type="button" size="icon-sm" variant="secondary" className="rounded-full" aria-label={label}><Plus /></Button>
          : <Button type="button" variant="secondary"><Plus />{label}</Button>}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center">
        {(Object.keys(STEP_META) as AutomationStep['kind'][]).map((k) => { const M = STEP_META[k]; return <DropdownMenuItem key={k} onSelect={() => onPick(k)}><M.icon />{M.label}</DropdownMenuItem>; })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function StepCard({ index, count, control, register, errors, active, onMove, onRemove }: {
  index: number; count: number; control: Control<AutomationInput>; register: UseFormRegister<AutomationInput>;
  errors?: Record<string, { message?: string }>; active: boolean; onMove: (to: number) => void; onRemove: () => void;
}) {
  const step = useWatch({ control, name: `steps.${index}` }) as AutomationStep | undefined;
  const { data: templates = [] } = useTemplates();
  const { data: team = [] } = useTeam();
  if (!step) return null;
  const M = STEP_META[step.kind];
  const n = `steps.${index}` as const;
  return (
    <Card className={cn('p-4 transition-shadow transition-fms', active && 'ring-2 ring-ai')} data-testid={`step-${index}`}>
      <div className="flex items-start gap-3">
        <span className={cn('relative z-[1] grid size-9 shrink-0 place-items-center rounded-full', M.tone)} aria-hidden><M.icon className="size-4" /></span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1">
            <h3 className="mr-auto text-sm font-semibold text-fg"><span className="sr-only">Step {index + 1}: </span>{M.label}</h3>
            <Button type="button" size="icon-sm" variant="ghost" aria-label={`Move step ${index + 1} up`} disabled={index === 0} onClick={() => onMove(index - 1)}><ArrowUp /></Button>
            <Button type="button" size="icon-sm" variant="ghost" aria-label={`Move step ${index + 1} down`} disabled={index === count - 1} onClick={() => onMove(index + 1)}><ArrowDown /></Button>
            <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove step ${index + 1}`} onClick={onRemove}><Trash2 /></Button>
          </div>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {step.kind === 'wait' && <FormField label="Wait (hours)" hint="0.25 = 15 minutes · 24 = 1 day" error={errors?.hours?.message}>{(p) => <Input {...p} type="number" step="0.25" min="0.25" {...register(`${n}.hours` as never)} />}</FormField>}
            {step.kind === 'whatsapp' && <FormField label="Template" error={errors?.templateId?.message} hint={templates.find((t) => t.id === step.templateId)?.approved === false ? 'Awaiting WhatsApp approval' : undefined}>
              {(p) => <Select {...p} {...register(`${n}.templateId` as never)}>{templates.map((t) => <option key={t.id} value={t.id}>{t.name}{t.approved ? '' : ' (awaiting approval)'}</option>)}</Select>}</FormField>}
            {step.kind === 'ai_call' && <FormField label="What should the call find out?" className="sm:col-span-2" error={errors?.goal?.message}>{(p) => <Input {...p} {...register(`${n}.goal` as never)} />}</FormField>}
            {step.kind === 'assign' && <FormField label="Assign to">{(p) => <Select {...p} {...register(`${n}.ownerId` as never)}><option value="round_robin">Next person (round robin)</option>{team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>}</FormField>}
            {step.kind === 'condition' && <>
              <FormField label="Check that">{(p) => <Select {...p} {...register(`${n}.field` as never)}><option value="replied">The lead replied</option><option value="qualified">The lead is qualified</option><option value="budget_known">The budget is known</option></Select>}</FormField>
              <FormField label="If not">{(p) => <Select {...p} {...register(`${n}.ifFalse` as never)}><option value="stop">Stop here</option><option value="continue">Carry on anyway</option></Select>}</FormField>
            </>}
            {step.kind === 'move_stage' && <FormField label="Move to">{(p) => <Select {...p} {...register(`${n}.stage` as never)}>{STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</Select>}</FormField>}
          </div>
          <p className="mt-2 text-xs text-fg-muted">{describe(step, templates, team)}</p>
        </div>
      </div>
    </Card>
  );
}
