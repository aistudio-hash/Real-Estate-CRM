/** New project: first which kind, then the wizard for it. The builder's wizard is one react-hook-form instance, zod-validated step by step. */
import { useState } from 'react';
import { useNavigate } from '@/lib/router';
import { useFieldArray, useForm, type FieldPath } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, Trash2 } from 'lucide-react';
import { Building2, KeyRound } from '@/components/ui/icons';
import { useCreateProject, useSetMediaLink } from '@/data/queries';
import { PROJECT_STEPS, projectSchema, type ProjectInput } from '@/data/schemas';
import { RepositoryError } from '@/data/repositories';
import { formatINR } from '@/lib/format';
import { cn } from '@/lib/cn';
import { Card, CardBody } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { toast } from '@/components/ui/feedback';
import { FormError, FormField } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/page-header';
import { PROJECT_STATUS_LABEL } from '@/components/domain/PlatformPills';
import { useWorkspace } from '@/components/shell/useWorkspace';
import { DriveLinkField } from './DriveLinkField';
import { ResaleWizard } from './ResaleWizard';
import { NEW_PROJECT_STEPS, WizardSteps } from './WizardSteps';

/** Empty on purpose: a ready-made price could be saved without anyone noticing. */
const NEW_HOME: ProjectInput['unitTypes'][number] = { configuration: '2 BHK', carpetSqft: NaN, priceLakh: NaN, total: NaN };
const CONFIGS = ['1 BHK', '2 BHK', '3 BHK', '4 BHK', 'Villa', 'Plot'] as const;

const KINDS = [
  { id: 'builder', Icon: Building2, label: 'New project from a builder', body: 'A building or township the builder sells, with its unit types, RERA number and possession date.' },
  { id: 'resale', Icon: KeyRound, label: 'Resale property', body: 'One flat, house, plot or shop that its current owner sells.' },
] as const;

export function ProjectWizardPage() {
  const [kind, setKind] = useState<(typeof KINDS)[number]['id']>('builder');
  const [chosen, setChosen] = useState(false);
  const navigate = useNavigate();
  const { business } = useWorkspace();
  if (chosen) return kind === 'resale' ? <ResaleWizard onBack={() => setChosen(false)} /> : <BuilderWizard onBack={() => setChosen(false)} />;
  return (
    <div className="mx-auto w-full max-w-3xl fms-page">
      <PageHeader crumbs={[{ label: 'Projects', to: '/projects' }]} title="New project" description={`Adds a project or a resale property to ${business?.name ?? 'this business'}.`} />
      <Card>
        <form onSubmit={(e) => { e.preventDefault(); setChosen(true); }}>
          <CardBody>
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-3 text-md font-semibold text-fg">What are you adding?</legend>
              {KINDS.map(({ id, Icon, label, body }) => (
                <label key={id} className={cn('flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition-colors transition-fms has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus',
                  kind === id ? 'border-accent bg-accent-subtle' : 'border-default hover:border-strong')}>
                  <input type="radio" name="kind" value={id} checked={kind === id} onChange={() => setKind(id)} aria-labelledby={`kind-${id}-name`} aria-describedby={`kind-${id}`} className="mt-1 size-4 shrink-0 accent-[var(--fms-accent)] outline-none" />
                  <Icon className="mt-0.5 size-5 shrink-0 text-accent-subtle-fg" aria-hidden />
                  <span><span id={`kind-${id}-name`} className="block text-sm font-semibold text-fg">{label}</span><span id={`kind-${id}`} className="mt-0.5 block text-sm text-fg-secondary">{body}</span></span>
                </label>
              ))}
            </fieldset>
          </CardBody>
          <div className="flex items-center justify-between gap-2 border-t border-subtle p-4">
            <Button variant="ghost" onClick={() => navigate('/projects')}>Cancel</Button>
            <Button type="submit">Continue</Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

function BuilderWizard({ onBack }: { onBack: () => void }) {
  const [step, setStep] = useState(0);
  const navigate = useNavigate();
  const { business } = useWorkspace();
  const create = useCreateProject();
  const saveLink = useSetMediaLink();
  const form = useForm<ProjectInput>({
    resolver: zodResolver(projectSchema), mode: 'onTouched',
    defaultValues: { name: '', status: 'pre_launch', reraId: '', possession: '', locality: '', city: 'Navi Mumbai', pincode: '', unitTypes: [NEW_HOME] },
  });
  const { register, control, trigger, handleSubmit, getValues, setError, formState: { errors } } = form;
  const units = useFieldArray({ control, name: 'unitTypes' });
  const last = PROJECT_STEPS.length - 1;

  const next = async () => {
    const ok = await trigger(PROJECT_STEPS[step].fields as unknown as FieldPath<ProjectInput>[], { shouldFocus: true });
    if (ok) setStep((s) => Math.min(s + 1, last));
  };
  const submit = handleSubmit((v) => create.mutate({ input: v, businessId: business?.id ?? 'b1' }, {
    onSuccess: async (p) => {
      // The project exists by now, so a link that can't be saved must not look like a failed project.
      if (v.mediaLink) await saveLink.mutateAsync({ id: p.id, url: v.mediaLink }).catch((e: Error) => toast({ tone: 'error', title: 'The Google Drive link wasn’t saved', body: `Add it on the project’s page. ${e.message}` }));
      navigate(`/projects/${p.id}/website-details?step=photos`, { replace: true }); // that page says it is saved
    },
    onError: (e) => { if (e instanceof RepositoryError && e.field === 'name') { setError('name', { message: e.message }); setStep(0); } },
  }));
  const v = getValues();

  return (
    <div className="mx-auto w-full max-w-3xl fms-page">
      <PageHeader crumbs={[{ label: 'Projects', to: '/projects' }]} title="New project" description={`Adds a project to ${business?.name ?? 'this business'}.`} />

      <WizardSteps steps={NEW_PROJECT_STEPS} step={step} />

      <Card>
        <form noValidate onSubmit={(e) => { e.preventDefault(); if (step === last) submit(); else next(); }}>
          <CardBody className="flex flex-col gap-4">
            <h3 className="text-md font-semibold text-fg">{PROJECT_STEPS[step].label}</h3>
            <FormError message={create.error && !(create.error instanceof RepositoryError && create.error.field) ? create.error.message : null} />

            {step === 0 && <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
              <FormField label="Project name" error={errors.name?.message} className="col-span-2 max-sm:col-span-1">{(p) => <Input autoFocus placeholder="e.g. Kharghar Hills" {...p} {...register('name')} />}</FormField>
              <FormField label="Sales status" error={errors.status?.message}>{(p) => <Select {...p} {...register('status')}>{Object.entries(PROJECT_STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>}</FormField>
              <FormField label="Possession" error={errors.possession?.message} hint="The month and year of the keys">{(p) => <Input placeholder="e.g. Dec 2028" {...p} {...register('possession')} />}</FormField>
              <FormField label="RERA registration" error={errors.reraId?.message} hint="Or “Applied” if pending" className="col-span-2 max-sm:col-span-1">{(p) => <Input placeholder="e.g. P52000012345" {...p} {...register('reraId')} />}</FormField>
            </div>}
            {step === 0 && <DriveLinkField optional error={errors.mediaLink?.message} {...register('mediaLink')} />}

            {step === 1 && <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
              <FormField label="Locality" error={errors.locality?.message} className="col-span-2 max-sm:col-span-1">{(p) => <Input autoFocus placeholder="e.g. Sector 35, Kharghar" {...p} {...register('locality')} />}</FormField>
              <FormField label="City" error={errors.city?.message}>{(p) => <Input {...p} {...register('city')} />}</FormField>
              <FormField label="PIN code" error={errors.pincode?.message}>{(p) => <Input inputMode="numeric" maxLength={6} placeholder="e.g. 410210" {...p} {...register('pincode')} />}</FormField>
            </div>}

            {step === 2 && <div className="flex flex-col gap-3">
              {units.fields.map((f, i) => {
                const e = errors.unitTypes?.[i];
                return (
                  <fieldset key={f.id} className="grid grid-cols-[1fr_1fr_1fr_1fr_auto] items-start gap-3 rounded-md border border-subtle p-3 max-md:grid-cols-2">
                    <legend className="sr-only">Unit type {i + 1}</legend>
                    <FormField label="Type" error={e?.configuration?.message}>{(p) => <Select {...p} {...register(`unitTypes.${i}.configuration`)}>{CONFIGS.map((c) => <option key={c}>{c}</option>)}</Select>}</FormField>
                    <FormField label="Carpet (sq ft)" error={e?.carpetSqft?.message}>{(p) => <Input type="number" inputMode="numeric" {...p} {...register(`unitTypes.${i}.carpetSqft`, { valueAsNumber: true })} />}</FormField>
                    <FormField label="Price (₹ lakh)" error={e?.priceLakh?.message}>{(p) => <Input type="number" inputMode="decimal" step="0.5" {...p} {...register(`unitTypes.${i}.priceLakh`, { valueAsNumber: true })} />}</FormField>
                    <FormField label="Units" error={e?.total?.message}>{(p) => <Input type="number" inputMode="numeric" {...p} {...register(`unitTypes.${i}.total`, { valueAsNumber: true })} />}</FormField>
                    <Button variant="ghost" size="icon" className="mt-6 max-md:col-span-2 max-md:mt-0 max-md:w-full" aria-label={`Remove unit type ${i + 1}`} disabled={units.fields.length === 1} onClick={() => units.remove(i)}><Trash2 /></Button>
                  </fieldset>
                );
              })}
              {errors.unitTypes?.root && <p className="text-xs font-medium text-error">{errors.unitTypes.root.message}</p>}
              <Button variant="secondary" className="self-start" onClick={() => units.append(NEW_HOME)}><Plus />Add unit type</Button>
            </div>}

            {step === 3 && <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm max-sm:grid-cols-1">
              {([['Name', v.name], ['Status', PROJECT_STATUS_LABEL[v.status]], ['RERA', v.reraId], ['Possession', v.possession], ['Location', `${v.locality}, ${v.city} ${v.pincode}`], ['Google Drive link', v.mediaLink || 'None'],
                ['Unit types', v.unitTypes.map((u) => `${u.configuration} · ${u.carpetSqft} sq ft · ${formatINR(u.priceLakh * 1e5)} × ${u.total}`).join('\n')]] as const).map(([k, val]) => (
                <div key={k} className={k === 'Unit types' ? 'col-span-2 max-sm:col-span-1' : ''}><dt className="text-xs text-fg-muted">{k}</dt><dd className="mt-0.5 whitespace-pre-line break-words font-medium text-fg">{val}</dd></div>
              ))}
            </dl>}
          </CardBody>
          <div className="flex items-center justify-between gap-2 border-t border-subtle p-4">
            <Button variant="ghost" onClick={() => (step === 0 ? onBack() : setStep(step - 1))}>Back</Button>
            {/* Leaving a field clears its error and moves this button up, so the first press missed it. Keep the focus until the press is done. */}
            <Button type="submit" onMouseDown={(e) => e.preventDefault()} loading={create.isPending || saveLink.isPending}>{step === last ? 'Save and add photos' : 'Continue'}</Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
