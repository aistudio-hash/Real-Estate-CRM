'use client';
/**
 * Demo: a client's own website, home page and one page for each project of its package. A thin strip on top belongs to the demo and
 * explains how the same pages move to the client's own domain; everything under it is what a home buyer would see.
 * The enquiry form is the one of the public project page: it makes a real lead in the demo CRM.
 */
import '@fontsource-variable/archivo/wdth.css';
import { useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Link2 } from 'lucide-react';
import { Link, useParams } from '@/lib/router';
import { useProject } from '@/data/queries';
import { CLIENT_SITES, domainLink, hereLink, type ClientSite, type SitePage, type SitePhoto } from '@/data/clientSites';
import type { ProjectDetail } from '@/data/types';
import { formatCount, formatINR } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { ErrorState, Skeleton } from '@/components/ui/feedback';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/overlay';
import { Enquiry } from '../website/PublicSitePage';

const Img = ({ photo, className, eager }: { photo: SitePhoto; className?: string; eager?: boolean }) =>
  <img src={photo.src} width={photo.width} height={photo.height} alt={photo.alt} loading={eager ? 'eager' : 'lazy'} decoding="async" className={className} />;
/** The name's hills: three ridges, the nearest one in the colour of what follows. */
const Ridges = () => (
  <svg className="cs-ridges" viewBox="0 0 1440 260" preserveAspectRatio="none" aria-hidden>
    <path fill="#a9c6b8" d="M0 150 130 92l96 40 150-98 118 74 92-34 168 92 140-70 128 54 150-92 122 62 146-46v186H0Z" />
    <path fill="#4f8a70" d="M0 196l170-66 120 44 176-84 150 78 130-40 168 66 176-82 150 58 200-70v160H0Z" />
    <path fill="#0f3d2e" d="M0 232l220-48 190 34 210-62 230 58 200-40 190 34 200-48v100H0Z" />
  </svg>
);
const Mark = () => <svg viewBox="0 0 34 24" className="cs-mark" aria-hidden><path fill="#4f8a70" d="M0 24 13 3l9 13 4-6 8 14Z" /><path fill="#0f3d2e" d="M0 24l9-9 7 5 8-8 10 12Z" /></svg>;

const available = (p: ProjectDetail) => p.unitTypes.reduce((n, u) => n + u.available, 0);

function Shell({ site, page, children }: { site: ClientSite; page?: SitePage; children: ReactNode }) {
  const [links, setLinks] = useState(false);
  // Always light: the dark theme somebody chose in the CRM waits until they are back there.
  useEffect(() => {
    const root = document.documentElement, before = root.dataset.theme;
    root.dataset.theme = 'light';
    return () => { root.dataset.theme = before; };
  }, []);
  return (
    <div className="cs">
      <style>{CSS}</style>
      <aside aria-label="About this sample" className="cs-strip">
        <p>Sample website of a made-up company, inside the demo for now</p>
        <span><button type="button" onClick={() => setLinks(true)}><Link2 aria-hidden />How the links work</button><Link to="/"><ArrowLeft aria-hidden />Back to the CRM</Link></span>
      </aside>
      <header className="cs-bar">
        <Link to={hereLink(site)} className="cs-name"><Mark />{site.name}</Link>
        <nav aria-label="Projects">{site.pages.map((p) => <PageLink key={p.slug} site={site} page={p} current={p === page} />)}</nav>
        <a href="#enquire" className="cs-btn">Book a visit</a>
      </header>
      <main>{children}</main>
      <footer className="cs-foot">
        <p className="cs-name"><Mark />{site.name}</p>
        <ul>{site.pages.map((p) => <li key={p.slug}><Rera page={p} /></li>)}</ul>
        <p>Photos are samples and do not show the actual buildings. Prices and plans may change.</p>
      </footer>
      <Dialog open={links} onOpenChange={setLinks}>{links && <LinksDialog site={site} />}</Dialog>
    </div>
  );
}
const PageLink = ({ site, page, current }: { site: ClientSite; page: SitePage; current: boolean }) => {
  const p = useProject(page.projectId).data;
  return <Link to={hereLink(site, page)} aria-current={current ? 'page' : undefined}>{p?.name ?? '…'}</Link>;
};
const Rera = ({ page }: { page: SitePage }) => { const p = useProject(page.projectId).data; return p ? <>{p.name}: MahaRERA {p.reraId}</> : null; };

/** For showing the plan: what each page's address is now and later, and what has to happen in between. */
function LinksDialog({ site }: { site: ClientSite }) {
  const rows: [string, SitePage | undefined][] = [['Home page', undefined], ...site.pages.map((p, i): [string, SitePage] => [`Project page ${i + 1}`, p])];
  return (
    <DialogContent size="lg" title="How the links work" description="The website is the same in both places. Only the front of the address changes." footer={<DialogClose asChild><Button>Close</Button></DialogClose>}>
      <div className="flex flex-col gap-6 text-sm">
        <ul className="flex flex-col gap-3">
          {rows.map(([label, page]) => (
            <li key={label} className="rounded-md border border-default p-3">
              <p className="font-semibold text-fg">{label}</p>
              <dl className="mt-1.5 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-1 max-sm:grid-cols-1 max-sm:[&>dd]:mb-1.5">
                <dt className="text-fg-muted">Now, in the demo</dt><dd className="break-all text-fg-secondary">{hereLink(site, page)}</dd>
                <dt className="text-fg-muted">Later, own domain</dt><dd className="break-all font-medium text-fg">{domainLink(site, page)}</dd>
              </dl>
            </li>
          ))}
        </ul>
        <ol className="flex list-decimal flex-col gap-2 pl-5 text-fg-secondary">
          <li><b className="text-fg">The client picks a domain</b> in its own company name, and it is bought.</li>
          <li><b className="text-fg">The domain is pointed to our hosting.</b> This is one setting where the domain was bought.</li>
          <li><b className="text-fg">The website reads the address</b> and shows that client’s pages, never another client’s.</li>
          <li><b className="text-fg">Enquiries go to that client’s CRM.</b> The CRM itself stays on its own address, with the normal sign-in.</li>
        </ol>
        <p className="text-fg-secondary">Prices and homes left come from the CRM. Change them there and the website changes too. The domain above is an example, not a real one.</p>
      </div>
    </DialogContent>
  );
}

const Waiting = ({ failed }: { failed?: Error | null }) => <section className="cs-in cs-gap">{failed ? <ErrorState body={failed.message} /> : <Skeleton className="h-96" />}</section>;
const NotHere = () => <div className="grid min-h-dvh place-items-center p-6 text-center"><div><h1 className="text-xl font-semibold">This page is not here</h1><p className="mt-2 text-fg-secondary">Check the address, or go back.</p><Link to="/" className="mt-4 inline-block underline">Back</Link></div></div>;

export function ClientSiteHome() {
  const { client } = useParams(), site = CLIENT_SITES.find((s) => s.slug === client);
  const [chosen, setChosen] = useState<string>();
  if (!site) return <NotHere />;
  const page = site.pages.find((p) => p.slug === chosen) ?? site.pages[0]!;
  return (
    <Shell site={site}>
      <section className="cs-hero">
        <div className="cs-in cs-hero-text">
          <h1>{site.headline}</h1>
          <p>{site.intro}</p>
          <a href="#projects" className="cs-btn cs-btn-dark">See the projects<ArrowRight aria-hidden /></a>
        </div>
        <Img photo={site.hero} eager className="cs-hero-photo" />
        <Ridges />
      </section>
      <section id="projects" className="cs-projects" aria-labelledby="projects-h">
        <div className="cs-in"><h2 id="projects-h">Two projects, open for visits</h2>{site.pages.map((p) => <ProjectRow key={p.slug} site={site} page={p} />)}</div>
      </section>
      <section id="enquire" className="cs-in cs-gap cs-enquire" aria-labelledby="enquire-h">
        <div>
          <h2 id="enquire-h">Come and see one</h2>
          <p>Pick the project, leave your number and choose a day. The sales team calls to confirm the time.</p>
          <fieldset className="cs-pick"><legend>Project</legend>{site.pages.map((p) => <Pick key={p.slug} page={p} on={p === page} onPick={() => setChosen(p.slug)} />)}</fieldset>
        </div>
        <EnquiryFor key={page.slug} site={site} page={page} />
      </section>
    </Shell>
  );
}
const Pick = ({ page, on, onPick }: { page: SitePage; on: boolean; onPick: () => void }) => {
  const p = useProject(page.projectId).data;
  return <label><input type="radio" name="cs-project" checked={on} onChange={onPick} />{p ? <span><b>{p.name}</b>{p.locality}</span> : '…'}</label>;
};
const EnquiryFor = ({ site, page }: { site: ClientSite; page: SitePage }) => { const q = useProject(page.projectId); return q.data ? <Enquiry p={q.data} team={site.name} /> : <Skeleton className="h-96" />; };

function ProjectRow({ site, page }: { site: ClientSite; page: SitePage }) {
  const p = useProject(page.projectId).data;
  if (!p) return <Skeleton className="mt-10 h-72" />;
  return (
    <article className="cs-row">
      <Link to={hereLink(site, page)} className="cs-row-photo" tabIndex={-1} aria-hidden><Img photo={page.hero} /></Link>
      <div>
        <h3><Link to={hereLink(site, page)}>{p.name}</Link></h3>
        <p className="cs-row-line">{page.line}. {p.locality}.</p>
        <dl><div><dt>Homes</dt><dd>{p.configurations.join(' and ')}</dd></div><div><dt>From</dt><dd>{formatINR(p.startingPrice)}</dd></div><div><dt>Keys</dt><dd>{p.possession}</dd></div></dl>
        <Link to={hereLink(site, page)} className="cs-btn">See {p.name}<ArrowRight aria-hidden /></Link>
      </div>
    </article>
  );
}

export function ClientSiteProject() {
  const { client, project } = useParams(), site = CLIENT_SITES.find((s) => s.slug === client), page = site?.pages.find((p) => p.slug === project);
  const q = useProject(page?.projectId ?? '');
  if (!site || !page) return <NotHere />;
  const p = q.data, other = site.pages.find((x) => x !== page);
  if (!p) return <Shell site={site} page={page}><Waiting failed={q.error} /></Shell>;
  return (
    <Shell site={site} page={page}>
      <section className="cs-in cs-top">
        <h1>{p.name}</h1>
        <p>{page.line}. {p.locality}, {p.city}.</p>
      </section>
      <div className="cs-in"><div className="cs-cover"><Img photo={page.hero} eager />
        <dl><div><dt>From</dt><dd>{formatINR(p.startingPrice)}</dd></div><div><dt>Homes left</dt><dd>{formatCount(available(p))}</dd></div><div><dt>Keys</dt><dd>{p.possession}</dd></div></dl></div></div>
      <section className="cs-in cs-gap" aria-labelledby="homes-h">
        <h2 id="homes-h">Homes and prices</h2>
        <ul className="cs-homes">{p.unitTypes.map((u) => (
          <li key={u.id}>
            <h3>{u.configuration}</h3>
            <p>{formatCount(u.carpetSqft)} sq ft carpet</p>
            <p className="cs-price">from {formatINR(u.price)}</p>
            <p>{u.available ? `${formatCount(u.available)} of ${formatCount(u.total)} left` : 'Sold out'}</p>
          </li>))}</ul>
      </section>
      <section className="cs-dark" aria-labelledby="life-h">
        <div className="cs-in cs-about">
          <div><h2 id="life-h">What you get besides the home</h2><p>{page.about}</p></div>
          <ul>{p.amenities.map((a) => <li key={a}>{a}</li>)}</ul>
        </div>
        <div className="cs-in cs-photos">{page.photos.map((ph) => <Img key={ph.src} photo={ph} />)}</div>
      </section>
      <section id="enquire" className="cs-in cs-gap cs-enquire" aria-labelledby="enquire-h">
        <div>
          <h2 id="enquire-h">Visit {p.name}</h2>
          <p>Leave your number and choose a day. The sales team calls to confirm the time.</p>
          {other && <p className="cs-other">Looking for something else? <OtherLink site={site} page={other} /></p>}
        </div>
        <Enquiry p={p} team={site.name} />
      </section>
    </Shell>
  );
}
const OtherLink = ({ site, page }: { site: ClientSite; page: SitePage }) => { const p = useProject(page.projectId).data; return <Link to={hereLink(site, page)}>See {p?.name ?? 'the other project'}</Link>; };

const CSS = `
.cs { --side: max(clamp(1rem, 4vw, 2.5rem), calc((100% - 76rem) / 2 + 2.5rem)); --deep: #0f3d2e; --mid: #4f8a70; --mist: #eaf1ed; --sun: #f5b72e; --soft: #47594f;
  --fms-accent: #0f3d2e; --fms-accent-hover: #185640; --fms-on-accent: #fff; --fms-ring: #0f3d2e;
  font-family: 'Archivo Variable', system-ui, sans-serif; background: #fff; color: #14231c; min-height: 100dvh; overflow-x: clip; }
.cs-in { width: 100%; max-width: 76rem; margin-inline: auto; padding-inline: clamp(1rem, 4vw, 2.5rem); }
.cs-gap { padding-block: clamp(3.5rem, 9vw, 7rem); }
.cs h1, .cs h2, .cs .cs-row h3, .cs .cs-homes h3 { font-stretch: 112%; font-weight: 680; letter-spacing: -.025em; line-height: 1.04; text-wrap: balance; }
.cs h1 { font-size: clamp(2.4rem, 5.6vw, 4.5rem); }
.cs h2 { font-size: clamp(1.9rem, 4vw, 3.1rem); }
/* The enquiry form brings its own small heading and the CRM's button colour. */
.cs .cs-enquire > :last-child h2 { font-size: 1.3rem; letter-spacing: -.01em; }
.cs-enquire button[type=submit] { background: var(--deep); } .cs-enquire button[type=submit]:hover { background: #185640; }
.cs-strip { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .25rem 1.5rem; padding: .5rem var(--side); background: #14231c; color: #cfdcd5; font-size: .82rem; }
.cs-strip span { display: flex; flex-wrap: wrap; gap: 0 1.25rem; }
.cs-strip button, .cs-strip a { display: inline-flex; align-items: center; gap: .4rem; min-height: 2rem; color: #fff; font-weight: 600; text-decoration: underline; text-underline-offset: 3px; }
.cs-strip svg { width: .95rem; height: .95rem; }
.cs-bar { position: sticky; top: 0; z-index: 20; display: flex; align-items: center; gap: 1rem 2rem; padding: .8rem var(--side); background: #fff; border-bottom: 1px solid #dbe5e0; }
.cs-name { display: inline-flex; align-items: center; gap: .6rem; margin-right: auto; font-weight: 700; font-stretch: 108%; letter-spacing: -.01em; color: var(--deep); }
.cs-mark { width: 2.1rem; height: 1.5rem; flex: none; }
.cs-bar nav { display: flex; gap: 1.6rem; font-weight: 550; }
.cs-bar nav a { padding-block: .5rem; border-bottom: 2px solid transparent; }
.cs-bar nav a:hover, .cs-bar nav a[aria-current] { border-color: var(--sun); }
.cs-btn { display: inline-flex; align-items: center; justify-content: center; gap: .55rem; min-height: 2.9rem; padding: 0 1.35rem; border-radius: 10px; background: var(--sun); color: #14231c; font-weight: 680; white-space: nowrap; transition: background-color .2s; }
.cs-btn:hover { background: #ffc94f; }
.cs-btn svg { width: 1.1rem; height: 1.1rem; }
.cs-btn-dark { background: var(--deep); color: #fff; }
.cs-btn-dark:hover { background: #185640; }
.cs a:focus-visible, .cs-strip button:focus-visible { outline: 3px solid var(--sun); outline-offset: 3px; border-radius: 4px; }
.cs-hero { position: relative; display: flex; align-items: center; min-height: min(44rem, 82svh); background: linear-gradient(180deg, #dbe3ee 0%, var(--mist) 70%); overflow: hidden; }
.cs-hero-text { position: relative; z-index: 2; padding-block: 3rem 11rem; }
.cs-hero-text > * { max-width: 34rem; }
.cs-hero-text p { margin-block: 1.4rem 2rem; font-size: 1.2rem; line-height: 1.55; color: var(--soft); max-width: 29rem; }
.cs-hero-photo { position: absolute; inset: 0 0 0 auto; width: 52%; height: 100%; object-fit: cover; object-position: 70% 40%; clip-path: polygon(22% 0, 100% 0, 100% 100%, 0 100%); }
.cs-ridges { position: absolute; z-index: 1; inset: auto 0 -1px; width: 100%; height: clamp(6rem, 17vw, 13rem); }
.cs-projects { background: var(--deep); color: #fff; padding-block: clamp(3rem, 7vw, 5.5rem) clamp(3.5rem, 9vw, 7rem); }
.cs-row { display: grid; gap: clamp(1.5rem, 4vw, 4rem); align-items: center; margin-top: clamp(2.5rem, 6vw, 5rem); }
.cs-row-photo { display: block; overflow: hidden; border-radius: 14px; aspect-ratio: 16 / 10; }
.cs-row-photo img { width: 100%; height: 100%; object-fit: cover; object-position: 50% 35%; transition: transform .7s cubic-bezier(.2,.8,.2,1); }
.cs-row-photo:hover img { transform: scale(1.04); }
.cs .cs-row h3 { font-size: clamp(1.8rem, 3.4vw, 2.7rem); }
.cs-row-line { margin-top: .8rem; font-size: 1.08rem; line-height: 1.5; color: #c6d8cf; }
.cs-row dl, .cs-cover dl { display: flex; flex-wrap: wrap; gap: 1rem 2.4rem; }
.cs-row dl { margin-block: 1.6rem 1.9rem; }
.cs-row dt { font-size: .85rem; color: #a9c6b8; }
.cs-row dd { margin-top: .15rem; font-size: 1.2rem; font-weight: 640; }
.cs-top { padding-block: clamp(2.2rem, 6vw, 4.5rem) clamp(1.5rem, 3vw, 2.4rem); }
.cs-top p { margin-top: 1rem; font-size: 1.2rem; line-height: 1.5; color: var(--soft); }
.cs-cover { position: relative; }
.cs-cover img { width: 100%; height: clamp(17rem, 58vw, 36rem); object-fit: cover; object-position: 50% 32%; border-radius: 14px; }
.cs-cover dl { position: absolute; left: 0; bottom: 0; padding: 1.3rem 2.2rem 0 0; background: #fff; border-top-right-radius: 14px; }
.cs-cover dt { font-size: .9rem; color: var(--soft); }
.cs-cover dd { font-size: clamp(1.4rem, 2.6vw, 2.1rem); font-weight: 680; font-stretch: 108%; letter-spacing: -.02em; }
.cs-homes { display: grid; margin-top: 2.2rem; border-top: 2px solid var(--deep); }
.cs-homes li { display: grid; gap: .3rem 2rem; align-items: baseline; padding-block: 1.6rem; border-bottom: 1px solid #cfdcd5; color: var(--soft); }
.cs .cs-homes h3 { font-size: 2rem; color: #14231c; }
.cs-homes .cs-price { font-size: 1.5rem; font-weight: 660; color: #14231c; }
.cs-dark { background: var(--deep); color: #fff; padding-block: clamp(3.5rem, 8vw, 6.5rem); }
.cs-about { display: grid; gap: 2rem clamp(2rem, 6vw, 6rem); }
.cs-about p { margin-top: 1.3rem; font-size: 1.12rem; line-height: 1.6; color: #c6d8cf; max-width: 36rem; }
.cs-about li { padding-block: .85rem; border-bottom: 1px solid rgb(255 255 255 / .2); font-size: 1.12rem; font-weight: 560; }
.cs-photos { display: grid; gap: 1rem; margin-top: clamp(2.5rem, 6vw, 4.5rem); }
.cs-photos img { width: 100%; height: 100%; aspect-ratio: 4 / 3; object-fit: cover; border-radius: 14px; }
.cs-enquire { display: grid; gap: 2.5rem clamp(2rem, 6vw, 6rem); align-items: start; scroll-margin-top: 4rem; }
.cs-enquire > div > p { margin-top: 1.1rem; font-size: 1.12rem; line-height: 1.6; color: var(--soft); max-width: 30rem; }
.cs-other a { font-weight: 650; color: var(--deep); text-decoration: underline; text-underline-offset: 4px; }
.cs-pick { margin-top: 1.8rem; display: grid; gap: .7rem; max-width: 26rem; }
.cs-pick legend { margin-bottom: .6rem; font-weight: 640; }
.cs-pick label { display: flex; align-items: center; gap: .9rem; padding: .9rem 1.1rem; border: 1.5px solid #cfdcd5; border-radius: 10px; cursor: pointer; }
.cs-pick label:has(input:checked) { border-color: var(--deep); background: var(--mist); }
.cs-pick label:has(input:focus-visible) { outline: 3px solid var(--sun); outline-offset: 2px; }
.cs-pick input { width: 1.15rem; height: 1.15rem; accent-color: var(--deep); }
.cs-pick b { display: block; font-weight: 660; }
.cs-pick span { color: var(--soft); } .cs-pick b { color: #14231c; }
.cs-foot { padding: 2.5rem var(--side); background: var(--mist); color: var(--soft); font-size: .92rem; line-height: 1.6; }
.cs-foot ul { margin-block: .9rem; }
@media (min-width: 800px) {
  .cs-row { grid-template-columns: 1.25fr 1fr; } .cs-row:nth-of-type(even) { grid-template-columns: 1fr 1.25fr; } .cs-row:nth-of-type(even) .cs-row-photo { order: 2; }
  .cs-homes li { grid-template-columns: 1.1fr 1.2fr 1.2fr 1fr; } .cs-homes li p:last-child { text-align: right; }
  .cs-about { grid-template-columns: 1.15fr 1fr; } .cs-photos { grid-template-columns: repeat(3, 1fr); }
  .cs-enquire { grid-template-columns: 1fr 1.05fr; }
}
@media (max-width: 799px) {
  .cs-bar { flex-wrap: wrap; gap: .6rem; } .cs-bar nav { order: 3; width: 100%; margin-top: -.4rem; font-size: .95rem; } .cs-bar .cs-name { font-size: .95rem; gap: .45rem; } .cs-bar .cs-btn { min-height: 2.6rem; padding-inline: .85rem; font-size: .9rem; }
  .cs-hero { flex-direction: column; align-items: stretch; min-height: 0; } .cs-hero-text { padding-block: 2.5rem 1.5rem; }
  .cs-hero-photo { position: static; width: 100%; height: 19rem; clip-path: none; }
  .cs-cover dl { position: static; padding: 1.2rem 0 0; }
}
@media (prefers-reduced-motion: reduce) { .cs * { transition: none !important; } }
`;
