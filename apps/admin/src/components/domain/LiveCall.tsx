/** Live-call building blocks. All data shown is simulated — no real calls are placed. */
import { cn } from '@/lib/cn';
import { CircleCheck, CircleDashed } from 'lucide-react';

export function Waveform({ active = true, bars = 24, className }: { active?: boolean; bars?: number; className?: string }) {
  return (
    <div aria-hidden className={cn('flex h-8 items-center gap-[3px]', className)}>
      {Array.from({ length: bars }, (_, i) => (
        <span key={i} className={cn('w-[3px] rounded-full bg-ai', active ? 'animate-[fms-wave_1.1s_ease-in-out_infinite] motion-reduce:animate-none' : 'opacity-40')}
          style={{ height: `${30 + ((i * 37) % 70)}%`, animationDelay: `${(i % 8) * 90}ms` }} />
      ))}
    </div>
  );
}

export function ConversationBubble({ speaker, role, text, translation, time, lang }: { speaker: string; role: 'ai' | 'customer'; text: string; translation?: string; time?: string; lang?: string }) {
  const ai = role === 'ai';
  return (
    <div className={cn('flex flex-col gap-1', ai ? 'items-start' : 'items-end')}>
      <span className="text-xs text-fg-muted">{speaker}{time && <> · <span className="tabular">{time}</span></>}</span>
      <div className={cn('max-w-[85%] rounded-lg px-3.5 py-2.5 text-sm', ai ? 'rounded-tl-sm bg-ai-subtle text-fg' : 'rounded-tr-sm bg-sunken text-fg')}>
        <p lang={lang}>{text}</p>
        {translation && <p lang="en" className="mt-1 border-t border-default/60 pt-1 text-xs text-fg-secondary">{translation}</p>}
      </div>
    </div>
  );
}

export function ExtractionField({ label, value, state, emptyText = 'Listening…' }: { label: string; value?: string; state: 'pending' | 'provisional' | 'confirmed'; emptyText?: string }) {
  return (
    <div className={cn('flex items-start justify-between gap-3 rounded-md border px-3 py-2.5',
      state === 'confirmed' ? 'border-default bg-surface' : state === 'provisional' ? 'border-ai-border border-dashed bg-ai-subtle/50' : 'border-dashed border-default')}>
      <div className="min-w-0">
        <p className="text-xs text-fg-muted">{label}</p>
        <p className={cn('truncate text-sm font-semibold', value ? 'text-fg' : 'text-fg-muted')}>{value ?? emptyText}</p>
      </div>
      <span className={cn('mt-0.5 inline-flex shrink-0 items-center gap-1 text-xs font-semibold', state === 'confirmed' ? 'text-success' : state === 'provisional' ? 'text-ai' : 'text-fg-muted')}>
        {state === 'confirmed' ? <CircleCheck className="size-3.5" aria-hidden /> : <CircleDashed className="size-3.5" aria-hidden />}
        {state === 'confirmed' ? 'Confirmed' : state === 'provisional' ? 'Heard' : 'Pending'}
      </span>
    </div>
  );
}
