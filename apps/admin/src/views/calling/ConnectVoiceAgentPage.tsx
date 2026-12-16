/**
 * Real-data AI calling setup. Step 1: the business admin picks the voice agent provider (one of three with a card, or any other
 * by name). Step 2: they save its API key (kept in Supabase Vault, never shown again) and the number it calls from. Steps 3
 * and 4 are backend phase 5: nothing calls out from here.
 */
import { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, ExternalLink, Plus } from 'lucide-react';
import { KeyRound, PhoneCall } from '@/components/ui/icons';
import { useCallingConnection, useCallingProvider, useConnectCalling, useDisconnectCalling, useSaveCallingProvider } from '@/data/queries';
import { RepositoryError, type CallingConnection } from '@/data/repositories';
import { formatWhen } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { FormError, FormField } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { cn } from '@/lib/cn';
import { actsAsBusinessAdmin, useSession } from '@/store/session';

type Option = { id: string; name: string; fit: string; price: string; facts: string[]; url: string };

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
// Typing suggestions only; any name can be saved.
const OTHER_NAMES = ['Bland AI', 'Synthflow', 'ElevenLabs Agents', 'Sarvam AI', 'Smallest AI', 'Exotel', 'Ozonetel', 'Plivo', 'Twilio'];

const STEPS = ['Pick a provider', 'Connect its account and a phone number', 'Teach it your projects and test it', 'Live calls on your leads'];
const nameOf = (p: string) => PROVIDERS.find((o) => o.id === p)?.name ?? p;

export function ConnectVoiceAgentPage() {
  const q = useCallingProvider();
  const conn = useCallingConnection();
  const canEdit = useSession((st) => actsAsBusinessAdmin(st));
  const picked = q.data ?? '';
  const connected = conn.data ?? null;
  const [chosen, setStep] = useState<number | null>(null);
  // Until the admin moves between steps, open the first one not done yet.
  const step = chosen ?? (!picked ? 0 : !connected ? 1 : 2);
  const reachable = (i: number) => i === 0 || (i === 1 && picked !== '') || (i === 2 && connected !== null);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="AI calling" description="Set up the voice agent that will call your leads. Live calls are built next (backend phase 5), so no calls are made yet." />

      <ol className="grid grid-cols-4 gap-3 max-xl:grid-cols-2 max-sm:grid-cols-1" aria-label="Steps to live AI calls">
        {STEPS.map((s, i) => {
          const done = (i === 0 && picked !== '') || (i === 1 && connected !== null);
          const current = i === step;
          return (
            <li key={s}>
              <button type="button" disabled={!reachable(i)} onClick={() => setStep(i)} aria-current={current ? 'step' : undefined}
                className={cn('flex h-full w-full items-center gap-3 rounded-md border p-3 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-accent',
                  current ? 'border-accent bg-accent-subtle text-fg' : 'border-subtle text-fg-secondary',
                  reachable(i) && !current && 'hover:border-default hover:text-fg', !reachable(i) && 'cursor-not-allowed opacity-70')}>
                <span className={cn('grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold', done ? 'bg-accent text-on-accent' : 'bg-sunken')} aria-hidden>{done ? <Check className="size-4" /> : i + 1}</span>
                <span>{s}{done && <span className="sr-only"> (done)</span>}</span>
              </button>
            </li>
          );
        })}
      </ol>

      {q.isError ? <ErrorState body={q.error.message} onRetry={() => q.refetch()} />
        : conn.isError ? <ErrorState body={conn.error.message} onRetry={() => conn.refetch()} />
        : q.isPending || conn.isPending ? <Skeleton className="h-80 rounded-lg" />
        : step === 0 ? <PickStep picked={picked} canEdit={canEdit} onNext={() => setStep(1)} />
        : step === 1 ? <ConnectStep provider={picked} connection={connected} canEdit={canEdit} onBack={() => setStep(0)} onNext={() => setStep(2)} onSaved={() => setStep(1)} />
        : <LaterStep onBack={() => setStep(1)} />}
    </div>
  );
}

function PickStep({ picked, canEdit, onNext }: { picked: string; canEdit: boolean; onNext: () => void }) {
  const save = useSaveCallingProvider();
  const isOther = picked !== '' && !PROVIDERS.some((o) => o.id === picked);
  const [other, setOther] = useState(isOther ? picked : '');
  const pick = (id: string) => save.mutate(id, {
    onSuccess: () => { toast({ tone: 'success', title: `${nameOf(id)} picked`, body: 'Recorded in the audit log. Next, connect its account.' }); onNext(); },
    onError: (e) => toast({ tone: 'error', title: 'Couldn’t save the pick', body: e.message }),
  });
  const otherName = other.trim();

  return (
    <>
      <ul className="grid grid-cols-4 gap-4 max-2xl:grid-cols-2 max-md:grid-cols-1">
        {PROVIDERS.map((o) => {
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
                  {isPicked
                    ? <Button size="sm" onClick={onNext}>Next<ArrowRight /></Button>
                    : <Button size="sm" disabled={!canEdit} loading={save.isPending && save.variables === o.id} onClick={() => pick(o.id)}>Pick {o.name}</Button>}
                </div>
              </Card>
            </li>
          );
        })}
        <li>
          <Card className={cn('flex h-full flex-col gap-3 p-5 max-sm:p-4', isOther && 'border-accent')}>
            <div className="flex items-start justify-between gap-3">
              <span className="grid size-10 place-items-center rounded-md bg-sunken text-fg-secondary"><Plus className="size-5" aria-hidden /></span>
              {isOther && <Badge tone="success">Picked</Badge>}
            </div>
            <div><h3 className="text-md font-semibold text-fg">Another provider</h3><p className="text-xs text-fg-muted">Any voice agent service you already use or prefer</p></div>
            <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); if (otherName.length >= 2) pick(otherName); }}>
              <FormField label="Provider name" hint="Type any name. You’ll add its API key and number in the next step.">
                {(a) => <Input {...a} list="other-providers" maxLength={60} disabled={!canEdit} value={other} onChange={(e) => setOther(e.target.value)} placeholder="For example, Synthflow" />}
              </FormField>
              <datalist id="other-providers">{OTHER_NAMES.map((n) => <option key={n} value={n} />)}</datalist>
              <div className="flex justify-end border-t border-subtle pt-3">
                {isOther && otherName === picked
                  ? <Button size="sm" type="button" onClick={onNext}>Next<ArrowRight /></Button>
                  : <Button size="sm" type="submit" disabled={!canEdit || otherName.length < 2 || /[<>]/.test(otherName)} loading={save.isPending && save.variables === otherName}>
                      Pick {otherName.length >= 2 ? otherName : 'this provider'}</Button>}
              </div>
            </form>
          </Card>
        </li>
      </ul>
      <p className="text-xs text-fg-muted">
        {canEdit ? 'Prices checked on each provider’s pricing page on 13 Dec 2026 and change often; confirm before buying. Picking another provider later removes the saved key and number. ' : 'Only the business admin can pick the provider. '}
        Every provider bills per minute of talk, so 1,000 three-minute calls a month cost roughly ₹11,000 to ₹50,000.
      </p>
    </>
  );
}

function ConnectStep({ provider, connection, canEdit, onBack, onNext, onSaved }: {
  provider: string; connection: CallingConnection | null; canEdit: boolean; onBack: () => void; onNext: () => void; onSaved: () => void;
}) {
  const connect = useConnectCalling();
  const disconnect = useDisconnectCalling();
  const [editing, setEditing] = useState(false);
  const [key, setKey] = useState('');
  const [phone, setPhone] = useState(connection?.phone ?? '');
  const [apiUrl, setApiUrl] = useState(connection?.apiUrl ?? '');
  const name = nameOf(provider);
  const custom = !PROVIDERS.some((o) => o.id === provider);
  const fieldError = (f: string) => (connect.error instanceof RepositoryError && connect.error.field === f ? connect.error.message : undefined);

  const form = (
    <form className="flex max-w-xl flex-col gap-4" onSubmit={(e) => { e.preventDefault(); connect.mutate({ key: key.trim(), phone: phone.trim(), apiUrl: apiUrl.trim() }, {
      onSuccess: () => { setKey(''); setEditing(false); onSaved(); toast({ tone: 'success', title: `${name} account saved`, body: 'The key is stored encrypted and is never shown again.' }); } }); }}>
      <FormError message={connect.error && !fieldError('key') && !fieldError('phone') && !fieldError('apiUrl') ? connect.error.message : undefined} />
      <FormField label="API key" hint={`From your ${name} dashboard, usually under Developers or API keys. Stored encrypted; nobody can read it back.`} error={fieldError('key')}>
        {(a) => <Input {...a} type="password" autoComplete="off" spellCheck={false} disabled={!canEdit} value={key} onChange={(e) => setKey(e.target.value)} />}
      </FormField>
      <FormField label="Phone number the agent calls from" hint="The number you bought or linked in your provider’s account, with its country code, like +91 98765 43210." error={fieldError('phone')}>
        {(a) => <Input {...a} type="tel" inputMode="tel" autoComplete="off" disabled={!canEdit} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98765 43210" />}
      </FormField>
      {custom && (
        <FormField label="API address (optional)" hint="Only if your provider gave you one, for example https://api.example.com/v1." error={fieldError('apiUrl')}>
          {(a) => <Input {...a} type="url" autoComplete="off" spellCheck={false} disabled={!canEdit} value={apiUrl} onChange={(e) => setApiUrl(e.target.value)} placeholder="https://" />}
        </FormField>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!canEdit || key.trim().length < 8 || phone.trim().length < 8} loading={connect.isPending}><KeyRound />{connection ? 'Save new key' : 'Connect'}</Button>
        {editing && <Button type="button" variant="secondary" onClick={() => setEditing(false)}>Cancel</Button>}
      </div>
    </form>
  );

  return (
    <Card>
      <CardHeader title={`Connect your ${name} account`}
        description="The FMS keeps the key and number ready for live calls. It doesn’t contact the provider yet, so the key is checked when calling goes live (backend phase 5)."
        action={connection && <Badge tone="success">Connected</Badge>} />
      <div className="flex flex-col gap-5 p-5 pt-4 max-sm:p-4">
        {!canEdit && <p className="text-sm text-fg-secondary">Only the business admin can connect the account.</p>}
        {!connection || editing ? form : (
          <>
            <dl className="grid max-w-xl grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
              <dt className="text-fg-muted">Provider</dt><dd className="font-medium text-fg">{name}</dd>
              <dt className="text-fg-muted">Calls from</dt><dd className="tabular font-medium text-fg">{connection.phone}</dd>
              <dt className="text-fg-muted">API key</dt><dd className="tabular font-medium text-fg">•••• {connection.keyHint}</dd>
              {connection.apiUrl && <><dt className="text-fg-muted">API address</dt><dd className="break-all font-medium text-fg">{connection.apiUrl}</dd></>}
              <dt className="text-fg-muted">Saved</dt><dd className="text-fg">{formatWhen(connection.connectedAt)}</dd>
            </dl>
            {canEdit && (
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => setEditing(true)}>Replace key or number</Button>
                <Button variant="ghost" loading={disconnect.isPending} onClick={() => disconnect.mutate(undefined, {
                  onSuccess: () => toast({ tone: 'success', title: `${name} disconnected`, body: 'The key is deleted.' }),
                  onError: (err) => toast({ tone: 'error', title: 'Couldn’t disconnect', body: err.message }) })}>Disconnect</Button>
              </div>
            )}
          </>
        )}
        <div className="flex flex-wrap justify-between gap-2 border-t border-subtle pt-4">
          <Button variant="secondary" onClick={onBack}><ArrowLeft />Back</Button>
          <Button disabled={!connection} onClick={onNext}>Next<ArrowRight /></Button>
        </div>
      </div>
    </Card>
  );
}

function LaterStep({ onBack }: { onBack: () => void }) {
  return (
    <Card>
      <CardHeader title="Teach it your projects and test it" description="This step arrives with live calling (backend phase 5): the agent learns your projects, prices and calling hours, and you hear a test call before any lead is called." />
      <div className="mt-4 flex border-t border-subtle p-5 max-sm:p-4">
        <Button variant="secondary" onClick={onBack}><ArrowLeft />Back</Button>
      </div>
    </Card>
  );
}
