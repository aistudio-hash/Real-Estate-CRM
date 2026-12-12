/**
 * One AI call. Live calls replay their (fictional) transcript in real time: lines appear as they're
 * "spoken" and captured details go from Heard to Confirmed. A Pause control stops the auto-updating
 * (WCAG 2.2.2). Taking over and ending are simulated — no call exists.
 */
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Hand, Pause, PhoneOff, Play, PhoneMissed } from 'lucide-react';
import { useCall, useLead } from '@/data/queries';
import type { AICall } from '@/data/types';
import { formatWhen } from '@/lib/format';
import { langOf } from '@/lib/lang';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { EmptyState, Skeleton, toast } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page-header';
import { SimulatedBadge } from '@/components/domain/StatusPill';
import { ConversationBubble, ExtractionField, Waveform } from '@/components/domain/LiveCall';
import { mmss, OUTCOME_TONE } from './callUtils';

export function CallDetailPage() {
  const { id = '' } = useParams();
  const { data: call, isPending } = useCall(id);
  if (isPending) return <Skeleton className="h-96" />;
  if (!call) return <EmptyState icon={<PhoneMissed />} title="Call not found" action={<Link to="/ai-calling" className={buttonVariants({ variant: 'secondary' })}>Back to AI calling</Link>} />;
  return <CallView call={call} />;
}

function CallView({ call }: { call: AICall }) {
  const { data: lead } = useLead(call.leadId);
  const isLive = call.status === 'live';
  const [t, setT] = useState(isLive ? 12 : Infinity);
  const [paused, setPaused] = useState(false);
  const [mode, setMode] = useState<'ai' | 'human' | 'ended'>('ai');
  const running = isLive && !paused && mode === 'ai' && t < call.durationSec + 2;
  useEffect(() => {
    if (!running) return;
    const h = setInterval(() => setT((x) => x + 1), 1000);
    return () => clearInterval(h);
  }, [running]);
  const finished = isLive && t >= call.durationSec + 2;
  const lines = call.transcript.filter((l) => l.at <= t);
  const name = lead?.customerName ?? 'Lead';

  return (
    <div className="flex flex-col gap-5">
      <PageHeader crumbs={[{ label: 'AI calling', to: '/ai-calling' }]}
        title={<span className="flex flex-wrap items-center gap-3">{name}<Badge tone={isLive && mode === 'ai' && !finished ? 'ai' : OUTCOME_TONE[call.status]}>{isLive ? (mode === 'human' ? 'You’re on the call' : mode === 'ended' || finished ? 'Ended' : 'Live') : call.outcome}</Badge></span>}
        description={<>{call.agentName} (AI) · {call.language} · {isLive ? <span className="tabular">{mmss(Math.min(t, call.durationSec))}</span> : `${call.durationSec ? mmss(call.durationSec) : 'not connected'} · ${formatWhen(call.startedAt)}`} <SimulatedBadge label="Simulated call" /></>}
        actions={isLive && mode === 'ai' && !finished ? <>
          <Button variant="secondary" onClick={() => setPaused((p) => !p)} aria-pressed={paused}>{paused ? <><Play />Resume replay</> : <><Pause />Pause replay</>}</Button>
          <Button variant="ai" onClick={() => { setMode('human'); toast({ tone: 'info', title: 'Taken over (simulated)', body: 'In the real product you’d join the call and the AI would stop speaking.' }); }}><Hand />Take over</Button>
          <Button variant="destructive" onClick={() => { setMode('ended'); toast({ tone: 'info', title: 'Call ended (simulated)', body: 'No real call existed.' }); }}><PhoneOff />End call</Button>
        </> : lead ? <Link to={`/leads/${lead.id}`} className={buttonVariants({ variant: 'secondary' })}>Open lead</Link> : null} />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card>
          <CardHeader title="Transcript" description={isLive ? 'Appears as the conversation happens.' : 'Shortened in the demo.'} />
          <CardBody className="space-y-3">
            {isLive && mode === 'ai' && !finished && <Waveform active={!paused} bars={48} className="mb-2" />}
            {mode === 'human' && <p role="status" className="rounded-md border border-ai-border bg-ai-subtle/50 p-3 text-sm text-fg">You’ve taken over. The AI has stopped speaking and is still taking notes (simulated).</p>}
            {lines.length === 0 && !isLive && <p className="text-sm text-fg-muted">{call.status === 'completed' ? 'Transcript not stored for this demo call.' : 'The call didn’t connect, so there’s no transcript.'}</p>}
            <ol className="space-y-3" aria-label="Transcript lines" aria-live={isLive ? 'polite' : undefined} data-testid="transcript">
              {lines.map((l, i) => (
                <li key={i}><ConversationBubble role={l.speaker} speaker={l.speaker === 'ai' ? `${call.agentName} (AI)` : name} time={mmss(l.at)} text={l.text} translation={l.translation} lang={langOf(l.text, call.language)} /></li>
              ))}
            </ol>
            {(finished || mode === 'ended') && <p role="status" className="text-sm font-medium text-fg-secondary">Call ended. The summary and captured details are saved to the lead (simulated).</p>}
          </CardBody>
        </Card>

        <div className="flex flex-col gap-5">
          {call.summary && <Card><CardHeader title="AI summary" /><CardBody><p className="text-sm text-fg-secondary">{call.summary}</p></CardBody></Card>}
          <Card>
            <CardHeader title="Captured" description="Heard = the AI picked it up. Confirmed = the customer agreed when it was read back." />
            <CardBody className="space-y-2" data-testid="captured">
              {call.extracted.length === 0 ? <p className="text-sm text-fg-muted">Nothing captured on this call.</p>
                : call.extracted.map((x) => (
                  <ExtractionField key={x.label} label={x.label} emptyText={t >= x.at ? 'Customer declined to say' : 'Listening…'}
                    value={t >= x.at ? x.value : undefined}
                    state={t < x.at ? 'pending' : x.confirmedAt !== undefined && t >= x.confirmedAt ? 'confirmed' : 'provisional'} />
                ))}
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
