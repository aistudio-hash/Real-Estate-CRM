'use client';
/**
 * Public landing page for Altair Sky Residences, Vashi: a dark, quiet page in a high-contrast serif. Three pinned scenes
 * carry it: the hero photo opens from a small window to full screen, the penthouse floor plan draws itself while its
 * numbers count up, and a row of rooms slides sideways under the headline. "Book a private viewing" opens the shared
 * booking panel, which creates the lead in the CRM. Photos are representative stock photos; the footer says so.
 */
import '@fontsource-variable/cormorant';
import '@fontsource-variable/jost';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { BookingPanel, Img, Reveal, SHARED_CSS, VISITS, Words, useScrollFx, type LandingProject } from './shared';
import heroPhoto from '../../../public/altair-photos/hero.jpg';
import suitePhoto from '../../../public/altair-photos/suite.jpg';
import salonPhoto from '../../../public/altair-photos/salon.jpg';
import guestPhoto from '../../../public/altair-photos/guest.jpg';
import loungePhoto from '../../../public/altair-photos/lounge.jpg';
import studyPhoto from '../../../public/altair-photos/study.jpg';
import cityPhoto from '../../../public/altair-photos/city.jpg';
import poolPhoto from '../../../public/altair-photos/pool.jpg';

// shortcut: id is a placeholder until the project is created in the CRM; swap in the real project id before going live.
export const PROJECT: LandingProject & { address: string; rera: string } = {
  id: '00000000-0000-4000-8000-000000000003',
  name: 'Altair Sky Residences',
  address: 'Palm Beach Road, Sector 17, Vashi',
  rera: 'P51700057240',
  homes: ['Sky Residence', 'Duplex Penthouse'],
};

const STATEMENT = 'Twenty homes on the top floors of one tower. Every one takes a whole floor, or two, with the bay on one side and the lights of Vashi on the other. No neighbours through the wall, a lift that opens into your own hall, and a pool on the roof shared by twenty families only.';

const COUNTS = [
  { to: 4200, unit: 'sq ft', label: 'Carpet area of the duplex penthouse' },
  { to: 11, unit: 'ft', label: 'Ceiling height in the living room' },
  { to: 900, unit: 'sq ft', label: 'Private sky deck' },
  { to: 270, unit: '°', label: 'Of open view from the corner living room' },
];

const ROOMS = [
  { photo: salonPhoto, name: 'The salon', alt: 'A grey living room with tall windows, representative photo' },
  { photo: guestPhoto, name: 'The guest suite', alt: 'A guest bedroom with a tufted sofa and warm lamps, representative photo' },
  { photo: loungePhoto, name: 'The family lounge', alt: 'A lounge with a long clerestory window, representative photo' },
  { photo: studyPhoto, name: 'The study', alt: 'A quiet study with framed prints, representative photo' },
  { photo: suitePhoto, name: 'The master suite', alt: 'A dark bedroom with a city view, representative photo' },
];

const HOMES = [
  { id: 'Sky Residence', floors: 'Floors 18 to 33', size: '2,650 sq ft', beds: '4 bedrooms on one floor', price: '₹6.8 Cr', count: 16, photo: salonPhoto },
  { id: 'Duplex Penthouse', floors: 'Floors 34 to 37', size: '4,200 sq ft', beds: '4 bedrooms over two floors, with a sky deck', price: '₹12.5 Cr', count: 4, photo: suitePhoto },
];

/** The duplex penthouse's lower floor, as lines. Each wall draws in turn (--d is when it starts, 0 to 1 of the scene). */
function FloorPlan() {
  const walls: [string, number][] = [
    ['M20 20 H440 V380 H20 Z', 0], ['M200 20 V160 M20 160 H170', 0.15], ['M20 240 H160 V380', 0.25],
    ['M320 20 V140 H440', 0.32], ['M440 70 H580 V330 H440', 0.42], ['M170 160 A30 30 0 0 1 200 190', 0.5],
    ['M160 270 A30 30 0 0 0 190 240', 0.52], ['M560 330 V350 H460 V330', 0.6],
  ];
  const labels: [string, number, number, number][] = [
    ['Master suite', 110, 95, 0.3], ['Bedroom', 90, 315, 0.4], ['Kitchen', 380, 85, 0.45], ['Living and dining', 300, 265, 0.55], ['Sky deck', 510, 205, 0.65],
  ];
  return (
    <svg viewBox="0 0 600 400" className="al-plan w-full" role="img" aria-label="Floor plan of the penthouse's lower floor: master suite, bedroom, kitchen, living and dining, and a sky deck.">
      {walls.map(([d, delay]) => <path key={d} d={d} pathLength={1} style={{ '--d': delay } as CSSProperties} />)}
      {labels.map(([t, x, y, delay]) => <text key={t} x={x} y={y} textAnchor="middle" style={{ '--d': delay } as CSSProperties}>{t}</text>)}
    </svg>
  );
}

export function AltairLandingPage() {
  const [open, setOpen] = useState(false);
  const [home, setHome] = useState(PROJECT.homes[1]!);
  const [visit, setVisit] = useState(VISITS[0]!);
  const planScene = useRef<HTMLElement>(null);
  useEffect(() => { document.title = `${PROJECT.name}, ${PROJECT.address}`; }, []);

  useScrollFx((_y, vh) => {
    // The plan's numbers count up with the same progress that draws the walls.
    const el = planScene.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const t = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - vh)));
    el.querySelectorAll<HTMLElement>('[data-count]').forEach((n) => {
      const k = Math.min(1, t * 1.4);
      n.textContent = Math.round(Number(n.dataset.count) * (1 - (1 - k) ** 2)).toLocaleString('en-IN');
    });
  });

  const book = (pick?: string, prices?: boolean) => {
    if (pick) setHome(pick);
    setVisit(prices ? VISITS[2]! : VISITS[0]!);
    setOpen(true);
  };
  const words = STATEMENT.split(' ');

  return (
    <div className="al">
      <style>{SHARED_CSS + CSS}</style>

      <header className="fixed inset-x-0 top-0 z-30 flex items-center justify-between gap-6 px-5 py-5 mix-blend-normal md:px-10">
        <a href="#top" className="al-serif text-2xl leading-none tracking-[0.02em]">Altair</a>
        <nav aria-label="Sections" className="hidden items-center gap-9 text-[0.8rem] tracking-[0.08em] md:flex">
          <a href="#plan" className="al-link">The penthouse</a>
          <a href="#homes" className="al-link">Residences</a>
          <a href="#roof" className="al-link">The roof</a>
        </nav>
        <button type="button" onClick={() => book()} className="al-btn al-btn-line max-md:min-h-10 max-md:px-4">Book a private viewing</button>
      </header>

      <main id="top">
        {/* Pinned hero: the photo opens from a window in the middle to the full screen. */}
        <section data-sticky aria-labelledby="al-h1" className="al-hero relative h-[200svh]">
          <div className="sticky top-0 h-[100svh] overflow-hidden">
            <div className="al-window absolute inset-0"><Img photo={heroPhoto} eager alt="A dark bedroom with a velvet headboard and tall windows, representative photo" /></div>
            <div aria-hidden className="al-hero-shade absolute inset-0" />
            <h1 id="al-h1" className="al-serif relative flex h-full flex-col justify-between px-5 pb-10 pt-28 text-[clamp(3.2rem,9vw,9.5rem)] leading-[0.9] md:px-10 md:pb-14">
              <span className="al-rise block" style={{ animationDelay: '200ms' }}>Twenty homes</span>
              <span className="al-rise block self-end text-right italic" style={{ animationDelay: '450ms' }}>above the bay</span>
            </h1>
            <p className="al-fade absolute bottom-10 left-5 max-w-[18rem] max-md:bottom-auto max-md:top-48 text-[0.95rem] leading-relaxed text-[#d8cfc0] md:bottom-14 md:left-10" style={{ animationDelay: '900ms' }}>
              Sky residences and duplex penthouses on Palm Beach Road, Vashi. From ₹6.8 Cr.
            </p>
          </div>
        </section>

        {/* Words light up one by one as the paragraph moves up the screen. */}
        <section aria-label="About Altair" data-progress className="al-statement px-5 py-32 md:px-10 md:py-48">
          <p className="al-serif mx-auto max-w-[22ch] text-center text-[clamp(1.9rem,4.2vw,3.6rem)] leading-[1.15] md:max-w-[30ch]" style={{ '--n': words.length } as CSSProperties}>
            <span className="sr-only">{STATEMENT}</span>
            {words.map((w, i) => <span key={i} aria-hidden className="al-lit" style={{ '--i': i } as CSSProperties}>{w} </span>)}
          </p>
        </section>

        <section id="plan" ref={planScene} data-sticky aria-labelledby="plan-h" className="relative h-[280svh] scroll-mt-0">
          <div className="sticky top-0 flex h-[100svh] items-center overflow-hidden px-5 md:px-10">
            <div className="mx-auto grid w-full max-w-[1400px] items-center gap-8 md:grid-cols-[1.25fr_1fr] md:gap-16">
              <div>
                <h2 id="plan-h" className="al-serif text-[clamp(2.2rem,4.4vw,4rem)] leading-[1]">The duplex penthouse</h2>
                <p className="mt-3 text-[#a89d8c]">Lower floor, drawn to scale. Floors 34 to 37.</p>
                <div className="mt-6 md:mt-10"><FloorPlan /></div>
              </div>
              <dl className="grid grid-cols-2 gap-x-6 gap-y-6 md:gap-y-12">
                {COUNTS.map((c) => (
                  <div key={c.label} className="border-t border-[#ece4d6]/15 pt-4">
                    <dt className="sr-only">{c.label}</dt>
                    <dd className="al-serif text-[clamp(2.4rem,5vw,4.6rem)] leading-none" aria-label={`${c.to.toLocaleString('en-IN')} ${c.unit}`}>
                      <span data-count={c.to}>{c.to.toLocaleString('en-IN')}</span><span className="ml-1 text-[0.45em] text-[#c8a364]">{c.unit}</span>
                    </dd>
                    <dd aria-hidden className="mt-2 text-sm leading-snug text-[#a89d8c]">{c.label}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </section>

        {/* Rooms slide sideways while the section is pinned. */}
        <section data-sticky aria-labelledby="rooms-h" className="al-rooms relative h-[320svh]">
          <div className="sticky top-0 flex h-[100svh] flex-col justify-center overflow-hidden">
            <h2 id="rooms-h" className="al-serif pointer-events-none absolute left-5 top-24 z-10 max-w-[14ch] text-[clamp(2.4rem,6vw,6rem)] leading-[0.95] md:left-10">Rooms that keep the evening light</h2>
            <ul className="al-track mt-40 flex w-max md:mt-44 gap-5 pl-5 md:gap-8 md:pl-[38vw]">
              {ROOMS.map((r) => (
                <li key={r.name} className="al-room shrink-0">
                  <div className="h-[52svh] overflow-hidden rounded-[2px]"><Img photo={r.photo} alt={r.alt} /></div>
                  <p className="al-serif mt-4 text-2xl">{r.name}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="homes" aria-labelledby="homes-h" className="scroll-mt-16 px-5 py-28 md:px-10 md:py-40">
          <div className="mx-auto max-w-[1400px]">
            <Words id="homes-h" className="al-serif text-[clamp(2.4rem,5vw,4.8rem)] leading-[1]" text="Two kinds of home" />
            <ul className="mt-14 grid gap-14 md:grid-cols-2 md:gap-10">
              {HOMES.map((h, i) => (
                <li key={h.id} className={i === 1 ? 'md:mt-28' : ''}>
                  <Reveal className="aspect-[4/5] overflow-hidden"><Img photo={h.photo} alt={`${h.id}, representative photo`} /></Reveal>
                  <div className="mt-6 flex items-baseline justify-between gap-6 border-b border-[#ece4d6]/15 pb-4">
                    <h3 className="al-serif text-[2.4rem] leading-none">{h.id}</h3>
                    <p className="al-serif shrink-0 text-2xl text-[#c8a364]">From {h.price}</p>
                  </div>
                  <dl className="mt-4 grid grid-cols-2 gap-3 text-[#cfc6b6]">
                    <div><dt className="sr-only">Floors</dt><dd>{h.floors}</dd></div>
                    <div><dt className="sr-only">Size</dt><dd>{h.size} carpet</dd></div>
                    <div><dt className="sr-only">Bedrooms</dt><dd>{h.beds}</dd></div>
                    <div><dt className="sr-only">Homes</dt><dd>{h.count} in the tower</dd></div>
                  </dl>
                  <button type="button" onClick={() => book(h.id, true)} className="al-btn al-btn-line mt-7">Ask for the {h.id.toLowerCase()} price</button>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="roof" aria-labelledby="roof-h" className="relative isolate scroll-mt-0 overflow-hidden">
          <div className="absolute inset-0 -z-10"><div data-speed="0.15" className="absolute inset-x-0 -top-[12%] h-[124%]"><Img photo={poolPhoto} alt="" /></div></div>
          <div aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,#17130f_0%,rgba(23,19,15,.35)_30%,rgba(23,19,15,.35)_60%,#17130f_100%)]" />
          <div className="mx-auto flex min-h-[110svh] max-w-[1400px] flex-col justify-center px-5 md:px-10">
            <Words id="roof-h" className="al-serif max-w-[12ch] text-[clamp(2.8rem,7vw,7rem)] leading-[0.95]" text="A pool on the thirty-eighth floor" />
            <p className="mt-6 max-w-md text-lg leading-relaxed text-[#ece4d6]/85">Shared by twenty families, with a residents’ lounge, a gym and a terrace that looks across the bay to the Mumbai skyline.</p>
          </div>
        </section>

        <section aria-labelledby="view-h" className="relative isolate overflow-hidden px-5 py-36 text-center md:px-10 md:py-52">
          <div aria-hidden className="absolute inset-0 -z-10 opacity-30"><Img photo={cityPhoto} alt="" /></div>
          <Words id="view-h" className="al-serif mx-auto max-w-[16ch] text-[clamp(2.6rem,6vw,5.8rem)] leading-[0.98]" text="Viewings are private and by appointment" />
          <p className="mx-auto mt-6 max-w-md text-lg leading-relaxed text-[#cfc6b6]">Our assistant calls you within a minute to fix a time. The show residence is on Palm Beach Road.</p>
          <button type="button" onClick={() => book()} className="al-btn al-btn-brass mt-10">Book a private viewing</button>
        </section>
      </main>

      <footer className="border-t border-[#ece4d6]/12 px-5 py-10 text-sm leading-relaxed text-[#8f8475] md:px-10">
        <div className="mx-auto flex max-w-[1400px] flex-col gap-1.5">
          <p>{PROJECT.name}, {PROJECT.address}, Navi Mumbai. MahaRERA {PROJECT.rera}, details on maharera.maharashtra.gov.in.</p>
          <p>Pre-launch: plans, amenities and prices may change. Photos are representative and are not of the actual project.</p>
        </div>
      </footer>

      <BookingPanel project={PROJECT} title="Book a private viewing" intro="Leave your number. Our assistant calls you within a minute, sends the price sheet on WhatsApp and fixes a time for the viewing."
        open={open} onClose={() => setOpen(false)} home={home} setHome={setHome} visit={visit} setVisit={setVisit} />
    </div>
  );
}

const CSS = `
.al { --lf-paper: #1f1a15; --lf-ink: #ece4d6; --lf-muted: #a89d8c; --lf-line: rgba(236,228,214,.22); --lf-field: #2a241e; --lf-accent: #c8a364; --lf-on-accent: #17130f; --lf-radius: 2px; --lf-btn-radius: 2px;
  font-family: 'Jost Variable', system-ui, sans-serif; font-weight: 350; background: #17130f; color: #ece4d6; min-height: 100vh; }
.al b { font-weight: 500; }
.al-serif, .lf-display { font-family: 'Cormorant Variable', 'Cormorant Garamond', Georgia, serif; font-weight: 400; letter-spacing: -0.01em; }
.al :focus-visible { outline: 1px solid #c8a364; outline-offset: 4px; }
.al-link { position: relative; color: #ece4d6; }
.al-link::after { content: ''; position: absolute; left: 0; right: 0; bottom: -5px; height: 1px; background: #c8a364; transform: scaleX(0); transition: transform .45s cubic-bezier(.2,.8,.2,1); }
.al-link:hover::after { transform: scaleX(1); }
.al-btn { display: inline-flex; align-items: center; justify-content: center; min-height: 3rem; padding: 0 1.6rem; border-radius: 2px; font-size: .9rem; letter-spacing: .06em; font-weight: 450; white-space: nowrap;
  transition: background-color .3s, color .3s, box-shadow .3s; }
.al-btn-line { box-shadow: inset 0 0 0 1px rgba(236,228,214,.45); color: #ece4d6; background: rgba(23,19,15,.25); backdrop-filter: blur(8px); }
.al-btn-line:hover { background: #ece4d6; color: #17130f; }
.al-btn-brass { background: #c8a364; color: #17130f; }
.al-btn-brass:hover { background: #d9b97f; }
.al-rise { opacity: 0; transform: translateY(30px); animation: lf-fade 1.3s cubic-bezier(.16,.84,.24,1) forwards; }
.al-fade { opacity: 0; animation: lf-fade 1s ease-out forwards; }
/* Hero window: --t 0 is a small frame in the middle, 1 is full screen. 1 by default, so a still page shows the photo whole. */
.al-hero { --t: 1; }
.al-window { clip-path: inset(calc((1 - var(--t)) * 20%) calc((1 - var(--t)) * 30%) round calc((1 - var(--t)) * 4px)); }
.al-window img { transform: scale(calc(1.25 - var(--t) * .25)); }
.al-hero-shade { background: linear-gradient(180deg, rgba(23,19,15,.55) 0%, rgba(23,19,15,.1) 35%, rgba(23,19,15,.25) 65%, rgba(23,19,15,.85) 100%); opacity: calc(.5 + var(--t) * .5); }
@media (max-width: 767px) { .al-window { clip-path: inset(calc((1 - var(--t)) * 24%) calc((1 - var(--t)) * 10%)); } }
.al-statement { --p: 1; }
.al-lit { opacity: clamp(.16, calc((var(--p) - .22) * 3.2 * var(--n) - var(--i)), 1); transition: opacity .25s linear; }
/* Floor plan: walls draw with --t from the pinned section; labels fade in after their walls. */
#plan { --t: 1; }
.al-plan path { fill: none; stroke: #ece4d6; stroke-width: 1.5; stroke-linecap: square; stroke-dasharray: 1; stroke-dashoffset: clamp(0, calc(1 - (var(--t) * 1.5 - var(--d)) * 2.5), 1); }
.al-plan path:nth-child(5) { stroke: #c8a364; stroke-dasharray: 1; }
.al-plan text { fill: #a89d8c; font-family: 'Jost Variable', sans-serif; font-size: 15px; letter-spacing: .04em; opacity: clamp(0, calc((var(--t) * 1.5 - var(--d)) * 4), 1); }
/* Rooms track: slides left by its own overflow as --t goes 0 to 1. */
.al-rooms { --t: 0; }
.al-track { transform: translateX(calc(var(--t) * -1 * (100% - 100vw + 2.5rem))); will-change: transform; }
.al-room { width: min(38vw, 34rem); }
.al-room img { transition: transform 1s cubic-bezier(.2,.8,.2,1); }
.al-room:hover img { transform: scale(1.05); }
@media (max-width: 767px) { .al-room { width: 78vw; } .al-rooms h2 { top: 5.5rem; } .al-track { margin-top: 9rem; } }
@media (prefers-reduced-motion: reduce) {
  .al-rise, .al-fade { animation: none; opacity: 1; transform: none; }
  .al-hero { height: 100svh; }
  .al-lit { opacity: 1; }
  #plan { height: auto; } #plan > div { position: relative; height: auto; padding-block: 8rem; }
  .al-rooms { height: auto; } .al-rooms > div { position: relative; height: auto; padding-block: 8rem 4rem; }
  .al-rooms h2 { position: relative; top: 0; padding-bottom: 2rem; }
  .al-track { transform: none; overflow-x: auto; margin-top: 0; padding-right: 1.25rem; }
}
`;
