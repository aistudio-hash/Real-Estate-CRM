'use client';
/**
 * Public landing page for Kharghar Horizon Residency. The hero is a 3D dusk scene of the tower against the Kharghar
 * hills; the floor rail moves the camera up the tower. The form at the bottom creates a lead in the CRM through
 * POST /api/v1/landing/:projectId (the business's "3D website" source), which starts the AI call, WhatsApp and e-mail.
 */
import '@fontsource-variable/bricolage-grotesque';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { env } from '@/lib/env';
import type { HorizonScene } from './horizonScene';

export const PROJECT = {
  id: 'bab1ca97-da5e-40a0-be85-0cc1f3eec9e0',
  name: 'Kharghar Horizon Residency',
  address: 'Sector 35, Kharghar, Navi Mumbai',
  rera: 'P52000048291',
};

const LEVELS = [
  { at: 0.12, name: 'Lower floors', view: 'Close to the podium garden and the play area.' },
  { at: 0.5, name: 'Middle floors', view: 'Above the treetops of Sector 35, with the evening breeze.' },
  { at: 0.92, name: 'Upper floors', view: 'Out across Navi Mumbai to the Kharghar hills.' },
];
const levelOf = (t: number) => (t < 0.33 ? LEVELS[0]! : t < 0.7 ? LEVELS[1]! : LEVELS[2]!);
const HOMES = [
  { id: '1 BHK', who: 'A first home in Kharghar, or a flat to rent out.' },
  { id: '2 BHK', who: 'A young family’s home, with a room for the children.' },
  { id: '3 BHK', who: 'Room for parents, guests or a home office.' },
];
const VISITS = ['This weekend', 'Next week', 'Just send the prices'];
const NEARBY = [
  { name: 'Central Park, Kharghar', what: 'One of the largest parks in Navi Mumbai, for morning walks and weekend cycling.' },
  { name: 'Kharghar railway station', what: 'On the Harbour line, towards Panvel one way and Mumbai CST the other.' },
  { name: 'Navi Mumbai International Airport', what: 'Across the creek towards Ulwe.' },
  { name: 'Kharghar hills and Pandavkada falls', what: 'Monsoon trails at the edge of town.' },
];

function Hero({ onAsk }: { onAsk: (visit: boolean) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<HorizonScene | null>(null);
  const [level, setLevel] = useState(0.55);
  const [noGl, setNoGl] = useState(false);

  useEffect(() => {
    let disposed = false;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    import('./horizonScene').then(({ createHorizonScene }) => {
      if (disposed || !canvas.current) return;
      try { scene.current = createHorizonScene(canvas.current, { reducedMotion: reduced }); } catch { setNoGl(true); }
    });
    return () => { disposed = true; scene.current?.dispose(); scene.current = null; };
  }, []);
  useEffect(() => { scene.current?.setLevel(level); }, [level]);
  const here = levelOf(level);

  return (
    <section aria-label={PROJECT.name} className="relative isolate flex min-h-[100svh] flex-col overflow-hidden bg-[#141c33] text-[#f4f1ff]">
      <canvas ref={canvas} aria-hidden className={`absolute inset-0 -z-10 size-full ${noGl ? 'hidden' : ''}`} />
      {noGl && <div aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(#141c33,#4b4566_55%,#f0a072_80%,#27322b_80%)]" />}
      {/* Keeps the words readable over the sky without hiding the tower. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(120%_90%_at_0%_100%,rgba(12,16,30,.82),rgba(12,16,30,.35)_45%,transparent_70%)] max-md:bg-[linear-gradient(to_top,rgba(12,16,30,.92)_0%,rgba(12,16,30,.7)_45%,transparent_75%)]" />

      <header className="flex items-center justify-between gap-4 px-6 pt-5 md:px-12">
        <span className="hz-display text-lg font-semibold tracking-tight">Kharghar Horizon</span>
        <button type="button" onClick={() => onAsk(false)} className="hz-btn-ghost whitespace-nowrap max-md:min-h-10 max-md:px-4 max-md:text-sm">Get prices</button>
      </header>

      <div className="mt-auto grid gap-10 px-6 pb-10 md:grid-cols-[minmax(0,1fr)_auto] md:items-end md:px-12 md:pb-14">
        <div className="max-w-3xl">
          <p className="hz-rise text-sm text-[#f0c9a8]" style={{ animationDelay: '200ms' }}>Pre-launch in {PROJECT.address}</p>
          <h1 className="hz-display hz-rise mt-3 text-[clamp(2.9rem,8.4vw,7.4rem)] font-bold leading-[0.9] tracking-[-0.035em]" style={{ animationDelay: '350ms' }}>
            Kharghar Horizon Residency
          </h1>
          <p className="hz-rise mt-6 max-w-[34rem] text-lg leading-relaxed text-[#dcd8ea]" style={{ animationDelay: '600ms' }}>
            1, 2 and 3 BHK homes facing the Kharghar hills. Possession in December 2028.
          </p>
          <div className="hz-rise mt-8 flex flex-wrap gap-3" style={{ animationDelay: '800ms' }}>
            <button type="button" onClick={() => onAsk(true)} className="hz-btn">Book a site visit</button>
            <button type="button" onClick={() => onAsk(false)} className="hz-btn-ghost">Get the price sheet</button>
          </div>
        </div>

        {/* The floor rail: a real range input, vertical on wide screens. */}
        <div className="hz-rise flex items-center gap-4 md:flex-col md:items-end" style={{ animationDelay: '1000ms' }}>
          <label htmlFor="hz-floor" className="sr-only">Choose a floor height to see the view</label>
          <input id="hz-floor" type="range" min={0} max={100} value={Math.round(level * 100)} onChange={(e) => setLevel(Number(e.target.value) / 100)}
            aria-valuetext={here.name} className="hz-rail" />
          <div aria-live="polite" className="max-w-[15rem] md:text-right">
            <p className="hz-display text-xl font-semibold">{here.name}</p>
            <p className="mt-1 text-sm leading-snug text-[#cfcadf]">{here.view}</p>
          </div>
        </div>
      </div>
    </section>
  );
}

type Status = { kind: 'idle' } | { kind: 'sending' } | { kind: 'sent'; name: string } | { kind: 'error'; message: string };

function EnquiryForm({ home, setHome, visit, setVisit, formRef }: {
  home: string; setHome: (v: string) => void; visit: string; setVisit: (v: string) => void; formRef: React.RefObject<HTMLFormElement | null>;
}) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [agree, setAgree] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<Status>({ kind: 'idle' });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const digits = phone.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
    const next: Record<string, string> = {};
    if (name.trim().length < 2) next.name = 'Enter your name.';
    if (!/^[6-9]\d{9}$/.test(digits)) next.phone = 'Enter a 10-digit mobile number.';
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) next.email = 'Check the e-mail address, or leave it empty.';
    if (!agree) next.agree = 'Tick this so we can call and message you.';
    setErrors(next);
    if (Object.keys(next).length) { document.getElementById(`hz-${Object.keys(next)[0]}`)?.focus(); return; }
    setStatus({ kind: 'sending' });
    try {
      const res = await fetch(`${env.apiUrl}/landing/${PROJECT.id}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), phone: digits, email: email.trim() || undefined,
          message: `Home: ${home}. Site visit: ${visit}. Sent from the ${PROJECT.name} landing page.` }),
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
      <div role="status" className="hz-card">
        <svg viewBox="0 0 52 52" className="hz-check size-14" aria-hidden><circle cx="26" cy="26" r="24" /><path d="M15 27l7 7 15-16" /></svg>
        <h3 className="hz-display mt-5 text-3xl font-semibold">Thank you, {status.name}.</h3>
        <ol className="mt-6 flex flex-col gap-4 text-[#2b3330]">
          <li className="hz-step" style={{ animationDelay: '150ms' }}><b>Your enquiry is with our sales team.</b> It reached them just now.</li>
          <li className="hz-step" style={{ animationDelay: '450ms' }}><b>Expect a call in about a minute.</b> Our assistant will ask what you are looking for.</li>
          <li className="hz-step" style={{ animationDelay: '750ms' }}><b>The price sheet follows on WhatsApp{email ? ' and e-mail' : ''}.</b>{visit !== VISITS[2] ? ` We will also confirm your site visit for ${visit.toLowerCase()}.` : ''}</li>
        </ol>
      </div>
    );
  }

  const field = 'hz-input';
  return (
    <form ref={formRef} onSubmit={submit} noValidate className="hz-card" aria-describedby="hz-form-note">
      <div className="grid gap-5">
        <div>
          <label htmlFor="hz-name" className="hz-label">Full name</label>
          <input id="hz-name" className={field} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.name} aria-describedby={errors.name ? 'hz-name-e' : undefined} />
          {errors.name && <p id="hz-name-e" className="hz-error">{errors.name}</p>}
        </div>
        <div>
          <label htmlFor="hz-phone" className="hz-label">Mobile number</label>
          <div className="relative">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#5d6862]">+91</span>
            <input id="hz-phone" className={`${field} pl-14`} type="tel" inputMode="numeric" autoComplete="tel-national" value={phone} onChange={(e) => setPhone(e.target.value)}
              aria-invalid={!!errors.phone} aria-describedby={errors.phone ? 'hz-phone-e' : undefined} />
          </div>
          {errors.phone && <p id="hz-phone-e" className="hz-error">{errors.phone}</p>}
        </div>
        <div>
          <label htmlFor="hz-email" className="hz-label">E-mail <span className="font-normal text-[#5d6862]">(optional)</span></label>
          <input id="hz-email" className={field} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!errors.email} aria-describedby={errors.email ? 'hz-email-e' : undefined} />
          {errors.email && <p id="hz-email-e" className="hz-error">{errors.email}</p>}
        </div>
        <fieldset>
          <legend className="hz-label">Home</legend>
          <div className="flex flex-wrap gap-2">
            {[...HOMES.map((h) => h.id), 'Not sure yet'].map((h) => (
              <label key={h} className="hz-chip"><input type="radio" name="home" value={h} checked={home === h} onChange={() => setHome(h)} />{h}</label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="hz-label">Site visit</legend>
          <div className="flex flex-wrap gap-2">
            {VISITS.map((v) => <label key={v} className="hz-chip"><input type="radio" name="visit" value={v} checked={visit === v} onChange={() => setVisit(v)} />{v}</label>)}
          </div>
        </fieldset>
        <div>
          <label className="flex items-start gap-3 text-sm leading-snug text-[#2b3330]">
            <input id="hz-agree" type="checkbox" className="hz-box" checked={agree} onChange={(e) => setAgree(e.target.checked)} aria-invalid={!!errors.agree} aria-describedby={errors.agree ? 'hz-agree-e' : undefined} />
            I agree to get a call, WhatsApp messages and e-mails about {PROJECT.name}.
          </label>
          {errors.agree && <p id="hz-agree-e" className="hz-error">{errors.agree}</p>}
        </div>
        {status.kind === 'error' && <p role="alert" className="rounded-lg bg-[#fbe4dc] px-4 py-3 text-sm text-[#7a2a14]">{status.message}</p>}
        <button type="submit" className="hz-btn hz-btn-dark w-full justify-center" disabled={status.kind === 'sending'}>
          {status.kind === 'sending' ? <><span className="hz-spinner" aria-hidden />Sending…</> : 'Request a call back'}
        </button>
        <p id="hz-form-note" className="text-xs leading-relaxed text-[#5d6862]">Your number is only used for this project.</p>
      </div>
    </form>
  );
}

export function HorizonLandingPage() {
  const [home, setHome] = useState('2 BHK');
  const [visit, setVisit] = useState(VISITS[0]!);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => { document.title = `${PROJECT.name} · ${PROJECT.address}`; }, []);

  const ask = (wantsVisit: boolean, pick?: string) => {
    if (pick) setHome(pick);
    setVisit(wantsVisit ? VISITS[0]! : VISITS[2]!);
    document.getElementById('enquire')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    window.setTimeout(() => document.getElementById('hz-name')?.focus({ preventScroll: true }), 600);
  };

  return (
    <div className="hz">
      <style>{CSS}</style>
      <Hero onAsk={(v) => ask(v)} />

      <section aria-label="Project facts" className="border-b border-[#d6dbd2] bg-[#eef1ea]">
        <dl className="mx-auto grid max-w-6xl grid-cols-2 gap-x-8 gap-y-6 px-6 py-10 md:grid-cols-5 md:px-12">
          {[['Address', PROJECT.address], ['Homes', '1, 2 and 3 BHK'], ['In the project', '120 homes'], ['Possession', 'December 2028'], ['MahaRERA', PROJECT.rera]].map(([k, v]) => (
            <div key={k}><dt className="text-sm text-[#5d6862]">{k}</dt><dd className="mt-1 font-semibold text-[#1d2522]">{v}</dd></div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="homes-h" className="bg-[#eef1ea] text-[#1d2522]">
        <div className="mx-auto max-w-6xl px-6 py-20 md:px-12 md:py-28">
          <h2 id="homes-h" className="hz-display max-w-2xl text-[clamp(2rem,4.6vw,3.6rem)] font-semibold leading-[1.02] tracking-[-0.025em]">Three sizes of home, one view of the hills.</h2>
          <ul className="mt-12 border-t border-[#c9d0c5]">
            {HOMES.map((h) => (
              <li key={h.id} className="border-b border-[#c9d0c5]">
                <button type="button" onClick={() => ask(false, h.id)} className="hz-home group grid w-full grid-cols-[7rem_minmax(0,1fr)] items-baseline gap-6 py-7 text-left md:grid-cols-[12rem_minmax(0,1fr)_auto]">
                  <span className="hz-display text-4xl font-semibold tracking-tight md:text-5xl">{h.id}</span>
                  <span className="text-lg text-[#3b4541]">{h.who}</span>
                  <span className="col-start-2 text-sm font-semibold text-[#2f6b4f] underline-offset-4 group-hover:underline md:col-start-3">Ask for the {h.id} price</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-labelledby="near-h" className="bg-[#e3e8df] text-[#1d2522]">
        <div className="mx-auto grid max-w-6xl gap-12 px-6 py-20 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] md:px-12 md:py-28">
          <div>
            <h2 id="near-h" className="hz-display text-[clamp(2rem,4.6vw,3.6rem)] font-semibold leading-[1.02] tracking-[-0.025em]">Around Sector 35</h2>
            <p className="mt-5 max-w-sm text-lg leading-relaxed text-[#3b4541]">A planned node of Navi Mumbai, with wide roads, a railway station and the hills on the doorstep.</p>
          </div>
          <dl className="grid gap-8 sm:grid-cols-2">
            {NEARBY.map((n) => <div key={n.name}><dt className="hz-display text-xl font-semibold">{n.name}</dt><dd className="mt-2 leading-relaxed text-[#3b4541]">{n.what}</dd></div>)}
          </dl>
        </div>
      </section>

      <section id="enquire" aria-labelledby="form-h" className="scroll-mt-4 bg-[#141c33] text-[#f4f1ff]">
        <div className="mx-auto grid max-w-6xl gap-12 px-6 py-20 md:grid-cols-[minmax(0,1fr)_minmax(0,30rem)] md:px-12 md:py-28">
          <div>
            <h2 id="form-h" className="hz-display text-[clamp(2.2rem,5vw,4rem)] font-semibold leading-[1] tracking-[-0.03em]">Get the price sheet and a visit slot</h2>
            <p className="mt-6 max-w-md text-lg leading-relaxed text-[#cfcadf]">
              Leave your number. Our assistant calls you within a minute to understand what you need, then sends the prices on WhatsApp and books your visit.
            </p>
          </div>
          <EnquiryForm home={home} setHome={setHome} visit={visit} setVisit={setVisit} formRef={formRef} />
        </div>
      </section>

      <footer className="bg-[#0f1528] px-6 py-10 text-sm leading-relaxed text-[#a9a5bd] md:px-12">
        <div className="mx-auto max-w-6xl">
          <p>{PROJECT.name} is registered with MahaRERA as {PROJECT.rera}. Details are on maharera.maharashtra.gov.in.</p>
          <p className="mt-2">Pre-launch: plans, prices and images may change. The 3D view is an artist’s impression.</p>
        </div>
      </footer>
    </div>
  );
}

const CSS = `
.hz { font-family: 'Plus Jakarta Sans Variable', system-ui, sans-serif; background: #eef1ea; color: #1d2522; }
.hz-display { font-family: 'Bricolage Grotesque Variable', 'Plus Jakarta Sans Variable', sans-serif; font-variation-settings: 'wdth' 88; }
.hz :focus-visible { outline: 3px solid #ffc56b; outline-offset: 3px; border-radius: 6px; }
.hz-btn, .hz-btn-ghost { display: inline-flex; align-items: center; gap: .6rem; min-height: 3rem; padding: 0 1.4rem; border-radius: 999px; font-weight: 650;
  transition: transform .25s cubic-bezier(.2,.9,.3,1.3), box-shadow .25s, background-color .2s, color .2s; }
.hz-btn { background: #ffc56b; color: #1a1630; box-shadow: 0 0 0 0 rgba(255,197,107,.0); }
.hz-btn:hover { transform: translateY(-2px); box-shadow: 0 10px 30px -8px rgba(255,197,107,.65); }
.hz-btn:active { transform: translateY(0) scale(.98); }
.hz-btn:disabled { opacity: .7; cursor: progress; transform: none; }
.hz-btn-dark { background: #1d2522; color: #fdf6e8; }
.hz-btn-dark:hover { box-shadow: 0 10px 28px -10px rgba(29,37,34,.6); }
.hz-btn-ghost { color: inherit; box-shadow: inset 0 0 0 1.5px rgba(244,241,255,.55); }
.hz-btn-ghost:hover { box-shadow: inset 0 0 0 1.5px #ffc56b; color: #ffc56b; }
.hz-rail { accent-color: #ffc56b; width: 12rem; cursor: grab; }
@media (min-width: 768px) { .hz-rail { writing-mode: vertical-lr; direction: rtl; width: auto; height: 14rem; } }
.hz-card { background: #fbfaf5; color: #1d2522; border-radius: 20px; padding: 2rem; box-shadow: 0 30px 80px -30px rgba(0,0,0,.6); }
.hz-label { display: block; margin-bottom: .45rem; font-size: .9rem; font-weight: 650; }
.hz-input { width: 100%; min-height: 3.1rem; border-radius: 12px; border: 1.5px solid #c9d0c5; background: #fff; padding: 0 1rem; font-size: 1rem; color: #1d2522;
  transition: border-color .2s, box-shadow .2s; }
.hz-input:focus { outline: none; border-color: #2f6b4f; box-shadow: 0 0 0 4px rgba(47,107,79,.18); }
.hz-input[aria-invalid="true"] { border-color: #b4472a; }
.hz-error { margin-top: .4rem; font-size: .85rem; color: #a13a1f; }
.hz-chip { position: relative; display: inline-flex; align-items: center; min-height: 2.6rem; padding: 0 1rem; border-radius: 999px; border: 1.5px solid #c9d0c5;
  background: #fff; font-size: .95rem; cursor: pointer; transition: background-color .2s, border-color .2s, color .2s, transform .2s cubic-bezier(.2,.9,.3,1.3); }
.hz-chip:hover { border-color: #2f6b4f; }
.hz-chip:active { transform: scale(.96); }
.hz-chip input { position: absolute; opacity: 0; inset: 0; cursor: pointer; }
.hz-chip:has(input:checked) { background: #2f6b4f; border-color: #2f6b4f; color: #fff; }
.hz-chip:has(input:focus-visible) { outline: 3px solid #ffc56b; outline-offset: 2px; }
.hz-box { margin-top: .15rem; width: 1.2rem; height: 1.2rem; accent-color: #2f6b4f; flex-shrink: 0; }
.hz-home { transition: padding-left .35s cubic-bezier(.2,.9,.3,1); }
.hz-home:hover { padding-left: .75rem; }
.hz-spinner { width: 1rem; height: 1rem; border-radius: 999px; border: 2px solid currentColor; border-right-color: transparent; animation: hz-spin .8s linear infinite; }
.hz-check circle { fill: none; stroke: #2f6b4f; stroke-width: 3; stroke-dasharray: 160; stroke-dashoffset: 160; animation: hz-draw .7s ease-out forwards; }
.hz-check path { fill: none; stroke: #2f6b4f; stroke-width: 4; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 40; stroke-dashoffset: 40; animation: hz-draw .4s .55s ease-out forwards; }
.hz-step { padding-left: 1.1rem; border-left: 3px solid #ffc56b; opacity: 0; animation: hz-in .5s ease-out forwards; }
.hz-rise { opacity: 0; animation: hz-in .9s cubic-bezier(.2,.8,.2,1) forwards; }
@keyframes hz-in { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
@keyframes hz-draw { to { stroke-dashoffset: 0; } }
@keyframes hz-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .hz-rise, .hz-step { animation: none; opacity: 1; }
  .hz-check circle, .hz-check path { animation: none; stroke-dashoffset: 0; }
  .hz-btn, .hz-chip, .hz-home { transition: none; }
}
`;
