/** Avatar, Skeleton, EmptyState, ErrorState, Pagination, Toast. */
import { create } from 'zustand';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { KeyRound, PackageOpen } from '@/components/ui/icons';
import { cn } from '@/lib/cn';
import { initials } from '@/lib/format';
import { Button } from './button';
import { Dialog, DialogClose, DialogContent } from './overlay';
import { Skyline } from './Architecture';

export function Avatar({ name, size = 'md', tone = 'neutral', className }: { name: string; size?: 'sm' | 'md' | 'lg'; tone?: 'neutral' | 'ai' | 'accent'; className?: string }) {
  const s = { sm: 'size-7 text-[11px]', md: 'size-9 text-xs', lg: 'size-11 text-sm' }[size];
  const t = { neutral: 'bg-sunken text-fg-secondary', ai: 'bg-ai-subtle text-ai', accent: 'bg-accent-subtle text-accent-subtle-fg' }[tone];
  return <span aria-hidden className={cn('grid shrink-0 place-items-center rounded-full font-medium', s, t, className)}>{initials(name)}</span>;
}

export const Skeleton = ({ className }: { className?: string }) => (
  <div aria-hidden className={cn('fms-skeleton rounded-md', className)} />
);

export function EmptyState({ icon, title, body, action, className }: { icon?: ReactNode; title: string; body?: string; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('relative isolate flex flex-col items-center overflow-hidden px-6 py-10 text-center', className)}>
      <Skyline className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 mx-auto h-12 w-full max-w-md text-[var(--fms-border-strong)] opacity-70" />
      {/* Every empty state gets an icon; a soft ring of the accent keeps it light rather than grey. */}
      <div className="mb-3 grid size-16 place-items-center rounded-full bg-accent-subtle text-accent ring-8 ring-[color-mix(in_srgb,var(--fms-accent-subtle)_45%,transparent)] motion-safe:animate-[fms-pop_var(--fms-duration-panel)_var(--fms-ease-spring)] [&_svg]:size-7" aria-hidden>{icon ?? <PackageOpen />}</div>
      <p className="text-md font-medium text-fg">{title}</p>
      {body && <p className="mt-1 max-w-sm text-sm text-fg-muted">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ title = 'Couldn’t load this', body, onRetry }: { title?: string; body?: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-md border border-error/30 bg-error-subtle p-4 text-sm">
      <CircleAlert className="mt-0.5 size-5 shrink-0 text-error" aria-hidden />
      <div className="flex-1">
        <p className="font-semibold text-error">{title}</p>
        {body && <p className="mt-0.5 text-fg-secondary">{body}</p>}
      </div>
      {onRetry && <Button size="sm" variant="secondary" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

export function Pagination({ page, pageCount, onPage, total, label = 'results' }: { page: number; pageCount: number; onPage: (p: number) => void; total?: number; label?: string }) {
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-3 text-sm text-fg-muted">
      <span className="tabular">{total != null ? `${total.toLocaleString('en-IN')} ${label} · ` : ''}Page {page + 1} of {Math.max(pageCount, 1)}</span>
      <div className="flex gap-1">
        <Button variant="secondary" size="icon-sm" aria-label="Previous page" disabled={page <= 0} onClick={() => onPage(page - 1)}><ChevronLeft /></Button>
        <Button variant="secondary" size="icon-sm" aria-label="Next page" disabled={page >= pageCount - 1} onClick={() => onPage(page + 1)}><ChevronRight /></Button>
      </div>
    </nav>
  );
}

/* ---------- Toast ---------- */
type ToastTone = 'success' | 'info' | 'error';
/** celebrate: a milestone (a booking). Key and a one-time sparkle instead of the plain tick. */
interface Toast { id: number; tone: ToastTone; title: string; body?: string; celebrate?: boolean }
const useToasts = create<{ items: Toast[]; push: (t: Omit<Toast, 'id'>) => void; dismiss: (id: number) => void }>((set) => ({
  items: [],
  push: (t) => set((s) => ({ items: [...s.items.slice(-2), { ...t, id: Date.now() + Math.random() }] })),
  dismiss: (id) => set((s) => ({ items: s.items.filter((i) => i.id !== id) })),
}));
export const toast = (t: Omit<Toast, 'id'>) => useToasts.getState().push(t);

// Errors need reading and acting on, so they stay longer than confirmations.
const LIFE: Record<ToastTone, number> = { success: 5000, info: 5000, error: 9000 };
const SPARKS = [0, 45, 90, 135, 180, 225, 270, 315];

function ToastItem({ t }: { t: Toast }) {
  const dismiss = useToasts((s) => s.dismiss);
  const life = LIFE[t.tone];
  const left = useRef(life);
  // Hovering or tabbing into a toast holds it, so nobody loses a message they are still reading.
  const [held, setHeld] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // Removed just after its exit animation (a timer rather than animationend, which never fires in a hidden tab).
  useEffect(() => { if (!leaving) return; const h = setTimeout(() => dismiss(t.id), 240); return () => clearTimeout(h); }, [leaving, dismiss, t.id]);
  useEffect(() => {
    if (held || leaving) return;
    const start = Date.now();
    const h = setTimeout(() => setLeaving(true), left.current);
    return () => { clearTimeout(h); left.current -= Date.now() - start; };
  }, [held, leaving]);
  const Icon = t.celebrate ? KeyRound : t.tone === 'success' ? CircleCheck : t.tone === 'error' ? CircleAlert : Info;
  const color = { success: 'text-success', info: 'text-info', error: 'text-error' }[t.tone];
  return (
    <div onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}
      className={cn('pointer-events-auto relative flex w-full items-start gap-3 overflow-hidden rounded-md border border-default bg-raised p-3.5 shadow-lg',
        leaving ? 'animate-[fms-toast-out_var(--fms-duration-state)_var(--fms-ease-in-out)_forwards]' : 'animate-[fms-pop_var(--fms-duration-modal)_var(--fms-ease-out)]')}>
      <span className="relative mt-0.5 grid size-5 shrink-0 place-items-center">
        <Icon className={cn('motion-safe:animate-[fms-pop_var(--fms-duration-panel)_var(--fms-ease-spring)_120ms_backwards]', t.celebrate ? 'size-6' : cn('size-5', color))} aria-hidden />
        {t.celebrate && SPARKS.map((a) => (
          <span key={a} aria-hidden style={{ '--a': `${a}deg` } as CSSProperties}
            className="pointer-events-none absolute left-1/2 top-1/2 -ml-[3px] -mt-[3px] size-1.5 rounded-full bg-[var(--fms-highlight)] opacity-0 motion-safe:animate-[fms-spark_700ms_var(--fms-ease-out)_200ms]" />
        ))}
      </span>
      <div className="min-w-0 flex-1 text-sm"><p className="font-semibold text-fg">{t.title}</p>{t.body && <p className="mt-0.5 text-fg-secondary">{t.body}</p>}</div>
      <button onClick={() => setLeaving(true)} aria-label="Dismiss notification" className="-m-1 grid size-8 place-items-center rounded-sm text-fg-muted hover:bg-hover"><X className="size-4" /></button>
      {/* Time left before it closes; stops while held. */}
      <span aria-hidden style={{ animationDuration: `${life}ms`, animationPlayState: held || leaving ? 'paused' : 'running' }}
        className={cn('absolute inset-x-0 bottom-0 h-0.5 origin-left animate-[fms-drain_linear_forwards] bg-current opacity-25 motion-reduce:hidden', color)} />
    </div>
  );
}

export function Toaster() {
  const items = useToasts((s) => s.items);
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[min(380px,calc(100vw-32px))] flex-col gap-2 max-md:bottom-20 max-md:left-4 max-md:right-4 max-md:w-auto">
      {items.map((t) => <ToastItem key={t.id} t={t} />)}
    </div>
  );
}

/* ---------- Confirm ---------- */
/** The app's own "are you sure?" box, instead of the browser's confirm() pop-up. Resolves true only on the confirm button. */
interface Ask { title: string; body?: string; confirmLabel: string; resolve: (ok: boolean) => void }
// The last question stays in the store after answering, so the box can play its closing animation.
const useAsk = create<{ ask: Ask | null; open: boolean }>(() => ({ ask: null, open: false }));
export const confirmAction = (a: Omit<Ask, 'resolve'>) => new Promise<boolean>((resolve) => {
  const prev = useAsk.getState();
  if (prev.open) prev.ask?.resolve(false);
  useAsk.setState({ ask: { ...a, resolve }, open: true });
});

export function Confirmer() {
  const { ask, open } = useAsk();
  const answer = (ok: boolean) => { if (open) ask?.resolve(ok); useAsk.setState({ open: false }); };
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) answer(false); }}>
      {ask && <DialogContent title={ask.title} description={ask.body} size="sm"
        footer={<><DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose>
          <Button variant="destructive" onClick={() => answer(true)}>{ask.confirmLabel}</Button></>} />}
    </Dialog>
  );
}
