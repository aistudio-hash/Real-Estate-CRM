/** Adding a resale property: one home, plot or shop that its current owner sells. */
import { useState } from 'react';
import { useForm, type FieldPath } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigate } from '@/lib/router';
import { useSaveResale, useSetMediaLink } from '@/data/queries';
import { RESALE_STEPS, resaleSchema, type ResaleInput } from '@/data/schemas';
import { RepositoryError } from '@/data/repositories';
import { formatCount, formatINR } from '@/lib/format';
import { Card, CardBody } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/feedback';
import { FormError } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/page-header';
import { useWorkspace } from '@/components/shell/useWorkspace';
import { CONDITION_LABEL, EMPTY_RESALE, LocationFields, OwnerFields, PropertyFields, useSuggestedTitle } from './ResaleFields';
import { DriveLinkField } from './DriveLinkField';
import { WizardSteps } from './WizardSteps';

const last = RESALE_STEPS.length - 1;

export function ResaleWizard({ onBack }: { onBack: () => void }) {
  const [step, setStep] = useState(0);
  const navigate = useNavigate();
  const { business } = useWorkspace();
  const save = useSaveResale(business?.id ?? 'b1');
  const saveLink = useSetMediaLink();
  const form = useForm<ResaleInput>({ resolver: zodResolver(resaleSchema), mode: 'onTouched', defaultValues: EMPTY_RESALE });
  useSuggestedTitle(form);

  const next = async () => {
    if (await form.trigger(RESALE_STEPS[step].fields as unknown as FieldPath<ResaleInput>[], { shouldFocus: true })) setStep((s) => Math.min(s + 1, last));
  };
  const submit = form.handleSubmit((input) => save.mutate(input, {
    onSuccess: async (p) => {
      toast({ tone: 'success', title: `${p.name} added`, body: 'It is for sale now. Add its photos and videos below.' });
      // The project exists by now, so a link that can't be saved must not look like a failed project.
      if (input.mediaLink) await saveLink.mutateAsync({ id: p.id, url: input.mediaLink }).catch((e: Error) => toast({ tone: 'error', title: 'The Google Drive link wasn’t saved', body: `Add it on the project’s page. ${e.message}` }));
      navigate(`/projects/${p.id}`);
    },
    onError: (e) => {
      const field = e instanceof RepositoryError ? (e.field as keyof ResaleInput | undefined) : undefined;
      const at = RESALE_STEPS.findIndex((s) => s.fields.includes(field ?? ''));
      if (field && at >= 0) { form.setError(field, { message: e.message }); setStep(at); }
    },
  }));
  const v = form.getValues();
  const facts = [
    ['Title', v.name], ['Type', v.configuration], ['Building', v.building || '—'], ['Area', `${formatCount(v.areaSqft)} sq ft`], ['Floor', v.floor || '—'], ['Condition', CONDITION_LABEL[v.condition]],
    ['Location', `${v.locality}, ${v.city} ${v.pincode}`], ['Asking price', formatINR(v.priceLakh * 1e5)], ['Owner', `${v.ownerName} · ${v.ownerPhone}`], ['Private note', v.ownerNote || '—'], ['Google Drive link', v.mediaLink || 'None'],
  ];

  return (
    <div className="mx-auto w-full max-w-3xl fms-page">
      <PageHeader crumbs={[{ label: 'Projects', to: '/projects' }]} title="New resale property" description={`Adds one property to ${business?.name ?? 'this business'}, sold by its current owner.`} />
      <WizardSteps steps={RESALE_STEPS} step={step} />
      <Card>
        <form noValidate onSubmit={(e) => { e.preventDefault(); if (step === last) submit(); else next(); }}>
          <CardBody className="flex flex-col gap-4">
            <h3 className="text-md font-semibold text-fg">{RESALE_STEPS[step].label}</h3>
            <FormError message={save.error && !(save.error instanceof RepositoryError && save.error.field) ? save.error.message : null} />
            {step === 0 && <><PropertyFields form={form} focus /><DriveLinkField optional error={form.formState.errors.mediaLink?.message} {...form.register('mediaLink')} /></>}
            {step === 1 && <LocationFields form={form} focus />}
            {step === 2 && <OwnerFields form={form} focus />}
            {step === last && <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm max-sm:grid-cols-1">
              {facts.map(([k, val]) => <div key={k}><dt className="text-xs text-fg-muted">{k}</dt><dd className="mt-0.5 break-words font-medium text-fg">{val}</dd></div>)}
            </dl>}
          </CardBody>
          <div className="flex items-center justify-between gap-2 border-t border-subtle p-4">
            <Button variant="ghost" onClick={() => (step === 0 ? onBack() : setStep(step - 1))}>Back</Button>
            {/* Leaving a field clears its error and moves this button up, so the first press missed it. Keep the focus until the press is done. */}
            <Button type="submit" onMouseDown={(e) => e.preventDefault()} loading={save.isPending || saveLink.isPending}>{step === last ? 'Add resale property' : 'Continue'}</Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
