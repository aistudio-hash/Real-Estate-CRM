/** Inbox on real data: every lead's WhatsApp and e-mail lines, grouped by lead, newest conversation first. Read-only. */
import { useState } from 'react';
import { Link } from '@/lib/router';
import { Mail, MessageCircle } from '@/components/ui/icons';
import { useInbox } from '@/data/queries';
import type { InboxLine } from '@/data/repositories';
import { formatWhen } from '@/lib/format';
import { cn } from '@/lib/cn';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page-header';

/** The server's generic 500 says nothing useful here; everything else (offline, no access) already reads well. */
const reason = (e: Error) => ((e as { code?: string }).code === 'INTERNAL'
  ? 'The server couldn’t read the messages just now. It tries again every 10 seconds, or press Try again.'
  : e.message);

const ChannelIcon = ({ line }: { line: InboxLine }) => (line.channel === 'email' ? <Mail aria-label="E-mail" /> : <MessageCircle aria-label="WhatsApp" />);

export function LiveInboxPage() {
  const inbox = useInbox();
  const lines = inbox.data ?? [];
  // Conversations in the order of their newest line (the list arrives newest first).
  const leads = lines.filter((l, i) => lines.findIndex((x) => x.leadId === l.leadId) === i);
  const [picked, setPicked] = useState<string | null>(null);
  const open = picked ?? leads[0]?.leadId ?? null;
  const thread = lines.filter((l) => l.leadId === open).reverse();

  return (
    <div className="fms-page">
      <PageHeader title="Inbox" description="Every WhatsApp and e-mail the FMS sent, and every WhatsApp reply. Updates every 10 seconds." />
      {/* A failed 10-second refresh keeps the messages already on screen and says so; only a failed first load replaces them. */}
      {inbox.isError && inbox.data && <div className="mb-4"><ErrorState title="Couldn’t refresh the Inbox" body={reason(inbox.error)} onRetry={() => inbox.refetch()} /></div>}
      {inbox.isError && !inbox.data ? <ErrorState title="Couldn’t load the Inbox" body={reason(inbox.error)} onRetry={() => inbox.refetch()} />
        : inbox.isPending ? <Skeleton className="h-96" />
        : leads.length === 0 ? <EmptyState icon={<MessageCircle />} title="No messages yet" body="Messages appear here as soon as a lead gets its first WhatsApp or e-mail." />
        : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
            <Card className="overflow-hidden">
              <ul aria-label="Conversations" className="max-h-[70vh] divide-y divide-default overflow-y-auto">
                {leads.map((l) => (
                  <li key={l.leadId}>
                    <button type="button" aria-pressed={open === l.leadId} onClick={() => setPicked(l.leadId)}
                      className="flex w-full flex-col gap-1 p-3 text-left hover:bg-hover aria-pressed:bg-selected">
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold text-fg">{l.customerName}</span>
                        {l.inbound ? <Badge tone="accent">Replied</Badge> : <span className="shrink-0 text-xs text-fg-muted">{formatWhen(l.at)}</span>}
                      </span>
                      <span className="flex items-center gap-1.5 text-sm text-fg-secondary [&_svg]:size-4 [&_svg]:shrink-0">
                        <ChannelIcon line={l} /><span className="truncate">{l.body ?? l.title}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
            <Card>
              <CardHeader title={thread[0]?.customerName ?? ''} description="Sent by the FMS on the right, the customer's replies on the left."
                action={open && <Link to={`/leads/${open}`} className={buttonVariants({ variant: 'secondary', size: 'sm' })}>Open lead</Link>} />
              <ol aria-live="polite" className="flex max-h-[60vh] flex-col gap-3 overflow-y-auto px-4 pb-4">
                {thread.map((m) => (
                  <li key={m.id} className={cn('flex max-w-[80%] flex-col gap-1 rounded-lg p-3 text-sm', m.inbound ? 'self-start bg-page' : 'self-end bg-selected')}>
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-fg-secondary [&_svg]:size-3.5"><ChannelIcon line={m} />{m.title}</span>
                    {m.body && <span className="whitespace-pre-wrap text-fg">{m.body}</span>}
                    <span className="text-xs text-fg-muted">{formatWhen(m.at)}</span>
                  </li>
                ))}
              </ol>
            </Card>
          </div>
        )}
    </div>
  );
}
