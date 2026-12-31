/** Team management for one business: who is on the team, how busy they are, how new leads are shared, invites, and someone leaving. */
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { UserPlus } from '@/components/ui/icons';
import { useCancelInvite, useInvite, useSaveTeamSettings, useSetMemberActive, useTeamOverview } from '@/data/queries';
import { inviteSchema, teamSettingsSchema, type InviteInput, type TeamSettingsInput } from '@/data/schemas';
import { RepositoryError } from '@/data/repositories';
import type { AssignmentRule, TeamOverview, User } from '@/data/types';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Segmented } from '@/components/ui/controls';
import { Avatar, ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { FormError, FormField } from '@/components/ui/form';
import { Input, Select } from '@/components/ui/input';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/overlay';
import { PageHeader } from '@/components/ui/page-header';
import { MfaPill, RoleBadge, UserStatusPill } from '@/components/domain/PlatformPills';
import { SimulatedBadge } from '@/components/domain/StatusPill';
import { env } from '@/lib/env';
import { actsAsBusinessAdmin, useSession } from '@/store/session';

// Real data: only the business admin invites people and changes how leads are shared; invites are queued and sent by a background job.
const real = env.data === 'api';

const RULES: Record<AssignmentRule, { label: string; hint: string }> = {
  round_robin: { label: 'Take turns', hint: 'Each new lead goes to the next person in line who is under the limit.' },
  by_project: { label: 'By project', hint: 'Each project has an owner; its leads go to them.' },
  manual: { label: 'Manually', hint: 'New leads wait in “Unassigned” until someone picks an owner.' },
};
// Real data: projects have no owner yet, so "By project" is not offered; where it was saved, people take turns.
const OFFERED = (Object.keys(RULES) as AssignmentRule[]).filter((k) => !real || k !== 'by_project');
// Team members are matched to lead owners by name in the demo data (users and executives are separate lists).
const EXEC_BY_NAME: Record<string, string> = { 'Kavya Rao': 'e1', 'Siddharth Pawar': 'e2', 'Neha Gupta': 'e3' };

export function TeamPage() {
  const q = useTeamOverview();
  const [inviting, setInviting] = useState(false);
  const invite = useInvite();
  const canInvite = useSession((st) => !real || actsAsBusinessAdmin(st));
  const full = !!q.data && placesUsed(q.data) >= q.data.places;
  return (
    <div className="fms-page">
      <PageHeader title="Team" description={<>Who works on leads and how new leads are shared. <SimulatedBadge label="Invites not sent" /></>}
        actions={canInvite && <Button disabled={full} onClick={() => setInviting(true)}><UserPlus />Invite person</Button>} />
      {q.isError ? <ErrorState body={q.error.message} onRetry={() => q.refetch()} /> : !q.data ? <Skeleton className="h-96" /> : (
        <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-start gap-5 max-lg:grid-cols-1">
          <Members t={q.data} canChange={canInvite} />
          <Assignment key={JSON.stringify(q.data.settings)} t={q.data} />
        </div>
      )}
      <Dialog open={inviting} onOpenChange={setInviting}>{inviting && <InviteDialog invite={invite} onDone={() => setInviting(false)} />}</Dialog>
    </div>
  );
}

const isInvite = (m: User) => m.status === 'invite_waiting' || m.status === 'invite_failed';
/** Places in use, as the database counts them: people who are on, and invites still in the queue. */
export const placesUsed = (t: TeamOverview) => t.members.filter((m) => m.status !== 'disabled' && m.status !== 'invite_failed').length;

function Members({ t, canChange }: { t: TeamOverview; canChange: boolean }) {
  const me = useSession((st) => st.session?.userId);
  const cancel = useCancelInvite(), setActive = useSetMemberActive();
  const [leaving, setLeaving] = useState<User | null>(null);
  const failed = (e: Error) => toast({ tone: 'error', title: 'Couldn’t do that', body: e.message });
  const left = t.places - placesUsed(t);
  return (
    <Card>
      <CardHeader title={`${placesUsed(t)} of ${t.places} places used`} description={`${left > 0 ? `${left} left.` : 'Turn someone off to free a place, or ask Amuwa for more.'} Open leads against the limit of ${t.settings.maxOpenLeads} per person${real ? '' : ' (sample data)'}`} />
      <ul className="flex flex-col divide-y divide-subtle px-5 pb-2 max-sm:px-4">
        {t.members.map((m) => {
          const open = t.openLeads[m.id] ?? t.openLeads[EXEC_BY_NAME[m.name] ?? ''] ?? 0;
          return (
            <li key={m.id} className="flex flex-wrap items-center gap-3 py-3">
              <Avatar name={m.name} />
              <div className="min-w-0 flex-1 basis-40">
                <p className="font-semibold text-fg">{m.name}</p>
                <p className="truncate text-sm text-fg-muted">{m.email} · active {m.lastActive}</p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5"><RoleBadge role={m.role} /><UserStatusPill status={m.status} /><MfaPill on={m.mfaEnabled} /></div>
              {m.status === 'active' && (
                <div className="flex w-40 items-center gap-2 max-sm:w-full" title={`${open} open leads`}>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-sunken" aria-hidden><span className="block h-full rounded-full bg-[var(--fms-chart-1)]" style={{ width: `${Math.min(100, (open / t.settings.maxOpenLeads) * 100)}%`, minWidth: open ? 4 : 0 }} /></span>
                  <span className="tabular text-sm text-fg-secondary">{open} open</span>
                </div>
              )}
              {canChange && m.id !== me && (isInvite(m)
                ? <Button size="sm" variant="ghost" aria-label={`Cancel the invite for ${m.name}`} disabled={cancel.isPending} onClick={() => cancel.mutate(m.id, { onError: failed })}>Cancel invite</Button>
                : m.status === 'disabled'
                  ? <Button size="sm" variant="ghost" aria-label={`Turn on ${m.name}`} disabled={setActive.isPending || left < 1} onClick={() => setActive.mutate({ id: m.id, active: true, leadsTo: '' }, { onSuccess: () => toast({ tone: 'success', title: `${m.name} can sign in again` }), onError: failed })}>Turn on</Button>
                  : <Button size="sm" variant="ghost" aria-label={`Turn off ${m.name}`} onClick={() => setLeaving(m)}>Turn off</Button>)}
            </li>
          );
        })}
      </ul>
      <Dialog open={!!leaving} onOpenChange={(o) => { if (!o) setLeaving(null); }}>{leaving && <LeavingDialog person={leaving} team={t.members} onDone={() => setLeaving(null)} />}</Dialog>
    </Card>
  );
}

function LeavingDialog({ person, team, onDone }: { person: User; team: User[]; onDone: () => void }) {
  const setActive = useSetMemberActive();
  const [to, setTo] = useState('');
  return (
    <DialogContent size="sm" title={`Turn off ${person.name}?`} description="They can no longer sign in or see any lead. Nothing is deleted, and you can turn them on again."
      footer={<><DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose>
        <Button variant="destructive" loading={setActive.isPending} onClick={() => setActive.mutate({ id: person.id, active: false, leadsTo: to }, {
          onSuccess: ({ moved }) => { onDone(); toast({ tone: 'success', title: `${person.name} is turned off`, body: moved ? `${moved} lead${moved === 1 ? '' : 's'} moved to ${team.find((m) => m.id === to)?.name ?? 'Unassigned'}` : undefined }); },
        })}>Turn off</Button></>}>
      <div className="flex flex-col gap-4">
        <FormError message={setActive.error?.message} />
        <FormField label="Give their leads, visits and tasks to">{(a) => (
          <Select {...a} value={to} onChange={(e) => setTo(e.target.value)}><option value="">Nobody yet (Unassigned)</option>
            {team.filter((m) => m.id !== person.id && (m.status === 'active' || m.status === 'invited')).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select>
        )}</FormField>
      </div>
    </DialogContent>
  );
}

function Assignment({ t }: { t: TeamOverview }) {
  const save = useSaveTeamSettings();
  const canEdit = useSession((st) => !real || actsAsBusinessAdmin(st));
  const { register, control, handleSubmit, watch, formState: { errors, isDirty } } = useForm<TeamSettingsInput>({ resolver: zodResolver(teamSettingsSchema), defaultValues: { ...t.settings, rule: OFFERED.includes(t.settings.rule) ? t.settings.rule : 'round_robin' } });
  const rule = watch('rule');
  return (
    <Card>
      <CardHeader title="Sharing new leads" />
      <CardBody>
        <form noValidate className="flex flex-col gap-4" onSubmit={handleSubmit((v) => save.mutate(v, {
          onSuccess: () => toast({ tone: 'success', title: 'Lead sharing saved', body: RULES[v.rule].label }),
          onError: (e) => toast({ tone: 'error', title: 'Couldn’t save', body: e.message }),
        }))}>
          <Controller control={control} name="rule" render={({ field }) => (
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-semibold text-fg">New leads are shared</span>
              <Segmented label="How new leads are shared" value={field.value} onChange={field.onChange} options={OFFERED.map((k) => ({ value: k, label: RULES[k].label }))} />
              <p className="text-xs text-fg-muted">{RULES[rule].hint}</p>
            </div>
          )} />
          <FormField label="Most open leads per person" hint="Above this, the person is skipped until they close some" error={errors.maxOpenLeads?.message} className={cn(rule === 'manual' && 'opacity-60')}>
            {(a) => <Input {...a} type="number" inputMode="numeric" className="w-32" {...register('maxOpenLeads', { valueAsNumber: true })} />}
          </FormField>
          {real && <p className="text-xs text-fg-muted">Saved for your business. Leads that arrive on their own are shared this way. When you add a lead by hand, you pick its owner.</p>}
          {canEdit ? <Button type="submit" variant="secondary" className="self-start" disabled={!isDirty} loading={save.isPending}>Save</Button>
            : <p className="text-xs text-fg-muted">Only the business admin can change this.</p>}
        </form>
      </CardBody>
    </Card>
  );
}

/** Also used by the Super Admin to add someone to a client's team. */
export function InviteDialog({ invite, onDone }: { invite: Pick<ReturnType<typeof useInvite>, 'mutateAsync' | 'isPending'>; onDone: () => void }) {
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, setError, formState: { errors } } = useForm<InviteInput>({ resolver: zodResolver(inviteSchema), defaultValues: { name: '', email: '', role: 'sales_executive' } });
  const onSubmit = handleSubmit(async (v) => {
    setFormError(null);
    try { await invite.mutateAsync(v); toast({ tone: 'success', title: real ? 'Invite queued' : 'Invite ready', body: real ? `${v.email} · the e-mail goes out in a minute or two` : `${v.email} · simulated, no e-mail sent` }); onDone(); }
    catch (e) { if (e instanceof RepositoryError && e.field) setError(e.field as keyof InviteInput, { message: e.message }); else setFormError((e as Error).message); }
  });
  return (
    <DialogContent title="Invite someone to the team" description={`They get an e-mail link to set a password and two-step verification${real ? '.' : ' (simulated).'}`}
      footer={<><Button variant="secondary" onClick={onDone}>Cancel</Button><Button type="submit" form="invite-form" loading={invite.isPending}>Send invite</Button></>}>
      <form id="invite-form" noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <FormError message={formError} />
        <FormField label="Name" error={errors.name?.message}>{(a) => <Input {...a} autoComplete="off" {...register('name')} />}</FormField>
        <FormField label="Work e-mail" error={errors.email?.message}>{(a) => <Input {...a} type="email" autoComplete="off" {...register('email')} />}</FormField>
        <FormField label="Role" hint="Admins change settings; managers see the whole team; executives see their own leads" error={errors.role?.message}>
          {(a) => <Select {...a} {...register('role')}><option value="sales_executive">Sales executive</option><option value="sales_manager">Sales manager</option><option value="business_admin">Business admin</option></Select>}
        </FormField>
      </form>
    </DialogContent>
  );
}
