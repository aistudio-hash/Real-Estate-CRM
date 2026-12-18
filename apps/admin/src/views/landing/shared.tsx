'use client';
/**
 * Pieces every project landing page shares: the enquiry form (posts to POST /api/v1/landing/:projectId, which creates the
 * lead and starts the AI call, WhatsApp and e-mail), the slide-in booking panel, and the scroll effects. Each page sets
 * the colours through CSS variables on its root (--lf-*), so the same form looks native on a bright or a dark page.
 */
import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { DIAL_CODES, toE164 } from '@fms/shared/phone';
import { env } from '@/lib/env';

export type LandingProject = { id: string; name: string; homes: string[] };
export type Photo = { src: string; width: number; height: number };

export const VISITS = ['This weekend', 'Next week', 'Just send the prices'];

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

type Status = { kind: 'idle' } | { kind: 'sending' } | { kind: 'sent'; name: string } | { kind: 'error'; message: string };

export function EnquiryForm({ project, home, setHome, visit, setVisit }: {
  project: LandingProject; home: string; setHome: (v: string) => void; visit: string; setVisit: (v: string) => void;
}) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [dial, setDial] = useState<string>('+91');
  const [email, setEmail] = useState('');
  const [agree, setAgree] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<Status>({ kind: 'idle' });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    // A number typed with its own + or 00 wins over the picker.
    const typed = phone.trim();
    const e164 = /^(\+|00)/.test(typed) ? toE164(typed) : toE164(dial + typed.replace(/^0+/, ''));
    const next: Record<string, string> = {};
    if (name.trim().length < 2) next.name = 'Enter your name.';
    if (!e164) next.phone = dial === '+91' ? 'Enter a 10-digit mobile number.' : 'Check the number, without the country code.';
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) next.email = 'Check the e-mail address, or leave it empty.';
    if (!agree) next.agree = 'Tick this so we can call and message you.';
    setErrors(next);
    if (Object.keys(next).length) { document.getElementById(`lf-${Object.keys(next)[0]}`)?.focus(); return; }
    setStatus({ kind: 'sending' });
    try {
      const res = await fetch(`${env.apiUrl}/landing/${project.id}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), phone: e164, email: email.trim() || undefined,
          message: `Home: ${home}. Site visit: ${visit}. Sent from the ${project.name} landing page.` }),
      });
      if (res.status === 429) throw new Error('Too many tries from this connection. Wait a minute and send again.');
      if (!res.ok) {
        const body = await res.json().catch(() => null) as { error?: { message?: string } } | null;
        throw new Error(body?.error?.message ?? 'The enquiry did not go through. Send it again in a moment.');
      }
      setStatus({ kind: 'sent', name: name.trim().split(' ')[0]! });
    } catch (err) {
      setStatus({ kind: 'error', message: err instanceof Error && err.message !== 'Failed to fetch' ? err.message : 'No connection. Check your internet and send again.' });
    }
  };

  if (status.kind === 'sent') {
    return (
      <div role="status">
        <svg viewBox="0 0 52 52" className="lf-check size-14" aria-hidden><circle cx="26" cy="26" r="24" /><path d="M15 27l7 7 15-16" /></svg>
        <h3 className="lf-display mt-6 text-4xl leading-tight">Thank you, {status.name}.</h3>
        <ol className="mt-8 flex flex-col gap-5 lf-muted">
          <li className="lf-step" style={{ animationDelay: '150ms' }}><b>Your request is with our sales team.</b> It reached them just now.</li>
          <li className="lf-step" style={{ animationDelay: '450ms' }}><b>Expect a call in about a minute.</b> Our assistant will ask what you are looking for.</li>
          <li className="lf-step" style={{ animationDelay: '750ms' }}><b>The price sheet follows on WhatsApp{email ? ' and e-mail' : ''}.</b>{visit !== VISITS[2] ? ` We will also confirm your visit for ${visit.toLowerCase()}.` : ''}</li>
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
      <fieldset>
        <legend className="lf-label">Visit</legend>
        <div className="flex flex-wrap gap-2">
          {VISITS.map((v) => <label key={v} className="lf-chip"><input type="radio" name="lf-visit" value={v} checked={visit === v} onChange={() => setVisit(v)} />{v}</label>)}
        </div>
      </fieldset>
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
          {status.kind === 'sending' ? <><span className="lf-spinner" aria-hidden />Sending…</> : visit === VISITS[2] ? 'Send me the prices' : 'Book my visit'}
        </button>
        <p id="lf-form-note" className="mt-3 text-center text-xs lf-muted">Your number is only used for this project.</p>
      </div>
    </form>
  );
}

/** The booking panel: a native modal dialog, so focus stays inside and Esc closes it. */
export function BookingPanel({ project, title, intro, open, onClose, home, setHome, visit, setVisit }: {
  project: LandingProject; title: string; intro: string; open: boolean; onClose: () => void;
  home: string; setHome: (v: string) => void; visit: string; setVisit: (v: string) => void;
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
