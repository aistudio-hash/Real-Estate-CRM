'use client';
/**
 * Pieces every project landing page shares: the enquiry form, the slide-in booking panel, the "Chat with us" window and
 * the scroll effects. A visit at a free time books through POST /api/v1/landing/:projectId/book (visit confirmation, no AI
 * call); "Just send the prices" posts to POST /api/v1/landing/:projectId (AI call, WhatsApp and e-mail). Each page sets
 * the colours through CSS variables on its root (--lf-*), so the same form looks native on a bright or a dark page.
 */
import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ChevronDown, MessageCircle } from 'lucide-react';
import { DIAL_CODES, toE164 } from '@fms/shared/phone';
import { env } from '@/lib/env';
import { assistantAnswer, smallTalk, VISIT_ANSWER, type LandingFacts } from '@/data/website';

export type LandingProject = { id: string; name: string; homes: string[] };
export type Photo = { src: string; width: number; height: number };
/** A free visit time: id is its start time, label reads "Sat 26 Dec, 11 AM" (India time). */
export type VisitSlot = { id: string; label: string };
/** What the form is for: a visit at a free time, or only the prices. */
export type VisitMode = 'visit' | 'prices';
type BookAnswer = { result: string; text: string; slots?: VisitSlot[]; slot?: VisitSlot };

/** A number typed with its own + or 00 wins over the picked country code. */
export const phoneE164 = (dial: string, typed: string) => { const t = typed.trim(); return /^(\+|00)/.test(t) ? toE164(t) : toE164(dial + t.replace(/^0+/, '')); };
export const failText = (err: unknown) => err instanceof Error && err.message !== 'Failed to fetch' ? err.message : 'No connection. Check your internet and send again.';
export const TOO_MANY = 'Too many tries from this connection. Wait a minute and send again.';

/** Free visit times and the project's facts for the chat. 'off' when the page can't book online (or is offline): the form
 *  then sends an enquiry and the team calls to fix a time. */
export function useLandingSlots(projectId: string, enabled = true) {
  const [state, setState] = useState<{ status: 'loading' | 'ready' | 'off'; slots: VisitSlot[]; facts?: LandingFacts }>({ status: 'loading', slots: [] });
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    fetch(`${env.apiUrl}/landing/${projectId}/slots`)
      .then((r) => (r.ok ? r.json() : null))
      .then((b: { data?: { slots?: VisitSlot[]; facts?: LandingFacts } } | null) => {
        if (live) setState(b?.data ? { status: 'ready', slots: b.data.slots ?? [], facts: b.data.facts } : { status: 'off', slots: [] });
      })
      .catch(() => { if (live) setState({ status: 'off', slots: [] }); });
    return () => { live = false; };
  }, [projectId, enabled]);
  const setSlots = useCallback((slots: VisitSlot[]) => setState((st) => ({ ...st, slots })), []);
  return [state, setSlots] as const;
}

/** Books a visit. A refusal (the time was just taken, …) is an answer with fresh free times, not an error. */
export async function bookVisit(projectId: string, body: { name: string; phone: string; email?: string; slot: string; home?: string }): Promise<BookAnswer> {
  const res = await fetch(`${env.apiUrl}/landing/${projectId}/book`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (res.status === 429) throw new Error(TOO_MANY);
  const json = await res.json().catch(() => null) as { data?: BookAnswer; error?: { message?: string } } | null;
  if (!res.ok || !json?.data) throw new Error(json?.error?.message ?? 'The booking did not go through. Try again in a moment.');
  return json.data;
}

/** A refusal's words for the web: the WhatsApp numbered list is left out, because the times show as buttons. */
export const answerText = (a: BookAnswer) => a.slots?.length ? `${a.text.split('\n')[0]!.replace(/\s*Free times:$/, '')} Pick another time.` : a.text;

/** "Sat 26 Dec, 11 AM" slots under their day, in time order. */
export const byDay = (slots: VisitSlot[]) => {
  const days = new Map<string, VisitSlot[]>();
  for (const sl of slots) { const day = sl.label.split(', ')[0]!; days.set(day, [...(days.get(day) ?? []), sl]); }
  return [...days];
};

/** The visit choice: free times grouped by day, plus "Just send the prices". value is a slot id, 'prices', or '' (none yet). */
export function VisitPicker({ slots, status, value, onChange, error, chipClass = 'lf-chip', legendClass = 'lf-label', name = 'lf-visit' }: {
  slots: VisitSlot[]; status: 'loading' | 'ready' | 'off'; value: string; onChange: (v: string) => void; error?: string;
  chipClass?: string; legendClass?: string; name?: string;
}) {
  return (
    <fieldset aria-describedby={error ? `${name}-e` : undefined}>
      <legend className={legendClass}>Visit</legend>
      {status === 'loading' && <p className="mb-2 text-sm opacity-70">Finding free times…</p>}
      {status !== 'loading' && !slots.length && <p className="mb-2 text-sm opacity-70">No free times to book online right now. Leave your number and we will call to fix one.</p>}
      {byDay(slots).map(([day, list]) => (
        <div key={day} className="mb-3">
          <p className="mb-1.5 text-sm opacity-70">{day}</p>
          <div className="flex flex-wrap gap-2">
            {list.map((sl) => <label key={sl.id} className={chipClass}><input type="radio" name={name} value={sl.id} aria-label={sl.label} checked={value === sl.id} onChange={() => onChange(sl.id)} />{sl.label.split(', ')[1]}</label>)}
          </div>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <label className={chipClass}><input type="radio" name={name} value="prices" checked={value === 'prices'} onChange={() => onChange('prices')} />Just send the prices</label>
      </div>
      {error && <p id={`${name}-e`} className="lf-error" style={{ color: '#d0563f' }}>{error}</p>}
    </fieldset>
  );
}

export function Img({ photo, alt, className = '', eager }: { photo: Photo; alt: string; className?: string; eager?: boolean }) {
  return <img src={photo.src} width={photo.width} height={photo.height} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async"
    {...(eager ? { fetchPriority: 'high' as const } : {})} className={`size-full object-cover ${className}`} />;
}

/** True once the element has scrolled into view (and stays true). */
export function useInView<T extends Element>(threshold = 0.2) {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || !('IntersectionObserver' in window)) { setInView(true); return; }
    const io = new IntersectionObserver(([e]) => { if (e?.isIntersecting) { setInView(true); io.disconnect(); } }, { threshold });
    io.observe(el);
    return () => io.disconnect();
  }, [threshold]);
  return [ref, inView] as const;
}

/** Words that rise out of a mask one after another when they scroll into view. Screen readers get the plain sentence. */
export function Words({ text, as: As = 'h2', className = '', id, delay = 0 }: {
  text: string; as?: 'h1' | 'h2' | 'h3' | 'p' | 'span'; className?: string; id?: string; delay?: number;
}) {
  const [ref, inView] = useInView<HTMLElement>(0.3);
  return (
    <As ref={ref as never} id={id} className={`${className} ${inView ? 'is-in' : ''}`}>
      <span className="sr-only">{text}</span>
      {text.split(' ').map((w, i) => (
        <Fragment key={i}><span aria-hidden className="lf-word"><span style={{ transitionDelay: `${delay + i * 55}ms` }}>{w}</span></span>{' '}</Fragment>
      ))}
    </As>
  );
}

/** Children rise in one after another when the group scrolls into view. */
export function Stagger({ children, className = '', as: As = 'div' }: { children: ReactNode; className?: string; as?: 'div' | 'ul' | 'dl' }) {
  const [ref, inView] = useInView<HTMLElement>(0.2);
  return <As ref={ref as never} className={`lf-stagger ${className} ${inView ? 'is-in' : ''}`}>{children}</As>;
}

/** A photo that uncovers itself from the bottom on first view, then drifts against the scroll ([data-speed]). */
export function Reveal({ children, className = '' }: { children: ReactNode; className?: string }) {
  const [ref, inView] = useInView<HTMLDivElement>(0.15);
  return (
    <div ref={ref} className={className}>
      <div className={`lf-reveal relative size-full overflow-hidden ${inView ? 'is-in' : ''}`}>
        <div data-speed="0.08" className="absolute inset-x-0 -top-[8%] h-[116%]">{children}</div>
      </div>
    </div>
  );
}

/** A number that counts up from 0 the first time it scrolls into view. */
export function CountUp({ to, className = '', format = (n: number) => n.toLocaleString('en-IN') }: { to: number; className?: string; format?: (n: number) => string }) {
  const [ref, inView] = useInView<HTMLSpanElement>(0.5);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!inView) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setN(to); return; }
    let frame = 0; const start = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - start) / 1400);
      setN(Math.round(to * (1 - (1 - p) ** 3)));
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [inView, to]);
  return <span ref={ref} className={className}>{format(n)}</span>;
}

/**
 * One scroll loop for the page. Built in: [data-speed] elements drift against the scroll, and [data-progress] elements get
 * --p, 0 when their top reaches the bottom of the screen and 1 when their bottom leaves the top; [data-sticky] ones get --t.
 * `extra` runs on the same frame for page-only effects. Nothing moves when the visitor asks for reduced motion.
 */
export function useScrollFx(extra?: (y: number, vh: number) => void) {
  const extraRef = useRef(extra);
  extraRef.current = extra;
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0;
    const tick = () => {
      const vh = window.innerHeight;
      document.querySelectorAll<HTMLElement>('[data-speed]').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.bottom < -200 || r.top > vh + 200) return;
        el.style.transform = `translate3d(0, ${(r.top + r.height / 2 - vh / 2) * -Number(el.dataset.speed)}px, 0)`;
      });
      document.querySelectorAll<HTMLElement>('[data-progress]').forEach((el) => {
        const r = el.getBoundingClientRect();
        const p = Math.min(1, Math.max(0, (vh - r.top) / (r.height + vh)));
        el.style.setProperty('--p', p.toFixed(4));
      });
      // [data-sticky]: a tall section with a sticky screen inside. --t runs 0 to 1 while that screen is pinned.
      document.querySelectorAll<HTMLElement>('[data-sticky]').forEach((el) => {
        const r = el.getBoundingClientRect();
        const t = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - vh)));
        el.style.setProperty('--t', t.toFixed(4));
      });
      extraRef.current?.(window.scrollY, vh);
    };
    const onScroll = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(tick); };
    tick();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); cancelAnimationFrame(frame); };
  }, []);
}

/** Sends an enquiry to the CRM, where it becomes a lead with its message. Throws the text to show when it fails. */
async function sendEnquiry(projectId: string, enquiry: { name: string; phone: string; email?: string; message: string }) {
  const res = await fetch(`${env.apiUrl}/landing/${projectId}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(enquiry) });
  if (res.status === 429) throw new Error(TOO_MANY);
  if (!res.ok) {
    const body = await res.json().catch(() => null) as { error?: { message?: string } } | null;
    throw new Error(body?.error?.message ?? 'The enquiry did not go through. Send it again in a moment.');
  }
}

type Status = { kind: 'idle' } | { kind: 'sending' } | { kind: 'sent'; name: string; booked?: string } | { kind: 'error'; message: string };

export function EnquiryForm({ project, home, setHome, visit, setVisit }: {
  project: LandingProject; home: string; setHome: (v: string) => void; visit: VisitMode; setVisit: (v: VisitMode) => void;
}) {
  const [{ status: slotStatus, slots }, setSlots] = useLandingSlots(project.id);
  const [slotId, setSlotId] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [dial, setDial] = useState<string>('+91');
  const [email, setEmail] = useState('');
  const [agree, setAgree] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<Status>({ kind: 'idle' });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const e164 = phoneE164(dial, phone);
    const next: Record<string, string> = {};
    if (name.trim().length < 2) next.name = 'Enter your name.';
    if (!e164) next.phone = dial === '+91' ? 'Enter a 10-digit mobile number.' : 'Check the number, without the country code.';
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) next.email = 'Check the e-mail address, or leave it empty.';
    if (visit === 'visit' && slots.length && !slotId) next.slot = 'Pick a time for your visit.';
    if (!agree) next.agree = 'Tick this so we can call and message you.';
    setErrors(next);
    if (Object.keys(next).length) { document.getElementById(`lf-${Object.keys(next)[0]}`)?.focus(); return; }
    setStatus({ kind: 'sending' });
    try {
      if (visit === 'visit' && slotId) {
        const a = await bookVisit(project.id, { name: name.trim(), phone: e164!, email: email.trim() || undefined, slot: slotId, home });
        if (a.result === 'booked') { setStatus({ kind: 'sent', name: name.trim().split(' ')[0]!, booked: a.slot?.label }); return; }
        if (a.slots) setSlots(a.slots);
        setSlotId('');
        throw new Error(answerText(a));
      }
      // No time picked (prices only, or nothing free to book online): the enquiry, and the team calls to fix a time.
      await sendEnquiry(project.id, { name: name.trim(), phone: e164!, email: email.trim() || undefined,
        message: `Home: ${home}. Site visit: ${visit === 'prices' ? 'Just send the prices' : 'wants one, no time picked yet'}. Sent from the ${project.name} landing page.` });
      setStatus({ kind: 'sent', name: name.trim().split(' ')[0]! });
    } catch (err) {
      setStatus({ kind: 'error', message: failText(err) });
    }
  };

  if (status.kind === 'sent' && status.booked) {
    return (
      <div role="status">
        <svg viewBox="0 0 52 52" className="lf-check size-14" aria-hidden><circle cx="26" cy="26" r="24" /><path d="M15 27l7 7 15-16" /></svg>
        <h3 className="lf-display mt-6 text-4xl leading-tight">See you soon, {status.name}.</h3>
        <ol className="mt-8 flex flex-col gap-5 lf-muted">
          <li className="lf-step" style={{ animationDelay: '150ms' }}><b>Your visit is booked for {status.booked}.</b> It is in our sales team’s calendar now.</li>
          <li className="lf-step" style={{ animationDelay: '450ms' }}><b>The confirmation follows on WhatsApp{email ? ' and e-mail' : ''}.</b> Keep it handy for the day.</li>
          <li className="lf-step" style={{ animationDelay: '750ms' }}><b>Our team will show you around.</b> Bring any questions about prices and plans.</li>
        </ol>
      </div>
    );
  }

  if (status.kind === 'sent') {
    return (
      <div role="status">
        <svg viewBox="0 0 52 52" className="lf-check size-14" aria-hidden><circle cx="26" cy="26" r="24" /><path d="M15 27l7 7 15-16" /></svg>
        <h3 className="lf-display mt-6 text-4xl leading-tight">Thank you, {status.name}.</h3>
        <ol className="mt-8 flex flex-col gap-5 lf-muted">
          <li className="lf-step" style={{ animationDelay: '150ms' }}><b>Your request is with our sales team.</b> It reached them just now.</li>
          <li className="lf-step" style={{ animationDelay: '450ms' }}><b>Expect a call in about a minute.</b> Our assistant will ask what you are looking for.</li>
          <li className="lf-step" style={{ animationDelay: '750ms' }}><b>The price sheet follows on WhatsApp{email ? ' and e-mail' : ''}.</b>{visit === 'visit' ? ' We will also call to fix a time for your visit.' : ''}</li>
        </ol>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate aria-describedby="lf-form-note" className="flex flex-col gap-5">
      <div>
        <label htmlFor="lf-name" className="lf-label">Full name</label>
        <input id="lf-name" className="lf-input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.name} aria-describedby={errors.name ? 'lf-name-e' : undefined} />
        {errors.name && <p id="lf-name-e" className="lf-error">{errors.name}</p>}
      </div>
      <div>
        <label htmlFor="lf-phone" className="lf-label">Mobile number</label>
        <div className="flex gap-2">
          <span className="lf-prefix">
            <span aria-hidden>{dial}</span><ChevronDown aria-hidden className="size-3.5 opacity-60" />
            <select aria-label="Country code" value={dial} onChange={(e) => setDial(e.target.value)}>
              {DIAL_CODES.map((d) => <option key={d.code} value={d.code}>{d.country} ({d.code})</option>)}
            </select>
          </span>
          <input id="lf-phone" className="lf-input" placeholder={dial === '+91' ? '10-digit mobile number' : 'Mobile number'} type="tel" inputMode="tel" autoComplete="tel-national" value={phone} onChange={(e) => setPhone(e.target.value)}
            aria-invalid={!!errors.phone} aria-describedby={errors.phone ? 'lf-phone-e' : undefined} />
        </div>
        {errors.phone && <p id="lf-phone-e" className="lf-error">{errors.phone}</p>}
      </div>
      <div>
        <label htmlFor="lf-email" className="lf-label">E-mail <span className="font-normal lf-muted">(optional)</span></label>
        <input id="lf-email" className="lf-input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!errors.email} aria-describedby={errors.email ? 'lf-email-e' : undefined} />
        {errors.email && <p id="lf-email-e" className="lf-error">{errors.email}</p>}
      </div>
      <fieldset>
        <legend className="lf-label">Home</legend>
        <div className="flex flex-wrap gap-2">
          {[...project.homes, 'Not sure yet'].map((h) => (
            <label key={h} className="lf-chip"><input type="radio" name="lf-home" value={h} checked={home === h} onChange={() => setHome(h)} />{h}</label>
          ))}
        </div>
      </fieldset>
      <VisitPicker slots={slots} status={slotStatus} value={visit === 'prices' ? 'prices' : slotId} error={errors.slot}
        onChange={(v) => { if (v === 'prices') setVisit('prices'); else { setVisit('visit'); setSlotId(v); } }} />
      <div>
        <label className="flex items-start gap-3 text-sm leading-snug lf-muted">
          <input id="lf-agree" type="checkbox" className="lf-box" checked={agree} onChange={(e) => setAgree(e.target.checked)} aria-invalid={!!errors.agree} aria-describedby={errors.agree ? 'lf-agree-e' : undefined} />
          I agree to get a call, WhatsApp messages and e-mails about {project.name}.
        </label>
        {errors.agree && <p id="lf-agree-e" className="lf-error">{errors.agree}</p>}
      </div>
      {status.kind === 'error' && <p role="alert" className="lf-alert">{status.message}</p>}
      <div>
        <button type="submit" className="lf-submit" disabled={status.kind === 'sending'}>
          {status.kind === 'sending' ? <><span className="lf-spinner" aria-hidden />Sending…</> : visit === 'prices' ? 'Send me the prices' : 'Book my visit'}
        </button>
        <p id="lf-form-note" className="mt-3 text-center text-xs lf-muted">Your number is only used for this project.</p>
      </div>
    </form>
  );
}

/** The booking panel: a native modal dialog, so focus stays inside and Esc closes it. */
export function BookingPanel({ project, title, intro, open, onClose, home, setHome, visit, setVisit }: {
  project: LandingProject; title: string; intro: string; open: boolean; onClose: () => void;
  home: string; setHome: (v: string) => void; visit: VisitMode; setVisit: (v: VisitMode) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) { d.showModal(); document.getElementById('lf-name')?.focus(); }
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="lf-panel-h" className="lf-panel"
      onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="flex min-h-full flex-col px-6 py-6 sm:px-9 sm:py-8">
        <div className="flex items-start justify-between gap-6">
          <h2 id="lf-panel-h" className="lf-display text-[2rem] leading-[1.05] sm:text-[2.3rem]">{title}</h2>
          <button type="button" onClick={onClose} className="lf-close" aria-label="Close"><svg viewBox="0 0 20 20" className="size-5" aria-hidden><path d="M5 5l10 10M15 5L5 15" /></svg></button>
        </div>
        <p className="lf-muted mb-7 mt-3 max-w-sm border-b border-[var(--lf-line)] pb-6 text-[0.95rem] leading-relaxed">{intro}</p>
        <EnquiryForm project={project} home={home} setHome={setHome} visit={visit} setVisit={setVisit} />
      </div>
    </dialog>
  );
}

type Line = { from: 'you' | 'bot'; text: string };
const PICK = 'Here are the free times. Tap one to book your visit:';
type ChatStep = 'chat' | 'time' | 'details' | 'sending';
const TYPING_MS = 1000;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * "Chat with us": answers questions from the project's facts (the same keyword assistant as the public site, nothing
 * invented) and books a visit in the chat: free-time buttons, then name, mobile and e-mail, then POST /landing/:id/book.
 * A question it can't answer can be sent to the sales team: with the visitor's number it becomes a lead in the CRM.
 * Coloured by the page's --lf-* variables, with plain fallbacks for a page that has none.
 */
export function LandingChat({ project }: { project: LandingProject }) {
  const [open, setOpen] = useState(false);
  const [started, setStarted] = useState(false);
  const [{ status, slots, facts }, setSlots] = useLandingSlots(project.id, started);
  const [lines, setLines] = useState<Line[]>([{ from: 'bot', text: `Hi! Ask me about prices, homes, possession or amenities at ${project.name}, or book a site visit.` }]);
  const [step, setStep] = useState<ChatStep>('chat');
  /** The time being booked; null while the details form is for a question to the team. */
  const [slot, setSlot] = useState<VisitSlot | null>(null);
  const [booked, setBooked] = useState('');
  const [question, setQuestion] = useState('');
  const [typing, setTyping] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [q, setQ] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const end = useRef<HTMLDivElement>(null);
  const say = (...l: Line[]) => setLines((x) => [...x, ...l]);

  /** Shows the typing dots, then answers. Everything that could start another answer is off meanwhile. */
  const reply = (answer: () => void) => { setTyping(true); timer.current = setTimeout(() => { setTyping(false); answer(); }, TYPING_MS); };

  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => { end.current?.scrollIntoView?.({ block: 'end' }); }, [lines, step, typing]);
  useEffect(() => { if (open) document.getElementById('lc-q')?.focus(); }, [open]);

  const offerTimes = (lead: string) => {
    if (booked) lead = `Your visit is booked for ${booked}. To change it, reply to the confirmation on WhatsApp. To book for someone else, pick a time:`;
    if (!slots.length) {
      say({ from: 'bot', text: status === 'off' ? 'I can’t book online right now. Leave your number in the form on this page and our team will call to fix a time.'
        : 'There are no free visit times in the next 7 days. Leave your number in the form on this page and our team will call to fix a time.' });
      return;
    }
    say({ from: 'bot', text: lead });
    setStep('time');
  };
  const ask = (e: FormEvent) => {
    e.preventDefault();
    const text = q.trim();
    if (!text || typing) return;
    setQ('');
    say({ from: 'you', text });
    reply(() => {
      const a = facts ? assistantAnswer(text, facts) : smallTalk(text, project.name)
        ?? { text: 'I can’t look that up right now. Leave your number in the form on this page and our team will call you.' };
      if (a === VISIT_ANSWER) { offerTimes(PICK); return; }
      say({ from: 'bot', text: a.text });
      setQuestion(a.askTeam ? text : '');
      if (a.suggestVisit && step === 'chat' && !booked && slots.length) offerTimes('Would you like to see it? Pick a time for your visit:');
    });
  };
  const askTeam = () => {
    setSlot(null);
    say({ from: 'bot', text: 'Your name and mobile number, please, so our sales team can answer you.' });
    setStep('details');
  };
  const pick = (sl: VisitSlot) => {
    setSlot(sl);
    say({ from: 'you', text: sl.label }, { from: 'bot', text: 'Your name and mobile number, please. Add your e-mail to get the confirmation there too.' });
    setStep('details');
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const e164 = phoneE164('+91', phone);
    const next: Record<string, string> = {};
    if (name.trim().length < 2) next.name = 'Enter your name.';
    if (!e164) next.phone = 'Enter a 10-digit mobile number, or the full number with +.';
    if (email && !EMAIL.test(email)) next.email = 'Check the e-mail address, or leave it empty.';
    setErrors(next);
    if (Object.keys(next).length) { document.getElementById(`lc-${Object.keys(next)[0]}`)?.focus(); return; }
    setStep('sending');
    try {
      const person = { name: name.trim(), phone: e164!, email: email.trim() || undefined };
      if (!slot) {
        await sendEnquiry(project.id, { ...person, message: `Asked in the website chat: “${question}”. Sent from the ${project.name} landing page.` });
        say({ from: 'bot', text: `Thank you, ${person.name.split(' ')[0]}. Your question is with our sales team, and they will call you.` });
        setQuestion('');
        setStep('chat');
        return;
      }
      const a = await bookVisit(project.id, { ...person, slot: slot.id });
      if (a.result === 'booked') {
        say({ from: 'bot', text: `${a.text} The confirmation is on its way to your WhatsApp${email ? ' and e-mail' : ''}.` });
        setBooked(slot.label);
        setStep('chat');
        return;
      }
      if (a.slots) setSlots(a.slots);
      say({ from: 'bot', text: answerText(a) });
      setStep(a.slots?.length ? 'time' : 'chat');
    } catch (err) {
      say({ from: 'bot', text: failText(err) });
      setStep('details');
    }
  };

  return (
    <>
      <style>{CHAT_CSS}</style>
      {env.data !== 'api' && <p className="lc-demo">Demo: nothing you enter is saved or sent</p>}
      {!open && (
        <button type="button" className="lc-open" onClick={() => { setStarted(true); setOpen(true); }}>
          <MessageCircle aria-hidden className="size-5" />Chat with us
        </button>
      )}
      {open && (
        <section role="dialog" aria-label={`Chat about ${project.name}`} className="lc-box" onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}>
          <div className="lc-head">
            <p><b>Chat with us</b><span className="lc-sub">{project.name}</span></p>
            <button type="button" className="lc-x" onClick={() => setOpen(false)} aria-label="Close chat"><svg viewBox="0 0 20 20" className="size-4" aria-hidden><path d="M5 5l10 10M15 5L5 15" /></svg></button>
          </div>
          <div className="lc-body">
            <ol className="lc-lines" aria-live="polite">
              {lines.map((l, i) => <li key={i} className={l.from === 'you' ? 'lc-you' : 'lc-bot'}>{l.text}</li>)}
              {typing && <li className="lc-bot lc-typing"><span className="sr-only">Typing…</span><i /><i /><i /></li>}
            </ol>
            {step === 'time' && (
              <div role="group" aria-label="Free visit times">
                {byDay(slots).map(([day, list]) => (
                  <div key={day}>
                    <p className="lc-day">{day}</p>
                    <div className="lc-row">
                      {list.map((sl) => <button type="button" key={sl.id} className="lc-chip" aria-label={sl.label} disabled={typing} onClick={() => pick(sl)}>{sl.label.split(', ')[1]}</button>)}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div ref={end} />
          </div>
          {step === 'details' || step === 'sending' ? (
            <form onSubmit={submit} noValidate className="lc-form">
              <label htmlFor="lc-name">Your name</label>
              <input id="lc-name" className="lc-input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.name} />
              {errors.name && <p className="lc-err">{errors.name}</p>}
              <label htmlFor="lc-phone">Your mobile number</label>
              <input id="lc-phone" className="lc-input" type="tel" inputMode="tel" autoComplete="tel" placeholder="10-digit mobile, or +44 …" value={phone} onChange={(e) => setPhone(e.target.value)} aria-invalid={!!errors.phone} />
              {errors.phone && <p className="lc-err">{errors.phone}</p>}
              <label htmlFor="lc-email">Your e-mail <span className="lc-sub">(optional)</span></label>
              <input id="lc-email" className="lc-input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!errors.email} />
              {errors.email && <p className="lc-err">{errors.email}</p>}
              <div className="lc-row lc-row-flush">
                <button type="submit" className="lc-send" disabled={step === 'sending'}>{step === 'sending' ? 'Sending…' : slot ? `Book ${slot.label}` : 'Send my question'}</button>
                {slot ? <button type="button" className="lc-chip" onClick={() => offerTimes(PICK)}>Other times</button>
                  : <button type="button" className="lc-chip" onClick={() => setStep('chat')}>Back to chat</button>}
              </div>
              <p className="lc-sub">{slot ? 'By booking you agree to get WhatsApp messages and e-mails about this visit.' : `By sending you agree to get a call, WhatsApp messages and e-mails about ${project.name}.`}</p>
            </form>
          ) : (
            <>
              {(question || step !== 'time') && (
                <div className="lc-row">
                  {question && <button type="button" className="lc-chip" disabled={typing} onClick={askTeam}>Ask our team</button>}
                  {step !== 'time' && <button type="button" className="lc-chip" disabled={typing || status === 'loading'} onClick={() => reply(() => offerTimes(PICK))}>Book a visit</button>}
                </div>
              )}
              <form onSubmit={ask} className="lc-ask">
                <label htmlFor="lc-q" className="sr-only">Your question</label>
                <input id="lc-q" className="lc-input" placeholder="Ask about prices, possession…" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" maxLength={300} />
                <button type="submit" className="lc-send" disabled={typing || status === 'loading'}>Send</button>
              </form>
            </>
          )}
        </section>
      )}
    </>
  );
}

const CHAT_CSS = `
.lc-demo { position: fixed; left: 1rem; bottom: 1rem; z-index: 60; max-width: calc(100vw - 12.5rem); padding: .4rem .75rem; border-radius: 999px; background: #17171c; color: #fff; font: 600 .75rem/1.3 system-ui, sans-serif; }
.lc-open { position: fixed; right: 1rem; bottom: 1rem; z-index: 60; display: inline-flex; align-items: center; gap: .5rem; min-height: 3rem; padding: 0 1.25rem;
  border-radius: 999px; background: var(--lf-accent, #16161a); color: var(--lf-on-accent, #fff); font-weight: 600; box-shadow: 0 10px 30px rgba(0,0,0,.28); transition: transform .15s, filter .2s; }
.lc-open:hover { filter: brightness(1.08); } .lc-open:active { transform: scale(.97); }
.lc-box { position: fixed; right: 1rem; bottom: 1rem; z-index: 60; display: flex; flex-direction: column; width: min(24rem, calc(100vw - 2rem)); height: min(36rem, calc(100dvh - 2rem));
  border-radius: 18px; border: 1px solid var(--lf-line, rgba(0,0,0,.12)); background: var(--lf-paper, #fbfbfa); color: var(--lf-ink, #16161a);
  box-shadow: 0 20px 60px rgba(0,0,0,.32); overflow: hidden; font-size: .95rem; animation: lc-up .3s cubic-bezier(.16,.84,.24,1); }
.lc-head { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: .85rem 1rem; border-bottom: 1px solid var(--lf-line, rgba(0,0,0,.12)); }
.lc-head p { display: flex; flex-direction: column; line-height: 1.25; }
.lc-sub { font-size: .8rem; color: var(--lf-muted, #6b6b73); font-weight: 400; }
.lc-x { display: grid; place-items: center; width: 2.5rem; height: 2.5rem; border-radius: 999px; }
.lc-x:hover { background: var(--lf-field, rgba(0,0,0,.06)); }
.lc-x path { stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; fill: none; }
.lc-body { flex: 1; overflow-y: auto; overscroll-behavior: contain; }
.lc-lines { display: flex; flex-direction: column; gap: .5rem; padding: 1rem; }
.lc-lines li { max-width: 86%; padding: .55rem .8rem; border-radius: 14px; white-space: pre-line; line-height: 1.45; }
.lc-bot { align-self: flex-start; background: var(--lf-field, #efefec); border-bottom-left-radius: 4px; }
.lc-you { align-self: flex-end; background: var(--lf-accent, #16161a); color: var(--lf-on-accent, #fff); border-bottom-right-radius: 4px; }
.lc-typing { display: flex; gap: .3rem; align-items: center; min-height: 2.4rem; }
.lc-typing i { width: .4rem; height: .4rem; border-radius: 999px; background: currentColor; opacity: .35; animation: lc-dot 1s infinite; }
.lc-typing i:nth-of-type(2) { animation-delay: .15s; } .lc-typing i:nth-of-type(3) { animation-delay: .3s; }
.lc-row { display: flex; flex-wrap: wrap; gap: .4rem; padding: 0 1rem .75rem; }
.lc-day { padding: 0 1rem .35rem; font-size: .8rem; font-weight: 600; color: var(--lf-muted, #6b6b73); }
.lc-row-flush { padding: .25rem 0 0; }
.lc-chip { min-height: 2.5rem; padding: 0 .9rem; border-radius: 999px; border: 1px solid var(--lf-line, rgba(0,0,0,.18)); font-size: .875rem; transition: border-color .2s, background-color .2s; }
.lc-chip:hover { border-color: var(--lf-ink, #16161a); }
.lc-chip:disabled { opacity: .5; cursor: progress; }
.lc-ask { display: flex; gap: .5rem; padding: .75rem 1rem; border-top: 1px solid var(--lf-line, rgba(0,0,0,.12)); }
.lc-form { display: flex; flex-direction: column; gap: .35rem; padding: .75rem 1rem; border-top: 1px solid var(--lf-line, rgba(0,0,0,.12)); max-height: 62%; overflow-y: auto; }
.lc-form label { font-size: .8rem; font-weight: 600; margin-top: .2rem; }
.lc-input { width: 100%; min-height: 2.75rem; border-radius: 10px; border: 1px solid var(--lf-line, rgba(0,0,0,.18)); background: var(--lf-field, #fff); color: inherit; padding: 0 .8rem; font-size: 1rem; }
.lc-input:focus { outline: none; border-color: var(--lf-ink, #16161a); }
.lc-input[aria-invalid="true"] { border-color: #c2412d; }
.lc-err { font-size: .8rem; color: #d0563f; }
.lc-send { min-height: 2.75rem; padding: 0 1rem; border-radius: 10px; background: var(--lf-accent, #16161a); color: var(--lf-on-accent, #fff); font-weight: 600; white-space: nowrap; }
.lc-send:disabled { opacity: .7; cursor: progress; }
@keyframes lc-up { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: none; } }
@keyframes lc-dot { 30% { opacity: 1; } 60% { opacity: .35; } }
@media (prefers-reduced-motion: reduce) { .lc-box, .lc-typing i { animation: none; } }
`;

/** Shared CSS. A page defines on its root: --lf-paper (form background), --lf-ink, --lf-muted, --lf-line, --lf-field,
 *  --lf-accent and --lf-on-accent, --lf-radius, and a .lf-display font. */
export const SHARED_CSS = `
.lf-muted { color: var(--lf-muted); }
.lf-word { display: inline-block; overflow: hidden; vertical-align: top; padding-bottom: .08em; margin-bottom: -.08em; }
.lf-word > span { display: inline-block; transform: translateY(105%); transition: transform 1s cubic-bezier(.16,.84,.24,1); }
.is-in .lf-word > span { transform: none; }
.lf-stagger > * { opacity: 0; transform: translateY(22px); transition: opacity .8s ease-out, transform .9s cubic-bezier(.16,.84,.24,1); }
.lf-stagger.is-in > * { opacity: 1; transform: none; }
.lf-stagger.is-in > *:nth-child(2) { transition-delay: .1s; } .lf-stagger.is-in > *:nth-child(3) { transition-delay: .2s; }
.lf-stagger.is-in > *:nth-child(4) { transition-delay: .3s; } .lf-stagger.is-in > *:nth-child(5) { transition-delay: .4s; }
.lf-reveal { clip-path: inset(100% 0 0 0); transition: clip-path 1.2s cubic-bezier(.16,.84,.24,1); }
.lf-reveal img { transform: scale(1.12); transition: transform 1.6s cubic-bezier(.16,.84,.24,1); }
.lf-reveal.is-in { clip-path: inset(0 0 0 0); }
.lf-reveal.is-in img { transform: none; }
.lf-panel { margin: 0 0 0 auto; height: 100dvh; max-height: 100dvh; width: min(34rem, 100vw); max-width: 100vw; padding: 0; border: 0;
  background: var(--lf-paper); color: var(--lf-ink); overflow-y: auto; overscroll-behavior: contain; }
.lf-panel[open] { animation: lf-slide .55s cubic-bezier(.16,.84,.24,1); }
.lf-panel::backdrop { background: rgba(10,10,12,.55); backdrop-filter: blur(4px); }
.lf-close { display: grid; place-items: center; width: 2.75rem; height: 2.75rem; flex-shrink: 0; border-radius: 999px; box-shadow: inset 0 0 0 1px var(--lf-line); transition: background-color .2s, color .2s; }
.lf-close:hover { background: var(--lf-ink); color: var(--lf-paper); }
.lf-close path { stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; fill: none; }
.lf-label { display: block; margin-bottom: .45rem; font-size: .9rem; font-weight: 600; }
.lf-input { width: 100%; min-height: 3rem; border-radius: var(--lf-radius); border: 1px solid var(--lf-line); background: var(--lf-field); padding: 0 1rem; font-size: 1rem; color: var(--lf-ink); transition: border-color .2s, box-shadow .2s; }
.lf-input::placeholder { color: var(--lf-muted); opacity: .8; }
.lf-input:focus { outline: none; border-color: var(--lf-ink); box-shadow: 0 0 0 3px color-mix(in srgb, var(--lf-ink) 18%, transparent); }
.lf-input[aria-invalid="true"] { border-color: #c2412d; }
.lf-error { margin-top: .4rem; font-size: .85rem; color: #d0563f; }
.lf-alert { border-radius: var(--lf-radius); background: color-mix(in srgb, #d0563f 16%, transparent); padding: .75rem 1rem; font-size: .9rem; }
.lf-prefix { position: relative; display: flex; align-items: center; justify-content: center; gap: .3rem; flex-shrink: 0; min-width: 5.25rem; padding: 0 .6rem; min-height: 3rem;
  border-radius: var(--lf-radius); border: 1px solid var(--lf-line); background: var(--lf-field); font-weight: 600; }
.lf-prefix select { position: absolute; inset: 0; width: 100%; opacity: 0; cursor: pointer; font-size: 1rem; }
/* The open list is drawn by the browser: keep it light whatever the app's theme (Windows showed dark text on black). */
.lf-prefix select, .lf-prefix option { color-scheme: light; background: #fbfbfa; color: #16161a; }
.lf-prefix:has(select:focus-visible) { outline: 2px solid var(--lf-ink); outline-offset: 2px; }
.lf-chip { position: relative; display: inline-flex; align-items: center; justify-content: center; text-align: center; flex: 1 0 auto; white-space: nowrap; min-height: 2.75rem; padding: 0 1rem;
  border-radius: 999px; border: 1px solid var(--lf-line); font-size: .95rem; cursor: pointer; transition: background-color .2s, border-color .2s, color .2s, transform .15s; }
.lf-chip:hover { border-color: var(--lf-ink); }
.lf-chip:active { transform: scale(.96); }
.lf-chip input { position: absolute; opacity: 0; inset: 0; cursor: pointer; }
.lf-chip:has(input:checked) { background: var(--lf-ink); border-color: var(--lf-ink); color: var(--lf-paper); }
.lf-chip:has(input:focus-visible) { outline: 2px solid var(--lf-ink); outline-offset: 2px; }
@media (max-width: 640px) { .lf-chip { font-size: .875rem; padding: 0 .8rem; min-height: 2.5rem; } }
.lf-box { margin-top: .15rem; width: 1.2rem; height: 1.2rem; accent-color: var(--lf-accent); flex-shrink: 0; }
.lf-submit { display: inline-flex; width: 100%; align-items: center; justify-content: center; gap: .6rem; min-height: 3.25rem; border-radius: var(--lf-btn-radius, 999px); font-weight: 600;
  background: var(--lf-accent); color: var(--lf-on-accent); transition: filter .2s, transform .15s; }
.lf-submit:hover { filter: brightness(1.08); }
.lf-submit:active { transform: scale(.98); }
.lf-submit:disabled { opacity: .7; cursor: progress; transform: none; }
.lf-spinner { width: 1rem; height: 1rem; border-radius: 999px; border: 2px solid currentColor; border-right-color: transparent; animation: lf-spin .8s linear infinite; }
.lf-check circle { fill: none; stroke: var(--lf-accent); stroke-width: 2.5; stroke-dasharray: 160; stroke-dashoffset: 160; animation: lf-draw .7s ease-out forwards; }
.lf-check path { fill: none; stroke: var(--lf-accent); stroke-width: 3.5; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 40; stroke-dashoffset: 40; animation: lf-draw .4s .55s ease-out forwards; }
.lf-step { padding-left: 1.1rem; border-left: 2px solid var(--lf-accent); opacity: 0; animation: lf-fade .5s ease-out forwards; }
@keyframes lf-fade { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
@keyframes lf-slide { from { transform: translateX(100%); } to { transform: none; } }
@keyframes lf-draw { to { stroke-dashoffset: 0; } }
@keyframes lf-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .lf-step, .lf-panel[open] { animation: none; opacity: 1; transform: none; }
  .lf-reveal, .lf-reveal img { clip-path: none; transform: none; transition: none; }
  .lf-word > span, .lf-stagger > * { transform: none; opacity: 1; transition: none; }
  .lf-check circle, .lf-check path { animation: none; stroke-dashoffset: 0; }
}
`;
