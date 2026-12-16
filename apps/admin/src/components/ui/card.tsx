import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/cn';

export const Card = ({ className, ...p }: HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('rounded-lg border border-default bg-surface shadow-xs', className)} {...p} />
);

export function CardHeader({ title, description, action, className, as: As = 'h2' }: {
  title: ReactNode; description?: ReactNode; action?: ReactNode; className?: string; as?: 'h2' | 'h3';
}) {
  return (
    <div className={cn('flex items-start justify-between gap-3 px-5 pt-5 max-sm:px-4 max-sm:pt-4', className)}>
      <div className="min-w-0">
        {/* A short champagne rule over each section title: the one gold mark per card. */}
        <As className="text-md font-semibold tracking-tight text-fg before:mb-2 before:block before:h-0.5 before:w-6 before:rounded-full before:bg-[var(--fms-highlight)]">{title}</As>
        {description && <p className="mt-0.5 text-sm text-fg-muted">{description}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export const CardBody = ({ className, ...p }: HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('p-5 max-sm:p-4', className)} {...p} />
);
