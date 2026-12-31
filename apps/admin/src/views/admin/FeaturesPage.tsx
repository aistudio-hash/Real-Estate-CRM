/** Which client has which feature: Amuwa tries a new one first, then a few clients, then everyone. */
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { clientHas, FEATURES, featureRuleSchema, ROLLOUT, type FeatureRule, type FeatureRuleInput, type Rollout } from '@fms/shared/control';
import type { Business } from '@/data/types';
import { Link } from '@/lib/router';
import { useBusinesses, useFeatures, useSetFeature } from '@/data/queries';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Checkbox, Segmented } from '@/components/ui/controls';
import { ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { FormError } from '@/components/ui/form';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/overlay';
import { PageHeader } from '@/components/ui/page-header';
import { SimulatedBadge } from '@/components/domain/StatusPill';

const TONE = { amuwa: 'warning', chosen: 'info', everyone: 'success' } as const;
const ROLLOUTS = Object.keys(ROLLOUT) as Rollout[];

export function FeaturesPage() {
  const q = useFeatures(), clients = useBusinesses();
  const [open, setOpen] = useState<FeatureRule | null>(null);
  const error = q.error ?? clients.error;
  return (
    <div className="fms-page">
      <PageHeader title="Features" description={<>Try a new feature with one client, then open it for everyone. <SimulatedBadge label="Demo data" /></>} />
      <p className="text-sm text-fg-secondary">In this demo a switch hides the page and its menu link. Calls and messages that run by themselves are not stopped by it yet.</p>
      {error ? <ErrorState body={error.message} onRetry={() => { void q.refetch(); void clients.refetch(); }} /> : !q.data || !clients.data ? <Skeleton className="h-96" /> : (
        <Card>
          <ul className="divide-y divide-subtle" aria-label="Features">
            {q.data.map((r) => (
              <li key={r.feature} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4 max-sm:px-4">
                <span className="min-w-0 flex-1 basis-64">
                  <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-fg">{FEATURES[r.feature].label}<Badge tone={TONE[r.rollout]}>{ROLLOUT[r.rollout].label}</Badge></span>
                  <span className="mt-0.5 block text-sm text-fg-secondary">{FEATURES[r.feature].about}</span>
                  {r.rollout === 'chosen' && <span className="mt-0.5 block break-words text-xs text-fg-muted">{clients.data.filter((c) => r.clientIds.includes(c.id)).map((c) => c.name).join(', ')}</span>}
                </span>
                <Button size="sm" variant="secondary" aria-label={`Change who has ${FEATURES[r.feature].label}`} onClick={() => setOpen(r)}>Change</Button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>{open && <RuleDialog rule={open} clients={clients.data ?? []} onDone={() => setOpen(null)} />}</Dialog>
    </div>
  );
}

function RuleDialog({ rule, clients, onDone }: { rule: FeatureRule; clients: Business[]; onDone: () => void }) {
  const set = useSetFeature(), { label } = FEATURES[rule.feature];
  const { control, handleSubmit, watch, formState: { errors } } = useForm<FeatureRuleInput>({ resolver: zodResolver(featureRuleSchema), defaultValues: { rollout: rule.rollout, clientIds: rule.clientIds } });
  const rollout = watch('rollout'), picked = watch('clientIds');
  const losing = clients.filter((c) => clientHas(rule, c.id) && !clientHas({ ...rule, rollout, clientIds: picked }, c.id));
  return (
    <DialogContent title={`Who has ${label}?`} description={FEATURES[rule.feature].about}
      footer={<><DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose><Button type="submit" form="rule" loading={set.isPending}>Save</Button></>}>
      <form id="rule" noValidate className="flex flex-col gap-4" onSubmit={handleSubmit((input) => set.mutate({ feature: rule.feature, input }, { onSuccess: () => { toast({ tone: 'success', title: `${label}: ${ROLLOUT[input.rollout].label.toLowerCase()}`, body: 'Recorded in the audit log.' }); onDone(); } }))}>
        <FormError message={set.error?.message ?? errors.clientIds?.message} />
        <Controller control={control} name="rollout" render={({ field }) => <Segmented label="Who has it" value={field.value} onChange={field.onChange} className="self-start" options={ROLLOUTS.map((value) => ({ value, label: ROLLOUT[value].label }))} />} />
        <p className="text-sm text-fg-secondary">{ROLLOUT[rollout].about}.</p>
        {rollout === 'chosen' && <Controller control={control} name="clientIds" render={({ field }) => (
          <fieldset><legend className="text-sm font-semibold text-fg">Clients</legend>
            <div className="mt-2 flex max-h-52 flex-col gap-2.5 overflow-y-auto">{clients.map((c) => (
              <label key={c.id} className="flex items-center gap-2 text-sm text-fg-secondary"><Checkbox checked={field.value.includes(c.id)} onCheckedChange={(on) => field.onChange(on ? [...field.value, c.id] : field.value.filter((x) => x !== c.id))} />{c.name}</label>
            ))}</div>
          </fieldset>
        )} />}
        {!!losing.length && <p role="status" className="rounded-md bg-sunken px-3 py-2 text-sm text-fg">{losing.length === 1 ? losing[0].name : `${losing.length} clients`} can open it now and will lose it.</p>}
      </form>
    </DialogContent>
  );
}

/** One client's features, read-only: they are changed in one place. */
export function ClientFeatures({ businessId, mayChange }: { businessId: string; mayChange: boolean }) {
  const q = useFeatures();
  return (
    <Card>
      <CardHeader title="Features" description="What this client can open" action={mayChange && <Link to="/admin/features" className="text-sm font-semibold text-accent-subtle-fg">Change</Link>} />
      <CardBody>
        {q.isError ? <ErrorState body={q.error.message} onRetry={() => q.refetch()} /> : !q.data ? <Skeleton className="h-24" /> : (
          <ul className="flex flex-col gap-2.5">{q.data.map((r) => { const on = clientHas(r, businessId); return <li key={r.feature} className="flex items-center justify-between gap-3 text-sm text-fg">{FEATURES[r.feature].label}<Badge tone={on ? 'success' : 'neutral'}>{on ? 'On' : 'Off'}</Badge></li>; })}</ul>
        )}
      </CardBody>
    </Card>
  );
}
