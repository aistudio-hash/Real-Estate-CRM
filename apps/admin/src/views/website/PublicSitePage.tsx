/**
 * Public property website (/site/:projectId) — what home buyers see, no sign-in.
 * Built from the studio's sections. The 3D view is a lightweight CSS 3D building (no extra library);
 * the full Three.js walkthrough is a build-phase item. The assistant and enquiry are simulated:
 * an enquiry creates a real lead in the demo data, nothing is sent.
 */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from '@/lib/router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Check, RotateCcw, RotateCw } from 'lucide-react';
import { Bot, Building2, CalendarCheck, MapPin, Send } from '@/components/ui/icons';
import { useEnquire, useProject, useWebsite } from '@/data/queries';
import { enquirySchema, type EnquiryInput } from '@/data/schemas';
import { assistantAnswer } from '@/data/website';
import { RepositoryError } from '@/data/repositories';
import type { ProjectDetail, ProjectWebsite, Tower } from '@/data/types';
import { formatCount, formatINR, todayIST } from '@/lib/format';
import { cn } from '@/lib/cn';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox, Segmented } from '@/components/ui/controls';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/feedback';
import { FormError, FormField } from '@/components/ui/form';
import { Input, Select } from '@/components/ui/input';
import { SimulatedBadge } from '@/components/domain/StatusPill';
import { ProjectCover } from '../projects/ProjectCover';

export function PublicSitePage() {
  const { projectId = '' } = useParams();
  const projectQ = useProject(projectId);
  const siteQ = useWebsite(projectId);
  const body = projectQ.isPending || siteQ.isPending ? <Skeleton className="m-6 h-96" />
    : projectQ.isError || siteQ.isError ? <div className="p-6"><ErrorState body={(projectQ.error ?? siteQ.error)?.message} onRetry={() => { projectQ.refetch(); siteQ.refetch(); }} /></div>
    : !projectQ.data || !siteQ.data ? <div className="p-6"><Card><EmptyState icon={<Building2 />} title="This property page isn’t available" body="It may not be published yet." /></Card></div>
    : <Site p={projectQ.data} site={siteQ.data} />;
  return <div className="min-h-dvh bg-page text-fg">{body}</div>;
}

function Site({ p, site }: { p: ProjectDetail; site: ProjectWebsite }) {
  const on = (s: ProjectWebsite['sections'][number]) => site.sections.includes(s);
  useEffect(() => { document.title = `${p.name} · ${p.locality}`; }, [p]);
  return (
    <>
      {site.status !== 'published' && <p className="bg-warning-subtle px-4 py-2 text-center text-sm font-semibold text-warning" role="status">Preview: this page is not published yet</p>}
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-6 py-4 max-sm:px-4">
        <span className="font-bold">{p.name}</span>
        <nav aria-label="Page sections" className="flex items-center gap-4 text-sm max-sm:hidden">
          {on('configurations') && <a href="#homes" className="text-fg-secondary hover:text-fg">Homes</a>}
          {on('tour3d') && <a href="#building" className="text-fg-secondary hover:text-fg">3D view</a>}
          {on('amenities') && <a href="#amenities" className="text-fg-secondary hover:text-fg">Amenities</a>}
        </nav>
        <a href="#enquire" className="inline-flex h-9 items-center rounded-md bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-hover">Book a visit</a>
      </header>
      <main className="flex flex-col gap-14 pb-16 max-sm:gap-10">
        <section className="relative mx-auto w-full max-w-6xl px-6 max-sm:px-4" aria-labelledby="hero-title">
          <div className="relative overflow-hidden rounded-xl">
            <ProjectCover hue={p.hue} name="" className="h-[360px] max-md:h-[280px]" />
            <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/75 via-black/25 to-transparent p-8 text-white max-sm:p-5">
              <p className="flex items-center gap-1.5 text-sm text-white/85"><MapPin className="size-4" aria-hidden />{p.locality}, {p.city}</p>
              <h1 id="hero-title" className="mt-2 max-w-2xl text-4xl font-bold leading-tight tracking-tight max-md:text-3xl max-sm:text-2xl">{site.headline}</h1>
              {site.tagline && <p className="mt-2 max-w-xl text-white/90">{site.tagline}</p>}
              <p className="mt-4 text-xs text-white/75">RERA {p.reraId}</p>
            </div>
          </div>
        </section>

        {on('configurations') && (
          <Section id="homes" title="Homes and prices">
            <ul className="grid grid-cols-2 gap-4 max-md:grid-cols-1">
              {p.unitTypes.map((u) => (
                <li key={u.id}><Card className="flex h-full flex-col gap-2 p-5">
                  <p className="text-lg font-semibold">{u.configuration}</p>
                  <p className="text-sm text-fg-secondary">{formatCount(u.carpetSqft)} sq ft carpet</p>
                  <p className="tabular text-2xl font-bold">from {formatINR(u.price)}</p>
                  <p className="text-sm text-fg-muted">{u.available} of {u.total} available</p>
                </Card></li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-fg-muted">Starting prices for the demo. The team shares the full cost sheet.</p>
          </Section>
        )}
        {on('tour3d') && p.towers.length > 0 && <Section id="building" title="Explore the building"><Building p={p} /></Section>}
        {on('amenities') && p.amenities.length > 0 && (
          <Section id="amenities" title="Amenities">
            <ul className="flex flex-wrap gap-2">{p.amenities.map((a) => <li key={a} className="rounded-full border border-default px-3 py-1.5 text-sm">{a}</li>)}</ul>
          </Section>
        )}
        {on('location') && (
          <Section id="location" title="Location">
            <p className="text-fg-secondary">{p.locality}, {p.city}. Possession {p.possession}.</p>
          </Section>
        )}
        <div className="mx-auto grid w-full max-w-6xl grid-cols-2 gap-6 px-6 max-lg:grid-cols-1 max-sm:px-4">
          {on('assistant') && <Assistant p={p} />}
          <div id="enquire" className={cn(!on('assistant') && 'col-span-2 max-lg:col-span-1')}><Enquiry p={p} /></div>
        </div>
      </main>
      <footer className="border-t border-subtle px-6 py-6 text-center text-xs text-fg-muted">
        Demo property page with fictional data. <Link to="/login" className="underline">Team sign-in</Link>
      </footer>
    </>
  );
}

const Section = ({ id, title, children }: { id: string; title: string; children: React.ReactNode }) => (
  <section id={id} aria-labelledby={id + '-t'} className="mx-auto w-full max-w-6xl scroll-mt-6 px-6 max-sm:px-4">
    <h2 id={id + '-t'} className="mb-4 text-2xl font-bold tracking-tight max-sm:text-xl">{title}</h2>
    {children}
  </section>
);

/** Rough homes-available per floor, spread from the project's overall availability (demo only). */
const freeOn = (p: ProjectDetail, t: Tower, floor: number) => {
  const total = p.unitTypes.reduce((a, u) => a + u.total, 0) || 1;
  const ratio = p.unitTypes.reduce((a, u) => a + u.available, 0) / total;
  return Math.max(0, Math.min(t.unitsPerFloor, Math.round(t.unitsPerFloor * ratio) + ((floor * 7) % 3) - 1));
};

function Building({ p }: { p: ProjectDetail }) {
  const [towerId, setTowerId] = useState(p.towers[0].id);
  const t = p.towers.find((x) => x.id === towerId) ?? p.towers[0];
  const [angle, setAngle] = useState(-40);
  const [floor, setFloor] = useState(Math.ceil(t.floors / 2));
  const f = Math.min(floor, t.floors);
  const free = freeOn(p, t, f);
  const slab = Math.max(6, Math.min(12, Math.floor(260 / t.floors)));

  return (
    <Card className="grid grid-cols-[minmax(0,1fr)_280px] overflow-hidden max-md:grid-cols-1">
      <div className="relative flex min-h-[380px] items-center justify-center bg-sunken [perspective:1100px] max-sm:min-h-[300px]">
        <div role="img" aria-label={`3D model of ${t.name}: ${t.floors} floors, floor ${f} highlighted`} className="relative size-36 transition-transform duration-500 motion-reduce:transition-none [transform-style:preserve-3d] max-sm:size-28"
          style={{ transform: `translateY(${(t.floors * slab) / 2.6}px) rotateX(62deg) rotateZ(${angle}deg)` }}>
          {Array.from({ length: t.floors }, (_, i) => i + 1).map((n) => (
            <div key={n} className={cn('absolute inset-0 rounded-[2px] border', n === f ? 'border-accent bg-accent/80' : 'border-strong/60 bg-surface/85')}
              style={{ transform: `translateZ(${n * slab}px)` }} />
          ))}
        </div>
        <div className="absolute bottom-3 left-3 flex gap-2">
          <Button size="icon-sm" variant="secondary" aria-label="Turn left" onClick={() => setAngle((a) => a - 30)}><RotateCcw /></Button>
          <Button size="icon-sm" variant="secondary" aria-label="Turn right" onClick={() => setAngle((a) => a + 30)}><RotateCw /></Button>
        </div>
        <Badge tone="outline" className="absolute right-3 top-3 bg-surface">Simplified 3D</Badge>
      </div>
      <div className="flex flex-col gap-4 p-5">
        {p.towers.length > 1 && <Segmented label="Tower" value={towerId} onChange={setTowerId} options={p.towers.map((x) => ({ value: x.id, label: x.name }))} />}
        <FormField label="Floor" hint={`${t.name} has ${t.floors} floors`}>
          {(a) => <Input {...a} type="range" min={1} max={t.floors} value={f} onChange={(e) => setFloor(Number(e.target.value))} className="h-9 px-0 accent-[var(--fms-accent)]" />}
        </FormField>
        <div aria-live="polite">
          <p className="text-3xl font-bold tabular">Floor {f}</p>
          <p className="mt-1 text-fg-secondary">{t.unitsPerFloor} homes on this floor · <strong className="text-fg">{free} available</strong></p>
        </div>
        <a href="#enquire" className="text-sm font-semibold text-accent-subtle-fg underline">Ask about floor {f}</a>
      </div>
    </Card>
  );
}

const visitWhen = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });

type Msg = { from: 'ai' | 'you'; text: string };
const STARTERS = ['Price of 2 BHK?', 'When is possession?', 'What amenities are there?', 'Can I visit this weekend?'];

function Assistant({ p }: { p: ProjectDetail }) {
  const [msgs, setMsgs] = useState<Msg[]>([{ from: 'ai', text: `Hi, I’m the ${p.name} assistant. Ask me about homes, prices, possession or visits.` }]);
  const [text, setText] = useState('');
  const end = useRef<HTMLLIElement>(null);
  useEffect(() => { if (msgs.length > 1) end.current?.scrollIntoView({ block: 'nearest' }); }, [msgs]);
  const ask = (q: string) => {
    if (!q.trim()) return;
    setMsgs((m) => [...m, { from: 'you', text: q.trim() }, { from: 'ai', text: assistantAnswer(q, p).text }]);
    setText('');
  };
  const submit = (e: FormEvent) => { e.preventDefault(); ask(text); };
  return (
    <Card className="flex flex-col">
      <div className="flex items-center gap-2 border-b border-subtle p-4">
        <span className="grid size-8 place-items-center rounded-full bg-ai-subtle text-ai"><Bot className="size-4" aria-hidden /></span>
        <h2 className="font-semibold">Ask the assistant</h2>
        <SimulatedBadge label="AI · simulated" />
      </div>
      <ol className="flex h-72 flex-col gap-2 overflow-y-auto p-4" aria-live="polite" aria-label="Conversation">
        {msgs.map((m, i) => (
          <li key={i} ref={i === msgs.length - 1 ? end : undefined} className={cn('max-w-[85%] rounded-lg px-3 py-2 text-sm', m.from === 'ai' ? 'self-start bg-sunken' : 'self-end bg-accent text-on-accent')}>
            <span className="sr-only">{m.from === 'ai' ? 'Assistant: ' : 'You: '}</span>{m.text}
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2 px-4">{STARTERS.map((s) => <button key={s} type="button" onClick={() => ask(s)} className="rounded-full border border-default px-3 py-1.5 text-xs font-medium text-fg-secondary hover:bg-hover hover:text-fg">{s}</button>)}</div>
      <form onSubmit={submit} className="flex gap-2 p-4">
        <label htmlFor="ask" className="sr-only">Your question</label>
        <Input id="ask" value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a question" />
        <Button type="submit" size="icon" aria-label="Send question"><Send /></Button>
      </form>
    </Card>
  );
}

/** `team`: whose sales team calls, when it is not named after the project. */
export function Enquiry({ p, team = p.name }: { p: ProjectDetail; team?: string }) {
  const enquire = useEnquire();
  const [done, setDone] = useState<{ visit?: string } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const { register, control, handleSubmit, watch, setError, formState: { errors } } = useForm<EnquiryInput>({
    resolver: zodResolver(enquirySchema),
    defaultValues: { name: '', phone: '', configuration: p.unitTypes[0]?.configuration ?? '', wantsVisit: true, visitDate: '', visitTime: '11:00', consent: false as unknown as true },
  });
  const wantsVisit = watch('wantsVisit');
  const onSubmit = handleSubmit(async (input) => {
    setFormError(null);
    try { const r = await enquire.mutateAsync({ projectId: p.id, input }); setDone({ visit: r.visit?.at }); }
    catch (e) {
      if (e instanceof RepositoryError && e.field && e.field in input) setError(e.field as keyof EnquiryInput, { message: e.message });
      else setFormError((e as Error).message);
    }
  });

  if (done) return (
    <Card className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center" role="status">
      <span className="grid size-12 place-items-center rounded-full bg-success-subtle text-success"><Check className="size-6" aria-hidden /></span>
      <h2 className="text-xl font-bold">Thank you</h2>
      <p className="text-fg-secondary">{done.visit ? `Your visit request for ${visitWhen(done.visit)} is in. The team will call to confirm it.` : 'The team will call you shortly.'}</p>
      <p className="text-xs text-fg-muted">Demo: this created a lead in the team’s workspace. No call or message is sent.</p>
    </Card>
  );

  return (
    <Card className="p-5">
      <h2 className="flex items-center gap-2 text-xl font-bold"><CalendarCheck className="size-5 text-accent" aria-hidden />Enquire or book a visit</h2>
      <form onSubmit={onSubmit} noValidate className="mt-4 flex flex-col gap-4">
        <FormError message={formError} />
        <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
          <FormField label="Your name" error={errors.name?.message}>{(a) => <Input {...a} autoComplete="name" {...register('name')} />}</FormField>
          <FormField label="Mobile number" error={errors.phone?.message}>{(a) => <Input {...a} type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" {...register('phone')} />}</FormField>
        </div>
        <FormField label="Home type" error={errors.configuration?.message}>{(a) => <Select {...a} {...register('configuration')}>{p.unitTypes.map((u) => <option key={u.id}>{u.configuration}</option>)}</Select>}</FormField>
        <Controller control={control} name="wantsVisit" render={({ field }) => (
          <label className="flex min-h-9 items-center gap-2 text-sm font-medium"><Checkbox checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} />I’d like to visit the site</label>
        )} />
        {wantsVisit && (
          <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
            <FormField label="Date" error={errors.visitDate?.message}>{(a) => <Input {...a} type="date" min={todayIST()} {...register('visitDate')} />}</FormField>
            <FormField label="Time" hint="09:00 to 18:30" error={errors.visitTime?.message}>{(a) => <Input {...a} type="time" min="09:00" max="18:30" step={1800} {...register('visitTime')} />}</FormField>
          </div>
        )}
        <Controller control={control} name="consent" render={({ field }) => (
          <div className="flex flex-col gap-1">
            <label className="flex items-start gap-2 text-sm text-fg-secondary"><Checkbox className="mt-0.5" checked={field.value === true} onCheckedChange={(v) => field.onChange(v === true)} aria-invalid={errors.consent ? true : undefined} />I agree that {team}’s sales team may call or WhatsApp me about this enquiry.</label>
            {errors.consent && <p className="text-xs font-medium text-error">{errors.consent.message}</p>}
          </div>
        )} />
        <Button type="submit" size="lg" loading={enquire.isPending}>{wantsVisit ? 'Request visit' : 'Send enquiry'}</Button>
      </form>
    </Card>
  );
}
