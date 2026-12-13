/** Real-data AI calling, step 1: the business admin picks the voice agent provider. Calls start in backend phase 5; nothing calls out here. */
import { Check, ExternalLink, PhoneCall } from 'lucide-react';
import { useCallingProvider, useSaveCallingProvider } from '@/data/queries';
import type { CallingProvider } from '@/data/repositories';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page-header';
import { cn } from '@/lib/cn';
import { actsAsBusinessAdmin, useSession } from '@/store/session';

type Option = { id: Exclude<CallingProvider, ''>; name: string; fit: string; price: string; facts: string[]; url: string };

// Checked on each provider's own pricing page on 13 December 2026. Prices change: confirm before buying.
const PROVIDERS: Option[] = [
  { id: 'bolna', name: 'Bolna', fit: 'Recommended for Indian buyers', price: '₹3.7 to ₹5.5 a minute, no monthly fee',
    facts: ['Hindi, Hinglish and 22+ Indian languages', 'Works with Plivo or Twilio Indian numbers', 'Up to 10 calls at once ($300 pilot pack: 25)', '$5 free credit to try it'],
    url: 'https://www.bolna.ai/pricing' },
  { id: 'retell', name: 'Retell AI', fit: 'Strong testing and call review tools', price: 'About $0.10 to $0.20 a minute all-in, no monthly fee',
    facts: ['English first; Indian languages not listed', 'Phone lines listed for the US only', '20 calls at once included', 'Practice-call simulator and call quality checks'],
    url: 'https://www.retellai.com/pricing' },
  { id: 'vapi', name: 'Vapi', fit: 'Most flexible for developers', price: '$0.05 a minute plus voice and phone costs (about $0.11 all-in)',
    facts: ['$0 plan with 4 calls at once, or $29 a month for 10', 'Bring your own phone line (Twilio, Telnyx, Vonage)', 'Indian languages depend on the voice models picked', '$5 free credit to try it'],
    url: 'https://vapi.ai/pricing' },
];

const STEPS = ['Pick a provider', 'Connect its account and a phone number', 'Teach it your projects and test it', 'Live calls on your leads'];

export function ConnectVoiceAgentPage() {
  const q = useCallingProvider();
  const save = useSaveCallingProvider();
  const canEdit = useSession((st) => actsAsBusinessAdmin(st));
  const picked = q.data ?? '';
  const pick = (o: Option) => save.mutate(o.id, {
    onSuccess: () => toast({ tone: 'success', title: `${o.name} picked`, body: 'Recorded in the audit log. No calls are made until the connection is built.' }),
    onError: (e) => toast({ tone: 'error', title: 'Couldn’t save the pick', body: e.message }),
  });

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="AI calling" description="Pick the voice agent that will call your leads. The real connection is built next (backend phase 5), so no calls are made yet." />

      <ol className="grid grid-cols-4 gap-3 max-xl:grid-cols-2 max-sm:grid-cols-1" aria-label="Steps to live AI calls">
        {STEPS.map((s, i) => {
          const done = i === 0 && picked !== '';
          const current = i === (picked ? 1 : 0);
          return (
            <li key={s} className={cn('flex items-center gap-3 rounded-md border p-3 text-sm', current ? 'border-accent bg-accent-subtle text-fg' : 'border-subtle text-fg-secondary')}>
              <span className={cn('grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold', done ? 'bg-accent text-on-accent' : 'bg-sunken')} aria-hidden>{done ? <Check className="size-4" /> : i + 1}</span>
              <span>{s}{done && <span className="sr-only"> (done)</span>}{current && <span className="sr-only"> (current step)</span>}</span>
            </li>
          );
        })}
      </ol>

      {q.isError ? <ErrorState body={q.error.message} onRetry={() => q.refetch()} /> : (
        <ul className="grid grid-cols-3 gap-4 max-xl:grid-cols-2 max-md:grid-cols-1">
          {q.isPending ? [0, 1, 2].map((i) => <li key={i}><Skeleton className="h-80 rounded-lg" /></li>) : PROVIDERS.map((o) => {
            const isPicked = picked === o.id;
            return (
              <li key={o.id}>
                <Card className={cn('flex h-full flex-col gap-3 p-5 max-sm:p-4', isPicked && 'border-accent')}>
                  <div className="flex items-start justify-between gap-3">
                    <span className="grid size-10 place-items-center rounded-md bg-sunken text-fg-secondary"><PhoneCall className="size-5" aria-hidden /></span>
                    {isPicked ? <Badge tone="success">Picked</Badge> : o.id === 'bolna' ? <Badge tone="accent">Recommended</Badge> : null}
                  </div>
                  <div><h3 className="text-md font-semibold text-fg">{o.name}</h3><p className="text-xs text-fg-muted">{o.fit}</p></div>
                  <p className="text-sm font-medium text-fg">{o.price}</p>
                  <ul className="flex flex-col gap-1.5 text-sm text-fg-secondary">
                    {o.facts.map((f) => <li key={f} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-fg-muted" aria-hidden />{f}</li>)}
                  </ul>
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-subtle pt-3">
                    <a href={o.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs text-fg-muted underline-offset-2 hover:text-fg hover:underline">
                      Pricing page<ExternalLink className="size-3.5" aria-hidden /><span className="sr-only"> (opens in a new tab)</span>
                    </a>
                    <Button size="sm" variant={isPicked ? 'secondary' : 'primary'} disabled={!canEdit || isPicked} loading={save.isPending && save.variables === o.id} onClick={() => pick(o)}>
                      {isPicked ? 'Picked' : `Pick ${o.name}`}
                    </Button>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-xs text-fg-muted">
        {canEdit ? 'Prices checked on each provider’s pricing page on 13 Dec 2026 and change often; confirm before buying. ' : 'Only the business admin can pick the provider. '}
        Every provider bills per minute of talk, so 1,000 three-minute calls a month cost roughly ₹11,000 to ₹50,000.
      </p>
    </div>
  );
}
