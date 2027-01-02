/** A client's WhatsApp and e-mail accounts: Amuwa connects them, tries them on its own phone, and only then turns messages on. Keys go in and never come back. */
import { useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Copy } from 'lucide-react';
import { connectionTestSchema, emailConnectSchema, listOf, MESSAGE_LANGUAGES, numbersOf, senderOf, senderParts, testContactsSchema, whatsappConnectSchema, type Channel, type ClientMessaging as Accounts, type ConnectionTest, type WhatsappConnectInput } from '@fms/shared/messaging';
import { useMessaging, useMessagingChange } from '@/data/queries';
import { RepositoryError } from '@/data/repositories';
import { DEMO_KEY, DEMO_TOKEN } from '@/data/mock/messaging';
import { env } from '@/lib/env';
import { formatWhen } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { FormError, FormField, PasswordInput } from '@/components/ui/form';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/overlay';
import { SimulatedBadge } from '@/components/domain/StatusPill';
import { amuwaAccess, useSession } from '@/store/session';
import { onField } from './ClientBilling';

const demo = env.data !== 'api';
const NAME: Record<Channel, string> = { whatsapp: 'WhatsApp', email: 'E-mail' };
const MODE = { simulated: 'Messages to customers are off', test: 'Test mode: only the test contacts are reached', live: 'Real customers get messages' } as const;
type Open = Channel | `off:${Channel}` | `test:${Channel}` | 'contacts' | 'address' | null;
const KEY_HINT = demo ? 'Switched off on the demo. Never put a real key here.' : 'Kept locked. Nobody can read it back, so it is asked for at every change.';

export function ClientMessaging({ businessId, name }: { businessId: string; name: string }) {
  const q = useMessaging(businessId);
  const full = useSession(amuwaAccess) === 'full';
  const [open, setOpen] = useState<Open>(null), [reply, setReply] = useState<string | null>(null);
  if (q.isError) return <ErrorState body={q.error.message} onRetry={() => q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96" />;
  const m = q.data, close = () => setOpen(null);
  const shown = (path: string | null) => { setOpen(null); if (path) setReply(path); };
  const actions = (c: Channel) => (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant={m[c] ? 'secondary' : 'primary'} aria-label={`${m[c] ? 'Change' : 'Connect'} ${NAME[c]}`} onClick={() => setOpen(c)}>{m[c] ? 'Change' : `Connect ${NAME[c]}`}</Button>
      {m[c] && <Button size="sm" aria-label={`Send a test: ${NAME[c]}`} onClick={() => setOpen(`test:${c}`)}>Send a test</Button>}
      {m[c] && c === 'whatsapp' && <Button size="sm" variant="secondary" onClick={() => setOpen('address')}>New reply link</Button>}
      {m[c] && <Button size="sm" variant="ghost" aria-label={`Disconnect ${NAME[c]}`} onClick={() => setOpen(`off:${c}`)}>Disconnect</Button>}
    </div>
  );
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-fg-secondary">{MODE[m.mode]}. {m.mode !== 'live' && `Connect, send a test to your own phone, and then ${full ? 'press “Open workspace” and turn on real messages in the client’s Settings.' : 'ask somebody with full access to turn on real messages.'}`}</p>
      <div className="grid grid-cols-2 items-start gap-4 max-lg:grid-cols-1">
        <Account title="WhatsApp" on={!!m.whatsapp} works={!!m.whatsapp?.lastNews} actions={actions('whatsapp')} test={m.tests.whatsapp} empty="Customers get no WhatsApp from this client yet."
          facts={m.whatsapp && (m.whatsapp.via === 'automation' ? [['Sent through', 'Our own automation'], ['Last reply or report', news(m.whatsapp.lastNews)]]
            : [['Phone number ID', m.whatsapp.phoneNumberId], ['Panel address', m.whatsapp.apiUrl], ['Language', MESSAGE_LANGUAGES[m.whatsapp.language] ?? m.whatsapp.language], ['Secret key', `•••• ${m.whatsapp.keyEnd}`], ['Last reply or report', news(m.whatsapp.lastNews)]])} />
        <Account title="E-mail" on={!!m.email} works={false} actions={actions('email')} test={m.tests.email} empty="Customers get no e-mail from this client yet."
          facts={m.email && [['Sender', m.email.from], ['Replies go to', m.email.replyTo ?? 'The sender'], ['Secret key', `•••• ${m.email.keyEnd}`]]} />
      </div>
      <Card>
        <CardHeader title="Test contacts" description="Your team’s own numbers and addresses. Tests go only here." action={<Button size="sm" variant="secondary" aria-label="Change test contacts" onClick={() => setOpen('contacts')}>Change</Button>} />
        <CardBody><Facts rows={[['WhatsApp numbers', m.testNumbers.join(', ') || 'None yet'], ['E-mail addresses', m.testEmails.join(', ') || 'None yet']]} /></CardBody>
      </Card>

      <Dialog open={!!open} onOpenChange={(o) => !o && close()}>
        {open === 'whatsapp' && <WhatsappDialog businessId={businessId} m={m} onDone={shown} />}
        {open === 'email' && <EmailDialog businessId={businessId} m={m} name={name} onDone={close} />}
        {open === 'address' && <AddressDialog businessId={businessId} onDone={shown} />}
        {open === 'contacts' && <ContactsDialog businessId={businessId} m={m} onDone={close} />}
        {open?.startsWith('test:') && <TestDialog businessId={businessId} m={m} channel={open.slice(5) as Channel} onContacts={() => setOpen('contacts')} onDone={close} />}
        {open?.startsWith('off:') && <DisconnectDialog businessId={businessId} live={m.mode === 'live'} channel={open.slice(4) as Channel} onDone={close} />}
      </Dialog>
      <Dialog open={!!reply} onOpenChange={(o) => !o && setReply(null)}>{reply && <ReplyAddress path={reply} />}</Dialog>
    </div>
  );
}
const news = (at: string | null) => (at ? formatWhen(at) : 'Nothing yet');

const Facts = ({ rows }: { rows: readonly (readonly [string, string | null])[] }) => (
  <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm max-sm:grid-cols-1">{rows.map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-xs text-fg-muted">{k}</dt><dd className="mt-0.5 break-words font-medium text-fg">{v}</dd></div>)}</dl>
);

/** `works`: something came back from it, so it is more than a saved key. */
function Account({ title, on, works, facts, empty, actions, test }: { title: string; on: boolean; works: boolean; facts: readonly (readonly [string, string | null])[] | null; empty: string; actions: ReactNode; test: ConnectionTest | null }) {
  const tried = works || (!!test && ['accepted', 'delivered', 'read'].includes(test.status));
  return (
    <Card>
      <CardHeader title={title} action={<span className="flex items-center gap-2"><span className="empty:hidden"><SimulatedBadge label="Demo data" /></span><Badge tone={!on ? 'neutral' : tried ? 'success' : 'warning'}>{!on ? 'Not connected' : tried ? 'Connected' : 'Connected, not tested'}</Badge></span>} />
      <CardBody className="flex flex-col gap-4">{facts ? <Facts rows={facts} /> : <p className="text-sm text-fg-secondary">{empty}</p>}{test && <TestResult title={title} t={test} />}{actions}</CardBody>
    </Card>
  );
}

function TestResult({ title, t }: { title: string; t: ConnectionTest }) {
  const says = {
    sending: 'Sending the test…', failed: t.error ?? 'The test did not go through.', delivered: 'The test arrived.', read: 'The test arrived and was read.',
    accepted: title === 'E-mail' ? 'The test was accepted. Look in the inbox, and in spam.' : 'WhatsApp took the test. Waiting for its report that it arrived. If none comes, the reply link is not in the panel yet.',
  }[t.status];
  const tone = t.status === 'failed' ? 'border-error/30 bg-error-subtle text-error' : t.status === 'delivered' || t.status === 'read' ? 'border-success/30 bg-success-subtle text-success' : 'border-default bg-sunken text-fg-secondary';
  return <div role="status" className={`rounded-md border px-3 py-2.5 text-sm ${tone}`}><p className="break-words font-medium">{demo && t.status !== 'failed' ? 'Demo: nothing was sent. On the real system you read here whether the test arrived.' : says}</p><p className="mt-0.5 break-words text-xs">{t.to} · {formatWhen(t.at)}</p></div>;
}

function WhatsappDialog({ businessId, m, onDone }: { businessId: string; m: Accounts; onDone: (path: string | null) => void }) {
  const save = useMessagingChange(businessId, (r, v: WhatsappConnectInput) => r.connectWhatsapp(businessId, v));
  const [banner, setBanner] = useState<string | null>(null);
  const { register, handleSubmit, setError, formState: { errors } } = useForm<WhatsappConnectInput>({ resolver: zodResolver(whatsappConnectSchema),
    defaultValues: { token: demo ? DEMO_TOKEN : '', apiUrl: m.whatsapp?.apiUrl ?? m.panelUrl ?? '', phoneNumberId: m.whatsapp?.phoneNumberId ?? '', language: m.whatsapp?.language ?? 'en' } });
  return (
    <DialogContent title={m.whatsapp ? 'Change the WhatsApp account' : 'Connect WhatsApp'} description="Copy these from our WhatsApp panel, for this client’s own number."
      footer={<><DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose><Button type="submit" form="wa" loading={save.isPending}>{m.whatsapp ? 'Save' : 'Connect'}</Button></>}>
      <form id="wa" noValidate autoComplete="off" className="flex flex-col gap-4" onSubmit={handleSubmit((v) => save.mutate(v, { onSuccess: ({ replyPath }) => { toast({ tone: 'success', title: 'WhatsApp is connected', body: 'Now send a test.' }); onDone(replyPath); }, onError: onField(setError, setBanner) }))}>
        <FormError message={banner} />
        {m.whatsapp?.via === 'automation' && <p className="rounded-md bg-warning-subtle px-3 py-2.5 text-sm text-warning">This client’s WhatsApp goes through our own automation now. Saving here replaces that. If the panel does not have our reply link yet, press “New reply link” afterwards, or customers’ replies get lost.</p>}
        {m.whatsapp && m.mode === 'live' && <p className="rounded-md bg-warning-subtle px-3 py-2.5 text-sm text-warning">Real customers are getting messages. A wrong key stops them at once.</p>}
        <FormField label="Secret key" hint={`The panel calls it “Access token”. ${KEY_HINT}`} error={errors.token?.message}>{(p) => <PasswordInput autoComplete="new-password" spellCheck={false} {...p} {...register('token')} readOnly={demo} />}</FormField>
        <FormField label="Phone number ID" hint="A long number the panel shows next to the phone number. Not the phone number itself." error={errors.phoneNumberId?.message}>{(p) => <Input autoComplete="off" spellCheck={false} {...p} {...register('phoneNumberId')} />}</FormField>
        <FormField label="Panel address" hint="The web address our WhatsApp panel gives for sending. The same for every client." error={errors.apiUrl?.message}>{(p) => <Input type="url" autoComplete="off" spellCheck={false} {...p} {...register('apiUrl')} />}</FormField>
        <FormField label="Language of the ready-made messages" hint="As they were approved in the panel." error={errors.language?.message}>{(p) => <Select {...p} {...register('language')}>{Object.entries({ ...(m.whatsapp && { [m.whatsapp.language]: m.whatsapp.language }), ...MESSAGE_LANGUAGES }).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>}</FormField>
      </form>
    </DialogContent>
  );
}

type Sender = { key: string; name: string; address: string; replyTo: string };
function EmailDialog({ businessId, m, name, onDone }: { businessId: string; m: Accounts; name: string; onDone: () => void }) {
  const save = useMessagingChange(businessId, (r, v: Sender) => r.connectEmail(businessId, { key: v.key, from: senderOf(v.name, v.address), replyTo: v.replyTo }));
  const [banner, setBanner] = useState<string | null>(null), now = m.email && senderParts(m.email.from);
  const { register, handleSubmit, setError, formState: { errors } } = useForm<Sender>({ defaultValues: { key: demo ? DEMO_KEY : '', name: now?.name ?? name, address: now?.address ?? '', replyTo: m.email?.replyTo ?? '' } });
  const field = (f: PropertyKey | undefined, name = '') => (f === 'from' ? (/[<>@]/.test(name) ? 'name' : 'address') : f) as keyof Sender; // one rule for both boxes
  const submit = (v: Sender) => {
    const r = emailConnectSchema.safeParse({ key: v.key, from: senderOf(v.name, v.address), replyTo: v.replyTo });
    if (!r.success) { for (const e of r.error.issues) setError(field(e.path[0], v.name), { message: e.message }, { shouldFocus: true }); return; }
    save.mutate(v, { onSuccess: () => { toast({ tone: 'success', title: 'E-mail is connected', body: 'Now send a test.' }); onDone(); },
      onError: (e) => { const f = e instanceof RepositoryError ? e.field : undefined; if (f) setError(field(f, v.name), { message: e.message }); else setBanner(e.message); } });
  };
  return (
    <DialogContent title={m.email ? 'Change the e-mail account' : 'Connect e-mail'} description="We send e-mails with a service called Resend. First add the client’s web address there and wait until it says Verified. Then make a key for this client only."
      footer={<><DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose><Button type="submit" form="mail" loading={save.isPending}>{m.email ? 'Save' : 'Connect'}</Button></>}>
      <form id="mail" noValidate autoComplete="off" className="flex flex-col gap-4" onSubmit={handleSubmit(submit)}>
        <FormError message={banner} />
        <FormField label="Secret key" hint={`Resend calls it “API key”. It starts with re_. ${KEY_HINT}`} error={errors.key?.message}>{(p) => <PasswordInput autoComplete="new-password" spellCheck={false} {...p} {...register('key')} readOnly={demo} />}</FormField>
        <FormField label="Sender’s name" hint="What customers see." error={errors.name?.message}>{(p) => <Input autoComplete="off" {...p} {...register('name')} />}</FormField>
        <FormField label="Sender’s e-mail address" hint="Has to end with the web address that is Verified." error={errors.address?.message}>{(p) => <Input type="email" autoComplete="off" {...p} {...register('address')} />}</FormField>
        <FormField label="Replies go to" optional error={errors.replyTo?.message}>{(p) => <Input type="email" autoComplete="off" {...p} {...register('replyTo')} />}</FormField>
      </form>
    </DialogContent>
  );
}

function AddressDialog({ businessId, onDone }: { businessId: string; onDone: (path: string | null) => void }) {
  const make = useMessagingChange(businessId, (r) => r.newReplyAddress(businessId));
  return (
    <DialogContent size="sm" title="Make a new reply link?" description="Customers’ replies reach us through this link. Make a new one only if it was lost or somebody else has it. The old one stops working at once: customers’ replies and delivery reports are lost until the new one is in the panel."
      footer={<><DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose><Button variant="destructive" loading={make.isPending} onClick={() => make.mutate(undefined, { onSuccess: ({ replyPath }) => onDone(replyPath) })}>Make a new link</Button></>}>
      <FormError message={make.error?.message} />
    </DialogContent>
  );
}

function ReplyAddress({ path }: { path: string }) {
  const url = window.location.origin + path;
  return (
    <DialogContent title="Put this link in the panel" description="Open this number in our WhatsApp panel and paste the link where it asks for a “Webhook”. Customers’ replies and delivery reports come in through it."
      footer={<><DialogClose asChild><Button variant="secondary">I have pasted it</Button></DialogClose>
        <Button onClick={() => navigator.clipboard.writeText(url).then(() => toast({ tone: 'success', title: 'Reply link copied' }), () => toast({ tone: 'error', title: 'Could not copy', body: 'Mark the link and copy it by hand.' }))}><Copy />Copy link</Button></>}>
      <p className="break-all rounded-md bg-sunken px-3 py-2.5 font-mono text-xs text-fg" data-testid="reply-address">{url}</p>
      <p className="mt-3 text-sm font-semibold text-warning">It is shown only now. Treat it like a password.</p>
    </DialogContent>
  );
}

function ContactsDialog({ businessId, m, onDone }: { businessId: string; m: Accounts; onDone: () => void }) {
  const save = useMessagingChange(businessId, (r, v: { numbers: string[]; emails: string[] }) => r.saveTestContacts(businessId, v));
  const [numbers, setNumbers] = useState(m.testNumbers.join('\n')), [emails, setEmails] = useState(m.testEmails.join('\n')), [wrong, setWrong] = useState<{ field: string; message: string } | null>(null);
  const refused = wrong ?? (save.error ? { field: save.error instanceof RepositoryError ? save.error.field ?? '' : '', message: save.error.message } : null), at = (f: string) => (refused?.field === f ? refused.message : undefined);
  const submit = () => {
    const r = testContactsSchema.safeParse({ numbers: numbersOf(numbers), emails: listOf(emails) });
    if (!r.success) return setWrong({ field: String(r.error.issues[0].path[0]), message: r.error.issues[0].message });
    setWrong(null); save.mutate(r.data, { onSuccess: () => { toast({ tone: 'success', title: 'Test contacts saved' }); onDone(); } });
  };
  return (
    <DialogContent size="sm" title="Test contacts" description="People of your own team, never customers. One on each line."
      footer={<><DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose><Button type="submit" form="contacts" loading={save.isPending}>Save</Button></>}>
      <form id="contacts" noValidate className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <FormError message={refused && !['numbers', 'emails'].includes(refused.field) ? refused.message : null} />
        <FormField label="WhatsApp numbers" error={at('numbers')}>{(p) => <Textarea rows={3} inputMode="tel" {...p} value={numbers} onChange={(e) => setNumbers(e.target.value)} />}</FormField>
        <FormField label="E-mail addresses" error={at('emails')}>{(p) => <Textarea rows={3} inputMode="email" {...p} value={emails} onChange={(e) => setEmails(e.target.value)} />}</FormField>
      </form>
    </DialogContent>
  );
}

function TestDialog({ businessId, m, channel, onContacts, onDone }: { businessId: string; m: Accounts; channel: Channel; onContacts: () => void; onDone: () => void }) {
  const list = channel === 'email' ? m.testEmails : m.testNumbers;
  const [to, setTo] = useState(list[0] ?? '');
  const send = useMessagingChange(businessId, (r, v: { channel: Channel; to: string }) => r.sendTest(businessId, v));
  if (!list.length) return (
    <DialogContent size="sm" title="Add a test contact first" description={`Tests go only to your own team. Add a ${channel === 'email' ? 'team e-mail address' : 'team phone number'}, then send the test.`}
      footer={<><DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose><Button onClick={onContacts}>Add test contacts</Button></>}>{null}</DialogContent>
  );
  return (
    <DialogContent size="sm" title={`Send a test ${channel === 'email' ? 'e-mail' : 'WhatsApp'}`} description={channel === 'email' ? 'One short e-mail from the client’s sender. It does not count in the package.' : 'The client’s own welcome message goes to this phone. It does not count in the package, but WhatsApp may charge for it. Don’t answer it: an answer becomes a lead.'}
      footer={<><DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose><Button loading={send.isPending} onClick={() => { const r = connectionTestSchema.safeParse({ channel, to }); if (r.success) send.mutate(r.data, { onSuccess: onDone }); }}>Send test</Button></>}>
      <FormField label="Send it to" error={send.error?.message}>{(p) => <Select {...p} value={to} onChange={(e) => setTo(e.target.value)}>{list.map((x) => <option key={x}>{x}</option>)}</Select>}</FormField>
    </DialogContent>
  );
}

function DisconnectDialog({ businessId, channel, live, onDone }: { businessId: string; channel: Channel; live: boolean; onDone: () => void }) {
  const off = useMessagingChange(businessId, (r, c: Channel) => r.disconnect(businessId, c)), it = channel === 'email' ? 'e-mail' : 'WhatsApp';
  return (
    <DialogContent size="sm" title={`Disconnect ${it}?`} description={`${live ? `Customers of this client stop getting ${it} at once. ` : ''}The key is deleted here. To connect again you need it from ${channel === 'email' ? 'Resend' : 'the panel'}${channel === 'email' ? '' : ', and the reply link changes'}.`}
      footer={<><DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose><Button variant="destructive" loading={off.isPending} onClick={() => off.mutate(channel, { onSuccess: () => { toast({ tone: 'success', title: `${NAME[channel]} is disconnected` }); onDone(); } })}>Disconnect</Button></>}>
      <FormError message={off.error?.message} />
    </DialogContent>
  );
}
