/** Adding a resale property: one home, plot or shop that its current owner sells. */
import { useState } from 'react';
import { useForm, type FieldPath } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigate } from '@/lib/router';
import { useSaveResale, useSetPhotosFolder } from '@/data/queries';
import { RESALE_STEPS, resaleSchema, type ResaleInput } from '@/data/schemas';
import { RepositoryError } from '@/data/repositories';
import { formatCount, formatINR } from '@/lib/format';
import { Card, CardBody } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/feedback';
import { FormError, FormField } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/page-header';
import { useWorkspace } from '@/components/shell/useWorkspace';
import { CONDITION_LABEL, EMPTY_RESALE, LocationFields, OwnerFields, PropertyFields, useSuggestedTitle } from './ResaleFields';
import { PHOTOS_HINT, savePhotosFolder } from './photosFolder';
import { WizardSteps } from './WizardSteps';

const last = RESALE_STEPS.length - 1;

export function ResaleWizard({ onBack }: { onBack: () => void }) {
  const [step, setStep] = useState(0);
  const navigate = useNavigate();
  const { business } = useWorkspace();
  const save = useSaveResale(business?.id ?? 'b1');
  const setFolder = useSetPhotosFolder();
  const form = useForm<ResaleInput>({ resolver: zodResolver(resaleSchema), mode: 'onTouched', defaultValues: { ...EMPTY_RESALE, photosUrl: '' } });
  useSuggestedTitle(form);

  const next = async () => {
    if (await form.trigger(RESALE_STEPS[step].fields as unknown as FieldPath<ResaleInput>[], { shouldFocus: true })) setStep((s) => Math.min(s + 1, last));
  };
  const submit = form.handleSubmit((input) => save.mutate(input, {
    onSuccess: async (p) => {
      toast({ tone: 'success', title: `${p.name} added`, body: 'It is for sale now.' });
      await savePhotosFolder(setFolder.mutateAsync, p.id, input.photosUrl);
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
    ['Location', `${v.locality}, ${v.city} ${v.pincode}`], ['Asking price', formatINR(v.priceLakh * 1e5)], ['Owner', `${v.ownerName} · ${v.ownerPhone}`], ['Private note', v.ownerNote || '—'], ['Photos & videos', v.photosUrl?.trim() || 'None'],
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
            {step === 0 && <><PropertyFields form={form} focus />
              <FormField label="Photos & videos: Google Drive folder link" optional error={form.formState.errors.photosUrl?.message} hint={PHOTOS_HINT}>{(p) => <Input type="url" inputMode="url" placeholder="https://drive.google.com/drive/folders/…" {...p} {...form.register('photosUrl')} />}</FormField></>}
            {step === 1 && <LocationFields form={form} focus />}
            {step === 2 && <OwnerFields form={form} focus />}
            {step === last && <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm max-sm:grid-cols-1">
              {facts.map(([k, val]) => <div key={k}><dt className="text-xs text-fg-muted">{k}</dt><dd className="mt-0.5 break-words font-medium text-fg">{val}</dd></div>)}
            </dl>}
          </CardBody>
          <div className="flex items-center justify-between gap-2 border-t border-subtle p-4">
            <Button variant="ghost" onClick={() => (step === 0 ? onBack() : setStep(step - 1))}>Back</Button>
            <Button type="submit" loading={save.isPending || setFolder.isPending}>{step === last ? 'Add resale property' : 'Continue'}</Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
