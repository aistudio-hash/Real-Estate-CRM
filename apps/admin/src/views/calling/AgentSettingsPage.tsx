/**
 * AI agent settings: identity, languages, how a call opens, the qualification script,
 * when to hand over to a person, and calling rules. Validated by agentSchema (shared with the data layer).
 */
import { useEffect, useState } from 'react';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowDown, ArrowUp, Play, Plus, Trash2 } from 'lucide-react';
import { useAgent, useSaveAgent } from '@/data/queries';
import { agentSchema, type AgentInput } from '@/data/schemas';
import { RepositoryError } from '@/data/repositories';
import type { Language } from '@/data/types';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/controls';
import { FormError, FormField, ToggleRow } from '@/components/ui/form';
import { ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page-header';
import { SimulatedBadge } from '@/components/domain/StatusPill';

const LANGS: Language[] = ['Hindi', 'English', 'Marathi', 'Gujarati'];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export function AgentSettingsPage() {
  const q = useAgent();
  if (q.isError) return <ErrorState body={q.error.message} onRetry={() => q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96" />;
  return <AgentForm initial={q.data as AgentInput} />;
}

function AgentForm({ initial }: { initial: AgentInput }) {
  const save = useSaveAgent();
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, control, reset, watch, setError, formState: { errors, isDirty } } = useForm<AgentInput>({
    resolver: zodResolver(agentSchema), defaultValues: initial,
  });
  useEffect(() => reset(initial), [initial, reset]);
  const qs = useFieldArray({ control, name: 'questions', keyName: '_key' });
  const [greeting, disclosure, name] = watch(['greeting', 'disclosure', 'name']);

  const submit = handleSubmit((v) => {
    setFormError(null);
    save.mutate(v, {
      onSuccess: (a) => { reset(a as AgentInput); toast({ tone: 'success', title: 'Agent saved', body: 'New calls will use these settings (simulated).' }); },
      onError: (e) => { if (e instanceof RepositoryError && e.field) setError(e.field as keyof AgentInput, { message: e.message }); else setFormError(e.message); },
    });
  }, () => setFormError('Some settings need attention — see the highlighted fields.'));

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5 pb-24" aria-label="AI agent settings">
      <PageHeader crumbs={[{ label: 'AI calling', to: '/ai-calling' }]} title="Agent settings"
        description={<>How your AI agent introduces itself, what it asks and when it hands over. <SimulatedBadge label="No real calls" /></>} />
      <FormError message={formError} />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex flex-col gap-5">
          <Card><CardHeader title="Identity and languages" /><CardBody className="grid gap-4 sm:grid-cols-2">
            <FormField label="Agent name" error={errors.name?.message}>{(a) => <Input {...a} {...register('name')} />}</FormField>
            <FormField label="Voice" hint="Synthetic voices — samples are simulated">{(a) => (
              <div className="flex gap-2"><Select {...a} {...register('voice')} className="flex-1"><option>Saanvi · warm</option><option>Arjun · calm</option><option>Meera · bright</option></Select>
                <Button type="button" variant="secondary" size="icon" aria-label="Play voice sample (simulated)" onClick={() => toast({ tone: 'info', title: 'Voice sample (simulated)', body: 'Audio isn’t available in the prototype.' })}><Play /></Button></div>
            )}</FormField>
            <fieldset className="sm:col-span-2">
              <legend className="text-sm font-semibold text-fg">Languages it can speak</legend>
              <Controller control={control} name="languages" render={({ field }) => (
                <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
                  {LANGS.map((l) => (
                    <label key={l} className="flex min-h-6 items-center gap-2 text-sm text-fg">
                      <Checkbox checked={field.value.includes(l)} onCheckedChange={(c) => field.onChange(c ? [...field.value, l] : field.value.filter((x) => x !== l))} />{l}
                    </label>
                  ))}
                </div>
              )} />
              {errors.languages && <p className="mt-1 text-xs font-medium text-error" role="alert">{errors.languages.message}</p>}
            </fieldset>
            <FormField label="Starts calls in" hint="Switches if the customer prefers another language" error={errors.defaultLanguage?.message}>{(a) => <Select {...a} {...register('defaultLanguage')}>{LANGS.map((l) => <option key={l}>{l}</option>)}</Select>}</FormField>
          </CardBody></Card>

          <Card><CardHeader title="How a call opens" /><CardBody className="space-y-4">
            <FormField label="AI disclosure" hint="Said first, on every call. Must say it’s an AI or virtual assistant." error={errors.disclosure?.message}>{(a) => <Textarea {...a} rows={2} {...register('disclosure')} />}</FormField>
            <FormField label="Greeting" hint="{project} is replaced with the project the lead enquired about" error={errors.greeting?.message}>{(a) => <Textarea {...a} rows={3} {...register('greeting')} />}</FormField>
          </CardBody></Card>

          <Card>
            <CardHeader title="Qualification questions" description="Asked in this order; skipped if the answer is already known." />
            <CardBody className="space-y-3">
              <ol className="space-y-3" data-testid="questions">
                {qs.fields.map((f, i) => (
                  <li key={f._key} className="rounded-md border border-default p-3">
                    <div className="flex items-start gap-2">
                      <span className="tabular mt-2 w-5 shrink-0 text-sm font-semibold text-fg-muted">{i + 1}.</span>
                      <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-[minmax(0,1fr)_160px]">
                        <FormField label="Question" error={errors.questions?.[i]?.text?.message}>{(a) => <Input {...a} {...register(`questions.${i}.text`)} />}</FormField>
                        <FormField label="Saves to" error={errors.questions?.[i]?.field?.message}>{(a) => <Input {...a} {...register(`questions.${i}.field`)} />}</FormField>
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-1 pl-7">
                      <Controller control={control} name={`questions.${i}.required`} render={({ field }) => (
                        <label className="mr-auto flex min-h-6 items-center gap-2 text-sm text-fg-secondary"><Checkbox checked={field.value} onCheckedChange={(c) => field.onChange(!!c)} />Must ask</label>
                      )} />
                      <Button type="button" size="icon-sm" variant="ghost" aria-label={`Move question ${i + 1} up`} disabled={i === 0} onClick={() => qs.move(i, i - 1)}><ArrowUp /></Button>
                      <Button type="button" size="icon-sm" variant="ghost" aria-label={`Move question ${i + 1} down`} disabled={i === qs.fields.length - 1} onClick={() => qs.move(i, i + 1)}><ArrowDown /></Button>
                      <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove question ${i + 1}`} onClick={() => qs.remove(i)}><Trash2 /></Button>
                    </div>
                  </li>
                ))}
              </ol>
              {(errors.questions?.message || errors.questions?.root?.message) && <p className="text-xs font-medium text-error" role="alert">{errors.questions?.message ?? errors.questions?.root?.message}</p>}
              <Button type="button" variant="secondary" disabled={qs.fields.length >= 12} onClick={() => qs.append({ id: 'q' + Date.now(), text: '', field: '', required: false })}><Plus />Add question</Button>
            </CardBody>
          </Card>

          <Card><CardHeader title="Hand over to a person when…" /><CardBody className="divide-y divide-subtle">
            <Controller control={control} name="handoff.onRequest" render={({ field }) => <ToggleRow id="h-req" label="The customer asks for a person" hint="The AI offers a callback from the lead’s owner" checked={field.value} onChange={field.onChange} />} />
            <Controller control={control} name="handoff.onNegative" render={({ field }) => <ToggleRow id="h-neg" label="The customer sounds upset" hint="Ends politely and alerts the owner" checked={field.value} onChange={field.onChange} />} />
            <div className="pt-3"><FormField label="Budget above (₹ L)" optional hint="High-value leads go straight to a person" error={errors.handoff?.budgetAboveLakh?.message}>{(a) => <Input {...a} inputMode="numeric" className="max-w-40" {...register('handoff.budgetAboveLakh')} />}</FormField></div>
          </CardBody></Card>

          <Card><CardHeader title="Calling rules" /><CardBody className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <FormField label="From" error={errors.hours?.start?.message}>{(a) => <Input {...a} type="time" {...register('hours.start')} />}</FormField>
              <FormField label="Until" error={errors.hours?.end?.message}>{(a) => <Input {...a} type="time" {...register('hours.end')} />}</FormField>
              <FormField label="Attempts per lead" error={errors.maxAttempts?.message}>{(a) => <Input {...a} type="number" min={1} max={5} {...register('maxAttempts')} />}</FormField>
            </div>
            <fieldset>
              <legend className="text-sm font-semibold text-fg">Days</legend>
              <Controller control={control} name="hours.days" render={({ field }) => (
                <div className="mt-2 flex flex-wrap gap-2">
                  {DAYS.map((d) => {
                    const on = field.value.includes(d);
                    return <button key={d} type="button" aria-pressed={on} onClick={() => field.onChange(on ? field.value.filter((x) => x !== d) : [...field.value, d])}
                      className={on ? 'h-9 min-w-12 rounded-md border border-accent bg-accent-subtle px-3 text-sm font-semibold text-accent-subtle-fg' : 'h-9 min-w-12 rounded-md border border-default bg-surface px-3 text-sm text-fg-secondary'}>{d}</button>;
                  })}
                </div>
              )} />
              {errors.hours?.days && <p className="mt-1 text-xs font-medium text-error" role="alert">{errors.hours.days.message}</p>}
            </fieldset>
            <div className="divide-y divide-subtle">
              <Controller control={control} name="respectDnd" render={({ field }) => <ToggleRow id="dnd" label="Skip numbers on the Do Not Disturb registry" hint="Recommended — calling DND numbers can breach telecom rules" checked={field.value} onChange={field.onChange} />} />
              <Controller control={control} name="recordCalls" render={({ field }) => <ToggleRow id="rec" label="Record calls" hint="Recordings help coaching; the disclosure tells the customer" checked={field.value} onChange={field.onChange} />} />
            </div>
          </CardBody></Card>
        </div>

        <aside className="xl:sticky xl:top-[calc(var(--fms-topbar-height)+24px)] xl:self-start">
          <Card><CardHeader title="Preview: first ten seconds" description="Rendered for Aaranya Residences" />
            <CardBody className="space-y-3 text-sm">
              <p className="rounded-lg rounded-tl-sm bg-ai-subtle px-3.5 py-2.5 text-fg"><span className="mb-1 block text-xs font-semibold text-ai">{name || 'Agent'} (AI)</span>{disclosure} {greeting?.replace('{project}', 'Aaranya Residences')}</p>
              <p className="text-xs text-fg-muted">The real agent speaks this in the lead’s language. Audio is simulated in the prototype.</p>
            </CardBody>
          </Card>
        </aside>
      </div>

      {isDirty && (
        <div role="region" aria-label="Unsaved changes" className="fixed inset-x-0 bottom-0 z-20 border-t border-default bg-raised/95 px-4 py-3 shadow-lg backdrop-blur max-md:bottom-[60px]">
          <div className="mx-auto flex max-w-[var(--fms-content-max)] items-center justify-end gap-2">
            <span className="mr-auto text-sm text-fg-secondary">Unsaved changes</span>
            <Button type="button" variant="secondary" onClick={() => reset(initial)}>Discard</Button>
            <Button type="submit" loading={save.isPending}>Save agent</Button>
          </div>
        </div>
      )}
    </form>
  );
}
