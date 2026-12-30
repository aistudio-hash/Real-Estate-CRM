/** Business settings: profile and tax details, office and quiet hours, customer languages, notifications. Same save bar as platform settings. */
import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useBusinessSettings, useSaveBusinessSettings } from '@/data/queries';
import { businessSettingsSchema, type BusinessSettingsInput } from '@/data/schemas';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/controls';
import { ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { FormError, FormField, ToggleRow } from '@/components/ui/form';
import { CustomerMessagesCard } from './CustomerMessagesCard';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { env } from '@/lib/env';
import { actsAsBusinessAdmin, useSession } from '@/store/session';

// Real data: only the business admin (or a Super Admin acting for them) changes these; no notification is sent yet.
const real = env.data === 'api';

const LANGS = ['English', 'Hindi', 'Marathi', 'Gujarati'] as const;

export function BusinessSettingsPage() {
  const q = useBusinessSettings();
  const save = useSaveBusinessSettings();
  const canEdit = useSession((st) => !real || actsAsBusinessAdmin(st));
  const { register, handleSubmit, control, reset, formState: { errors, isDirty } } = useForm<BusinessSettingsInput>({ resolver: zodResolver(businessSettingsSchema) });
  useEffect(() => { if (q.data) reset(q.data); }, [q.data, reset]);
  if (q.isError) return <ErrorState body={q.error.message} onRetry={() => q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96" />;
  const time = (name: 'officeStart' | 'officeEnd' | 'quietStart' | 'quietEnd', label: string) => (
    <FormField label={label} error={errors[name]?.message}>{(a) => <Input {...a} type="time" {...register(name)} />}</FormField>
  );

  return (
    <>
    <form noValidate onSubmit={handleSubmit((v) => save.mutate(v, { onSuccess: (s) => { reset(s); toast({ tone: 'success', title: 'Settings saved', body: 'Recorded in the audit log.' }); } }))} className="fms-page pb-20">
      <PageHeader title="Business settings" description={canEdit ? 'Details and rules for your business. Platform-wide rules are set by the Super Admin.' : 'Details and rules for your business. Only the business admin can change them.'} />
      <FormError message={save.error?.message} />
      <fieldset disabled={!canEdit} className="contents">
      <div className="grid grid-cols-2 items-start gap-4 max-lg:grid-cols-1">
        <Card><CardHeader title="Business details" /><CardBody className="flex flex-col gap-4">
          <FormField label="Name shown to customers" error={errors.displayName?.message}>{(a) => <Input {...a} {...register('displayName')} />}</FormField>
          <FormField label="Registered legal name" error={errors.legalName?.message}>{(a) => <Input {...a} {...register('legalName')} />}</FormField>
          <FormField label="GSTIN" optional hint="15 characters, printed on cost sheets" error={errors.gstin?.message}>{(a) => <Input {...a} className="uppercase" {...register('gstin')} />}</FormField>
          <FormField label="Customer support number" optional error={errors.supportPhone?.message}>{(a) => <Input {...a} type="tel" inputMode="tel" {...register('supportPhone')} />}</FormField>
        </CardBody></Card>
        <div className="flex flex-col gap-4">
          <Card><CardHeader title="Hours" description="India time" /><CardBody className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-4">{time('officeStart', 'Sales office opens')}{time('officeEnd', 'Sales office closes')}</div>
            <div className="grid grid-cols-2 gap-4">{time('quietStart', 'No calls or messages from')}{time('quietEnd', 'Until')}</div>
            <p className="text-xs text-fg-muted">Quiet hours must cover 21:00 to 09:00 at least, so AI calls and follow-ups never reach people late at night.</p>
          </CardBody></Card>
          <Card><CardHeader title="Customer languages" /><CardBody>
            <Controller control={control} name="languages" render={({ field }) => (
              <fieldset>
                <legend className="sr-only">Languages customers can be contacted in</legend>
                <div className="flex flex-wrap gap-x-4 gap-y-2">{LANGS.map((l) => (
                  <label key={l} className="flex min-h-9 items-center gap-2 text-sm text-fg-secondary">
                    <Checkbox checked={field.value?.includes(l)} onCheckedChange={(v) => field.onChange(v === true ? [...(field.value ?? []), l] : (field.value ?? []).filter((x) => x !== l))} />{l}
                  </label>
                ))}</div>
                {errors.languages && <p className="mt-1 text-xs font-medium text-error">{errors.languages.message}</p>}
              </fieldset>
            )} />
          </CardBody></Card>
        </div>
        {/* Nothing sends these on real data yet, so the switches would promise mail that never comes. */}
        {!real && <Card className="lg:col-span-2"><CardHeader title="Notifications" /><CardBody className="flex flex-col gap-2">
          <Controller control={control} name="notifyNewLead" render={({ field }) => <ToggleRow id="n-lead" label="New lead assigned to me" hint="In-app and e-mail (simulated)" checked={!!field.value} onChange={field.onChange} />} />
          <Controller control={control} name="notifyVisitBooked" render={({ field }) => <ToggleRow id="n-visit" label="Site visit booked or cancelled" hint="Owner of the lead is told straight away" checked={!!field.value} onChange={field.onChange} />} />
          <Controller control={control} name="dailySummary" render={({ field }) => <ToggleRow id="n-daily" label="Daily summary at 09:00" hint="Yesterday’s leads, visits and bookings" checked={!!field.value} onChange={field.onChange} />} />
        </CardBody></Card>}
      </div>
      </fieldset>
      {isDirty && canEdit && (
        <div role="region" aria-label="Unsaved changes" className="fixed inset-x-0 bottom-0 z-20 border-t border-default bg-raised/95 px-4 py-3 shadow-lg backdrop-blur max-md:bottom-[60px]">
          <div className="mx-auto flex max-w-[var(--fms-content-max)] items-center justify-end gap-2">
            <span className="mr-auto text-sm text-fg-secondary">You have unsaved changes</span>
            <Button variant="secondary" onClick={() => reset(q.data)}>Discard</Button>
            <Button type="submit" loading={save.isPending}>Save changes</Button>
          </div>
        </div>
      )}
    </form>
    {canEdit && <CustomerMessagesCard />}
    </>
  );
}
