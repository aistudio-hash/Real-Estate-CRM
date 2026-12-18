'use client';
/**
 * Public landing page for Saffron Square, Ulwe: a bright page of pastel tiles and heavy grotesk type. The homes stack
 * up as sticky cards while the visitor scrolls, and the build timeline opens like a row of doors. Every button opens the
 * shared booking panel, which creates the lead in the CRM. Photos are representative stock photos; the footer says so.
 */
import '@fontsource-variable/bricolage-grotesque';
import { useEffect, useRef, useState } from 'react';
import { BookingPanel, Img, Reveal, SHARED_CSS, Stagger, VISITS, Words, useScrollFx, type LandingProject, type Photo } from './shared';
import heroPhoto from '../../../public/saffron-photos/hero.jpg';
import towerPhoto from '../../../public/saffron-photos/tower.jpg';
import balconiesPhoto from '../../../public/saffron-photos/balconies.jpg';
import modernPhoto from '../../../public/saffron-photos/modern.jpg';
import modularPhoto from '../../../public/saffron-photos/modular.jpg';
import sofaPhoto from '../../../public/saffron-photos/sofa.jpg';
import livingPhoto from '../../../public/saffron-photos/living.jpg';
import loungePhoto from '../../../public/saffron-photos/lounge.jpg';
import kitchenPhoto from '../../../public/saffron-photos/kitchen.jpg';
import bedroomPhoto from '../../../public/saffron-photos/bedroom.jpg';
import poolPhoto from '../../../public/saffron-photos/pool.jpg';

// shortcut: id is a placeholder until the project is created in the CRM; swap in the real project id before going live.
export const PROJECT: LandingProject & { address: string; rera: string } = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Saffron Square',
  address: 'Sector 19, Ulwe, Navi Mumbai',
  rera: 'P52000056733',
  homes: ['1 BHK', '2 BHK', '3 BHK'],
};

const HOMES: { id: string; price: string; carpet: number; units: number; text: string; tint: string; photos: [Photo, Photo] }[] = [
  { id: '1 BHK', price: '₹52 L', carpet: 420, units: 80, tint: '#fbe8a6', photos: [sofaPhoto, kitchenPhoto],
    text: 'A first home near the airport, or a flat that rents out the week it is ready. The living room takes a sofa and a dining table without a squeeze.' },
  { id: '2 BHK', price: '₹82 L', carpet: 650, units: 160, tint: '#cfe2f7', photos: [livingPhoto, loungePhoto],
    text: 'The one most families pick: two bedrooms, two bathrooms and a balcony that looks into the garden, not the road.' },
  { id: '3 BHK', price: '₹1.24 Cr', carpet: 980, units: 60, tint: '#fbd4bf', photos: [bedroomPhoto, livingPhoto],
    text: 'Room for parents to move in, or for a home office with a door that shuts. Corner homes, with windows on two sides.' },
];

const REASONS = [
  { big: '12 min', text: 'to Navi Mumbai International Airport', tint: '#fbe8a6' },
  { big: '20 min', text: 'into South Mumbai over the Atal Setu sea bridge', tint: '#cfe2f7' },
  { big: '1.5 km', text: 'to Kharkopar station on the Nerul–Uran line', tint: '#fbd4bf' },
  { big: '2 acres', text: 'of garden in the middle of the three towers: the square', tint: '#e1d8f6' },
];

const BUILD = [
  { when: 'Dec 2025', title: 'Ground broken', text: 'Piling for all three towers finished in eleven weeks.', photo: modularPhoto },
  { when: 'Now', title: 'Tower A at slab 14 of 22', text: 'Towers B and C follow two floors behind. Site visits run every day, hard hats provided.', photo: balconiesPhoto },
  { when: '2028', title: 'Finishes and the garden', text: 'Flooring, kitchens and the central garden go in while the façade is painted.', photo: modernPhoto },
  { when: 'Jun 2029', title: 'Keys', text: 'Possession of all 300 homes, with the clubhouse open from the first day.', photo: towerPhoto },
];

const AMENITIES = ['Pool with a shallow end for children', 'Play lawn', 'Gym', 'Indoor games room', 'Co-working lounge', 'Jogging loop round the square', 'EV charging in the basement'];

export function SaffronLandingPage() {
  const [open, setOpen] = useState(false);
  const [home, setHome] = useState('2 BHK');
  const [visit, setVisit] = useState(VISITS[0]!);
  const [phase, setPhase] = useState(1);
  const heroPhotoRef = useRef<HTMLDivElement>(null);
  useEffect(() => { document.title = `${PROJECT.name}, ${PROJECT.address}`; }, []);

  useScrollFx((y, vh) => {
    // The hero photo zooms gently out as the page moves up.
    if (heroPhotoRef.current) heroPhotoRef.current.style.transform = `scale(${1.12 - Math.min(y / vh, 1) * 0.12})`;
  });

  const book = (pick?: string, prices?: boolean) => {
    if (pick) setHome(pick);
    setVisit(prices ? VISITS[2]! : VISITS[0]!);
    setOpen(true);
  };

  return (
    <div className="sq">
      <style>{SHARED_CSS + CSS}</style>

      <header className="sq-bar sticky top-0 z-30 flex items-center justify-between gap-6 px-4 py-3 md:px-8">
        <a href="#top" className="flex items-center gap-2.5 text-lg font-extrabold tracking-tight">
          <span aria-hidden className="sq-logo" />Saffron Square
        </a>
        <nav aria-label="Sections" className="hidden items-center gap-7 text-[0.95rem] font-medium md:flex">
          <a href="#homes" className="sq-link">Homes</a>
          <a href="#build" className="sq-link">Progress</a>
          <a href="#square" className="sq-link">Amenities</a>
        </nav>
        <button type="button" onClick={() => book()} className="sq-btn sq-btn-hot max-md:min-h-10 max-md:px-4 max-md:text-sm">Book a visit</button>
      </header>

      <main id="top">
        <section aria-label={PROJECT.name} className="px-4 pb-6 pt-6 md:px-8 md:pt-10">
          <h1 className="sq-display sq-mega" aria-label={PROJECT.name}>
            {['Saffron', 'Square'].map((word, w) => (
              <span key={word} aria-hidden className="block overflow-hidden">
                {word.split('').map((c, i) => <span key={i} className="sq-letter" style={{ animationDelay: `${120 + (w * 7 + i) * 45}ms` }}>{c}</span>)}
              </span>
            ))}
          </h1>
          <div className="relative mt-5 md:mt-8">
            <div className="sq-hero-frame h-[62svh] min-h-[22rem] overflow-hidden rounded-[28px] md:h-[78svh]">
              <div ref={heroPhotoRef} className="size-full will-change-transform" style={{ transform: 'scale(1.12)' }}>
                <Img photo={heroPhoto} eager alt="Balconies lit orange against a bright blue sky, representative photo" className="object-[50%_40%]" />
              </div>
            </div>
            {/* The notch: a white tab cut into the photo's corner, with curved inner corners. */}
            <div className="sq-notch sq-fade" style={{ animationDelay: '900ms' }}>
              <p className="max-w-[24rem] text-[1.05rem] leading-relaxed text-[#3d3d46] md:text-lg">
                1, 2 and 3 BHK homes round a two-acre garden in Sector 19, Ulwe. Twelve minutes from the new airport.
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <span className="sq-price">From ₹52 L</span>
                <button type="button" onClick={() => book(undefined, true)} className="sq-btn sq-btn-ink">Get the price sheet</button>
              </div>
            </div>
          </div>
        </section>

        <section aria-labelledby="why-h" className="px-4 py-20 md:px-8 md:py-32">
          <div className="mx-auto max-w-[1400px]">
            <Words id="why-h" className="sq-display max-w-[16ch] text-[clamp(2.4rem,5.6vw,5.2rem)] leading-[0.92]" text="Close to everything Ulwe is becoming" />
            <Stagger as="dl" className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {REASONS.map((r) => (
                <div key={r.big} className="sq-tile" style={{ background: r.tint }}>
                  <dt className="sq-display text-[clamp(2.8rem,5vw,4.4rem)] leading-none">{r.big}</dt>
                  <dd className="mt-auto max-w-[16rem] pt-16 text-[1.05rem] leading-snug text-[#2c2c33]">{r.text}</dd>
                </div>
              ))}
            </Stagger>
          </div>
        </section>

        <section id="homes" aria-labelledby="homes-h" className="scroll-mt-20 px-4 pb-20 md:px-8 md:pb-32">
          <div className="mx-auto max-w-[1400px]">
            <div className="flex flex-wrap items-end justify-between gap-6">
              <Words id="homes-h" className="sq-display text-[clamp(2.4rem,5.6vw,5.2rem)] leading-[0.92]" text="Pick your size" />
              <p className="max-w-sm text-lg leading-relaxed text-[#5d5d66]">Three sizes, 300 homes. Prices are launch prices for the floors still open.</p>
            </div>
            <ol className="mt-12 flex flex-col gap-6">
              {HOMES.map((h, i) => (
                <li key={h.id} className="sq-card" style={{ background: h.tint, top: `calc(5.5rem + ${i * 1.25}rem)` }}>
                  <div className="flex flex-col p-6 md:p-10">
                    <div className="flex flex-wrap items-center gap-3">
                      <h3 className="sq-display text-[clamp(3.4rem,8vw,7rem)] leading-[0.85]">{h.id}</h3>
                      <span className="sq-price">From {h.price}</span>
                    </div>
                    <p className="mt-6 max-w-md text-lg leading-relaxed text-[#2c2c33]">{h.text}</p>
                    <dl className="mt-8 grid max-w-sm grid-cols-2 gap-4 border-t border-[#17171c]/15 pt-5">
                      <div><dt className="text-sm text-[#5d5d66]">Carpet area</dt><dd className="sq-display mt-1 text-2xl">{h.carpet} sq ft</dd></div>
                      <div><dt className="text-sm text-[#5d5d66]">Homes of this size</dt><dd className="sq-display mt-1 text-2xl">{h.units}</dd></div>
                    </dl>
                    <button type="button" onClick={() => book(h.id, true)} className="sq-btn sq-btn-ink mt-8 self-start">Ask for the {h.id} price</button>
                  </div>
                  <div className="grid grid-cols-[1.4fr_1fr] gap-3 p-3 max-md:h-72 md:p-4 md:pl-0">
                    <div className="sq-photo overflow-hidden rounded-[20px]"><Img photo={h.photos[0]} alt={`${h.id} living room, representative photo`} /></div>
                    <div className="sq-photo overflow-hidden rounded-[20px]"><Img photo={h.photos[1]} alt={`${h.id} room, representative photo`} /></div>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="build" aria-labelledby="build-h" className="scroll-mt-20 bg-[#17171c] px-4 py-20 text-white md:px-8 md:py-32">
          <div className="mx-auto max-w-[1400px]">
            <div className="flex flex-wrap items-end justify-between gap-6">
              <Words id="build-h" className="sq-display max-w-[14ch] text-[clamp(2.4rem,5.6vw,5.2rem)] leading-[0.92]" text="How the build is going" />
              <p className="max-w-sm text-lg leading-relaxed text-white/65">Updated every month from the site. Open a stage to see where it stands.</p>
            </div>
            <ol className="sq-doors mt-12">
              {BUILD.map((b, i) => (
                <li key={b.title} className="sq-door" data-open={phase === i}>
                  <button type="button" onClick={() => setPhase(i)} aria-expanded={phase === i} aria-controls={`sq-door-${i}`} className="sq-door-tab">
                    <span className="sq-display text-3xl">{i + 1}</span>
                    <span className="sq-door-label">{b.when}: {b.title}</span>
                  </button>
                  <div id={`sq-door-${i}`} className="sq-door-body" hidden={phase !== i}>
                    <div className="overflow-hidden rounded-[20px] max-md:h-56 md:h-full"><Img photo={b.photo} alt="" /></div>
                    <div className="flex flex-col justify-end">
                      <p className={`text-sm font-semibold ${b.when === 'Now' ? 'text-[#ffb35c]' : 'text-white/60'}`}>{b.when}</p>
                      <h3 className="sq-display mt-2 text-[clamp(1.8rem,3vw,2.8rem)] leading-[0.95]">{b.title}</h3>
                      <p className="mt-4 max-w-sm leading-relaxed text-white/75">{b.text}</p>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="square" aria-labelledby="square-h" className="scroll-mt-20 px-4 py-20 md:px-8 md:py-32">
          <div className="mx-auto grid max-w-[1400px] items-center gap-10 md:grid-cols-[1.1fr_0.9fr] md:gap-16">
            <Reveal className="aspect-[4/3] overflow-hidden rounded-[28px]"><Img photo={poolPhoto} alt="A pool among cypress trees, representative photo" /></Reveal>
            <div>
              <Words id="square-h" className="sq-display text-[clamp(2.4rem,5.6vw,5.2rem)] leading-[0.92]" text="The square in the middle" />
              <p className="mt-6 max-w-md text-lg leading-relaxed text-[#5d5d66]">The three towers stand round a two-acre garden, so children play where every balcony can see them.</p>
              <Stagger as="ul" className="mt-8 flex flex-wrap gap-2.5">
                {AMENITIES.map((a, i) => <li key={a} className="sq-chip" style={{ background: ['#fbe8a6', '#cfe2f7', '#fbd4bf', '#e1d8f6', '#cdebd9'][i % 5] }}>{a}</li>)}
              </Stagger>
            </div>
          </div>
        </section>

        <section aria-labelledby="visit-h" className="px-4 pb-4 md:px-8">
          <div className="sq-final">
            <p className="max-w-md text-lg font-medium leading-relaxed">The show flat in Sector 19 is open every day from 10 to 7. Pick a day and we confirm the time on WhatsApp.</p>
            <button type="button" onClick={() => book()} className="sq-final-btn sq-display" id="visit-h">Book a visit</button>
          </div>
        </section>
      </main>

      <footer className="px-4 py-8 text-sm leading-relaxed text-[#5d5d66] md:px-8">
        <div className="mx-auto flex max-w-[1400px] flex-col gap-1.5">
          <p>{PROJECT.name}, {PROJECT.address}. MahaRERA {PROJECT.rera}, details on maharera.maharashtra.gov.in.</p>
          <p>Travel times are approximate. Photos are representative and are not of the actual project. Plans and prices may change.</p>
        </div>
      </footer>

      <BookingPanel project={PROJECT} title="Visit Saffron Square" intro="Leave your number. Our assistant calls you within a minute, sends the price sheet on WhatsApp and books a time that suits you."
        open={open} onClose={() => setOpen(false)} home={home} setHome={setHome} visit={visit} setVisit={setVisit} />
    </div>
  );
}

const CSS = `
.sq { --lf-paper: #ffffff; --lf-ink: #17171c; --lf-muted: #5d5d66; --lf-line: rgba(23,23,28,.2); --lf-field: #f6f5f2; --lf-accent: #ee7f1a; --lf-on-accent: #17171c; --lf-radius: 14px;
  font-family: 'Bricolage Grotesque Variable', system-ui, sans-serif; background: #fff; color: #17171c; min-height: 100vh; }
.sq-display, .lf-display { font-family: 'Bricolage Grotesque Variable', system-ui, sans-serif; font-weight: 800; letter-spacing: -0.035em; text-transform: uppercase; }
.lf-display { text-transform: none; letter-spacing: -0.02em; }
.sq :focus-visible { outline: 2px solid #ee7f1a; outline-offset: 3px; border-radius: 6px; }
.sq-bar { background: rgba(255,255,255,.82); backdrop-filter: blur(14px); }
.sq-logo { width: 1.1rem; height: 1.1rem; border-radius: 4px; background: #ee7f1a; transition: transform .5s cubic-bezier(.3,1.6,.5,1); }
a:hover > .sq-logo { transform: rotate(90deg); }
.sq-link { position: relative; }
.sq-link::after { content: ''; position: absolute; left: 0; right: 0; bottom: -3px; height: 2px; border-radius: 2px; background: #ee7f1a; transform: scaleX(0); transform-origin: right; transition: transform .3s cubic-bezier(.2,.8,.2,1); }
.sq-link:hover::after { transform: scaleX(1); transform-origin: left; }
.sq-btn { display: inline-flex; align-items: center; justify-content: center; min-height: 3rem; padding: 0 1.5rem; border-radius: 999px; font-weight: 700; white-space: nowrap;
  transition: transform .25s cubic-bezier(.3,1.6,.5,1), background-color .2s, color .2s; }
.sq-btn:hover { transform: translateY(-2px); }
.sq-btn:active { transform: scale(.96); }
.sq-btn-hot { background: #ee7f1a; color: #17171c; }
.sq-btn-hot:hover { background: #f69540; }
.sq-btn-ink { background: #17171c; color: #fff; }
.sq-btn-ink:hover { background: #ee7f1a; color: #17171c; }
.sq-mega { font-size: clamp(4.2rem, 18.6vw, 19rem); line-height: .8; letter-spacing: -0.055em; margin-left: -.04em; }
.sq-letter { display: inline-block; transform: translateY(100%); animation: sq-rise .9s cubic-bezier(.2,.9,.25,1) forwards; }
.sq-fade { opacity: 0; animation: lf-fade .8s ease-out forwards; }
.sq-price { display: inline-flex; align-items: center; min-height: 2.25rem; padding: 0 1rem; border-radius: 999px; background: #ee7f1a; color: #17171c; font-weight: 700; white-space: nowrap; }
/* The notch sits on the photo's bottom-left corner. Its two curved inner corners are radial gradients in the page colour. */
.sq-notch { position: absolute; left: 0; bottom: 0; background: #fff; padding: 1.5rem 1.75rem 0 0; border-top-right-radius: 28px; max-width: min(34rem, 88%); }
.sq-notch::before, .sq-notch::after { content: ''; position: absolute; width: 28px; height: 28px; background: radial-gradient(circle at 100% 0, transparent 27px, #fff 28px); }
.sq-notch::before { left: 0; top: -28px; }
.sq-notch::after { right: -28px; bottom: 0; }
@media (max-width: 767px) { .sq-notch { position: relative; max-width: none; padding: 1.25rem 0 0; border-radius: 0; } .sq-notch::before, .sq-notch::after { display: none; } }
.sq-tile { display: flex; flex-direction: column; min-height: clamp(11rem, 30vw, 17rem); padding: 1.6rem; border-radius: 24px; transition: transform .45s cubic-bezier(.3,1.5,.5,1); }
.sq-tile:hover { transform: translateY(-6px) rotate(-1.2deg); }
.sq-tile:nth-child(even):hover { transform: translateY(-6px) rotate(1.2deg); }
/* Each home card sticks a little lower than the one before, so they stack up like a deck as the visitor scrolls. */
.sq-card { position: sticky; display: grid; border-radius: 28px; overflow: hidden; box-shadow: 0 -1px 0 rgba(23,23,28,.06), 0 -18px 40px -24px rgba(23,23,28,.25); }
@media (min-width: 768px) { .sq-card { grid-template-columns: 1fr 1.05fr; min-height: 34rem; } }
@media (max-width: 767px) { .sq-card { position: relative; top: auto !important; } }
.sq-photo img { transition: transform .8s cubic-bezier(.2,.8,.2,1); }
.sq-photo:hover img { transform: scale(1.06); }
.sq-doors { display: flex; gap: .75rem; height: 34rem; }
.sq-door { display: flex; flex: 0 0 5.5rem; border-radius: 24px; background: #26262d; overflow: hidden; transition: flex-grow .7s cubic-bezier(.2,.8,.2,1), flex-basis .7s cubic-bezier(.2,.8,.2,1), background-color .3s; }
.sq-door[data-open="true"] { flex: 1 1 auto; background: #2e2e36; }
.sq-door-tab { display: flex; flex-direction: column; align-items: center; justify-content: space-between; flex: 0 0 5.5rem; padding: 1.5rem 0; text-align: left; transition: color .2s; }
.sq-door-tab:hover { color: #ffb35c; }
.sq-door-label { writing-mode: vertical-rl; transform: rotate(180deg); font-weight: 600; white-space: nowrap; color: rgba(255,255,255,.75); }
.sq-door-body { display: grid; flex: 1; grid-template-columns: 1.2fr 1fr; gap: 1.5rem; padding: 1rem 1.5rem 1.5rem 0; animation: lf-fade .6s .15s both; }
@media (max-width: 767px) {
  .sq-doors { flex-direction: column; height: auto; }
  .sq-door, .sq-door[data-open="true"] { flex: none; flex-direction: column; }
  .sq-door-tab { flex: none; flex-direction: row; justify-content: flex-start; gap: 1rem; padding: 1rem 1.25rem; }
  .sq-door-label { writing-mode: initial; transform: none; white-space: normal; }
  .sq-door-body { grid-template-columns: 1fr; padding: 0 1.25rem 1.25rem; }
}
.sq-chip { display: inline-flex; align-items: center; min-height: 2.6rem; padding: 0 1.1rem; border-radius: 999px; font-weight: 600; transition: transform .35s cubic-bezier(.3,1.6,.5,1); }
.sq-chip:hover { transform: translateY(-3px) rotate(-2deg); }
.sq-final { display: flex; flex-direction: column; justify-content: space-between; gap: 3rem; min-height: 70svh; padding: 2rem; border-radius: 28px; background: #ee7f1a; color: #17171c; overflow: hidden; }
@media (min-width: 768px) { .sq-final { padding: 3rem; } }
.sq-final-btn { align-self: flex-start; font-size: clamp(3.6rem, 13.5vw, 14rem); line-height: .82; letter-spacing: -0.055em; text-align: left; transition: transform .5s cubic-bezier(.2,.8,.2,1), color .25s; }
.sq-final-btn:hover { transform: translateX(1.5rem); color: #fff; }
@keyframes sq-rise { to { transform: none; } }
@media (prefers-reduced-motion: reduce) {
  .sq-letter, .sq-fade { animation: none; transform: none; opacity: 1; }
  .sq-door, .sq-door-body { transition: none; animation: none; }
}
`;
