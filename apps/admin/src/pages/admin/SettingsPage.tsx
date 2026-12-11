import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useSaveSettings, useSettings } from '@/data/queries';
import { settingsSchema, type SettingsInput } from '@/data/schemas';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { Switch } from '@/components/ui/controls';
import { ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { FormError, FormField } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/page-header';

function ToggleRow({ label, hint, checked, onChange, id }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void; id: string }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div><label htmlFor={id} className="text-sm font-semibold text-fg">{label}</label><p id={id + '-h'} className="text-xs text-fg-muted">{hint}</p></div>
      <Switch id={id} aria-describedby={id + '-h'} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

export function SettingsPage() {
  const q = useSettings();
  const save = useSaveSettings();
  const { register, handleSubmit, control, reset, formState: { errors, isDirty } } = useForm<SettingsInput>({ resolver: zodResolver(settingsSchema) });
  useEffect(() => { if (q.data) reset(q.data); }, [q.data, reset]);
  if (q.isError) return <ErrorState body={q.error.message} onRetry={() => q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96" />;

  return (
    <form noValidate onSubmit={handleSubmit((v) => save.mutate(v, { onSuccess: (s) => { reset(s); toast({ tone: 'success', title: 'Settings saved', body: 'Recorded in the audit log.' }); } }))} className="flex flex-col gap-4 pb-20">
      <PageHeader title="Platform settings" description="Defaults that apply to every business on the platform." />
      <FormError message={save.error?.message} />
      <div className="grid grid-cols-2 items-start gap-4 max-lg:grid-cols-1">
        <Card><CardHeader title="General" /><CardBody className="flex flex-col gap-4">
          <FormField label="Platform name" error={errors.platformName?.message}>{(p) => <Input {...p} {...register('platformName')} />}</FormField>
          <FormField label="Support email" error={errors.supportEmail?.message} hint="Shown to business users on error screens">{(p) => <Input type="email" {...p} {...register('supportEmail')} />}</FormField>
          <FormField label="Default customer language" error={errors.defaultLanguage?.message}>{(p) => <Select {...p} {...register('defaultLanguage')}><option>English</option><option>Hindi</option><option>Marathi</option><option>Gujarati</option></Select>}</FormField>
        </CardBody></Card>
        <Card><CardHeader title="Security & data" /><CardBody className="flex flex-col gap-2">
          <Controller control={control} name="enforceMfa" render={({ field }) => <ToggleRow id="mfa" label="Require two-step verification" hint="All users must set up MFA before their next sign-in" checked={!!field.value} onChange={field.onChange} />} />
          <Controller control={control} name="allowWhatsApp" render={({ field }) => <ToggleRow id="wa" label="Allow WhatsApp messaging" hint="Businesses may send template messages (simulated in prototype)" checked={!!field.value} onChange={field.onChange} />} />
          <div className="grid grid-cols-2 gap-4 pt-2 max-sm:grid-cols-1">
            <FormField label="Session timeout (minutes)" error={errors.sessionTimeoutMinutes?.message}>{(p) => <Input type="number" inputMode="numeric" {...p} {...register('sessionTimeoutMinutes', { valueAsNumber: true })} />}</FormField>
            <FormField label="Keep data for (days)" error={errors.dataRetentionDays?.message} hint="90 – 3,650">{(p) => <Input type="number" inputMode="numeric" {...p} {...register('dataRetentionDays', { valueAsNumber: true })} />}</FormField>
          </div>
        </CardBody></Card>
      </div>
      {/* Sticky save bar appears only when there are unsaved changes. */}
      {isDirty && (
        <div role="region" aria-label="Unsaved changes" className="fixed inset-x-0 bottom-0 z-20 border-t border-default bg-raised/95 px-4 py-3 shadow-lg backdrop-blur max-md:bottom-[60px]">
          <div className="mx-auto flex max-w-[var(--fms-content-max)] items-center justify-end gap-2">
            <span className="mr-auto text-sm text-fg-secondary">You have unsaved changes</span>
            <Button variant="secondary" onClick={() => reset(q.data)}>Discard</Button>
            <Button type="submit" loading={save.isPending}>Save changes</Button>
          </div>
        </div>
      )}
    </form>
  );
}
