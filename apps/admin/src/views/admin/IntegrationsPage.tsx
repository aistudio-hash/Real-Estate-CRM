import { useState } from 'react';
import { FlaskConical } from 'lucide-react';
import { Plug, ShieldCheck } from '@/components/ui/icons';
import { useIntegrations } from '@/data/queries';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page-header';
import { SimulatedBadge } from '@/components/domain/StatusPill';

export function IntegrationsPage() {
  const q = useIntegrations();
  const [testing, setTesting] = useState<string | null>(null);
  const test = (id: string, name: string) => {
    setTesting(id);
    setTimeout(() => { setTesting(null); toast({ tone: 'success', title: `${name}: simulated check passed`, body: 'No request left the browser.' }); }, 700);
  };
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Integrations" description="Messaging, telephony, lead sources and AI providers used by every business." />
      <div role="note" className="flex items-start gap-3 rounded-md border border-warning-border bg-warning-subtle p-3.5 text-sm">
        <FlaskConical className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
        <p className="text-fg-secondary"><strong className="text-fg">All integrations are simulated in this prototype.</strong> No API keys are stored, only placeholder hints, and no messages, calls or payments are sent. Real connections are configured in the build phase.</p>
      </div>
      {q.isError ? <ErrorState body={q.error.message} onRetry={() => q.refetch()} /> : (
        <ul className="grid grid-cols-3 gap-4 max-xl:grid-cols-2 max-md:grid-cols-1">
          {!q.data ? Array.from({ length: 6 }, (_, i) => <li key={i}><Skeleton className="h-44 rounded-lg" /></li>) : q.data.map((i) => (
            <li key={i.id}>
              <Card className="flex h-full flex-col gap-3 p-5 max-sm:p-4">
                <div className="flex items-start justify-between gap-3">
                  <span className="grid size-10 place-items-center rounded-md bg-sunken text-fg-secondary"><Plug className="size-5" aria-hidden /></span>
                  {i.status === 'simulated' ? <SimulatedBadge /> : <Badge tone="outline">Not configured</Badge>}
                </div>
                <div><h3 className="text-md font-semibold text-fg">{i.name}</h3><p className="text-xs text-fg-muted">{i.category}</p></div>
                <p className="text-sm text-fg-secondary">{i.description}</p>
                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-subtle pt-3">
                  {i.keyHint ? <span className="flex items-center gap-1.5 text-xs text-fg-muted"><ShieldCheck className="size-3.5" aria-hidden /><span className="sr-only">Key ending</span><code>{i.keyHint}</code> · {i.lastSync}</span> : <span className="text-xs text-fg-muted">No credentials</span>}
                  <Button size="sm" variant="secondary" loading={testing === i.id} disabled={i.status !== 'simulated'} onClick={() => test(i.id, i.name)}>Test</Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
