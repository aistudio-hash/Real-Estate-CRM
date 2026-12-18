'use client';
/**
 * Public landing page for Karnala Ridge Villas, Panvel: a photo-led page in thin, wide type. The reasons to buy are
 * overlapping cut-corner cards that fan out as the visitor scrolls; each villa opens in a detail view with a dark tab bar.
 * The enquiry form sits on the page itself (no panel) and creates the lead in the CRM. Photos are representative.
 */
import '@fontsource-variable/archivo/wdth.css';
import { useEffect, useState } from 'react';
import { EnquiryForm, Img, Reveal, SHARED_CSS, Stagger, VISITS, Words, useScrollFx, type LandingProject, type Photo } from './shared';
import heroPhoto from '../../../public/karnala-photos/hero.jpg';
import courtyardPhoto from '../../../public/karnala-photos/courtyard.jpg';
import poolHousePhoto from '../../../public/karnala-photos/pool-house.jpg';
import ridgePhoto from '../../../public/karnala-photos/ridge.jpg';
import gardenPhoto from '../../../public/karnala-photos/garden.jpg';
import stonePhoto from '../../../public/karnala-photos/stone.jpg';
import livingPhoto from '../../../public/karnala-photos/living.jpg';
import loungePhoto from '../../../public/karnala-photos/lounge.jpg';
import familyPhoto from '../../../public/karnala-photos/family.jpg';
import kitchenPhoto from '../../../public/karnala-photos/kitchen.jpg';
import stairPhoto from '../../../public/karnala-photos/stair.jpg';

const VILLAS: { name: string; bhk: string; carpet: string; plot: string; price: string; pool: string; count: number; text: string;
  upstairs: string; photo: Photo; inside: Photo; outside: Photo }[] = [
  { name: 'The Courtyard', bhk: '4 BHK', carpet: '3,100', plot: '4,000', price: '₹3.4 Cr', pool: '8 × 3.5 m', count: 10, photo: courtyardPhoto, inside: livingPhoto, outside: stonePhoto,
    upstairs: 'Three bedrooms, each with its own bathroom, round an open courtyard you can see from the stairs.',
    text: 'Rooms wrapped round a planted courtyard, so every room gets light and a breeze from two sides. The pool sits off the living room.' },
  { name: 'The Pool House', bhk: '4 BHK', carpet: '3,100', plot: '4,000', price: '₹3.4 Cr', pool: '10 × 3.5 m', count: 8, photo: poolHousePhoto, inside: familyPhoto, outside: gardenPhoto,
    upstairs: 'Three bedrooms with their own bathrooms; the main one opens onto a deck above the pool.',
    text: 'The whole ground floor slides open onto a long pool and a deck, for families who live outdoors half the year.' },
  { name: 'The Ridge', bhk: '5 BHK', carpet: '4,250', plot: '5,600', price: '₹4.9 Cr', pool: '12 × 4 m', count: 6, photo: ridgePhoto, inside: loungePhoto, outside: stairPhoto,
    upstairs: 'Four bedrooms with their own bathrooms, a family lounge, and a terrace that looks straight at the Karnala fort.',
    text: 'The six largest plots, on the highest row of the site, with the fort and the forest in full view from the terrace.' },
];

// shortcut: id is a placeholder until the project is created in the CRM; swap in the real project id before going live.
export const PROJECT: LandingProject & { address: string; rera: string } = {
  id: '00000000-0000-4000-8000-000000000002',
  name: 'Karnala Ridge Villas',
  address: 'Nere, near Panvel',
  rera: 'P52000061902',
  homes: VILLAS.map((v) => v.name),
};

const REASONS = [
  { title: 'A pool for every villa', text: 'Private, not shared. Between eight and twelve metres long, depending on the villa.' },
  { title: 'Forest on the north side', text: 'The Karnala Bird Sanctuary starts four kilometres up the road. Hornbills visit in winter.' },
  { title: '18 minutes to the airport', text: 'Navi Mumbai International Airport, by the Panvel bypass.' },
  { title: 'Only 24 villas', text: 'On eleven acres, with a gated entrance and a clubhouse for the owners.' },
];

const TABS = ['Overview', 'Layout', 'Interiors', 'Outside', 'Price'] as const;
type Tab = (typeof TABS)[number];

const NEARBY = [
  ['Panvel railway station', '15 min'], ['Navi Mumbai International Airport', '18 min'], ['Mumbai–Pune Expressway', '10 min'],
  ['Karnala Bird Sanctuary', '8 min'], ['Kharghar', '25 min'], ['Atal Setu to South Mumbai', '40 min'],
];

export function KarnalaLandingPage() {
  const [villa, setVilla] = useState(0);
  const [tab, setTab] = useState<Tab>('Overview');
  const [home, setHome] = useState(VILLAS[0]!.name);
  const [visit, setVisit] = useState(VISITS[0]!);
  useEffect(() => { document.title = `${PROJECT.name}, ${PROJECT.address}`; }, []);
  useScrollFx();

  const v = VILLAS[villa]!;
  const pick = (i: number) => {
    setVilla(i); setTab('Overview');
    document.getElementById('villa')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  const ask = (prices: boolean) => {
    setHome(v.name); setVisit(prices ? VISITS[2]! : VISITS[0]!);
    document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth' });
    window.setTimeout(() => document.getElementById('lf-name')?.focus({ preventScroll: true }), 700);
  };
  const tabPhoto = tab === 'Interiors' ? v.inside : tab === 'Outside' ? v.outside : v.photo;

  return (
    <div className="kr">
      <style>{SHARED_CSS + CSS}</style>

      <header className="absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-6 px-5 py-5 text-white md:px-10">
        <a href="#top" className="kr-wide text-lg leading-none md:text-xl">Karnala Ridge</a>
        <nav aria-label="Sections" className="hidden items-center gap-8 text-sm md:flex">
          <a href="#villas" className="kr-link">Villas</a>
          <a href="#place" className="kr-link">Location</a>
          <a href="#contact" className="kr-link">Contact</a>
        </nav>
        <a href="#contact" className="kr-btn kr-btn-glass max-md:min-h-10 max-md:px-4 max-md:text-sm">Call me back</a>
      </header>

      <main id="top">
        <section aria-labelledby="kr-h1" className="relative isolate flex min-h-[100svh] flex-col overflow-hidden text-white">
          <div className="absolute inset-0 -z-10"><div data-speed="-0.2" className="kr-hero-photo absolute inset-x-0 -top-[6%] h-[112%]"><Img photo={heroPhoto} eager alt="A two-storey villa with a long green pool at dusk, representative photo" className="object-[60%_50%]" /></div></div>
          <div aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(10,18,13,.5)_0%,transparent_25%,transparent_40%,rgba(10,18,13,.85)_100%)] max-md:bg-[linear-gradient(180deg,rgba(10,18,13,.5)_0%,transparent_20%,rgba(10,18,13,.6)_45%,rgba(10,18,13,.92)_100%)]" />
          <div className="mt-auto grid gap-8 px-5 pb-6 md:grid-cols-[1fr_22rem] md:items-end md:px-10 md:pb-10">
            <Words as="h1" id="kr-h1" className="kr-wide max-w-[15ch] text-[clamp(2.5rem,6.4vw,6.4rem)] leading-[0.98]" text="Twenty-four villas at the foot of Karnala" />
            <div className="kr-fade" style={{ animationDelay: '900ms' }}>
              <p className="text-[1.05rem] leading-relaxed text-white/85">4 and 5 BHK villas with private pools, near Panvel. From ₹3.4 Cr. Keys in March 2028.</p>
              <a href="#villas" className="kr-btn kr-btn-light mt-5">See the villas</a>
            </div>
          </div>
          <dl className="kr-fade kr-stats mx-5 mb-5 grid grid-cols-2 md:mx-10 md:mb-10 md:grid-cols-4" style={{ animationDelay: '1200ms' }}>
            {[['24', 'villas on 11 acres'], ['4–5', 'BHK'], ['Mar 2028', 'possession'], ['18 min', 'to the new airport']].map(([n, l]) => (
              <div key={l} className="px-5 py-4"><dt className="sr-only">{l}</dt><dd className="kr-wide text-2xl md:text-3xl">{n}</dd><dd className="mt-1 text-sm text-white/70">{l}</dd></div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="why-h" className="overflow-hidden px-5 py-24 md:px-10 md:py-36">
          <div className="mx-auto max-w-[1400px]">
            <div className="grid gap-6 md:grid-cols-[1fr_24rem] md:items-end">
              <Words id="why-h" className="kr-wide max-w-[14ch] text-[clamp(2.2rem,4.6vw,4.4rem)] leading-[1]" text="Why buyers pick the ridge" />
              <p className="text-lg leading-relaxed text-[#56625b]">A weekend house that works as a full-time home: forest on one side, the airport and the expressway on the other.</p>
            </div>
            {/* --p runs 0 to 1 while the row crosses the screen; the cards start bunched and spread out as it rises. */}
            <ul data-progress className="kr-fan mt-14">
              {REASONS.map((r, i) => (
                <li key={r.title} className={`kr-fan-card kr-fan-${i}`} style={{ ['--i' as string]: i }}>
                  {i === 3 && <div aria-hidden className="absolute inset-0 -z-10"><Img photo={gardenPhoto} alt="" /><div className="absolute inset-0 bg-[#0d1611]/55" /></div>}
                  <h3 className="kr-wide text-[1.7rem] leading-[1.05]">{r.title}</h3>
                  <p className="mt-auto pt-10 leading-relaxed opacity-80">{r.text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="villas" aria-labelledby="villas-h" className="scroll-mt-6 px-5 pb-24 md:px-10 md:pb-36">
          <div className="mx-auto max-w-[1400px]">
            <Words id="villas-h" className="kr-wide text-[clamp(2.2rem,4.6vw,4.4rem)] leading-[1]" text="Three villas to choose from" />
            <Stagger as="ul" className="mt-12 grid gap-6 md:grid-cols-3">
              {VILLAS.map((x, i) => (
                <li key={x.name}>
                  <button type="button" onClick={() => pick(i)} className="kr-listing group w-full text-left" aria-label={`See ${x.name}, ${x.bhk}, from ${x.price}`}>
                    <div className="relative aspect-[4/5] overflow-hidden rounded-[6px]">
                      <Img photo={x.photo} alt="" className="transition-transform duration-[900ms] ease-[cubic-bezier(.2,.8,.2,1)] group-hover:scale-[1.06]" />
                      <span className="kr-listing-more">See this villa</span>
                    </div>
                    <div className="mt-4 flex items-baseline justify-between gap-4">
                      <span className="kr-wide text-2xl">{x.name}</span><span className="font-semibold">{x.price}</span>
                    </div>
                    <p className="mt-1 text-[#56625b]">{x.bhk}, {x.carpet} sq ft, {x.count} villas</p>
                  </button>
                </li>
              ))}
            </Stagger>
          </div>
        </section>

        <section id="villa" aria-label={`${v.name} in detail`} className="scroll-mt-4 px-3 md:px-6">
          <div className="kr-detail relative mx-auto max-w-[1500px] overflow-hidden rounded-[10px] bg-[#142019] text-white">
            <div className="relative h-[78svh] min-h-[34rem]">
              <div key={`${v.name}-${tab}`} className="kr-swap absolute inset-0"><Img photo={tabPhoto} alt={`${v.name}, ${tab === 'Interiors' ? 'inside' : 'outside'}, representative photo`} /></div>
              <div aria-hidden className="absolute inset-0 bg-[linear-gradient(90deg,rgba(13,22,17,.88)_0%,rgba(13,22,17,.55)_40%,transparent_75%)] max-md:bg-[linear-gradient(0deg,rgba(13,22,17,.95)_0%,rgba(13,22,17,.75)_55%,rgba(13,22,17,.2)_100%)]" />
              <div className="relative flex h-full flex-col justify-between gap-6 p-6 pb-24 md:p-12 md:pb-28">
                <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Villa">
                  {VILLAS.map((x, i) => (
                    <button key={x.name} type="button" aria-pressed={villa === i} onClick={() => { setVilla(i); setTab('Overview'); }} className="kr-pick">{x.name}</button>
                  ))}
                </div>
                <div id="kr-tabpanel" role="tabpanel" aria-labelledby={`kr-tab-${tab}`} key={`${v.name}-${tab}-text`} className="kr-swap max-w-xl">
                  <h2 className="kr-wide text-[clamp(2.2rem,4.8vw,4.6rem)] leading-[1]">{v.name}</h2>
                  {tab === 'Overview' && <p className="mt-5 text-lg leading-relaxed text-white/85">{v.text}</p>}
                  {tab === 'Layout' && (
                    <dl className="mt-5 grid gap-3 text-white/85">
                      <div><dt className="font-semibold text-white">Ground floor</dt><dd>Living and dining opening to the pool, kitchen with a separate wet kitchen, a guest bedroom.</dd></div>
                      <div><dt className="font-semibold text-white">First floor</dt><dd>{v.upstairs}</dd></div>
                      <div><dt className="font-semibold text-white">Terrace</dt><dd>An open deck with a pergola and a water point for plants.</dd></div>
                    </dl>
                  )}
                  {tab === 'Interiors' && <p className="mt-5 text-lg leading-relaxed text-white/85">Italian marble in the living room, engineered oak upstairs, and a kitchen fitted with cabinets and a hob. Double-glazed sliding doors through the ground floor.</p>}
                  {tab === 'Outside' && <p className="mt-5 text-lg leading-relaxed text-white/85">A private {v.pool} pool, a lawn on a {v.plot} sq ft plot, two covered car spaces and a gate of your own on the internal road.</p>}
                  {tab === 'Price' && (
                    <div className="mt-5">
                      <p className="kr-wide text-[clamp(2.4rem,5vw,4.4rem)] leading-none">From {v.price}</p>
                      <p className="mt-4 text-lg leading-relaxed text-white/85">{v.carpet} sq ft carpet on a {v.plot} sq ft plot. Pay 10% to book, 80% in stages as the villa is built, and 10% at the keys.</p>
                    </div>
                  )}
                  <div className="mt-8 flex flex-wrap gap-3">
                    <button type="button" onClick={() => ask(false)} className="kr-btn kr-btn-light">Call me back</button>
                    <button type="button" onClick={() => ask(true)} className="kr-btn kr-btn-glass">Get the price sheet</button>
                  </div>
                </div>
              </div>
            </div>
            <div role="tablist" aria-label={`${v.name} details`} className="kr-tabs absolute inset-x-0 bottom-0">
              {TABS.map((t) => (
                <button key={t} role="tab" id={`kr-tab-${t}`} type="button" aria-selected={tab === t} aria-controls="kr-tabpanel" onClick={() => setTab(t)} className="kr-tab">
                  {t}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section aria-labelledby="gal-h" className="px-5 py-24 md:px-10 md:py-36">
          <div className="mx-auto max-w-[1400px]">
            <Words id="gal-h" className="kr-wide text-[clamp(2.2rem,4.6vw,4.4rem)] leading-[1]" text="Inside the show villa" />
            <div className="kr-mosaic mt-12">
              <Reveal className="kr-m1"><Img photo={livingPhoto} alt="Double-height living room with a timber stair, representative photo" /></Reveal>
              <Reveal className="kr-m2"><Img photo={kitchenPhoto} alt="White kitchen with a marble island, representative photo" /></Reveal>
              <Reveal className="kr-m3"><Img photo={stairPhoto} alt="Glass wall opening onto the pool deck, representative photo" /></Reveal>
              <Reveal className="kr-m4"><Img photo={familyPhoto} alt="Family room with a timber wall, representative photo" /></Reveal>
              <Reveal className="kr-m5"><Img photo={loungePhoto} alt="Lounge with leather sofas and plants, representative photo" /></Reveal>
            </div>
          </div>
        </section>

        <section id="place" aria-labelledby="place-h" className="scroll-mt-6 border-t border-[#142019]/12 px-5 py-24 md:px-10 md:py-32">
          <div className="mx-auto grid max-w-[1400px] gap-12 md:grid-cols-[0.9fr_1.1fr]">
            <div>
              <Words id="place-h" className="kr-wide text-[clamp(2.2rem,4.6vw,4.4rem)] leading-[1]" text="Quiet, not far" />
              <p className="mt-6 max-w-md text-lg leading-relaxed text-[#56625b]">Nere sits between Panvel and the Karnala hills, off the Mumbai–Goa highway. Drive times are for a weekday morning.</p>
            </div>
            <Stagger as="dl" className="grid content-start">
              {NEARBY.map(([place, time]) => (
                <div key={place} className="kr-row flex items-baseline justify-between gap-6 py-4">
                  <dt className="text-lg">{place}</dt><dd className="kr-wide shrink-0 text-xl">{time}</dd>
                </div>
              ))}
            </Stagger>
          </div>
        </section>

        <section id="contact" aria-labelledby="contact-h" className="scroll-mt-4 bg-[#142019] px-5 py-24 text-white md:px-10 md:py-32">
          <div className="mx-auto grid max-w-[1400px] gap-12 md:grid-cols-[1fr_31rem] md:gap-20">
            <div>
              <Words id="contact-h" className="kr-wide max-w-[12ch] text-[clamp(2.4rem,5vw,4.8rem)] leading-[1]" text="Ask for a call back" />
              <p className="mt-6 max-w-md text-lg leading-relaxed text-white/75">Our assistant calls you within a minute, sends the price sheet on WhatsApp, and books a visit to the show villa for a day that suits you.</p>
              <div className="mt-12 hidden aspect-[16/10] max-w-xl overflow-hidden rounded-[6px] md:block"><Img photo={stonePhoto} alt="" /></div>
            </div>
            <div className="kr-form rounded-[10px] p-6 md:p-9">
              <EnquiryForm project={PROJECT} home={home} setHome={setHome} visit={visit} setVisit={setVisit} />
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-[#142019] px-5 pb-10 text-sm leading-relaxed text-white/55 md:px-10">
        <div className="mx-auto flex max-w-[1400px] flex-col gap-1.5 border-t border-white/12 pt-8">
          <p>{PROJECT.name}, {PROJECT.address}. MahaRERA {PROJECT.rera}, details on maharera.maharashtra.gov.in.</p>
          <p>Pre-launch: plans, amenities and prices may change. Drive times are approximate. Photos are representative and are not of the actual project.</p>
        </div>
      </footer>
    </div>
  );
}

const CSS = `
.kr { --lf-paper: #ffffff; --lf-ink: #142019; --lf-muted: #56625b; --lf-line: rgba(20,32,25,.22); --lf-field: #f3f5f3; --lf-accent: #2f4a35; --lf-on-accent: #fff; --lf-radius: 4px; --lf-btn-radius: 4px;
  font-family: 'Archivo Variable', system-ui, sans-serif; background: #e9ecea; color: #142019; min-height: 100vh; }
.kr-wide, .lf-display { font-family: 'Archivo Variable', system-ui, sans-serif; font-stretch: 125%; font-weight: 300; letter-spacing: -0.02em; }
.kr :focus-visible { outline: 2px solid #c9d6a3; outline-offset: 3px; }
.kr-form :focus-visible { outline-color: #142019; }
.kr-link { position: relative; color: rgba(255,255,255,.9); }
.kr-link::after { content: ''; position: absolute; left: 0; right: 0; bottom: -4px; height: 1px; background: currentColor; transform: scaleX(0); transform-origin: left; transition: transform .35s cubic-bezier(.2,.8,.2,1); }
.kr-link:hover::after { transform: scaleX(1); }
.kr-btn { display: inline-flex; align-items: center; justify-content: center; min-height: 3rem; padding: 0 1.5rem; border-radius: 4px; font-weight: 600; white-space: nowrap; transition: background-color .25s, color .25s, transform .15s; }
.kr-btn:active { transform: scale(.97); }
.kr-btn-light { background: #fff; color: #142019; }
.kr-btn-light:hover { background: #c9d6a3; }
.kr-btn-glass { background: rgba(255,255,255,.14); color: #fff; backdrop-filter: blur(10px); box-shadow: inset 0 0 0 1px rgba(255,255,255,.35); }
.kr-btn-glass:hover { background: #fff; color: #142019; }
.kr-hero-photo { animation: kr-settle 2.2s cubic-bezier(.16,.84,.24,1) both; }
.kr-fade { opacity: 0; animation: lf-fade .9s ease-out forwards; }
.kr-stats { background: rgba(13,22,17,.35); backdrop-filter: blur(14px); border-radius: 6px; box-shadow: inset 0 0 0 1px rgba(255,255,255,.18); }
.kr-stats > div + div { box-shadow: inset 1px 0 0 rgba(255,255,255,.18); }
/* Fanned cards: each one overlaps the last, with its top-right corner cut. --p (0..1) from the scroll loop spreads them out. */
.kr-fan { --p: 1; display: grid; grid-template-columns: repeat(4, 1fr); }
.kr-fan-card { position: relative; isolation: isolate; display: flex; flex-direction: column; min-height: 22rem; padding: 2rem; overflow: hidden;
  clip-path: polygon(0 0, calc(100% - 3rem) 0, 100% 3rem, 100% 100%, 0 100%);
  transform: translateX(calc((1 - min(var(--p) * 2.2, 1)) * var(--i) * -55%)) translateY(calc(var(--i) * 1.5rem)); transition: transform .2s linear; }
.kr-fan-card + .kr-fan-card { margin-left: -1.5rem; }
.kr-fan-0 { background: #fff; z-index: 4; }
.kr-fan-1 { background: #c9d6a3; z-index: 3; }
.kr-fan-2 { background: #2f4a35; color: #fff; z-index: 2; }
.kr-fan-3 { background: #142019; color: #fff; z-index: 1; }
@media (max-width: 899px) {
  .kr-fan { grid-template-columns: 1fr 1fr; gap: .75rem; }
  .kr-fan-card { transform: none; min-height: 16rem; padding: 1.4rem; }
  .kr-fan-card + .kr-fan-card { margin-left: 0; }
}
@media (max-width: 520px) { .kr-fan { grid-template-columns: 1fr; } .kr-fan-card { min-height: 12rem; } }
.kr-listing-more { position: absolute; left: 1rem; bottom: 1rem; padding: .6rem 1rem; border-radius: 4px; background: #fff; font-weight: 600; opacity: 0; transform: translateY(10px); transition: opacity .3s, transform .4s cubic-bezier(.2,.8,.2,1); }
.kr-listing:hover .kr-listing-more, .kr-listing:focus-visible .kr-listing-more { opacity: 1; transform: none; }
.kr-pick { min-height: 2.5rem; padding: 0 1rem; border-radius: 999px; font-size: .9rem; box-shadow: inset 0 0 0 1px rgba(255,255,255,.4); transition: background-color .2s, color .2s; }
.kr-pick:hover { background: rgba(255,255,255,.15); }
.kr-pick[aria-pressed="true"] { background: #fff; color: #142019; }
.kr-tabs { display: grid; grid-template-columns: repeat(5, 1fr); background: #0d1611; }
.kr-tab { position: relative; min-height: 4.25rem; padding: 0 1.25rem; text-align: left; font-weight: 500; color: rgba(255,255,255,.75); transition: color .2s, background-color .2s; }
.kr-tab + .kr-tab { box-shadow: inset 1px 0 0 rgba(255,255,255,.1); }
.kr-tab:hover { color: #fff; background: rgba(255,255,255,.05); }
.kr-tab::after { content: ''; position: absolute; left: 0; right: 0; top: 0; height: 3px; background: #c9d6a3; transform: scaleX(0); transform-origin: left; transition: transform .45s cubic-bezier(.2,.8,.2,1); }
.kr-tab[aria-selected="true"] { color: #fff; }
.kr-tab[aria-selected="true"]::after { transform: scaleX(1); }
@media (max-width: 640px) { .kr-tabs { display: flex; overflow-x: auto; } .kr-tab { flex: 0 0 auto; min-height: 3.75rem; } }
.kr-swap { animation: kr-swap .7s cubic-bezier(.16,.84,.24,1) both; }
.kr-mosaic { display: grid; gap: 1rem; grid-template-columns: repeat(6, 1fr); grid-auto-rows: 11rem; }
.kr-mosaic > div { border-radius: 6px; overflow: hidden; }
.kr-m1 { grid-column: span 4; grid-row: span 2; } .kr-m2, .kr-m3, .kr-m4, .kr-m5 { grid-column: span 2; grid-row: span 2; }
@media (max-width: 767px) { .kr-mosaic { grid-template-columns: 1fr 1fr; grid-auto-rows: 9rem; } .kr-m1 { grid-column: span 2; grid-row: span 2; } .kr-m2, .kr-m3, .kr-m4, .kr-m5 { grid-column: span 1; grid-row: span 1; } }
.kr-row { box-shadow: inset 0 -1px 0 rgba(20,32,25,.15); transition: padding-left .3s cubic-bezier(.2,.8,.2,1); }
.kr-row:hover { padding-left: .75rem; }
.kr-form { background: #fff; color: #142019; }
@keyframes kr-settle { from { transform: scale(1.1); } to { transform: none; } }
@keyframes kr-swap { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) {
  .kr-hero-photo, .kr-fade, .kr-swap { animation: none; opacity: 1; transform: none; }
  .kr-fan-card { transform: none; }
}
`;
