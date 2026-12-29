import type { ProjectDetail } from '@/data/types';
import { formatCount } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { CONDITION_LABEL } from './ResaleFields';

/** What a card says about a resale property where a builder project shows how many homes are left. */
export const ResaleLine = ({ p }: { p: ProjectDetail }) => (
  <p className="flex flex-wrap items-center gap-2 text-xs text-fg-secondary">
    <Badge tone="accent">Resale</Badge>{p.configurations.join(', ')} · {formatCount(p.carpetSqft[0])} sq ft{p.resale ? ` · ${CONDITION_LABEL[p.resale.condition]}` : ''}
  </p>
);
