/**
 * Unified inbox — WhatsApp, SMS, email and website chat in one place. All messaging is simulated:
 * replies are stored locally with status "Simulated · not sent".
 *   desktop ≥1280: conversations | thread | lead context
 *   tablet: conversations | thread (lead context in a sheet)
 *   phone: conversations, then the thread full-screen (/inbox/:threadId)
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from '@/lib/router';
import * as D from '@radix-ui/react-dialog';
import { ArrowLeft, Check, CheckCheck, Info, Languages, Sparkles, X } from 'lucide-react';
import { Bot, Clock, FileText, Inbox, Phone, Send } from '@/components/ui/icons';
import { useLeads, useMessages, useProjects, useSendReply, useTeam, useTemplates, useThreadAction, useThreads } from '@/data/queries';
import type { ThreadQuery } from '@/data/repositories';
import { RepositoryError } from '@/data/repositories';
import { STAGES } from '@/data/stages';
import type { Channel, Lead, Message, MessageTemplate, Thread } from '@/data/types';
import { formatINRRange, formatWhen } from '@/lib/format';
import { langOf } from '@/lib/lang';
import { cn } from '@/lib/cn';
import { useViewport } from '@/lib/useMediaQuery';
import { useSession } from '@/store/session';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { SearchField, Select, Textarea } from '@/components/ui/input';
import { Segmented, Switch } from '@/components/ui/controls';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger, SheetContent } from '@/components/ui/overlay';
import { Avatar, EmptyState, ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { QualificationPill, SimulatedBadge } from '@/components/domain/StatusPill';
import { CHANNEL, ChannelBadge } from '@/components/domain/ChannelBadge';

/** Demo "AI suggested replies" — canned, labelled simulated. */
const SUGGESTION: Record<string, string> = {
  th1: 'जी हाँ, टावर A में 15वीं से 22वीं मंज़िल तक पार्क व्यू वाले 3 BHK उपलब्ध हैं। क्या मैं उपलब्धता भेजूँ?',
  th2: 'Thanks, Nikhil. I’ll check with our manager on the floor-rise charges and come back to you by tomorrow, 12:00.',
  th3: 'नमस्कार दीपक जी, 2 BHK ची कॉस्ट शीट सोबत पाठवत आहे.',
  th4: 'The all-inclusive cost (stamp duty, registration and GST) for the 2 BHK is shared in the price sheet. Shall I send it on WhatsApp?',
  th6: 'Of course — your parents are welcome. We’ll keep the sample flat ready for four guests on Saturday at 11:00.',
};

const VIEWS = [{ value: 'all', label: 'All' }, { value: 'unread', label: 'Unread' }, { value: 'mine', label: 'Mine' }, { value: 'unassigned', label: 'Unassigned' }] as const;

function hoursLeft(t: Thread) {
  if (t.channel !== 'whatsapp' || !t.windowEndsAt) return null;
  return (new Date(t.windowEndsAt).getTime() - Date.now()) / 36e5;
}

export function InboxPage() {
  const { threadId } = useParams();
  const navigate = useNavigate();
  const viewport = useViewport();
  const session = useSession((s) => s.session);
  const { data: team = [] } = useTeam();
  const me = team.find((t) => t.name === session?.name)?.id;
  const [view, setView] = useState<NonNullable<ThreadQuery['view']>>('all');
  const [channel, setChannel] = useState<Channel | 'all'>('all');
  const [search, setSearch] = useState('');
  const q = useThreads({ view, channel, search, me });
  const all = useThreads();
  const { data: leads = [] } = useLeads();
  const threads = q.data ?? [];
  const selected = all.data?.find((t) => t.id === threadId);
  const leadOf = (t?: Thread) => leads.find((l) => l.id === t?.leadId);

  // Wide screens always show a conversation; phones start on the list.
  const firstId = q.data?.[0]?.id;
  useEffect(() => {
    if (viewport !== 'mobile' && !threadId && firstId) navigate(`/inbox/${firstId}`, { replace: true });
  }, [viewport, threadId, firstId, navigate]);

  const unread = (all.data ?? []).reduce((n, t) => n + t.unread, 0);
  const showList = viewport !== 'mobile' || !threadId;
  const showThread = viewport !== 'mobile' || !!threadId;

  return (
    <div className="flex flex-col gap-3">
      {showList && (
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div><h2 className="text-xl font-semibold tracking-tight text-fg">Inbox</h2>
            <p className="text-sm text-fg-secondary">{unread} unread · WhatsApp, SMS, email and website chat <SimulatedBadge label="Messaging simulated" /></p></div>
        </div>
      )}
      <Card className={cn('flex min-h-0 overflow-hidden', 'h-[calc(100dvh-var(--fms-topbar-height)-9rem)] min-h-[480px] max-md:h-auto max-md:min-h-0 max-md:border-0 max-md:bg-transparent max-md:shadow-none')}>
        {showList && (
          <section aria-label="Conversations" className="flex w-[340px] shrink-0 flex-col border-r border-subtle max-lg:w-[300px] max-md:w-full max-md:border-0">
            <div className="space-y-2 border-b border-subtle p-3 max-md:px-0">
              <SearchField aria-label="Search conversations" placeholder="Search name or message" value={search} onChange={(e) => setSearch(e.target.value)} />
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1"><Segmented label="Show" value={view} onChange={setView} options={VIEWS.map((v) => ({ ...v }))} /></div>
              </div>
              <Select aria-label="Channel" value={channel} onChange={(e) => setChannel(e.target.value as Channel | 'all')}>
                <option value="all">All channels</option>{(Object.keys(CHANNEL) as Channel[]).map((c) => <option key={c} value={c}>{CHANNEL[c].label}</option>)}
              </Select>
            </div>
            {q.isError ? <div className="p-3"><ErrorState body={q.error.message} onRetry={() => q.refetch()} /></div>
              : q.isPending ? <div className="space-y-2 p-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16" />)}</div>
              : threads.length === 0 ? <EmptyState icon={<Inbox />} title="No conversations" body="Nothing matches these filters." className="m-3" />
              : (
                <ul className="flex-1 overflow-y-auto max-md:overflow-visible" data-testid="thread-list">
                  {threads.map((t) => <ThreadRow key={t.id} t={t} lead={leadOf(t)} active={t.id === threadId} />)}
                </ul>
              )}
          </section>
        )}
        {showThread && (selected
          ? <ThreadView key={selected.id} thread={selected} lead={leadOf(selected)} wide={viewport === 'desktop'} back={viewport === 'mobile'} />
          : <div className="grid flex-1 place-items-center p-6"><EmptyState icon={<Inbox />} title="Pick a conversation" body="Messages from every channel land here." /></div>)}
      </Card>
    </div>
  );
}

function ThreadRow({ t, lead, active }: { t: Thread; lead?: Lead; active: boolean }) {
  const name = lead?.customerName ?? 'Unknown';
  return (
    <li>
      <Link to={`/inbox/${t.id}`} aria-current={active ? 'true' : undefined}
        className={cn('flex gap-3 border-b border-subtle px-3 py-3 hover:bg-hover max-md:rounded-md max-md:border max-md:bg-surface max-md:mb-2', active && 'bg-selected')}>
        <Avatar name={name} size="sm" className="mt-0.5" />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className={cn('truncate text-sm', t.unread ? 'font-semibold text-fg' : 'font-medium text-fg-secondary')}>{name}</span>
            <ChannelBadge channel={t.channel} iconOnly />
            <span className="ml-auto shrink-0 text-xs text-fg-secondary"><time dateTime={t.lastAt}>{formatWhen(t.lastAt).replace('Today, ', '')}</time></span>
          </span>
          <span className="mt-0.5 flex items-center gap-2">
            <span lang={langOf(t.preview, lead?.language)} className={cn('truncate text-sm', t.unread ? 'text-fg' : 'text-fg-secondary')}>{t.preview}</span>
            {t.unread > 0 && <span className="ml-auto grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-accent px-1.5 text-xs font-semibold text-on-accent" aria-label={`${t.unread} unread`}>{t.unread}</span>}
          </span>
          {!t.assigneeId && <span className="mt-1 inline-block text-xs font-semibold text-warning">Unassigned</span>}
        </span>
      </Link>
    </li>
  );
}

function ThreadView({ thread, lead, wide, back }: { thread: Thread; lead?: Lead; wide: boolean; back: boolean }) {
  const msgs = useMessages(thread.id);
  const action = useThreadAction();
  const { data: team = [] } = useTeam();
  const [translate, setTranslate] = useState(true);
  const [contextOpen, setContextOpen] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const markedRef = useRef(false);
  useEffect(() => {
    if (thread.unread > 0 && !markedRef.current) { markedRef.current = true; action.mutate({ threadId: thread.id, action: 'read' }); }
  }, [thread.id, thread.unread, action]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [msgs.data?.length]);
  const left = hoursLeft(thread);
  const name = lead?.customerName ?? 'Unknown';

  return (
    <section aria-label={`Conversation with ${name}`} className="flex min-w-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col max-md:min-h-[calc(100dvh-var(--fms-topbar-height)-7rem)]">
        <header className="flex flex-col gap-2 border-b border-subtle px-4 py-3 max-md:px-0">
          <div className="flex min-w-0 items-center gap-2">
            {back && <Link to="/inbox" className={buttonVariants({ variant: 'ghost', size: 'icon-sm' })} aria-label="Back to conversations"><ArrowLeft /></Link>}
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-md font-semibold text-fg">{lead ? <Link to={`/leads/${lead.id}`} className="hover:underline">{name}</Link> : name}</h2>
              <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-fg-muted">
                <ChannelBadge channel={thread.channel} />
                {left !== null && (left > 0
                  ? <span className={cn('inline-flex items-center gap-1 whitespace-nowrap', left < 4 && 'font-semibold text-warning')}><Clock className="size-3.5" aria-hidden />Reply window: {Math.floor(left)} h left</span>
                  : <span className="inline-flex items-center gap-1 whitespace-nowrap font-semibold text-warning"><Clock className="size-3.5" aria-hidden />Window closed — templates only</span>)}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="mr-auto flex items-center gap-2 text-xs font-medium text-fg-secondary"><Languages className="size-4" aria-hidden />Translate<Switch checked={translate} onCheckedChange={setTranslate} aria-label="Show English translations" /></label>
            <Select aria-label="Assigned to" value={thread.assigneeId ?? ''} className="w-40"
              onChange={(e) => action.mutate({ threadId: thread.id, action: 'assign', ownerId: e.target.value || null }, { onSuccess: () => toast({ tone: 'success', title: 'Conversation assigned', body: team.find((t) => t.id === e.target.value)?.name ?? 'Unassigned' }) })}>
              <option value="">Unassigned</option>{team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
            <Button size="sm" variant="secondary" onClick={() => action.mutate({ threadId: thread.id, action: 'status', status: thread.status === 'closed' ? 'open' : 'closed' }, { onSuccess: () => toast({ tone: 'success', title: thread.status === 'closed' ? 'Reopened' : 'Marked done' }) })}>
              {thread.status === 'closed' ? 'Reopen' : <><Check />Done</>}
            </Button>
            {!wide && lead && <Button size="sm" variant="ghost" onClick={() => setContextOpen(true)}><Info />Lead</Button>}
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-4 py-4 max-md:px-0" role="log" aria-label="Messages" aria-live="polite" tabIndex={0} data-testid="messages">
          {msgs.isPending ? <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 w-2/3" />)}</div> : (
            <ol className="flex flex-col gap-3">
              {(msgs.data ?? []).map((m) => <Bubble key={m.id} m={m} lead={lead} translate={translate} />)}
            </ol>
          )}
          <div ref={endRef} />
        </div>
        <Composer thread={thread} lead={lead} windowOpen={left === null || left > 0} />
      </div>
      {wide && lead && <aside aria-label="Lead details" className="w-[300px] shrink-0 overflow-y-auto border-l border-subtle p-4"><LeadContext lead={lead} /></aside>}
      <D.Root open={contextOpen} onOpenChange={setContextOpen}>
        {contextOpen && lead && <SheetContent title={lead.customerName}><div className="overflow-y-auto p-5"><LeadContext lead={lead} hideName /></div></SheetContent>}
      </D.Root>
    </section>
  );
}

function Bubble({ m, lead, translate }: { m: Message; lead?: Lead; translate: boolean }) {
  const out = m.direction === 'out';
  return (
    <li className={cn('flex flex-col gap-1', out ? 'items-end' : 'items-start')}>
      <span className="flex items-center gap-1.5 text-xs text-fg-muted">
        {m.automated && <Bot className="size-3.5 text-ai" aria-label="Automated" />}{m.author} · <time dateTime={m.at}>{formatWhen(m.at)}</time>
      </span>
      <div className={cn('max-w-[78%] rounded-lg px-3.5 py-2.5 text-sm max-sm:max-w-[90%]', out ? 'rounded-tr-sm bg-accent-subtle text-fg' : 'rounded-tl-sm border border-subtle bg-surface text-fg')}>
        {m.template && <p className="mb-1 inline-flex items-center gap-1 text-xs font-semibold text-fg-secondary"><FileText className="size-3.5" aria-hidden />Template · {m.template}</p>}
        <p lang={langOf(m.body, lead?.language)} className="whitespace-pre-wrap break-words">{m.body}</p>
        {translate && m.translation && <p lang="en" className="mt-1.5 border-t border-default/60 pt-1.5 text-xs text-fg-secondary">{m.translation}</p>}
      </div>
      {out && (
        <span className="text-xs text-fg-muted">
          {m.status === 'simulated' ? <SimulatedBadge label="Simulated · not sent" /> : m.status === 'read' ? <span className="inline-flex items-center gap-1"><CheckCheck className="size-3.5 text-info" aria-hidden />Read</span> : m.status === 'delivered' ? <span className="inline-flex items-center gap-1"><Check className="size-3.5" aria-hidden />Delivered</span> : null}
        </span>
      )}
    </li>
  );
}

const fill = (tpl: MessageTemplate, lead?: Lead, projectName?: string) =>
  tpl.body.replace('{name}', lead?.customerName.split(' ')[0] ?? 'there').replace('{project}', projectName ?? 'our project').replace('{time}', '11:00').replace('{date}', '1 Jan');

function Composer({ thread, lead, windowOpen }: { thread: Thread; lead?: Lead; windowOpen: boolean }) {
  const [body, setBody] = useState('');
  const [tpl, setTpl] = useState<MessageTemplate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const send = useSendReply();
  const { data: templates = [] } = useTemplates();
  const { data: projects = [] } = useProjects();
  const projectName = projects.find((p) => p.id === lead?.projectId)?.name;
  const suggestion = SUGGESTION[thread.id];
  const usable = useMemo(() => templates.filter((t) => t.channel === thread.channel || thread.channel !== 'whatsapp'), [templates, thread.channel]);
  const locked = !windowOpen && !tpl;

  const submit = () => {
    setError(null);
    send.mutate({ threadId: thread.id, input: { body: tpl ? fill(tpl, lead, projectName) : body, templateId: tpl?.id } }, {
      onSuccess: () => { setBody(''); setTpl(null); toast({ tone: 'info', title: 'Reply saved (simulated)', body: 'Demo only — nothing was sent to the customer.' }); },
      onError: (e) => setError(e instanceof RepositoryError ? e.message : 'Couldn’t send. Try again.'),
    });
  };

  return (
    <div className="border-t border-subtle bg-surface p-3 max-md:sticky max-md:bottom-[60px] max-md:z-10 max-md:-mx-3 max-md:bg-page max-md:px-3">
      {suggestion && !tpl && !body && windowOpen && (
        <button type="button" onClick={() => setBody(suggestion)} className="mb-2 flex w-full items-start gap-2 rounded-md border border-ai-border border-dashed bg-ai-subtle/50 px-3 py-2 text-left text-sm hover:bg-ai-subtle">
          <Sparkles className="mt-0.5 size-4 shrink-0 text-ai" aria-hidden />
          <span className="min-w-0"><span className="block text-xs font-semibold text-ai">Suggested reply · AI, simulated — click to use</span><span lang={langOf(suggestion, lead?.language)} className="line-clamp-2 text-fg">{suggestion}</span></span>
        </button>
      )}
      {tpl && (
        <div className="mb-2 flex items-start gap-2 rounded-md border border-default bg-page px-3 py-2 text-sm">
          <FileText className="mt-0.5 size-4 shrink-0 text-fg-muted" aria-hidden />
          <span className="min-w-0 flex-1"><span className="block text-xs font-semibold text-fg-secondary">Template · {tpl.name}</span><span lang={langOf(tpl.body, tpl.language)} className="text-fg">{fill(tpl, lead, projectName)}</span></span>
          <Button size="icon-sm" variant="ghost" aria-label="Remove template" onClick={() => setTpl(null)}><X /></Button>
        </div>
      )}
      {!windowOpen && !tpl && <p className="mb-2 text-xs font-medium text-warning">More than 24 hours since the customer’s last message. WhatsApp allows only approved templates now.</p>}
      <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="flex items-end gap-2" aria-label="Reply">
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button type="button" variant="secondary" size="icon" aria-label="Insert a template"><FileText /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-72">
            <DropdownMenuLabel>Templates</DropdownMenuLabel><DropdownMenuSeparator />
            {usable.map((t) => (
              <DropdownMenuItem key={t.id} disabled={!t.approved} onSelect={() => { setTpl(t); setBody(''); setError(null); }}>
                <span className="min-w-0 flex-1 truncate">{t.name}</span><span className="text-xs text-fg-muted">{t.approved ? t.language : 'Awaiting approval'}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <div className="min-w-0 flex-1">
          <label htmlFor={`reply-${thread.id}`} className="sr-only">Message</label>
          <Textarea id={`reply-${thread.id}`} rows={1} value={body} disabled={locked || !!tpl}
            placeholder={locked ? 'Pick an approved template to restart the conversation' : tpl ? 'Sending the template above' : 'Write a reply…'}
            aria-invalid={error ? true : undefined} aria-describedby={error ? `reply-err-${thread.id}` : undefined}
            onChange={(e) => { setBody(e.target.value); setError(null); }}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit(); }}
            className="min-h-10 max-h-40" />
        </div>
        <Button type="submit" loading={send.isPending} aria-label="Send reply (simulated)"><Send /><span className="max-sm:hidden">Send</span></Button>
      </form>
      {error && <p id={`reply-err-${thread.id}`} role="alert" className="mt-1.5 text-xs font-medium text-error">{error}</p>}
    </div>
  );
}

function LeadContext({ lead, hideName }: { lead: Lead; hideName?: boolean }) {
  const { data: projects = [] } = useProjects();
  const { data: team = [] } = useTeam();
  return (
    <div className="space-y-4">
      {!hideName && <div className="flex items-center gap-3"><Avatar name={lead.customerName} /><div className="min-w-0"><p className="truncate font-semibold text-fg">{lead.customerName}</p><p className="text-xs text-fg-muted">{lead.phoneMasked}</p></div></div>}
      <div className="flex flex-wrap gap-2"><QualificationPill status={lead.qualification} /></div>
      <dl className="space-y-2.5 text-sm">
        {([['Stage', STAGES.find((s) => s.id === lead.stage)?.label], ['Project', projects.find((p) => p.id === lead.projectId)?.name], ['Looking for', lead.requirements.propertyType], ['Budget', formatINRRange(lead.requirements.budgetMin, lead.requirements.budgetMax)], ['Language', lead.language], ['Owner', team.find((t) => t.id === lead.ownerId)?.name ?? 'Unassigned']] as const).map(([k, v]) => (
          <div key={k}><dt className="text-xs text-fg-muted">{k}</dt><dd className="font-medium text-fg">{v ?? '—'}</dd></div>
        ))}
      </dl>
      <div className="rounded-md bg-page p-3 text-sm"><p className="text-xs text-fg-muted">Next step</p><p className={cn('font-semibold', lead.nextStepOverdue ? 'text-error' : 'text-fg')}>{lead.nextStep}</p></div>
      <div className="flex flex-col gap-2">
        <Link to={`/leads/${lead.id}`} className={buttonVariants({ variant: 'secondary' })}>Open full profile</Link>
        <Button variant="ghost" onClick={() => toast({ tone: 'info', title: 'Simulated call', body: 'Demo only — no call was placed.' })}><Phone />Call</Button>
      </div>
    </div>
  );
}
