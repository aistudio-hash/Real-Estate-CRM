/** Avatar, Skeleton, EmptyState, ErrorState, Pagination, Toast. */
import { create } from 'zustand';
import { useEffect, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { PackageOpen } from '@/components/ui/icons';
import { cn } from '@/lib/cn';
import { initials } from '@/lib/format';
import { Button } from './button';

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
    <div className={cn('flex flex-col items-center px-6 py-10 text-center', className)}>
      {/* Every empty state gets an icon; a soft ring of the accent keeps it light rather than grey. */}
      <div className="mb-3 grid size-16 place-items-center rounded-full bg-accent-subtle text-accent ring-8 ring-[color-mix(in_srgb,var(--fms-accent-subtle)_45%,transparent)] motion-safe:animate-[fms-pop_var(--fms-duration-panel)_var(--fms-ease-spring)] [&_svg]:size-10" aria-hidden>{icon ?? <PackageOpen />}</div>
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
interface Toast { id: number; tone: ToastTone; title: string; body?: string }
const useToasts = create<{ items: Toast[]; push: (t: Omit<Toast, 'id'>) => void; dismiss: (id: number) => void }>((set) => ({
  items: [],
  push: (t) => set((s) => ({ items: [...s.items.slice(-2), { ...t, id: Date.now() + Math.random() }] })),
  dismiss: (id) => set((s) => ({ items: s.items.filter((i) => i.id !== id) })),
}));
export const toast = (t: Omit<Toast, 'id'>) => useToasts.getState().push(t);

function ToastItem({ t }: { t: Toast }) {
  const dismiss = useToasts((s) => s.dismiss);
  useEffect(() => { const h = setTimeout(() => dismiss(t.id), 5000); return () => clearTimeout(h); }, [t.id, dismiss]);
  const Icon = t.tone === 'success' ? CircleCheck : t.tone === 'error' ? CircleAlert : Info;
  const color = { success: 'text-success', info: 'text-info', error: 'text-error' }[t.tone];
  return (
    <div className="pointer-events-auto flex w-full items-start gap-3 rounded-md border border-default bg-raised p-3.5 shadow-lg animate-[fms-pop_var(--fms-duration-modal)_var(--fms-ease-out)]">
      <Icon className={cn('mt-0.5 size-5 shrink-0', color)} aria-hidden />
      <div className="flex-1 text-sm"><p className="font-semibold text-fg">{t.title}</p>{t.body && <p className="mt-0.5 text-fg-secondary">{t.body}</p>}</div>
      <button onClick={() => dismiss(t.id)} aria-label="Dismiss notification" className="-m-1 grid size-8 place-items-center rounded-sm text-fg-muted hover:bg-hover"><X className="size-4" /></button>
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
