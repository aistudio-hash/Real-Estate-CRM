import { Check, ChevronDown, EllipsisVertical } from 'lucide-react';
import { useMoveLead } from '@/data/queries';
import { STAGES } from '@/data/stages';
import type { Lead } from '@/data/types';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/overlay';
import { toast } from '@/components/ui/feedback';

const label = (id: Lead['stage']) => STAGES.find((s) => s.id === id)!.label;

/**
 * "Move to…" — the keyboard- and touch-friendly way to change a stage (drag and drop is the shortcut, not the only way).
 * The move is optimistic; if the repository refuses, useMoveLead rolls back and we say why.
 */
export function MoveStageMenu({ lead, variant = 'button' }: { lead: Lead; variant?: 'button' | 'icon' }) {
  const move = useMoveWithFeedback();
  const go = (to: Lead['stage']) => move.mutate({ id: lead.id, to });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {variant === 'icon'
          ? <Button size="icon-sm" variant="ghost" aria-label={`Move ${lead.customerName} — now in ${label(lead.stage)}`}><EllipsisVertical /></Button>
          : <Button>Move stage<ChevronDown /></Button>}
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel>Move to</DropdownMenuLabel>
        {STAGES.map((s) => (
          <DropdownMenuItem key={s.id} disabled={s.id === lead.stage} onSelect={() => go(s.id)}>
            {s.id === lead.stage ? <Check /> : <span className="size-4" aria-hidden />}{s.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Stage move with the standard success / rolled-back toasts. */
export const useMoveWithFeedback = () => useMoveLead({
  // A booking is the moment the whole funnel works towards, so it gets the one celebratory toast.
  success: (l) => toast(l.stage === 'booking'
    ? { tone: 'success', celebrate: true, title: 'Moved to Booked', body: `${l.customerName} has booked. Congratulations!` }
    : { tone: 'success', title: `Moved to ${label(l.stage)}`, body: l.customerName }),
  error: (e) => toast({ tone: 'error', title: 'Moved back', body: e.message }),
});
