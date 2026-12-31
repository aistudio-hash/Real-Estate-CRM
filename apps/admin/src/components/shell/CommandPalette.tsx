import { useMemo, useState } from 'react';
import { useNavigate } from '@/lib/router';
import * as D from '@radix-ui/react-dialog';
import { CornerDownLeft } from 'lucide-react';
import { User, type IconComponent } from '@/components/ui/icons';
import { SearchField } from '@/components/ui/input';
import { useLeads } from '@/data/queries';
import { cn } from '@/lib/cn';
import { useNoSamples, useWorkspace } from './useWorkspace';

type Result = { id: string; label: string; hint: string; to: string; icon: IconComponent };

export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const nav = useNavigate();
  const { nav: items, secondary, mode } = useWorkspace();
  const { data } = useLeads(), noSamples = useNoSamples();
  const leads = useMemo(() => (noSamples ? [] : data ?? []), [noSamples, data]);
  const results = useMemo<Result[]>(() => {
    const s = q.trim().toLowerCase();
    const pages = [...items, ...secondary].map((n) => ({ id: n.to, label: n.label, hint: 'Page', to: n.to, icon: n.icon }));
    const people = mode === 'platform' ? [] : leads.map((l) => ({ id: l.id, label: l.customerName, hint: 'Lead · ' + (l.requirements.propertyType ?? l.source), to: '/leads/' + l.id, icon: User }));
    return [...pages, ...people].filter((r) => !s || r.label.toLowerCase().includes(s)).slice(0, 8);
  }, [q, items, secondary, mode, leads]);
  const go = (r?: Result) => { if (!r) return; onOpenChange(false); setQ(''); nav(r.to); };

  return (
    <D.Root open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) setQ(''); }}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <D.Content className="fixed left-1/2 top-[12vh] z-50 w-[min(560px,calc(100vw-24px))] -translate-x-1/2 rounded-xl border border-default bg-raised p-2 shadow-lg animate-[fms-pop_var(--fms-duration-modal)_var(--fms-ease-out)]">
          <D.Title className="sr-only">Search</D.Title>
          <D.Description className="sr-only">Search pages and leads. Use arrow keys to move, Enter to open.</D.Description>
          <SearchField autoFocus placeholder="Search leads, projects, pages…" value={q} aria-controls="cmd-results"
            aria-activedescendant={results[active] ? 'cmd-' + results[active].id : undefined}
            onChange={(e) => { setQ(e.target.value); setActive(0); }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, results.length - 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
              if (e.key === 'Enter') go(results[active]);
            }} />
          <ul id="cmd-results" role="listbox" aria-label="Results" className="mt-2 max-h-80 overflow-y-auto">
            {results.length === 0 && <li className="px-3 py-6 text-center text-sm text-fg-muted">No matches for “{q}”</li>}
            {results.map((r, i) => (
              <li key={r.id} id={'cmd-' + r.id} role="option" aria-selected={i === active} onMouseEnter={() => setActive(i)} onClick={() => go(r)}
                className={cn('flex h-11 cursor-pointer items-center gap-3 rounded-md px-3 text-sm', i === active && 'bg-hover')}>
                <r.icon className="size-5 text-fg-muted" aria-hidden /><span className="flex-1 font-medium text-fg">{r.label}</span>
                <span className="text-xs text-fg-muted">{r.hint}</span>{i === active && <CornerDownLeft className="size-3.5 text-fg-muted" aria-hidden />}
              </li>
            ))}
          </ul>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
