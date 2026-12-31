/** Amuwa's own people: who may open the Super Admin, and which clients they work on. */
import { useState } from 'react';
import { env } from '@/lib/env';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { TEAM_ACCESS, teamMemberSchema, type TeamAccess, type TeamMember, type TeamMemberInput } from '@fms/shared/billing';
import { useAmuwaTeam, useAmuwaTeamChange, useBusinesses } from '@/data/queries';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/controls';
import { Avatar, confirmAction, ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { FormError, FormField } from '@/components/ui/form';
import { UserPlus } from '@/components/ui/icons';
import { Input, Select } from '@/components/ui/input';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/overlay';
import { PageHeader } from '@/components/ui/page-header';
import { UserStatusPill } from '@/components/domain/PlatformPills';
import { SimulatedBadge } from '@/components/domain/StatusPill';
import { onField } from './ClientBilling';

const TONE = { full: 'ai', billing: 'info', projects: 'accent' } as const;
const levels = Object.entries(TEAM_ACCESS) as [TeamAccess, (typeof TEAM_ACCESS)[TeamAccess]][];

export function AmuwaTeamPage() {
  const q = useAmuwaTeam();
  const clients = useBusinesses();
  const [open, setOpen] = useState<TeamMember | 'new' | null>(null);
  const setStatus = useAmuwaTeamChange((t, v: { id: string; status: 'active' | 'disabled' }) => t.update(v.id, { status: v.status }));
  const names = (m: TeamMember) => m.access !== 'projects' ? 'All clients' : m.clientIds.map((id) => clients.data?.find((c) => c.id === id)?.name).filter(Boolean).join(', ') || 'No clients yet';
  const change = async (m: TeamMember, status: 'active' | 'disabled') => {
    if (status === 'disabled' && !(await confirmAction({ title: `Remove ${m.name}’s access?`, body: 'They can no longer open Amuwa’s control panel. You can give access back later.', confirmLabel: 'Remove access' }))) return;
    setStatus.mutate({ id: m.id, status }, { onSuccess: () => toast({ tone: 'success', title: status === 'disabled' ? `${m.name}’s access removed` : `${m.name} has access again` }), onError: (e) => toast({ tone: 'error', title: 'Couldn’t change access', body: e.message }) });
  };

  return (
    <div className="fms-page">
      <PageHeader title="Amuwa team" description={<>Your own people and the clients they work on. <SimulatedBadge label="Demo people" /></>} actions={<Button onClick={() => setOpen('new')}><UserPlus />Add team member</Button>} />
      <ul className="grid grid-cols-3 gap-3 max-md:grid-cols-1" aria-label="What each access level can do">
        {levels.map(([k, a]) => <li key={k} className="rounded-lg border border-default bg-surface p-3.5"><Badge tone={TONE[k]}>{a.label}</Badge><p className="mt-2 text-xs text-fg-secondary">{a.can}</p></li>)}
      </ul>
      {q.isError ? <ErrorState body={q.error.message} onRetry={() => q.refetch()} /> : !q.data ? <Skeleton className="h-72" /> : (
        <Card>
          <ul className="divide-y divide-subtle" aria-label="Team members">
            {q.data.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-3 px-5 py-3 max-sm:px-4">
                <Avatar name={m.name} />
                <span className="min-w-0 flex-1 basis-52"><span className="block truncate text-sm font-semibold text-fg">{m.name}</span><span className="block truncate text-xs text-fg-muted">{m.email}</span><span className="block text-xs text-fg-secondary">{names(m)}</span></span>
                <span className="flex flex-wrap gap-1.5"><Badge tone={TONE[m.access]}>{TEAM_ACCESS[m.access].label}</Badge><UserStatusPill status={m.status} /></span>
                <span className="flex gap-1">
                  {m.status !== 'disabled' && <Button size="sm" variant="ghost" aria-label={`Edit ${m.name}`} onClick={() => setOpen(m)}>Edit</Button>}
                  <Button size="sm" variant="ghost" aria-label={`${m.status === 'disabled' ? 'Give access back' : 'Remove access'}: ${m.name}`} disabled={setStatus.isPending} onClick={() => change(m, m.status === 'disabled' ? 'active' : 'disabled')}>{m.status === 'disabled' ? 'Give access back' : 'Remove access'}</Button>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>{open && <MemberDialog member={open === 'new' ? null : open} onDone={() => setOpen(null)} />}</Dialog>
    </div>
  );
}

function MemberDialog({ member, onDone }: { member: TeamMember | null; onDone: () => void }) {
  const clients = useBusinesses();
  const [banner, setBanner] = useState<string | null>(null);
  const save = useAmuwaTeamChange((t, v: TeamMemberInput) => (member ? t.update(member.id, { access: v.access, clientIds: v.clientIds }) : t.add(v)));
  const { register, control, handleSubmit, setError, watch, formState: { errors } } = useForm<TeamMemberInput>({
    resolver: zodResolver(teamMemberSchema), defaultValues: member ? { name: member.name, email: member.email, access: member.access, clientIds: member.clientIds } : { name: '', email: '', access: 'projects', clientIds: [] },
  });
  const access = watch('access');
  return (
    <DialogContent title={member ? `Edit ${member.name}` : 'Add team member'} description={member ? member.email : env.data === 'api' ? 'They get an e-mail to choose a password, and set up the second code when they first sign in.' : 'Demo only: no email is sent.'}
      footer={<><DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose><Button type="submit" form="member" loading={save.isPending}>{member ? 'Save' : 'Add team member'}</Button></>}>
      <form id="member" noValidate className="flex flex-col gap-4" onSubmit={handleSubmit((v) => save.mutate(v, { onSuccess: () => { toast({ tone: 'success', title: member ? `${v.name} updated` : `${v.name} added` }); onDone(); }, onError: onField(setError, setBanner) }))}>
        <FormError message={banner} />
        {!member && <>
          <FormField label="Name" error={errors.name?.message}>{(p) => <Input autoComplete="off" {...p} {...register('name')} />}</FormField>
          <FormField label="Work email" error={errors.email?.message}>{(p) => <Input type="email" autoComplete="off" {...p} {...register('email')} />}</FormField>
        </>}
        <FormField label="Access" hint={TEAM_ACCESS[access].can} error={errors.access?.message}>{(p) => <Select {...p} {...register('access')}>{levels.map(([k, a]) => <option key={k} value={k}>{a.label}</option>)}</Select>}</FormField>
        {access === 'projects' && <Controller control={control} name="clientIds" render={({ field }) => (
          <fieldset>
            <legend className="text-sm font-semibold text-fg">Clients they work on</legend>
            <div className="mt-2 flex max-h-52 flex-col gap-2.5 overflow-y-auto">
              {(clients.data ?? []).map((c) => (
                <label key={c.id} className="flex items-center gap-2 text-sm text-fg-secondary"><Checkbox checked={field.value.includes(c.id)} onCheckedChange={(on) => field.onChange(on ? [...field.value, c.id] : field.value.filter((x) => x !== c.id))} />{c.name}</label>
              ))}
            </div>
          </fieldset>
        )} />}
      </form>
    </DialogContent>
  );
}
