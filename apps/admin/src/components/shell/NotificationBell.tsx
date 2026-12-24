/** The bell on real data: new leads, AI call results, site visits and WhatsApp replies. Unread = newer than the last time it was opened here. */
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from '@/lib/router';
import { Bell } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/feedback';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/overlay';
import { useQueryClient } from '@tanstack/react-query';
import { reloadLeadLists, useNotifications } from '@/data/queries';
import { formatWhen } from '@/lib/format';

const SEEN = 'fms-notifications-seen';

export function NotificationBell({ className }: { className: string }) {
  const q = useNotifications();
  const navigate = useNavigate();
  const items = q.data ?? [];
  const [seen, setSeen] = useState(() => localStorage.getItem(SEEN) ?? '');
  const unread = items.filter((n) => n.at > seen).length;
  // A toast for what arrives while the page is open (not for what was already there when it loaded).
  // Something new also means the lead lists on screen are out of date (a new lead, a stage set by an AI call): reload them.
  const qc = useQueryClient();
  const known = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!q.data) return;
    const fresh = known.current ? q.data.filter((n) => !known.current!.has(n.id)) : [];
    for (const n of fresh) toast({ tone: 'info', title: n.customerName, body: n.title });
    if (fresh.length) void reloadLeadLists(qc);
    known.current = new Set(q.data.map((n) => n.id));
  }, [q.data, qc]);
  const markSeen = (open: boolean) => {
    if (!open || !items[0]) return;
    localStorage.setItem(SEEN, items[0].at); setSeen(items[0].at);
  };

  return (
    <DropdownMenu onOpenChange={markSeen}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} className={`relative ${className} ${unread ? 'fms-bell' : ''}`}>
          <Bell className="!size-5" />
          {unread > 0 && <span className="fms-dot absolute right-0.5 top-0.5 grid min-w-4 place-items-center rounded-full bg-[#ef5a4c] px-1 text-[10px] font-semibold leading-4 text-white ring-2 ring-[var(--fms-chrome)]" aria-hidden>{unread > 9 ? '9+' : unread}</span>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-80">
        <DropdownMenuLabel>Notifications</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {q.isError ? <p className="px-2.5 py-3 text-sm text-fg-secondary">Couldn’t load notifications.</p>
          : items.length === 0 ? <p className="px-2.5 py-3 text-sm text-fg-secondary">{q.isPending ? 'Loading…' : 'Nothing yet. New leads, AI call results, visits and replies show up here.'}</p>
          : <div className="max-h-96 overflow-y-auto">{items.map((n) => (
              <DropdownMenuItem key={n.id} onSelect={() => navigate(`/leads/${n.leadId}?event=${n.id}`)} className="flex h-auto flex-col items-start gap-0.5 py-2">
                <span className="flex w-full items-center gap-2">
                  {n.at > seen && <span className="size-1.5 shrink-0 rounded-full bg-accent" aria-label="Unread" />}
                  <span className="truncate font-semibold text-fg">{n.customerName}</span>
                  <span className="ml-auto shrink-0 text-xs text-fg-muted">{formatWhen(n.at)}</span>
                </span>
                <span className="line-clamp-2 text-sm text-fg-secondary">{n.title}</span>
              </DropdownMenuItem>
            ))}</div>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
