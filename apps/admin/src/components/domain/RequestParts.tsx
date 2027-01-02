import { REQUEST_KIND, REQUEST_STAGE, type ClientRequest, type RequestStage } from '@fms/shared/control';
import { formatDue, formatINR } from '@/lib/format';
import { Badge } from '@/components/ui/badge';

const TONE: Record<RequestStage, 'accent' | 'warning' | 'info' | 'success' | 'neutral'> = { new: 'accent', price: 'warning', working: 'info', done: 'success', declined: 'neutral', refused: 'neutral' };

/** One request the way both sides read it. */
export const RequestBody = ({ r, client, stage = REQUEST_STAGE[r.stage] }: { r: ClientRequest; client?: string; stage?: string }) => (
  <>
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <h2 className="min-w-0 break-words text-md font-semibold text-fg">{r.title}</h2>
      <Badge>{REQUEST_KIND[r.kind]}</Badge><Badge tone={TONE[r.stage]}>{stage}</Badge>
      <p className="ml-auto text-xs text-fg-muted max-sm:ml-0 max-sm:w-full">{[client, formatDue(r.on)].filter(Boolean).join(' · ')}</p>
    </div>
    {r.details && <p className="whitespace-pre-line break-words text-sm text-fg-secondary">{r.details}</p>}
    {(r.price !== null || r.reply) && <p className="break-words rounded-md bg-sunken px-3 py-2 text-sm text-fg">{r.price !== null && <strong>{formatINR(r.price, { compact: false })}</strong>}{r.price !== null && r.reply && ' · '}{r.reply}</p>}
  </>
);
