'use client';
/**
 * The small page behind "Book a visit" in our WhatsApp messages and e-mails. The link is personal: the page greets the
 * customer, shows the free times of the next 7 days and books, or moves the visit they have, in two taps. An old link, or "Not you?", gives the usual form.
 */
import { useCallback, useEffect, useState } from 'react';
import { env } from '@/lib/env';
import { answerText, byDay, EnquiryForm, failText, SHARED_CSS, TOO_MANY, type VisitMode, type VisitSlot } from '../landing/shared';

type Project = { id: string; name: string; locality: string; city: string; photoUrl: string | null; photoNote: string | null; homes: string[] };
type Coming = { project: string; label: string; calendar?: string; canMove?: boolean };
type Opened = { result: 'unknown' } | { result: 'expired'; project: Project }
  | { result: 'ok'; project: Project; firstName: string; phoneEnd: string; slots: VisitSlot[]; visit: Coming | null; gone?: string | null };
type Booked = { result: string; text: string; slot?: VisitSlot; slots?: VisitSlot[]; visit?: Coming; messaged?: boolean };

async function post<T>(path: string, body: object): Promise<T> {
  const res = await fetch(`${env.apiUrl}/visit/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (res.status === 429) throw new Error(TOO_MANY);
  const json = await res.json().catch(() => null) as { data?: T; error?: { message?: string } } | null;
  if (!res.ok || !json?.data) throw new Error(json?.error?.message ?? 'Something went wrong. Try again in a moment.');
  return json.data;
}

export function VisitPage({ code }: { code: string }) {
  const [page, setPage] = useState<Opened | null>(null);
  const [error, setError] = useState('');
  const [someoneElse, setSomeoneElse] = useState(false);
  const load = useCallback(() => {
    setError('');
    post<Opened>('open', { code }).then(setPage, (e: unknown) => setError(failText(e).replace('send again', 'try again')));
  }, [code]);
  useEffect(load, [load]);

  const project = page && page.result !== 'unknown' ? page.project : null;
  return (
    <main className="vp">
      <style>{SHARED_CSS + CSS}</style>
      <div className="vp-card">
        {project?.photoUrl && <img className="vp-photo" src={project.photoUrl} alt="" width={1200} height={628} fetchPriority="high" />}
        <div className="vp-body">
          {error && !page ? (
            <div role="alert">
              <h1>The page did not load</h1>
              <p className="mt-2">{error}</p>
              <button type="button" className="lf-submit mt-6" onClick={load}>Try again</button>
            </div>
          ) : !page ? <p role="status" className="lf-muted">Finding free times…</p>
          : !project ? (
            <>
              <h1>This link doesn’t work</h1>
              <p className="mt-2">Open it again from your WhatsApp message or e-mail. If it still doesn’t work, reply to that message and our team will book your visit.</p>
            </>
          ) : (
            <>
              <p className="lf-muted text-sm">{[project.locality, project.city].filter(Boolean).join(', ')}</p>
              <h1>Visit {project.name}</h1>
              {page.result === 'ok' && !someoneElse
                ? <Times code={code} page={page} onSomeoneElse={() => setSomeoneElse(true)} />
                : <OtherPerson project={project} old={page.result === 'expired'} />}
              {project.photoNote && <p className="lf-muted mt-5 text-sm">{project.photoNote}</p>}
            </>
          )}
        </div>
      </div>
    </main>
  );
}

function OtherPerson({ project, old }: { project: Project; old: boolean }) {
  const [home, setHome] = useState('Not sure yet');
  const [visit, setVisit] = useState<VisitMode>('visit');
  return (
    <>
      <p className="mb-6 mt-1">{old ? 'Your link is more than 30 days old, so please tell us who you are.' : 'Tell us who is coming.'}</p>
      <EnquiryForm project={project} home={home} setHome={setHome} visit={visit} setVisit={setVisit} />
    </>
  );
}

function Times({ code, page, onSomeoneElse }: { code: string; page: Extract<Opened, { result: 'ok' }>; onSomeoneElse: () => void }) {
  const [slots, setSlots] = useState(page.slots);
  const [coming, setComing] = useState(page.visit);
  const [day, setDay] = useState('');
  const [slotId, setSlotId] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<Booked | null>(null);

  const days = byDay(slots);
  const open = days.find(([d]) => d === day) ?? days[0];
  const slot = slots.find((s) => s.id === slotId);
  const moving = coming?.canMove === true;

  const book = async () => {
    if (!slot) return;
    setSending(true); setError('');
    try {
      const a = await post<Booked>(moving ? 'move' : 'book', { code, slot: slot.id });
      if (a.result === 'has_visit' && a.visit) setComing(a.visit);
      else if (a.result === 'booked' || a.result === 'not_a_fit') setDone(a);
      else { if (a.slots) setSlots(a.slots); setSlotId(''); setError(answerText(a)); }
    } catch (e) { setError(failText(e)); }
    setSending(false);
  };

  if (done) return (
    <div role="status" className="mt-6">
      <svg viewBox="0 0 52 52" className="lf-check size-14" aria-hidden><circle cx="26" cy="26" r="24" /><path d="M15 27l7 7 15-16" /></svg>
      {done.slot ? <><h2 className="mt-4">See you soon, {page.firstName}.</h2>
        <p className="mt-2">Your visit is {moving ? 'moved to' : 'booked for'} {done.slot.label}. Our team will show you around.{done.messaged ? ' The details are on their way to your WhatsApp.' : ''}</p></>
        : <p className="mt-4">{done.text}</p>}
    </div>
  );
  if (coming && !moving) return (
    <div role="status" className="mt-4">
      <h2>{coming.calendar ? `Your visit is booked, ${page.firstName}` : 'You already have a visit booked'}</h2>
      <p className="mt-2">{coming.project}, {coming.label}.</p>
      {coming.calendar && <a className="lf-submit mt-5" href={coming.calendar} target="_blank" rel="noreferrer">Add to Google Calendar</a>}
      <p className="mt-4">To change it, reply RESCHEDULE on WhatsApp.</p>
      <button type="button" className="vp-link mt-4" onClick={onSomeoneElse}>Book for someone else</button>
    </div>
  );
  const booked = coming && (
    <div className="mt-4">
      <h2>Your visit is booked, {page.firstName}</h2>
      <p className="mt-2">{coming.label}. <a className="vp-link" href={coming.calendar} target="_blank" rel="noreferrer">Add to Google Calendar</a></p>
    </div>
  );
  if (!open && page.gone) return <>{booked}<p className="mt-4">{page.gone}</p></>;
  if (!open && booked) return <>{booked}<p className="mt-4">No other time is free this week. To change your visit, reply to our WhatsApp message.</p></>;
  if (!open) return (
    <div className="mt-2">
      <p>Hi {page.firstName}, all visit times this week are taken. Our team will call you to fix one.</p>
      {error && <p role="alert" className="lf-alert mt-4">{error}</p>}
    </div>
  );
  return (
    <>
      {booked ? <>{booked}<h2 className="mt-6">Need another time?</h2></> : <p className="mt-1">Hi {page.firstName}, which day suits you?</p>}
      <fieldset className="vp-days">
        <legend className="sr-only">Day</legend>
        {days.map(([d]) => {
          const [week, date, month] = d.split(' ');
          return <label key={d}><input type="radio" name="vp-day" aria-label={d} checked={d === open[0]} onChange={() => { setDay(d); setSlotId(''); }} />
            <span>{week}</span><b>{date}</b><span>{month}</span></label>;
        })}
      </fieldset>
      <fieldset className="vp-times">
        <legend className="sr-only">Time on {open[0]}</legend>
        {open[1].map((s) => <label key={s.id}><input type="radio" name="vp-time" aria-label={s.label} checked={s.id === slotId} onChange={() => { setSlotId(s.id); setError(''); }} />{s.label.split(', ')[1]}</label>)}
      </fieldset>
      <p className="lf-muted mt-4 text-sm">{moving ? 'The visit is' : 'We book it'} for the number ending {page.phoneEnd}. <button type="button" className="vp-link" onClick={onSomeoneElse}>Not you?</button></p>
      <div className="vp-go">
        {error && <p role="alert" className="lf-alert mb-3">{error}</p>}
        <button type="button" className="lf-submit" disabled={!slot || sending} onClick={book}>
          {sending ? <><span className="lf-spinner" aria-hidden />{moving ? 'Moving…' : 'Booking…'}</> : slot ? `${moving ? 'Move to' : 'Book'} ${slot.label}` : moving ? 'Pick a new time' : 'Pick a time'}
        </button>
      </div>
    </>
  );
}

const CSS = `
.vp { --lf-paper: #ffffff; --lf-ink: #024873; --lf-muted: #52626d; --lf-line: #c0ced7; --lf-field: #f3f8fc; --lf-accent: #001d55; --lf-on-accent: #ffffff; --lf-radius: 12px; --lf-btn-radius: 14px;
  min-height: 100dvh; background: #fff; color: #0d2740; color-scheme: light; font-size: 1rem; line-height: 1.5; }
.vp h1 { font-size: 1.65rem; line-height: 1.2; font-weight: 700; letter-spacing: -.01em; color: #001d55; text-wrap: balance; }
.vp h2 { font-size: 1.3rem; line-height: 1.3; font-weight: 700; color: #001d55; text-wrap: balance; }
.vp-photo { display: block; width: 100%; height: 30dvh; min-height: 170px; max-height: 280px; object-fit: cover; background: #dbe5ec; }
.vp-body { padding: 1.25rem 1.25rem 2rem; }
.vp-days { min-width: 0; display: flex; gap: .5rem; margin: 1rem -1.25rem 1.25rem; padding: 3px 1.25rem; overflow-x: auto; scrollbar-width: none; }
.vp-days label, .vp-times label { position: relative; cursor: pointer; border: 1px solid var(--lf-line); border-radius: 12px; text-align: center; transition: background-color .15s, color .15s, border-color .15s; }
.vp-days label { flex: 1 0 3.6rem; display: flex; flex-direction: column; padding: .5rem 0; font-size: .8rem; line-height: 1.3; }
.vp-days b { font-size: 1.2rem; }
.vp-times { display: grid; grid-template-columns: repeat(3, 1fr); gap: .5rem; }
.vp-times label { display: grid; place-items: center; min-height: 3rem; font-weight: 600; }
.vp-days input, .vp-times input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
.vp-days label:hover, .vp-times label:hover { border-color: var(--lf-ink); }
.vp-days label:has(input:checked), .vp-times label:has(input:checked) { background: var(--lf-ink); border-color: var(--lf-ink); color: #fff; }
.vp-days label:has(input:focus-visible), .vp-times label:has(input:focus-visible), .vp button:focus-visible { outline: 2px solid var(--lf-ink); outline-offset: 2px; }
.vp-link { text-decoration: underline; text-underline-offset: 3px; color: var(--lf-ink); min-height: 1.5rem; }
.vp-go { position: sticky; bottom: 0; margin: 1rem -1.25rem 0; padding: .75rem 1.25rem 1rem; background: #fff; }
.vp .lf-submit:disabled { cursor: default; }
@media (min-width: 900px) {
  .vp { display: grid; place-items: center; padding: 2rem; background: #f3f8fc; }
  .vp-card { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; width: 100%; max-width: 60rem; background: #fff; border: 1px solid #dbe5ec; border-radius: 20px; overflow: hidden; }
  .vp-card:not(:has(.vp-photo)) { max-width: 32rem; }
  .vp-photo { height: 100%; max-height: none; min-height: 34rem; }
  .vp-body { padding: 2.25rem 2.25rem 2rem; }
  .vp-days { margin-inline: -3px; padding-inline: 3px; flex-wrap: wrap; } .vp-go { position: static; margin-inline: 0; padding-inline: 0; }
}
@media (prefers-reduced-motion: reduce) { .vp-days label, .vp-times label { transition: none; } }
`;
