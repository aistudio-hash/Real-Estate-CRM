'use client';
/**
 * The page a new client fills in before their setup starts (/client-onboarding): nine short steps, no sign-in. Answers save by
 * themselves, "I don't have this yet" keeps a missing paper from blocking the rest, and everything lands under Super Admin.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, CircleAlert, Clock, LoaderCircle, Plus, Undo2 } from 'lucide-react';
import { answerError, isFilled, isShown, ONBOARDING, onboardingFileSchema, rowsOf, tally, withoutRow, type OnboardingAnswers, type OnboardingField, type OnboardingFile, type OnboardingValue } from '@fms/shared/onboarding';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ErrorState, confirmAction } from '@/components/ui/feedback';
import { FormField } from '@/components/ui/form';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/overlay';
import { cn } from '@/lib/cn';
import { env } from '@/lib/env';
import { useOnboardingForm } from './useOnboardingForm';

type Form = ReturnType<typeof useOnboardingForm>;
type Change = (fn: (a: OnboardingAnswers) => OnboardingAnswers) => void;

export function OnboardingForm() {
  const form = useOnboardingForm();
  return (
    <div className="min-h-dvh bg-page text-fg">
      <header className="border-b border-default bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-6 py-4 max-sm:px-4">
          <div><p className="font-semibold">Client onboarding</p><p className="text-sm text-fg-muted">Everything we need to set up your Real Estate FMS</p></div>
          {form.phase === 'ready' && <SaveState form={form} />}
        </div>
      </header>
      {env.data === 'mock' && <p className="bg-info-subtle px-4 py-2 text-center text-sm text-info">Demo: your answers stay in this browser and nothing is sent.</p>}
      {form.phase === 'ready' ? <Steps form={form} /> : (
        <main className="mx-auto max-w-lg px-4 py-16">
          {form.phase === 'loading' ? <p role="status" className="flex items-center gap-2 text-fg-muted"><LoaderCircle className="size-4 animate-spin" aria-hidden />Opening your form…</p>
          : form.phase === 'failed' ? <ErrorState title="Your form did not open" body={form.problem} onRetry={form.retry} /> : (
            <Card className="p-6">
              <h1 className="text-xl font-semibold">Your details are approved</h1>
              <p className="mt-2 text-fg-secondary">We are setting up your system. To change something now, call or message your contact with us.</p>
              <Button variant="secondary" className="mt-5" onClick={form.startNew}>Fill in a form for another business</Button>
            </Card>
          )}
        </main>
      )}
    </div>
  );
}

function SaveState({ form: { saving, started } }: { form: Form }) {
  const [Icon, text] = saving === 'saving' ? [LoaderCircle, 'Saving…'] as const : saving === 'saved' ? [Check, 'Saved'] as const
    : saving === 'error' ? [CircleAlert, 'Not saved yet'] as const : [Clock, started ? 'Saving…' : 'Saves once you give your business name'] as const;
  return <p role="status" className={cn('flex items-center gap-1.5 text-sm', saving === 'error' ? 'text-error' : 'text-fg-muted')}><Icon className={cn('size-4', saving === 'saving' && 'motion-safe:animate-spin')} aria-hidden />{text}</p>;
}

const left = (t: ReturnType<typeof tally>) => (t.missing ? `${t.missing} left` : t.later ? `${t.later} later` : 'Done');

function Steps({ form }: { form: Form }) {
  const { answers: a, change: save } = form;
  const [step, setStep] = useState(0);
  const [undo, setUndo] = useState<{ answers: OnboardingAnswers; name: string } | null>(null);
  const [stopped, setStopped] = useState(false);
  const [sending, setSending] = useState(false);
  const [justSent, setJustSent] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const jumped = useRef(false);
  const section = ONBOARDING[step]!, all = tally(a), next = ONBOARDING[step + 1];
  // Undo puts back the whole form as it was, so it is offered only until the next change.
  const change: Change = (fn) => { setUndo(null); setJustSent(false); save(fn); };
  const go = (n: number) => { jumped.current = true; setUndo(null); setJustSent(false); setStopped(false); setStep(n); };
  useEffect(() => { if (jumped.current) { heading.current?.focus({ preventScroll: true }); window.scrollTo(0, 0); } }, [step]);

  const send = async () => {
    if (all.missing) { setStopped(true); return; }
    setSending(true);
    // A failed save explains itself in the red line above the buttons.
    try { await form.save(true); setJustSent(true); } catch { /* shown */ }
    setSending(false);
  };
  const startNew = async () => {
    if (await confirmAction({ title: 'Start a new form?', body: 'This form closes on this device. If it has a business name, our team already has it.', confirmLabel: 'Start a new form' })) { form.startNew(); go(0); }
  };
  const bar = <div role="progressbar" aria-label="Needed answers given" aria-valuenow={all.percent} aria-valuemin={0} aria-valuemax={100} className="h-1.5 overflow-hidden rounded-full bg-sunken"><div className="h-full rounded-full bg-accent transition-[width] transition-fms" style={{ width: `${all.percent}%` }} /></div>;

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-[260px_minmax(0,1fr)] items-start gap-8 px-6 py-8 max-lg:grid-cols-1 max-lg:gap-5 max-sm:px-4 max-sm:py-5">
      <nav aria-label="Steps" className="sticky top-6 flex flex-col gap-3 max-lg:hidden">
        <p className="truncate font-semibold">{String(a.v['biz.name'] || 'Your form')}</p>
        {bar}
        <ol className="flex flex-col gap-0.5">
          {ONBOARDING.map((s, i) => {
            const t = tally(a, s);
            return <li key={s.id}><button type="button" onClick={() => go(i)} aria-current={i === step ? 'step' : undefined}
              className={cn('flex min-h-10 w-full items-center justify-between gap-2 rounded-md px-3 text-left text-sm transition-colors transition-fms', i === step ? 'bg-accent-subtle font-semibold text-accent-subtle-fg' : 'text-fg-secondary hover:bg-hover')}>
              <span>{i + 1}. {s.title}</span><span className={cn('shrink-0 text-xs font-medium', !t.missing && !t.later ? 'text-success' : i === step ? '' : 'text-fg-muted')}>{left(t)}</span></button></li>;
          })}
        </ol>
        <button type="button" onClick={startNew} className="min-h-6 self-start text-left text-sm text-fg-muted underline underline-offset-4 hover:text-fg">Not your form? Start a new one</button>
      </nav>

      <main className="flex min-w-0 flex-col gap-5">
        <div className="flex flex-col gap-3 lg:hidden">
          <Select aria-label="Step" value={step} onChange={(e) => go(Number(e.target.value))}>{ONBOARDING.map((s, i) => <option key={s.id} value={i}>{i + 1}. {s.title} ({left(tally(a, s)).toLowerCase()})</option>)}</Select>
          {bar}
        </div>
        {form.sent && (
          <div role="status" className="rounded-md border border-success/30 bg-success-subtle p-4 text-sm">
            <p className="font-semibold text-success">{justSent ? 'Thank you, your details are sent.' : 'You have sent your details.'}</p>
            <p className="text-fg-secondary">Our team checks them and contacts you. Until then you can still change anything here.</p>
          </div>
        )}
        <div>
          <h1 ref={heading} tabIndex={-1} className="text-2xl font-semibold tracking-tight outline-none">{section.title}</h1>
          <p className="mt-1 max-w-2xl text-fg-secondary">{section.intro}</p>
          {step === 0 && <p className="mt-2 max-w-2xl text-fg-secondary">Your answers save by themselves, so you can stop and come back on this device. <strong className="text-fg">Never type a password or a secret key here.</strong> We collect account access separately.</p>}
        </div>
        <Card className="p-6 max-sm:p-4">
          <Grid>{section.fields.map((f) => <Field key={f.k} form={form} change={change} prefix={`${section.id}.`} field={f} onRemoved={setUndo} />)}</Grid>
        </Card>
        {undo && <p role="status" className="flex flex-wrap items-center gap-3 text-sm text-fg-secondary">{undo.name} is removed.<Button size="sm" variant="secondary" onClick={() => { const { answers } = undo; change(() => answers); }}><Undo2 />Undo</Button></p>}
        {form.saving === 'error' && <ErrorState title="Your answers are not saved with us yet" body={`${form.problem} They are kept on this device.`} onRetry={() => void form.save().catch(() => {})} />}
        <div className="flex flex-wrap justify-between gap-3">
          <Button size="lg" variant="secondary" disabled={!step} onClick={() => go(step - 1)}><ArrowLeft />Back</Button>
          {next ? <Button size="lg" onClick={() => go(step + 1)}>Next: {next.title}<ArrowRight /></Button>
            : <Button size="lg" loading={sending} onClick={send}>{form.sent ? 'Send my changes' : 'Send my details'}</Button>}
        </div>
        <button type="button" onClick={startNew} className="min-h-6 self-start text-sm text-fg-muted underline underline-offset-4 hover:text-fg lg:hidden">Not your form? Start a new one</button>
      </main>

      <Dialog open={stopped} onOpenChange={setStopped}>
        {stopped && <DialogContent title={`${all.missing} needed ${all.missing === 1 ? 'answer is' : 'answers are'} still empty`} description="Fill them in, or choose “I don’t have this yet” next to each one." footer={<DialogClose asChild><Button variant="secondary">Close</Button></DialogClose>}>
          <ul className="flex flex-col">{ONBOARDING.map((s, i) => { const t = tally(a, s); return t.missing ? <li key={s.id}><Button variant="link" className="min-h-10" onClick={() => go(i)}>{i + 1}. {s.title}: {t.missing} left</Button></li> : null; })}</ul>
        </DialogContent>}
      </Dialog>
    </div>
  );
}

const Grid = ({ children }: { children: React.ReactNode }) => <div className="grid grid-cols-2 gap-x-5 gap-y-6 max-md:grid-cols-1">{children}</div>;
interface FieldProps { form: Form; change: Change; prefix: string; field: OnboardingField; onRemoved: (u: { answers: OnboardingAnswers; name: string }) => void }

function Field(p: FieldProps) {
  const { form: { answers: a }, change, prefix, field: f } = p;
  if (!isShown(a, prefix, f)) return null;
  const key = prefix + f.k, value = a.v[key], full = (f.wide || f.type === 'rows') && 'md:col-span-2';
  const set = (v: OnboardingValue) => change((x) => ({ ...x, v: { ...x.v, [key]: v } }));
  const setLater = (on: boolean) => change((x) => {
    const later = { ...x.later, [key]: true };
    if (!on) delete later[key];
    return { ...x, later };
  });
  if (a.later[key]) return (
    <div className={cn('flex flex-col gap-1.5', full)}>
      <p className="text-sm font-semibold">{f.label}</p>
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-2 rounded-md bg-warning-subtle px-3 text-sm text-warning"><span>You’ll send this later</span>
        <button type="button" aria-label={`Fill in now: ${f.label}`} className="min-h-8 font-semibold underline underline-offset-4" onClick={() => setLater(false)}>Fill it in now</button></div>
    </div>
  );
  const empty = f.type === 'rows' ? !rowsOf(a, f, key).length : !isFilled(value);
  return (
    <div className={cn('flex min-w-0 flex-col items-start gap-1.5', full)}>
      <div className="w-full">
        {f.type === 'rows' ? <Rows {...p} id={key} /> : f.type === 'one' || f.type === 'many' ? <Choices field={f} value={value} set={set} />
          : f.type === 'file' ? <Files {...p} value={(value ?? []) as OnboardingFile[]} id={key} /> : <Typed field={f} value={String(value ?? '')} set={set} />}
      </div>
      {f.needed && !f.noLater && empty && <button type="button" aria-label={`I don’t have this yet: ${f.label}`} className="min-h-6 text-xs font-medium text-fg-muted underline underline-offset-4 hover:text-fg" onClick={() => setLater(true)}>I don’t have this yet</button>}
    </div>
  );
}

const INPUT: Partial<Record<OnboardingField['type'], React.InputHTMLAttributes<HTMLInputElement>>> = {
  email: { type: 'email' }, mobile: { type: 'tel' }, phone: { type: 'tel' }, url: { type: 'url' }, date: { type: 'date' }, month: { type: 'month', placeholder: '2028-12' }, time: { type: 'time' },
  number: { inputMode: 'decimal' }, pin: { inputMode: 'numeric' }, gst: { autoCapitalize: 'characters' },
};
function Typed({ field: f, value, set }: { field: OnboardingField; value: string; set: (v: string) => void }) {
  // Wrong only after leaving the field: nobody likes a red line while still typing.
  const [checked, setChecked] = useState(!!value);
  const props = { value, placeholder: f.placeholder, maxLength: 5000, onChange: (e: { target: { value: string } }) => set(e.target.value), onBlur: () => setChecked(true) };
  return (
    <FormField label={f.label} hint={f.hint} optional={!f.needed} error={(checked && answerError(f, value)) || undefined}>
      {(p) => (f.type === 'long' ? <Textarea {...p} {...props} /> : <Input {...p} {...INPUT[f.type]} {...props} placeholder={f.placeholder ?? INPUT[f.type]?.placeholder} />)}
    </FormField>
  );
}

const Legend = ({ field: f, as: As = 'legend', id }: { field: OnboardingField; as?: 'legend' | 'p'; id?: string }) => (
  <As id={id} className="mb-1.5 text-sm font-semibold">{f.label}{!f.needed && <span className="ml-1 font-normal text-fg-muted">(optional)</span>}</As>
);

function Choices({ field: f, value, set }: { field: OnboardingField; value?: OnboardingValue; set: (v: OnboardingValue) => void }) {
  const name = useId(), many = f.type === 'many', picked = (many ? value ?? [] : [value]) as (string | undefined)[];
  return (
    <fieldset>
      <Legend field={f} />
      <div className="flex flex-wrap gap-2">
        {f.options!.map((o) => (
          <label key={o} className="relative flex min-h-10 cursor-pointer items-center gap-1.5 rounded-md border border-default bg-surface px-3 text-sm transition-colors transition-fms hover:border-strong has-checked:border-accent has-checked:bg-accent-subtle has-checked:font-semibold has-checked:text-accent-subtle-fg has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus">
            <input type={many ? 'checkbox' : 'radio'} name={name} className="sr-only" checked={picked.includes(o)}
              onChange={(e) => set(many ? f.options!.filter((x) => (x === o ? e.target.checked : picked.includes(x))) : o)} />
            {picked.includes(o) && <Check className="size-4" aria-hidden />}{o}
          </label>
        ))}
      </div>
      {f.hint && <p className="mt-1.5 text-xs text-fg-muted">{f.hint}</p>}
    </fieldset>
  );
}

function Files({ form, change, field: f, value, id }: FieldProps & { value: OnboardingFile[]; id: string }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const set = (fn: (files: OnboardingFile[]) => OnboardingFile[]) => change((x) => ({ ...x, v: { ...x.v, [id]: fn((x.v[id] ?? []) as OnboardingFile[]) } }));
  const add = async (files: File[]) => {
    const wrong: string[] = [];
    for (const file of files) {
      const r = onboardingFileSchema.safeParse({ name: file.name, size: file.size });
      if (!r.success) { wrong.push(`${file.name}: ${r.error.issues[0]!.message}.`); continue; }
      setBusy(file.name);
      try { const done = await form.upload(file); set((l) => [...l, done]); } catch (e) { wrong.push((e as Error).message); }
    }
    setBusy(''); setError(wrong.join(' '));
  };
  return (
    <div>
      <FormField label={f.label} optional={!f.needed} hint={f.hint ?? 'Up to 50 MB each.'} error={error || undefined}>
        {(p) => <input {...p} type="file" multiple accept={f.accept} disabled={!!busy} onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ''; void add(files); }}
          className="w-full rounded-md border border-dashed border-strong bg-surface p-2 text-sm text-fg-muted file:mr-3 file:h-8 file:cursor-pointer file:rounded-md file:border-0 file:bg-accent-subtle file:px-3 file:text-sm file:font-semibold file:text-accent-subtle-fg focus-visible:outline-2 focus-visible:outline-focus" />}
      </FormField>
      {busy && <p role="status" className="mt-2 flex items-center gap-2 text-sm text-fg-muted"><LoaderCircle className="size-4 animate-spin" aria-hidden />Uploading {busy}…</p>}
      {value.length > 0 && <ul className="mt-2 flex flex-col gap-1">{value.map((x) => (
        <li key={x.f} className="flex items-center justify-between gap-3 rounded-md bg-sunken px-3 text-sm"><span className="min-w-0 truncate">{x.n}</span>
          <button type="button" aria-label={`Remove ${x.n}`} className="min-h-9 shrink-0 font-medium text-fg-secondary underline underline-offset-4 hover:text-fg" onClick={() => set((l) => l.filter((y) => y.f !== x.f))}>Remove</button></li>
      ))}</ul>}
    </div>
  );
}

function Rows({ id: key, ...p }: FieldProps & { id: string }) {
  const { form: { answers: a }, change, field: f, onRemoved } = p;
  const label = useId(), list = useRef<HTMLDivElement>(null), added = useRef(false);
  const rows = rowsOf(a, f, key), nested = key.split('.').length > 2;
  // A new row takes the focus, so a keyboard or screen reader lands on its first question.
  useEffect(() => { if (added.current) { added.current = false; list.current?.querySelector<HTMLElement>(':scope > section:last-of-type :is(input,textarea)')?.focus(); } }, [rows.length]);
  const add = () => { added.current = true; change((x) => ({ ...x, ids: { ...x.ids, [key]: [...(x.ids[key] ?? []), Math.max(0, ...(x.ids[key] ?? [])) + 1] } })); };
  const Title = nested ? 'h3' : 'h2';
  return (
    <div role="group" aria-labelledby={label} ref={list} className="flex flex-col gap-4">
      <Legend field={f} as="p" id={label} />
      {f.hint && !rows.length && <p className="-mt-3 text-sm text-fg-muted">{f.hint}</p>}
      {rows.map(([id, title]) => (
        <section key={id} aria-label={title} className={cn('rounded-lg border border-default p-5 max-sm:p-4', nested && 'bg-sunken')}>
          <div className="mb-4 flex items-center justify-between gap-3"><Title className="min-w-0 truncate font-semibold">{title}</Title>
            {!f.fixed && <Button size="sm" variant="ghost" aria-label={`Remove ${title}`} onClick={() => { change((x) => withoutRow(x, key, id)); onRemoved({ answers: a, name: title }); }}>Remove</Button>}</div>
          <Grid>{f.fields!.map((x) => <Field key={x.k} {...p} prefix={`${key}.${id}.`} field={x} />)}</Grid>
        </section>
      ))}
      {!f.fixed && <Button variant="secondary" className="self-start" onClick={add}><Plus />Add {rows.length ? 'another' : 'a'} {f.row}</Button>}
    </div>
  );
}
