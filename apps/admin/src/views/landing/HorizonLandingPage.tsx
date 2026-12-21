'use client';
/**
 * Public landing page for Kharghar Horizon Residency: an editorial, photo-led page in the blue-hour colours of its hero
 * photo. Every "Book a visit" and price button opens one side panel with the enquiry form, which creates a lead in the
 * CRM through POST /api/v1/landing/:projectId (the business's "3D website" source). That lead starts the AI call,
 * WhatsApp and e-mail. The photos are representative stock photos, not of the project; the footer says so.
 */
import '@fontsource-variable/bodoni-moda';
import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { env } from '@/lib/env';
import { ChevronDown } from 'lucide-react';
import { DIAL_CODES } from '@fms/shared/phone';
import { LandingChat, VisitPicker, answerText, bookVisit, failText, phoneE164, useLandingSlots, type VisitMode } from './shared';
import heroPhoto from '../../../public/horizon-photos/hero.jpg';
import towerPhoto from '../../../public/horizon-photos/tower.jpg';
import loungePhoto from '../../../public/horizon-photos/lounge.jpg';
import bedroomPhoto from '../../../public/horizon-photos/bedroom.jpg';
import livingPhoto from '../../../public/horizon-photos/living.jpg';
import darkBedroomPhoto from '../../../public/horizon-photos/dark-bedroom.jpg';
import familyPhoto from '../../../public/horizon-photos/family-room.jpg';
import warmPhoto from '../../../public/horizon-photos/warm.jpg';
import gymPhoto from '../../../public/horizon-photos/gym.jpg';
import poolPhoto from '../../../public/horizon-photos/pool.jpg';
import cityPhoto from '../../../public/horizon-photos/city.jpg';

export const PROJECT = {
  id: 'bab1ca97-da5e-40a0-be85-0cc1f3eec9e0',
  name: 'Kharghar Horizon Residency',
  address: 'Sector 35, Kharghar, Navi Mumbai',
  rera: 'P52000048291',
};

type Photo = { src: string; width: number; height: number };
const HOMES: { id: string; title: string; text: string; photos: [Photo, Photo] }[] = [
  { id: '1 BHK', title: 'The first home', text: 'A bright living room, a bedroom that takes a king-size bed, and a balcony for the evening tea. Right for a first home in Kharghar, or a flat to rent out.', photos: [loungePhoto, bedroomPhoto] },
  { id: '2 BHK', title: 'The family home', text: 'Two bedrooms, one for the children, and a living room that opens to the balcony. The size most families in Sector 35 ask for.', photos: [livingPhoto, darkBedroomPhoto] },
  { id: '3 BHK', title: 'The generations home', text: 'Room for parents, guests or a home office, with a larger living and dining space for festivals and Sunday lunches.', photos: [familyPhoto, warmPhoto] },
];
const NEARBY = [
  { name: 'Central Park, Kharghar', what: 'One of the largest parks in Navi Mumbai, for morning walks and weekend cycling.' },
  { name: 'Kharghar railway station', what: 'On the Harbour line, towards Panvel one way and Mumbai CST the other.' },
  { name: 'Navi Mumbai International Airport', what: 'Across the creek towards Ulwe.' },
  { name: 'Kharghar hills and Pandavkada falls', what: 'Monsoon trails at the edge of town.' },
];

function Img({ photo, alt, className = '', eager }: { photo: Photo; alt: string; className?: string; eager?: boolean }) {
  return <img src={photo.src} width={photo.width} height={photo.height} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async"
    {...(eager ? { fetchPriority: 'high' as const } : {})} className={`size-full object-cover ${className}`} />;
}

/** True once the element has scrolled into view (and stays true). */
function useInView<T extends Element>(threshold = 0.2) {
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

/** A photo that uncovers itself from the bottom when it first scrolls into view, then drifts against the scroll.
 *  The observer watches the unclipped outer box: Chrome counts a fully clipped element as never visible. */
function Reveal({ children, className = '' }: { children: ReactNode; className?: string }) {
  const [ref, inView] = useInView<HTMLDivElement>(0.15);
  return (
    <div ref={ref} className={className}>
      <div className={`hz-reveal relative size-full overflow-hidden ${inView ? 'is-in' : ''}`}>
        <div data-speed="0.08" className="absolute inset-x-0 -top-[8%] h-[116%]">{children}</div>
      </div>
    </div>
  );
}

/** Heading words that rise out of a mask one after another when the heading scrolls into view. A segment is a run of
 *  words, in italics when its second item is true. Screen readers get the plain sentence. */
function Words({ parts, as: As = 'h2', className = '', id, delay = 0 }: {
  parts: (string | [string, true])[]; as?: 'h2' | 'p' | 'span'; className?: string; id?: string; delay?: number;
}) {
  const [ref, inView] = useInView<HTMLElement>(0.3);
  const plain = parts.map((x) => (typeof x === 'string' ? x : x[0])).join(' ');
  let n = 0;
  return (
    <As ref={ref as never} id={id} className={`${className} ${inView ? 'is-in' : ''}`}>
      <span className="sr-only">{plain}</span>
      {parts.map((x, i) => {
        const [text, italic] = typeof x === 'string' ? [x, false] : x;
        return text.split(' ').map((w, j) => (
          <Fragment key={`${i}-${j}`}><span aria-hidden className="hz-word"><span style={{ transitionDelay: `${delay + n++ * 55}ms` }} className={italic ? 'italic' : ''}>{w}</span></span>{' '}</Fragment>
        ));
      })}
    </As>
  );
}

/** Children rise in one after another when the group scrolls into view. */
function Stagger({ children, className = '', as: As = 'div' }: { children: ReactNode; className?: string; as?: 'div' | 'ul' | 'dl' }) {
  const [ref, inView] = useInView<HTMLElement>(0.2);
  return <As ref={ref as never} className={`hz-stagger ${className} ${inView ? 'is-in' : ''}`}>{children}</As>;
}

type Status = { kind: 'idle' } | { kind: 'sending' } | { kind: 'sent'; name: string; booked?: string } | { kind: 'error'; message: string };

function EnquiryForm({ home, setHome, visit, setVisit }: { home: string; setHome: (v: string) => void; visit: VisitMode; setVisit: (v: VisitMode) => void }) {
  const [{ status: slotStatus, slots }, setSlots] = useLandingSlots(PROJECT.id);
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
    if (Object.keys(next).length) { document.getElementById(`hz-${Object.keys(next)[0]}`)?.focus(); return; }
    setStatus({ kind: 'sending' });
    try {
      if (visit === 'visit' && slotId) {
        const a = await bookVisit(PROJECT.id, { name: name.trim(), phone: e164!, email: email.trim() || undefined, slot: slotId, home });
        if (a.result === 'booked') { setStatus({ kind: 'sent', name: name.trim().split(' ')[0]!, booked: a.slot?.label }); return; }
        if (a.slots) setSlots(a.slots);
        setSlotId('');
        throw new Error(answerText(a));
      }
      const res = await fetch(`${env.apiUrl}/landing/${PROJECT.id}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), phone: e164, email: email.trim() || undefined,
          message: `Home: ${home}. Site visit: ${visit === 'prices' ? 'Just send the prices' : 'wants one, no time picked yet'}. Sent from the ${PROJECT.name} landing page.` }),
      });
      if (res.status === 429) throw new Error('Too many tries from this connection. Wait a minute and send again.');
      if (!res.ok) {
        const body = await res.json().catch(() => null) as { error?: { message?: string } } | null;
        throw new Error(body?.error?.message ?? 'The enquiry did not go through. Send it again in a moment.');
      }
      setStatus({ kind: 'sent', name: name.trim().split(' ')[0]! });
    } catch (err) {
      setStatus({ kind: 'error', message: failText(err) });
    }
  };

  if (status.kind === 'sent' && status.booked) {
    return (
      <div role="status">
        <svg viewBox="0 0 52 52" className="hz-check size-14" aria-hidden><circle cx="26" cy="26" r="24" /><path d="M15 27l7 7 15-16" /></svg>
        <h3 className="hz-serif mt-6 text-4xl leading-tight">See you soon, {status.name}.</h3>
        <ol className="mt-8 flex flex-col gap-5 text-[#2a3640]">
          <li className="hz-step" style={{ animationDelay: '150ms' }}><b>Your visit is booked for {status.booked}.</b> It is in our sales team’s calendar now.</li>
          <li className="hz-step" style={{ animationDelay: '450ms' }}><b>The confirmation follows on WhatsApp{email ? ' and e-mail' : ''}.</b> Keep it handy for the day.</li>
          <li className="hz-step" style={{ animationDelay: '750ms' }}><b>Our team will show you around.</b> Bring any questions about prices and plans.</li>
        </ol>
      </div>
    );
  }

  if (status.kind === 'sent') {
    return (
      <div role="status">
        <svg viewBox="0 0 52 52" className="hz-check size-14" aria-hidden><circle cx="26" cy="26" r="24" /><path d="M15 27l7 7 15-16" /></svg>
        <h3 className="hz-serif mt-6 text-4xl leading-tight">Thank you, {status.name}.</h3>
        <ol className="mt-8 flex flex-col gap-5 text-[#2a3640]">
          <li className="hz-step" style={{ animationDelay: '150ms' }}><b>Your request is with our sales team.</b> It reached them just now.</li>
          <li className="hz-step" style={{ animationDelay: '450ms' }}><b>Expect a call in about a minute.</b> Our assistant will ask what you are looking for.</li>
          <li className="hz-step" style={{ animationDelay: '750ms' }}><b>The price sheet follows on WhatsApp{email ? ' and e-mail' : ''}.</b>{visit === 'visit' ? ' We will also call to fix a time for your visit.' : ''}</li>
        </ol>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate aria-describedby="hz-form-note" className="flex flex-col gap-5">
      <div>
        <label htmlFor="hz-name" className="hz-label">Full name</label>
        <input id="hz-name" className="hz-input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.name} aria-describedby={errors.name ? 'hz-name-e' : undefined} />
        {errors.name && <p id="hz-name-e" className="hz-error">{errors.name}</p>}
      </div>
      <div>
        <label htmlFor="hz-phone" className="hz-label">Mobile number</label>
        <div className="flex gap-2">
          <span className="hz-prefix">
            <span aria-hidden>{dial}</span><ChevronDown aria-hidden className="size-3.5 opacity-60" />
            <select aria-label="Country code" value={dial} onChange={(e) => setDial(e.target.value)}>
              {DIAL_CODES.map((d) => <option key={d.code} value={d.code}>{d.country} ({d.code})</option>)}
            </select>
          </span>
          <input id="hz-phone" className="hz-input" placeholder={dial === '+91' ? '10-digit mobile number' : 'Mobile number'} type="tel" inputMode="tel" autoComplete="tel-national" value={phone} onChange={(e) => setPhone(e.target.value)}
            aria-invalid={!!errors.phone} aria-describedby={errors.phone ? 'hz-phone-e' : undefined} />
        </div>
        {errors.phone && <p id="hz-phone-e" className="hz-error">{errors.phone}</p>}
      </div>
      <div>
        <label htmlFor="hz-email" className="hz-label">E-mail <span className="font-normal text-[#5b6873]">(optional)</span></label>
        <input id="hz-email" className="hz-input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!errors.email} aria-describedby={errors.email ? 'hz-email-e' : undefined} />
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
      <VisitPicker slots={slots} status={slotStatus} value={visit === 'prices' ? 'prices' : slotId} error={errors.slot} chipClass="hz-chip" legendClass="hz-label" name="visit"
        onChange={(v) => { if (v === 'prices') setVisit('prices'); else { setVisit('visit'); setSlotId(v); } }} />
      <div>
        <label className="flex items-start gap-3 text-sm leading-snug text-[#2a3640]">
          <input id="hz-agree" type="checkbox" className="hz-box" checked={agree} onChange={(e) => setAgree(e.target.checked)} aria-invalid={!!errors.agree} aria-describedby={errors.agree ? 'hz-agree-e' : undefined} />
          I agree to get a call, WhatsApp messages and e-mails about {PROJECT.name}.
        </label>
        {errors.agree && <p id="hz-agree-e" className="hz-error">{errors.agree}</p>}
      </div>
      {status.kind === 'error' && <p role="alert" className="rounded-md bg-[#f7e1d6] px-4 py-3 text-sm text-[#7a2a14]">{status.message}</p>}
      <div className="hz-submit">
        <button type="submit" className="hz-pill hz-pill-ink w-full justify-center" disabled={status.kind === 'sending'}>
          {status.kind === 'sending' ? <><span className="hz-spinner" aria-hidden />Sending…</> : visit === 'prices' ? 'Send me the prices' : 'Book my visit'}
        </button>
        <p id="hz-form-note" className="mt-3 text-center text-xs text-[#5b6873]">Your number is only used for this project.</p>
      </div>
    </form>
  );
}

/** The booking panel: a native modal dialog, so focus stays inside and Esc closes it. */
function BookingPanel({ open, onClose, home, setHome, visit, setVisit }: {
  open: boolean; onClose: () => void; home: string; setHome: (v: string) => void; visit: VisitMode; setVisit: (v: VisitMode) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) { d.showModal(); document.getElementById('hz-name')?.focus(); }
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="hz-panel-h" className="hz-panel"
      onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="flex min-h-full flex-col px-6 pt-6 sm:px-9 sm:pt-8">
        <div className="flex items-start justify-between gap-6">
          <h2 id="hz-panel-h" className="hz-serif text-[2rem] leading-[1.05] sm:text-[2.3rem]">Visit Kharghar Horizon</h2>
          <button type="button" onClick={onClose} className="hz-close" aria-label="Close"><svg viewBox="0 0 20 20" className="size-5" aria-hidden><path d="M5 5l10 10M15 5L5 15" /></svg></button>
        </div>
        <p className="mb-7 mt-3 max-w-sm border-b border-[#0f1c26]/12 pb-6 text-[0.95rem] leading-relaxed text-[#43515c]">Pick a free time and your visit is booked, with the confirmation on WhatsApp. Or ask for the prices, and our assistant calls you within a minute.</p>
        <EnquiryForm home={home} setHome={setHome} visit={visit} setVisit={setVisit} />
      </div>
    </dialog>
  );
}

export function HorizonLandingPage() {
  const [open, setOpen] = useState(false);
  const [home, setHome] = useState('2 BHK');
  const [visit, setVisit] = useState<VisitMode>('visit');
  const [shown, setShown] = useState(1);
  const heroImg = useRef<HTMLDivElement>(null);
  const wordmark = useRef<HTMLDivElement>(null);
  useEffect(() => { document.title = `${PROJECT.name}, ${PROJECT.address}`; }, []);

  // One scroll loop for every scroll-linked effect: the hero photo drifts and the wordmark lifts away, [data-speed] photos
  // drift against the scroll, and [data-expand] photos open out to full width as they come up the screen.
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0;
    const tick = () => {
      const vh = window.innerHeight;
      const y = Math.min(window.scrollY, vh);
      if (heroImg.current) heroImg.current.style.transform = `translate3d(0, ${y * 0.35}px, 0) scale(${1 + (y / vh) * 0.08})`;
      if (wordmark.current) { wordmark.current.style.transform = `translate3d(0, ${-y * 0.25}px, 0)`; wordmark.current.style.opacity = String(1 - (y / vh) * 0.9); }
      document.querySelectorAll<HTMLElement>('[data-speed]').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.bottom < -200 || r.top > vh + 200) return;
        el.style.transform = `translate3d(0, ${(r.top + r.height / 2 - vh / 2) * -Number(el.dataset.speed)}px, 0)`;
      });
      document.querySelectorAll<HTMLElement>('[data-expand]').forEach((el) => {
        const r = el.getBoundingClientRect();
        const t = Math.min(1, Math.max(0, (vh - r.top) / (vh * 0.9)));  // 0 as it enters, 1 most of a screen later
        const inset = (1 - t) * 7;
        el.style.clipPath = `inset(${inset}% ${inset * 1.4}% round ${(1 - t) * 18}px)`;
      });
    };
    const onScroll = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(tick); };
    tick();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); cancelAnimationFrame(frame); };
  }, []);

  const book = (pick?: string, prices?: boolean) => {
    if (pick) setHome(pick);
    setVisit(prices ? 'prices' : 'visit');
    setOpen(true);
  };
  const current = HOMES[shown]!;

  return (
    <div className="hz">
      <style>{CSS}</style>

      <header className="absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-6 px-5 py-5 text-[#f3ede3] md:px-10">
        <a href="#top" className="hz-serif text-xl leading-none md:text-2xl">Kharghar Horizon</a>
        <nav aria-label="Sections" className="hidden items-center gap-8 text-sm md:flex">
          <a href="#homes" className="hz-link">Homes</a>
          <a href="#life" className="hz-link">Amenities</a>
          <a href="#location" className="hz-link">Location</a>
        </nav>
        <button type="button" onClick={() => book()} className="hz-pill hz-pill-lamp max-md:min-h-10 max-md:px-4 max-md:text-sm">Book a visit</button>
      </header>

      <main id="top">
        <section aria-label={PROJECT.name} className="relative isolate flex min-h-[100svh] flex-col overflow-hidden text-[#f3ede3]">
          <div ref={heroImg} className="absolute inset-0 -z-10 will-change-transform">
            <div className="hz-hero-photo size-full"><Img photo={heroPhoto} eager alt="Apartment balconies lit warm against a blue evening sky" className="object-[30%_42%]" /></div>
          </div>
          <div aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(15,28,38,.55)_0%,transparent_22%,transparent_45%,rgba(15,28,38,.85)_88%,#0f1c26_100%)]" />

          <div className="mt-auto px-5 pb-8 md:px-10 md:pb-10">
            <p className="hz-fade ml-auto max-w-[22rem] text-[0.95rem] leading-relaxed text-[#e6dfd3] md:mb-2 md:text-base" style={{ animationDelay: '1100ms' }}>
              Pre-launch 1, 2 and 3 BHK homes in Sector 35, Kharghar, with the hills to the east and the city lights to the west. Keys in December 2028.
            </p>
            <div ref={wordmark} className="will-change-transform">
              <h1 className="hz-serif hz-wordmark mt-6 md:mt-0" aria-label={PROJECT.name}>
                <span aria-hidden className="block">
                  {'Horizon'.split('').map((c, i) => <span key={i} className="hz-letter" style={{ animationDelay: `${250 + i * 70}ms` }}>{c}</span>)}
                </span>
              </h1>
            </div>
            <div className="hz-fade mt-4 flex flex-wrap items-end justify-between gap-x-10 gap-y-3 border-t border-[#f3ede3]/25 pt-4 text-sm text-[#cfd6da]" style={{ animationDelay: '1300ms' }}>
              <p>Kharghar Horizon Residency, {PROJECT.address}</p>
              <p>MahaRERA {PROJECT.rera}</p>
            </div>
          </div>
        </section>

        <section aria-labelledby="about-h" className="px-5 py-24 md:px-10 md:py-36">
          <div className="mx-auto grid max-w-[1400px] items-center gap-12 md:grid-cols-[1.15fr_0.8fr_0.75fr] md:gap-14">
            <Words id="about-h" className="hz-serif text-[clamp(2.3rem,4.6vw,4.4rem)] leading-[1.02]"
              parts={['A tower of 120 homes,', ['turned toward', true], 'the evening light.']} />
            <Reveal className="aspect-[3/4] max-md:max-w-md"><Img photo={towerPhoto} alt="A white residential tower seen from below" /></Reveal>
            <div className="md:self-end">
              <p className="text-lg leading-[1.75] text-[#c9d1d6]">
                Every home gets cross-ventilation and a balcony, and the tower sits back from the road behind a garden at the podium. It is still at pre-launch, so the first buyers choose their floor and facing before anyone else.
              </p>
              <button type="button" onClick={() => book(undefined, true)} className="hz-pill hz-pill-line mt-8">Get the price sheet</button>
            </div>
          </div>
        </section>

        <section aria-label="The project in numbers" className="border-y border-[#f3ede3]/12 px-5 py-20 md:px-10 md:py-28">
          <dl className="mx-auto grid max-w-[1400px] grid-cols-2 gap-x-8 gap-y-14 md:grid-cols-12">
            {[
              ['120', 'homes in one tower', 'md:col-span-3'],
              ['1–3', 'BHK, three sizes of home', 'md:col-span-3 md:col-start-5 md:mt-24'],
              ['2028', 'December, the month of possession', 'md:col-span-3 md:col-start-9'],
              ['35', 'Sector of Kharghar, near Central Park', 'md:col-span-3 md:col-start-7 md:-mt-6'],
            ].map(([n, label, place], i) => (
              <div key={n} className={place}>
                <dt className="sr-only">{label}</dt>
                <dd><Words as="span" delay={i * 120} parts={[n!]} className="hz-serif block text-[clamp(3.6rem,8vw,7.5rem)] leading-none text-[#f3ede3]" /></dd>
                <dd className="mt-3 max-w-[14rem] text-[#9fadb6]">{label}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section id="homes" aria-labelledby="homes-h" className="scroll-mt-6 px-5 py-24 md:px-10 md:py-36">
          <div className="mx-auto grid max-w-[1400px] gap-14 md:grid-cols-[0.9fr_1.1fr] md:gap-20">
            <div className="flex flex-col">
              <Words id="homes-h" className="hz-serif text-[clamp(2.3rem,4.6vw,4.4rem)] leading-[1.02]" parts={['The homes']} />
              <div role="tablist" aria-label="Home sizes" className="mt-10 flex flex-col border-t border-[#f3ede3]/15">
                {HOMES.map((h, i) => (
                  <button key={h.id} role="tab" type="button" id={`hz-tab-${i}`} aria-selected={shown === i} aria-controls="hz-home-panel"
                    onClick={() => setShown(i)} className="hz-tab group flex items-baseline justify-between gap-6 border-b border-[#f3ede3]/15 py-5 text-left">
                    <span className="hz-serif text-[clamp(2rem,3.4vw,3rem)] leading-none">{h.id}</span>
                    <span className="text-[#9fadb6] group-aria-selected:text-[#f0a150]">{h.title}</span>
                  </button>
                ))}
              </div>
              <div id="hz-home-panel" role="tabpanel" aria-labelledby={`hz-tab-${shown}`} key={current.id} className="hz-swap mt-8">
                <p className="max-w-md text-lg leading-[1.75] text-[#c9d1d6]">{current.text}</p>
                <button type="button" onClick={() => book(current.id, true)} className="hz-pill hz-pill-line mt-8">Ask for the {current.id} price</button>
              </div>
            </div>
            <div className="relative min-h-[26rem] md:min-h-[40rem]" key={`photos-${current.id}`} aria-live="polite">
              <div className="hz-swap absolute left-0 top-0 h-[78%] w-[78%]"><Img photo={current.photos[0]} alt={`${current.id} living room, representative photo`} /></div>
              <div className="hz-swap hz-swap-late absolute bottom-0 right-0 h-[52%] w-[48%] outline outline-[10px] outline-[#0f1c26]"><Img photo={current.photos[1]} alt={`${current.id} bedroom, representative photo`} /></div>
            </div>
          </div>
        </section>

        <section aria-label="Living room, representative photo" className="px-5 md:px-10">
          <div data-expand className="relative mx-auto h-[70svh] max-w-[1400px] overflow-hidden md:h-[88svh]">
            <div data-speed="0.12" className="absolute inset-x-0 -top-[10%] h-[120%]"><Img photo={familyPhoto} alt="A warm living room with long windows, representative photo" /></div>
            <Words as="p" className="hz-serif absolute bottom-[12%] left-[12%] max-w-[16ch] text-[clamp(1.8rem,3.6vw,3.4rem)] leading-[1.05] text-[#f3ede3] [text-shadow:0_2px_30px_rgba(0,0,0,.45)] "
              parts={['Room for', ['every evening', true], 'of the week.']} />
          </div>
        </section>

        <section id="life" aria-labelledby="life-h" className="scroll-mt-6 bg-[#13232f] px-5 py-24 md:px-10 md:py-36">
          <div className="mx-auto max-w-[1400px]">
            <div className="grid gap-8 md:grid-cols-[1fr_0.6fr] md:items-end">
              <Words id="life-h" className="hz-serif text-[clamp(2.3rem,4.6vw,4.4rem)] leading-[1.02]" parts={['Evenings,', ['closer to home', true]]} />
              <p className="text-lg leading-[1.75] text-[#c9d1d6]">The amenities planned for the podium and the terrace, so the gym and the pool are a lift ride away, not a drive.</p>
            </div>
            <div className="mt-14 grid gap-5 md:grid-cols-12 md:gap-6">
              <figure className="md:col-span-7">
                <Reveal className="aspect-[4/3]"><Img photo={poolPhoto} alt="A lit pool at dusk with loungers, representative photo" /></Reveal>
                <figcaption className="mt-4 flex justify-between gap-4"><span className="hz-serif text-2xl">Terrace pool and deck</span></figcaption>
              </figure>
              <div className="grid gap-5 md:col-span-5 md:mt-28 md:gap-6">
                <figure>
                  <Reveal className="aspect-[3/2]"><Img photo={gymPhoto} alt="A gym with a rack of dumbbells, representative photo" /></Reveal>
                  <figcaption className="hz-serif mt-4 text-2xl">Fitness studio</figcaption>
                </figure>
                <Stagger as="ul" className="grid gap-3 text-[#c9d1d6]">
                  {['Podium garden with a children’s play area', 'Residents’ lounge for gatherings', 'Covered parking and power back-up for lifts'].map((a) => (
                    <li key={a} className="border-t border-[#f3ede3]/15 pt-3">{a}</li>
                  ))}
                </Stagger>
              </div>
            </div>
          </div>
        </section>

        <section id="location" aria-labelledby="loc-h" className="relative isolate scroll-mt-6 overflow-hidden px-5 py-24 md:px-10 md:py-36">
          <div data-expand className="absolute inset-0 -z-10 overflow-hidden bg-[#0f1c26]"><div data-speed="0.12" className="absolute inset-x-0 -top-[10%] h-[120%]"><Img photo={cityPhoto} alt="" className="opacity-60" /></div></div>
          <div aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,#0f1c26_0%,rgba(15,28,38,.7)_45%,rgba(15,28,38,.25)_100%)]" />
          <div className="mx-auto max-w-[1400px]">
            <Words id="loc-h" className="hz-serif max-w-xl text-[clamp(2.3rem,4.6vw,4.4rem)] leading-[1.02]" parts={['Around Sector 35']} />
            <p className="mt-6 max-w-md text-lg leading-[1.75] text-[#d7dde0]">A planned node of Navi Mumbai, with wide roads, a railway station and the hills on the doorstep.</p>
            <Stagger as="dl" className="mt-14 grid gap-px overflow-hidden rounded-[4px] bg-[#f3ede3]/12 sm:grid-cols-2 lg:grid-cols-4">
              {NEARBY.map((n) => (
                <div key={n.name} className="bg-[#0f1c26]/70 p-6 backdrop-blur-md md:p-8">
                  <dt className="hz-serif text-2xl leading-tight">{n.name}</dt>
                  <dd className="mt-3 leading-relaxed text-[#c9d1d6]">{n.what}</dd>
                </div>
              ))}
            </Stagger>
          </div>
        </section>

        <section aria-labelledby="visit-h" className="px-5 py-28 text-center md:px-10 md:py-40">
          <Words id="visit-h" className="hz-serif mx-auto max-w-4xl text-[clamp(2.6rem,6vw,5.6rem)] leading-[1]" parts={['See it before the', ['launch price', true], 'goes.']} />
          <p className="mx-auto mt-6 max-w-md text-lg leading-[1.75] text-[#c9d1d6]">Pick a day, and our team confirms a time at the site office in Sector 35.</p>
          <button type="button" onClick={() => book()} className="hz-pill hz-pill-lamp mt-10">Book a visit</button>
        </section>
      </main>

      <footer className="border-t border-[#f3ede3]/12 px-5 py-10 text-sm leading-relaxed text-[#8e9ca6] md:px-10">
        <div className="mx-auto flex max-w-[1400px] flex-col gap-2">
          <p>{PROJECT.name} is registered with MahaRERA as {PROJECT.rera}. Details are on maharera.maharashtra.gov.in.</p>
          <p>Pre-launch: plans, amenities and prices may change. Photos are representative and are not of the actual project.</p>
        </div>
      </footer>

      <BookingPanel open={open} onClose={() => setOpen(false)} home={home} setHome={setHome} visit={visit} setVisit={setVisit} />
      <LandingChat project={{ ...PROJECT, homes: HOMES.map((h) => h.id) }} />
    </div>
  );
}

const CSS = `
.hz { font-family: 'Plus Jakarta Sans Variable', system-ui, sans-serif; background: #0f1c26; color: #f3ede3; min-height: 100vh; }
/* Colours for the shared chat window. */
.hz { --lf-paper: #fbf8f2; --lf-ink: #0f1c26; --lf-muted: #5b6873; --lf-line: #d9d2c5; --lf-field: #f1ebe0; --lf-accent: #f0a150; --lf-on-accent: #18120a; }
.hz-serif { font-family: 'Bodoni Moda Variable', 'Bodoni 72', Didot, serif; font-weight: 420; letter-spacing: -0.01em; }
.hz-serif em { font-style: italic; }
.hz :focus-visible { outline: 2px solid #f0a150; outline-offset: 4px; border-radius: 4px; }
.hz-wordmark { font-size: clamp(5.5rem, 24.5vw, 30rem); line-height: .78; letter-spacing: -0.045em; margin-left: -0.04em; font-variation-settings: 'opsz' 96; }
.hz-letter { display: inline-block; opacity: 0; transform: translateY(40%); animation: hz-up 1.1s cubic-bezier(.16,.84,.24,1) forwards; }
.hz-hero-photo { animation: hz-settle 2.4s cubic-bezier(.16,.84,.24,1) both; }
.hz-fade { opacity: 0; animation: hz-fade .9s ease-out forwards; }
.hz-link { position: relative; color: #e6dfd3; }
.hz-link::after { content: ''; position: absolute; left: 0; right: 0; bottom: -4px; height: 1px; background: currentColor; transform: scaleX(0); transform-origin: left; transition: transform .35s cubic-bezier(.2,.8,.2,1); }
.hz-link:hover::after { transform: scaleX(1); }
.hz-pill { display: inline-flex; align-items: center; gap: .6rem; min-height: 3rem; padding: 0 1.6rem; border-radius: 999px; font-weight: 600; white-space: nowrap;
  transition: background-color .25s, color .25s, box-shadow .25s, transform .2s; }
.hz-pill:active { transform: scale(.97); }
.hz-pill:disabled { opacity: .7; cursor: progress; transform: none; }
.hz-pill-lamp { background: #f0a150; color: #18120a; }
.hz-pill-lamp:hover { background: #f6b874; }
.hz-pill-line { box-shadow: inset 0 0 0 1px rgba(243,237,227,.5); color: #f3ede3; }
.hz-pill-line:hover { background: #f3ede3; color: #0f1c26; }
.hz-pill-ink { background: #0f1c26; color: #f3ede3; }
.hz-pill-ink:hover { background: #1d3343; }
.hz-tab span:first-child { transition: transform .4s cubic-bezier(.2,.8,.2,1), color .25s; color: #7f8e98; }
.hz-tab:hover span:first-child { color: #c9d1d6; }
.hz-tab[aria-selected="true"] span:first-child { color: #f3ede3; transform: translateX(.6rem); }
.hz-swap { animation: hz-swap .8s cubic-bezier(.16,.84,.24,1) both; }
.hz-swap-late { animation-delay: .12s; }
.hz-word { display: inline-block; overflow: hidden; vertical-align: top; padding-bottom: .08em; margin-bottom: -.08em; }
.hz-word > span { display: inline-block; transform: translateY(105%); transition: transform 1s cubic-bezier(.16,.84,.24,1); }
.is-in .hz-word > span { transform: none; }
.hz-stagger > * { opacity: 0; transform: translateY(18px); transition: opacity .8s ease-out, transform .9s cubic-bezier(.16,.84,.24,1); }
.hz-stagger.is-in > * { opacity: 1; transform: none; }
.hz-stagger.is-in > *:nth-child(2) { transition-delay: .1s; } .hz-stagger.is-in > *:nth-child(3) { transition-delay: .2s; } .hz-stagger.is-in > *:nth-child(4) { transition-delay: .3s; }
.hz-prefix { position: relative; display: flex; align-items: center; justify-content: center; gap: .3rem; flex-shrink: 0; min-width: 5.25rem; padding: 0 .6rem; min-height: 3rem; border-radius: 6px; border: 1px solid #b9b2a6; background: #ebe4d8; font-weight: 600; color: #2a3640; }
.hz-submit { position: sticky; bottom: 0; margin: 0 -2.25rem; padding: 1rem 2.25rem 1.25rem; background: linear-gradient(rgba(243,237,227,0), #f3ede3 1rem); }
@media (max-width: 639px) { .hz-submit { margin: 0 -1.5rem; padding: 1rem 1.5rem 1.25rem; } }
.hz-reveal { clip-path: inset(100% 0 0 0); transition: clip-path 1.2s cubic-bezier(.16,.84,.24,1); }
.hz-reveal img { transform: scale(1.12); transition: transform 1.6s cubic-bezier(.16,.84,.24,1); }
.hz-reveal.is-in { clip-path: inset(0 0 0 0); }
.hz-reveal.is-in img { transform: none; }
.hz-panel { margin: 0 0 0 auto; height: 100dvh; max-height: 100dvh; width: min(34rem, 100vw); max-width: 100vw; padding: 0; border: 0; background: #f3ede3; color: #0f1c26;
  overflow-y: auto; overscroll-behavior: contain; }
.hz-panel[open] { animation: hz-slide .55s cubic-bezier(.16,.84,.24,1); }
.hz-panel::backdrop { background: rgba(8,16,22,.6); backdrop-filter: blur(4px); }
.hz-close { display: grid; place-items: center; width: 2.75rem; height: 2.75rem; flex-shrink: 0; border-radius: 999px; box-shadow: inset 0 0 0 1px rgba(15,28,38,.25); }
.hz-close:hover { background: #0f1c26; color: #f3ede3; }
.hz-close path { stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; fill: none; }
.hz-panel :focus-visible { outline-color: #0f1c26; }
.hz-label { display: block; margin-bottom: .45rem; font-size: .9rem; font-weight: 600; }
.hz-prefix select { position: absolute; inset: 0; width: 100%; opacity: 0; cursor: pointer; font-size: 1rem; }
/* The open list is drawn by the browser: keep it light whatever the app's theme (Windows showed dark text on black). */
.hz-prefix select, .hz-prefix option { color-scheme: light; background: #fbf8f2; color: #0f1c26; }
.hz-prefix option:checked { background: #0f1c26; color: #f3ede3; }
.hz-prefix:has(select:focus-visible) { outline: 2px solid #0f1c26; outline-offset: 2px; }
.hz-input { width: 100%; min-height: 3rem; border-radius: 6px; border: 1px solid #b9b2a6; background: #fbf8f2; padding: 0 1rem; font-size: 1rem; color: #0f1c26; transition: border-color .2s, box-shadow .2s; }
.hz-input:focus { outline: none; border-color: #0f1c26; box-shadow: 0 0 0 3px rgba(15,28,38,.15); }
.hz-input[aria-invalid="true"] { border-color: #a5391b; }
.hz-error { margin-top: .4rem; font-size: .85rem; color: #a13a1f; }
.hz-chip { position: relative; display: inline-flex; align-items: center; justify-content: center; text-align: center; flex: 1 0 auto; white-space: nowrap; min-height: 2.75rem; padding: 0 1rem; border-radius: 999px; border: 1px solid #b9b2a6; font-size: .95rem; cursor: pointer;
  transition: background-color .2s, border-color .2s, color .2s; }
.hz-chip:hover { border-color: #0f1c26; }
.hz-chip input { position: absolute; opacity: 0; inset: 0; cursor: pointer; }
.hz-chip:has(input:checked) { background: #0f1c26; border-color: #0f1c26; color: #f3ede3; }
.hz-chip:has(input:focus-visible) { outline: 2px solid #0f1c26; outline-offset: 2px; }
@media (max-width: 640px) { .hz-chip { font-size: .875rem; padding: 0 .8rem; min-height: 2.5rem; } }
.hz-box { margin-top: .15rem; width: 1.2rem; height: 1.2rem; accent-color: #0f1c26; flex-shrink: 0; }
.hz-spinner { width: 1rem; height: 1rem; border-radius: 999px; border: 2px solid currentColor; border-right-color: transparent; animation: hz-spin .8s linear infinite; }
.hz-check circle { fill: none; stroke: #2e6a52; stroke-width: 2.5; stroke-dasharray: 160; stroke-dashoffset: 160; animation: hz-draw .7s ease-out forwards; }
.hz-check path { fill: none; stroke: #2e6a52; stroke-width: 3.5; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 40; stroke-dashoffset: 40; animation: hz-draw .4s .55s ease-out forwards; }
.hz-step { padding-left: 1.1rem; border-left: 2px solid #f0a150; opacity: 0; animation: hz-fade .5s ease-out forwards; }
@keyframes hz-up { to { opacity: 1; transform: none; } }
@keyframes hz-settle { from { transform: scale(1.08); filter: brightness(.6); } to { transform: none; filter: none; } }
@keyframes hz-fade { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
@keyframes hz-swap { from { opacity: 0; clip-path: inset(0 0 12% 0); transform: translateY(16px); } to { opacity: 1; clip-path: inset(0); transform: none; } }
@keyframes hz-slide { from { transform: translateX(100%); } to { transform: none; } }
@keyframes hz-draw { to { stroke-dashoffset: 0; } }
@keyframes hz-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .hz-letter, .hz-fade, .hz-step, .hz-hero-photo, .hz-swap, .hz-panel[open] { animation: none; opacity: 1; transform: none; }
  .hz-reveal, .hz-reveal img { clip-path: none; transform: none; transition: none; }
  .hz-word > span, .hz-stagger > * { transform: none; opacity: 1; transition: none; }
  .hz-check circle, .hz-check path { animation: none; stroke-dashoffset: 0; }
}
`;
