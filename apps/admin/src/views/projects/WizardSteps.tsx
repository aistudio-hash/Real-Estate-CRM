import { Check } from 'lucide-react';
import { PROJECT_STEPS } from '@/data/schemas';
import { cn } from '@/lib/cn';

/** A new builder project from start to end. It is saved after the review, so a closed tab never loses it; photos and details are added to the saved project. */
export const NEW_PROJECT_STEPS = [...PROJECT_STEPS, { id: 'photos', label: 'Photos' }, { id: 'details', label: 'Website details' }];

/** Where someone is in a wizard: a bar per step, the finished ones ticked. */
export function WizardSteps({ steps, step }: { steps: readonly { id: string; label: string }[]; step: number }) {
  return (
    <ol className={cn('grid gap-2', steps.length > 4 ? 'grid-cols-6 max-sm:grid-cols-3' : 'grid-cols-4')} aria-label="Steps">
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
