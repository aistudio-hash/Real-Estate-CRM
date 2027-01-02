import { useState } from 'react';
import { stopActingIfAny } from '@/components/shell/ActingBanner';
import { Link, useNavigate, useParams, useSearchParams } from '@/lib/router';
import { ArrowRightLeft, Lock, LockOpen } from 'lucide-react';
import { Bot, House, UserPlus, Users } from '@/components/ui/icons';
import { useAccounts, useAddUser, useBusiness, useInviteAdmin, useOpenInvites, useProjects, useSetBusinessStatus, useUsers } from '@/data/queries';
import { RepositoryError } from '@/data/repositories';
import { isConnected } from '@/data/connected';
import { env } from '@/lib/env';
import { formatCount, formatDay, formatINR } from '@/lib/format';
import { amuwaAccess, seesClient, useSession } from '@/store/session';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/controls';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/overlay';
import { Avatar, EmptyState, ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { FormError, FormField } from '@/components/ui/form';
import { MetricCard } from '@/components/ui/metric-card';
import { PageHeader } from '@/components/ui/page-header';
import { BusinessStatusPill, HealthPill, MfaPill, ProjectStatusPill, RoleBadge, UserStatusPill } from '@/components/domain/PlatformPills';
import { InviteDialog } from '@/views/workspace/TeamPage';
import { ClientBilling, rupees } from './ClientBilling';
import { ClientFeatures } from './FeaturesPage';
import { ClientLook } from './ClientLook';
import { ClientMessaging } from './ClientMessaging';
import { SetupAnswers } from './OnboardingPage';
import { ClientWork } from './WorkPage';

const TABS = ['overview', 'users', 'projects', ...(isConnected('billing') ? ['billing'] : []), ...(isConnected('work') ? ['work', 'setup'] : []), ...(isConnected('messaging') ? ['messages'] : [])];

export function BusinessDetailPage() {
  const { id = '' } = useParams();
  const q = useBusiness(id);
  const bills = useSession((s) => amuwaAccess(s) === 'billing'); // billing people get no people or projects of a client
  const users = useUsers(id, !bills);
  const projects = useProjects(id, !bills);
  const setStatus = useSetBusinessStatus();
  const enterBusiness = useSession((s) => s.enterBusiness);
  const navigate = useNavigate();
  const [confirm, setConfirm] = useState(false);
  const [reason, setReason] = useState('');
  const accounts = useAccounts();
  const addUser = useAddUser(id);
  const [adding, setAdding] = useState(false);
  const [params, setParams] = useSearchParams();

  const access = useSession(amuwaAccess), mine = useSession((s) => seesClient(s, id)), money = isConnected('billing') && access !== 'projects', work = isConnected('work') && access !== 'billing';
  if (q.isPending) return <Skeleton className="h-96" />;
  if (q.isError) return <ErrorState body={q.error.message} onRetry={() => q.refetch()} />;
  const b = q.data;
  if (!b || !mine) return <Card><EmptyState title="Business not found" body="It may have been removed." action={<Link to="/admin/businesses" className="text-sm font-semibold text-accent-subtle-fg">Back to businesses</Link>} /></Card>;
  const suspending = b.status === 'active';
  const late = accounts.data?.find((a) => a.businessId === b.id)?.balance;
  const askAccess = () => { if (suspending && late?.overdue) setReason(`Payment late: ${rupees(late.overdue)}, ${late.daysLate} days`); setConfirm(true); };

  return (
    <div className="fms-page">
      <PageHeader crumbs={[{ label: 'Businesses', to: '/admin/businesses' }]}
        title={<span className="flex flex-wrap items-center gap-3">{b.name}<BusinessStatusPill status={b.status} /></span>}
        description={`${b.legalName} · ${b.city}`}
        actions={<>
          {access !== 'billing' && <Button variant="secondary" disabled={!suspending} onClick={async () => { if (!(await stopActingIfAny())) return; enterBusiness(b.id); navigate('/'); }}><ArrowRightLeft />Open workspace</Button>}
          {access === 'full' && <Button variant={suspending ? 'destructive' : 'primary'} onClick={askAccess}>{suspending ? <><Lock />Stop access</> : <><LockOpen />Restore access</>}</Button>}
        </>} />

      {b.health !== 'healthy' && b.status === 'active' && <div className="flex flex-wrap items-center gap-3 rounded-md border border-default bg-surface p-3 text-sm"><HealthPill health={b.health} /><span className="text-fg-secondary">{b.healthNote}</span></div>}

      <section className="metric-strip" aria-label="Business numbers">
        <MetricCard icon={<Users />} tone="info" label="Users" value={b.users} />
        <MetricCard icon={<House />} label="Projects" value={b.projects} />
        <MetricCard icon={<UserPlus />} tone="success" label="Leads this month" value={formatCount(b.leadsThisMonth)} />
        <MetricCard icon={<Bot />} tone="ai" label="AI minutes" value={env.data === 'api' ? '—' : formatCount(b.aiMinutesThisMonth)} />
      </section>

      <Tabs value={TABS.find((t) => t === params.get('tab') && (t !== 'billing' || money) && ((t !== 'work' && t !== 'setup') || work) && (!['users', 'projects', 'messages'].includes(t) || access !== 'billing')) ?? 'overview'} onValueChange={(tab) => setParams({ tab })}>
        <TabsList aria-label="Business sections"><TabsTrigger value="overview">Overview</TabsTrigger>{access !== 'billing' && <><TabsTrigger value="users">Users</TabsTrigger><TabsTrigger value="projects">Projects</TabsTrigger></>}{money && <TabsTrigger value="billing">Billing</TabsTrigger>}{work && <><TabsTrigger value="work">Tasks & updates</TabsTrigger><TabsTrigger value="setup">Set-up answers</TabsTrigger></>}{access !== 'billing' && isConnected('messaging') && <TabsTrigger value="messages">WhatsApp &amp; e-mail</TabsTrigger>}</TabsList>
        <TabsContent value="overview" className="mt-4">
          <Card><CardHeader title="Details" /><CardBody>
            <dl className="grid grid-cols-3 gap-x-6 gap-y-4 text-sm max-md:grid-cols-2 max-sm:grid-cols-1">
              {([['Owner', b.ownerName], ['Owner email', b.ownerEmail], ['Created', formatDay(b.createdAt)], ['City', b.city], ['Languages', b.languages.join(', ')]] as const).map(([k, v]) => (
                <div key={k}><dt className="text-xs text-fg-muted">{k}</dt><dd className="mt-0.5 break-words font-medium text-fg">{v}</dd></div>
              ))}
            </dl>
          </CardBody></Card>
          {isConnected('features') && access !== 'billing' && <div className="mt-4 grid grid-cols-2 items-start gap-4 max-lg:grid-cols-1">
            {access === 'full' && <ClientLook businessId={b.id} />}
            <ClientFeatures businessId={b.id} mayChange={access === 'full'} />
          </div>}
        </TabsContent>
        {money && <TabsContent value="billing" className="mt-4"><ClientBilling business={b} onAccess={access === 'full' ? askAccess : undefined} /></TabsContent>}
        {work && <TabsContent value="work" className="mt-4"><ClientWork businessId={b.id} /></TabsContent>}
        {access !== 'billing' && isConnected('messaging') && <TabsContent value="messages" className="mt-4"><ClientMessaging businessId={b.id} name={b.name} /></TabsContent>}
        {work && <TabsContent value="setup" className="mt-4"><SetupAnswers businessId={b.id} /></TabsContent>}
        <TabsContent value="users" className="mt-4">
          {/* Real people get an invite by e-mail; the demo adds them to the list below. */}
          {env.data === 'api' && access === 'full' && <Invites businessId={b.id} owner={{ name: b.ownerName, email: b.ownerEmail }} active={suspending} />}
          <Card>
            {env.data !== 'api' && <CardHeader title="Team members" description="Everyone at this client who can sign in" action={access === 'full' && <Button size="sm" onClick={() => setAdding(true)}>Add team member</Button>} className="pb-3" />}
            {!users.data ? <Skeleton className="m-4 h-40" /> : users.data.length === 0 ? <EmptyState title="No users yet" /> : (
              <ul className="divide-y divide-subtle">
                {users.data.map((u) => (
                  <li key={u.id} className="flex flex-wrap items-center gap-3 px-5 py-3 max-sm:px-4">
                    <Avatar name={u.name} size="sm" />
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-fg">{u.name}</span><span className="block truncate text-xs text-fg-muted">{u.email}</span></span>
                    <span className="flex flex-wrap gap-1.5"><RoleBadge role={u.role} /><MfaPill on={u.mfaEnabled} /><UserStatusPill status={u.status} /></span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </TabsContent>
        <TabsContent value="projects" className="mt-4">
          <Card>
            {!projects.data ? <Skeleton className="m-4 h-40" /> : projects.data.length === 0 ? <EmptyState title="No projects in the demo data" body="Projects created inside this workspace will appear here." /> : (
              <ul className="divide-y divide-subtle">
                {projects.data.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center gap-3 px-5 py-3 max-sm:px-4">
                    <span className="size-9 shrink-0 rounded-md" style={{ background: `hsl(${p.hue} 28% 42%)` }} aria-hidden />
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-fg">{p.name}</span><span className="block text-xs text-fg-muted">{p.locality} · from {formatINR(p.startingPrice)}</span></span>
                    <ProjectStatusPill status={p.status} resale={p.kind === 'resale'} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={adding} onOpenChange={setAdding}>{adding && <InviteDialog invite={addUser} onDone={() => setAdding(false)} />}</Dialog>
      <Dialog open={confirm} onOpenChange={(o) => { setConfirm(o); if (!o) setReason(''); }}>
        <DialogContent size="sm" title={suspending ? `Stop access for ${b.name}?` : `Restore access for ${b.name}?`}
          description={suspending ? 'All its users are signed out and can’t sign in. AI calls and messages stop. Data is kept, and new leads are still saved.' : `${late?.overdue ? `${rupees(late.overdue)} is still late. ` : ''}Its people can sign in again${b.leadsWaiting ? ` and find ${formatCount(b.leadsWaiting)} new leads` : ''}. Messages and AI calls start again.`}
          footer={<>
            <DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose>
            <Button variant={suspending ? 'destructive' : 'primary'} loading={setStatus.isPending} disabled={suspending && reason.trim().length < 5}
              onClick={() => setStatus.mutate({ id: b.id, status: suspending ? 'suspended' : 'active', reason }, {
                onSuccess: () => { setConfirm(false); setReason(''); toast({ tone: suspending ? 'info' : 'success', title: suspending ? `Access stopped for ${b.name}` : `Access restored for ${b.name}`, body: 'Recorded in the audit log.' }); },
              })}>{suspending ? 'Stop access' : 'Restore access'}</Button>
          </>}>
          {suspending && <FormField label="Reason" hint="Required · at least 5 characters · shown in the audit log">{(p) => <Input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Unpaid invoice for November" {...p} />}</FormField>}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Invites that have not gone out, and inviting the business's admin (again). */
function Invites({ businessId, owner, active }: { businessId: string; owner: { name: string; email: string }; active: boolean }) {
  const q = useOpenInvites(businessId), invite = useInviteAdmin();
  const [form, setForm] = useState<{ name: string; email: string } | null>(null);
  const wrong = (f: string) => invite.error instanceof RepositoryError && invite.error.field === f ? invite.error.message : undefined;
  return (
    <div className="mb-4 flex flex-col gap-3">
      <Button variant="secondary" className="self-start" disabled={!active} onClick={() => { invite.reset(); setForm(owner); }}><UserPlus />Invite an admin</Button>
      {q.isError && <ErrorState body={q.error.message} onRetry={() => q.refetch()} />}
      {!!q.data?.length && <Card><ul className="divide-y divide-subtle" aria-label="Invites not sent yet">{q.data.map((i) => (
        <li key={i.id} className="flex flex-wrap items-center gap-3 px-5 py-3 max-sm:px-4">
          <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-fg">{i.name}</span><span className="block truncate text-xs text-fg-muted">{i.email}{i.error && ` · ${i.error}`}</span></span>
          <UserStatusPill status={i.status === 'failed' ? 'invite_failed' : 'invite_waiting'} />
        </li>
      ))}</ul></Card>}
      <Dialog open={!!form} onOpenChange={(o) => { if (!o) setForm(null); }}>{form && (
        <DialogContent size="sm" title="Invite an admin" description="They get an e-mail to set a password, then see only this business."
          footer={<><DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose><Button type="submit" form="invite-admin" loading={invite.isPending}>Send invite</Button></>}>
          <form id="invite-admin" noValidate className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); invite.mutate({ businessId, input: form }, { onSuccess: () => { setForm(null); toast({ tone: 'success', title: 'Invite queued', body: `${form.email} · the e-mail goes out in a minute or two` }); } }); }}>
            <FormError message={invite.error && !wrong('name') && !wrong('email') ? invite.error.message : null} />
            <FormField label="Name" error={wrong('name')}>{(p) => <Input {...p} autoComplete="off" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}</FormField>
            <FormField label="Work e-mail" error={wrong('email')}>{(p) => <Input {...p} type="email" autoComplete="off" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />}</FormField>
          </form>
        </DialogContent>
      )}</Dialog>
    </div>
  );
}
