import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';

export function PageHeader({ title, description, actions, crumbs }: {
  title: ReactNode; description?: ReactNode; actions?: ReactNode; crumbs?: { label: string; to: string }[];
}) {
  return (
    <div className="flex flex-col gap-2">
      {crumbs && (
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1 text-sm text-fg-muted">
            {crumbs.map((c) => (
              <li key={c.to} className="flex items-center gap-1"><Link to={c.to} className="hover:text-fg hover:underline">{c.label}</Link><ChevronRight className="size-3.5" aria-hidden /></li>
            ))}
          </ol>
        </nav>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-bold tracking-tight text-fg">{title}</h2>
          {description && <div className="mt-0.5 text-sm text-fg-secondary">{description}</div>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </div>
  );
}
