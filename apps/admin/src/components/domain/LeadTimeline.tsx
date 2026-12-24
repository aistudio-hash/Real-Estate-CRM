/** Customer 360° activity timeline: filter, note composer and the event list. */
import { useEffect, useState } from 'react';
import { ArrowRight, Bot, CalendarCheck, Mail, MessageCircle, NotebookPen, Pencil, Phone, Sparkles, UserPlus } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAddNote, useLeadTimeline } from '@/data/queries';
import { STAGES } from '@/data/stages';
import type { ID, TimelineEvent, TimelineKind } from '@/data/types';
import { formatWhen } from '@/lib/format';
import { cn } from '@/lib/cn';
import { useSearchParams } from '@/lib/router';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { Segmented } from '@/components/ui/controls';
import { EmptyState, ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { SimulatedBadge } from './StatusPill';

const ICON: Record<TimelineKind, LucideIcon> = {
  created: Sparkles, stage: ArrowRight, ai_call: Bot, call: Phone, whatsapp: MessageCircle, email: Mail, note: NotebookPen, assignment: UserPlus, site_visit: CalendarCheck, edit: Pencil,
};
const TONE: Partial<Record<TimelineKind, string>> = { ai_call: 'bg-ai-subtle text-ai', note: 'bg-warning-subtle text-warning', stage: 'bg-accent-subtle text-accent-subtle-fg' };
type Filter = 'all' | 'calls' | 'messages' | 'notes' | 'changes';
const MATCH: Record<Filter, TimelineKind[] | null> = {
  all: null, calls: ['ai_call', 'call'], messages: ['whatsapp', 'email'], notes: ['note'], changes: ['stage', 'assignment', 'edit', 'created', 'site_visit'],
};
const label = (s?: string) => STAGES.find((x) => x.id === s)?.label ?? s;

export function LeadTimeline({ leadId }: { leadId: ID }) {
  const q = useLeadTimeline(leadId);
  const [filter, setFilter] = useState<Filter>('all');
  // ?event=<id> (from the notification bell): show that line, scroll to it and light it up for a moment.
  const target = useSearchParams()[0].get('event');
  const [lit, setLit] = useState<string | null>(null);
  const found = !!target && !!q.data?.some((e) => e.id === target);
  useEffect(() => {
    if (!target || !q.data) return;
    if (!found) { void q.refetch(); return; } // a reply that just came in is not in the loaded list yet
    setFilter('all'); setLit(target);
    requestAnimationFrame(() => document.getElementById(`event-${target}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    const t = setTimeout(() => setLit(null), 2500);
    return () => clearTimeout(t);
  }, [target, found]); // eslint-disable-line react-hooks/exhaustive-deps
  const events = (q.data ?? []).filter((e) => !MATCH[filter] || MATCH[filter]!.includes(e.kind));
  return (
    <div className="flex flex-col gap-4">
      <NoteComposer leadId={leadId} />
      <div className="min-w-0 max-w-full">
        <Segmented label="Show activity" value={filter} onChange={setFilter}
          options={[{ value: 'all', label: 'All' }, { value: 'calls', label: 'Calls' }, { value: 'messages', label: 'WhatsApp' }, { value: 'notes', label: 'Notes' }, { value: 'changes', label: 'Changes' }]} />
      </div>
      {q.isPending ? <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16" />)}</div>
        : q.isError ? <ErrorState body={q.error.message} onRetry={() => q.refetch()} />
        : events.length === 0 ? <EmptyState title="Nothing of this kind yet" body="Try another filter." />
        : (
          <ol className="relative" aria-label="Activity, newest first" data-testid="timeline">
            {events.map((e, i) => <TimelineItem key={e.id} e={e} last={i === events.length - 1} lit={e.id === lit} />)}
          </ol>
        )}
    </div>
  );
}

function TimelineItem({ e, last, lit }: { e: TimelineEvent; last: boolean; lit: boolean }) {
  const Icon = ICON[e.kind];
  return (
    <li id={`event-${e.id}`} className={cn('relative -mx-2 flex scroll-mt-24 gap-3 rounded-md px-2 pb-5 transition-colors duration-700', lit && 'bg-accent-subtle')}>
      {!last && <span className="absolute left-[23px] top-8 bottom-0 w-px bg-subtle" aria-hidden />}
      <span className={cn('relative grid size-8 shrink-0 place-items-center rounded-full', TONE[e.kind] ?? 'bg-sunken text-fg-secondary')} aria-hidden><Icon className="size-4" /></span>
      <div className="min-w-0 flex-1 pt-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <p className="text-sm font-semibold text-fg">{e.title}</p>
          {e.meta?.simulated && <SimulatedBadge />}
          <span className="ml-auto whitespace-nowrap text-xs text-fg-muted"><time dateTime={e.at}>{formatWhen(e.at)}</time></span>
        </div>
        <p className="text-xs text-fg-muted">{e.actor}{e.meta?.language && ` · ${e.meta.language}`}{e.meta?.outcome && ` · ${e.meta.outcome}`}</p>
        {e.meta?.from && e.meta.to && <p className="mt-1 text-xs text-fg-secondary">{label(e.meta.from)} → {label(e.meta.to)}</p>}
        {e.body && <p className={cn('mt-1.5 whitespace-pre-line text-sm text-fg-secondary', (e.kind === 'note' || e.kind === 'ai_call') && 'rounded-md bg-page p-3')}>{e.body}</p>}
        {e.meta?.recordingUrl?.startsWith('https://') && (
          <a href={e.meta.recordingUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-sm font-medium text-accent underline-offset-2 hover:underline">Play recording</a>
        )}
        {e.meta?.extracted && (
          <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="What the AI captured">
            {e.meta.extracted.map((x) => <li key={x} className="rounded-full border border-ai-border bg-ai-subtle px-2 py-0.5 text-xs font-medium text-ai">{x}</li>)}
          </ul>
        )}
      </div>
    </li>
  );
}

function NoteComposer({ leadId }: { leadId: ID }) {
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const add = useAddNote();
  const submit = () => {
    if (!body.trim()) { setError('Write a note first'); return; }
    add.mutate({ id: leadId, body }, {
      onSuccess: () => { setBody(''); setError(null); toast({ tone: 'success', title: 'Note added' }); },
      onError: (e) => setError(e.message),
    });
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="rounded-lg border border-default bg-surface p-3 focus-within:outline-2 focus-within:outline-focus">
      <label htmlFor="note-body" className="sr-only">Add a note</label>
      <Textarea id="note-body" rows={2} placeholder="Add a note for the team…" value={body} aria-invalid={error ? true : undefined} aria-describedby={error ? 'note-err' : undefined}
        onChange={(e) => { setBody(e.target.value); if (error) setError(null); }}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit(); }}
        className="min-h-14 border-0 p-0 hover:border-0 focus-visible:outline-none" />
      <div className="mt-2 flex items-center justify-between gap-2">
        {error ? <p id="note-err" className="text-xs font-medium text-error">{error}</p> : <p className="text-xs text-fg-muted max-sm:hidden">Ctrl + Enter to save</p>}
        <Button type="submit" size="sm" loading={add.isPending} className="ml-auto">Add note</Button>
      </div>
    </form>
  );
}
