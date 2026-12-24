import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { VisitPage } from './VisitPage';
import { SLOTS } from '../landing/testApi';

const CODE = 'a'.repeat(32);
const project = { id: '00000000-0000-0000-0000-0000000000a2', name: 'Saffron Square', locality: 'Ulwe', city: 'Navi Mumbai', photoUrl: 'https://x.example/p.jpg', photoNote: 'Demo project, not for sale.', homes: ['2 BHK'] };
const OPEN = { result: 'ok', project, firstName: 'Rohan', phoneEnd: '43', slots: SLOTS, visit: null };

/** Each address answers with its next prepared answer; the last one repeats. A number is an HTTP error. */
function api(answers: Record<string, (object | number)[]>) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    void init;
    const list = answers[Object.keys(answers).find((k) => url.endsWith(k))!]!;
    const a = list.length > 1 ? list.shift()! : list[0]!;
    if (a === 0) throw new Error('Failed to fetch');
    return typeof a === 'number' ? new Response('{}', { status: a }) : new Response(JSON.stringify({ success: true, data: a }), { status: 200 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
const pick = async (time: string) => userEvent.click(await screen.findByRole('radio', { name: time }));

afterEach(() => { vi.unstubAllGlobals(); });

describe('VisitPage', () => {
  it('greets the customer and books in two taps, with the code only in the request body', async () => {
    const fetchMock = api({ '/visit/open': [OPEN], '/visit/book': [{ result: 'booked', slot: SLOTS[2], text: '', messaged: true }] });
    render(<VisitPage code={CODE} />);
    expect(await screen.findByText('Hi Rohan, which day suits you?')).toBeTruthy();
    expect(screen.getByText('Demo project, not for sale.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Pick a time' }) as HTMLButtonElement).disabled).toBe(true);
    await pick('Sun 27 Dec');
    await pick('Sun 27 Dec, 10 AM');
    await userEvent.click(screen.getByRole('button', { name: 'Book Sun 27 Dec, 10 AM' }));
    expect(await screen.findByText(/Your visit is booked for Sun 27 Dec, 10 AM/)).toBeTruthy();
    expect(screen.getByText(/on their way to your WhatsApp/)).toBeTruthy();
    expect(JSON.parse(String(fetchMock.mock.calls[1]![1]!.body))).toEqual({ code: CODE, slot: SLOTS[2]!.id });
    expect(fetchMock.mock.calls.every(([u]) => !u.includes(CODE))).toBe(true);
  });

  it('does not promise a WhatsApp that was not sent', async () => {
    api({ '/visit/open': [OPEN], '/visit/book': [{ result: 'booked', slot: SLOTS[0], text: '', messaged: false }] });
    render(<VisitPage code={CODE} />);
    await pick(SLOTS[0]!.label);
    await userEvent.click(screen.getByRole('button', { name: /^Book / }));
    expect(await screen.findByText(/See you soon/)).toBeTruthy();
    expect(screen.queryByText(/WhatsApp/)).toBeNull();
  });

  it('offers the other times when one was just taken', async () => {
    api({ '/visit/open': [OPEN], '/visit/book': [{ result: 'slot_full', text: 'Sorry, Sat 26 Dec, 11 AM was just taken. Free times:\n1. x', slots: SLOTS.slice(1) }] });
    render(<VisitPage code={CODE} />);
    await pick(SLOTS[0]!.label);
    await userEvent.click(screen.getByRole('button', { name: /^Book / }));
    expect((await screen.findByRole('alert')).textContent).toBe('Sorry, Sat 26 Dec, 11 AM was just taken. Pick another time.');
    expect(screen.queryByRole('radio', { name: SLOTS[0]!.label })).toBeNull();
    expect(screen.getByRole('button', { name: 'Pick a time' })).toBeTruthy();
  });

  it('shows the visit they already have, on opening and on booking', async () => {
    const visit = { project: 'Altair Sky', label: 'Mon 28 Dec, 2 PM' };
    api({ '/visit/open': [{ ...OPEN, visit: { ...visit, calendar: 'https://calendar.google.com/calendar/render?x=1' } }] });
    const first = render(<VisitPage code={CODE} />);
    expect(await screen.findByText('Altair Sky, Mon 28 Dec, 2 PM.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Add to Google Calendar' }).getAttribute('href')).toBe('https://calendar.google.com/calendar/render?x=1');
    first.unmount();
    api({ '/visit/open': [OPEN], '/visit/book': [{ result: 'has_visit', visit }] });
    render(<VisitPage code={CODE} />);
    await pick(SLOTS[0]!.label);
    await userEvent.click(screen.getByRole('button', { name: /^Book / }));
    expect(await screen.findByText(/reply RESCHEDULE/)).toBeTruthy();
  });

  it('moves the visit they have, and keeps it when the time was just taken', async () => {
    const visit = { project: 'Saffron Square', label: 'Mon 28 Dec, 2 PM', calendar: 'https://calendar.google.com/x', canMove: true };
    const fetchMock = api({ '/visit/open': [{ ...OPEN, visit }], '/visit/move': [{ result: 'slot_full', text: 'Sorry, Sat 26 Dec, 11 AM was just taken. Free times:\n1. x', slots: SLOTS.slice(1) },
      { result: 'booked', slot: SLOTS[2], text: '', messaged: true }] });
    render(<VisitPage code={CODE} />);
    expect(await screen.findByText('Your visit is booked, Rohan')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Add to Google Calendar' })).toBeTruthy();
    await pick(SLOTS[0]!.label);
    await userEvent.click(screen.getByRole('button', { name: `Move to ${SLOTS[0]!.label}` }));
    expect((await screen.findByRole('alert')).textContent).toContain('was just taken');
    expect(screen.getByText('Your visit is booked, Rohan')).toBeTruthy();
    await pick('Sun 27 Dec');
    await pick('Sun 27 Dec, 10 AM');
    await userEvent.click(screen.getByRole('button', { name: 'Move to Sun 27 Dec, 10 AM' }));
    expect(await screen.findByText(/Your visit is moved to Sun 27 Dec, 10 AM/)).toBeTruthy();
    expect(JSON.parse(String(fetchMock.mock.calls.at(-1)![1]!.body))).toEqual({ code: CODE, slot: SLOTS[2]!.id });
  });

  it('says so when no time is free', async () => {
    api({ '/visit/open': [{ ...OPEN, slots: [] }] });
    render(<VisitPage code={CODE} />);
    expect(await screen.findByText(/Our team will call you to fix one/)).toBeTruthy();
  });

  it('gives the normal form for an old link and for "Not you?"', async () => {
    api({ '/visit/open': [{ result: 'expired', project }], '/slots': [{ slots: SLOTS }] });
    const first = render(<VisitPage code={CODE} />);
    expect(await screen.findByLabelText('Full name')).toBeTruthy();
    first.unmount();
    api({ '/visit/open': [OPEN], '/slots': [{ slots: SLOTS }] });
    render(<VisitPage code={CODE} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Not you?' }));
    expect(screen.getByLabelText('Mobile number')).toBeTruthy();
    expect(screen.queryByText(/Rohan/)).toBeNull();
  });

  it('explains an unknown link, and tries again after a lost connection', async () => {
    api({ '/visit/open': [0, { result: 'unknown' }] });
    render(<VisitPage code="x" />);
    expect(await screen.findByText('No connection. Check your internet and try again.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('This link doesn’t work')).toBeTruthy();
  });
});
