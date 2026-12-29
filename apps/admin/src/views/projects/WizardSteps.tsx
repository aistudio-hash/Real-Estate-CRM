import { Check } from 'lucide-react';
import { cn } from '@/lib/cn';

/** Where someone is in a wizard: a bar per step, the finished ones ticked. */
export function WizardSteps({ steps, step }: { steps: readonly { id: string; label: string }[]; step: number }) {
  return (
    <ol className="grid grid-cols-4 gap-2" aria-label="Steps">
      {steps.map((s, i) => (
        <li key={s.id} aria-current={i === step ? 'step' : undefined} className="flex flex-col gap-1.5">
          <span className={cn('h-1 rounded-full', i <= step ? 'bg-accent' : 'bg-sunken')} />
          <span className={cn('flex items-center gap-1 text-xs font-semibold max-sm:text-[11px]', i === step ? 'text-fg' : i < step ? 'text-accent-subtle-fg' : 'text-fg-muted')}>
            {i < step && <Check className="size-3.5" aria-hidden />}<span className="max-sm:sr-only">{i + 1}.</span> {s.label}
          </span>
        </li>
      ))}
    </ol>
  );
}
