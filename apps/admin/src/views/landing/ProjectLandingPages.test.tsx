import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SaffronLandingPage, PROJECT as SAFFRON } from './SaffronLandingPage';
import { KarnalaLandingPage, PROJECT as KARNALA } from './KarnalaLandingPage';
import { AltairLandingPage, PROJECT as ALTAIR } from './AltairLandingPage';
import { BOOKED, SLOTS, landingApi } from './testApi';

beforeAll(() => {
  // jsdom has no modal dialogs or smooth scrolling.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
  Element.prototype.scrollIntoView ??= () => {};
});
afterEach(() => vi.unstubAllGlobals());

const fill = async (name: string, phone: string) => {
  await userEvent.type(screen.getByLabelText('Full name'), name);
  await userEvent.type(screen.getByLabelText('Mobile number'), phone);
  await userEvent.click(screen.getByRole('checkbox'));
};

/** The chat pauses before each answer. */
const SLOW = { timeout: 3000 };

describe('project landing pages', () => {
  it('Saffron Square: a home card opens the panel with that home and asks for prices', async () => {
    const { fetchMock, posted } = landingApi();
    render(<SaffronLandingPage />);
    await userEvent.click(screen.getByRole('button', { name: 'Ask for the 3 BHK price' }));
    await userEvent.click(screen.getByRole('button', { name: 'Send me the prices' }));
    expect(screen.getByText('Enter a 10-digit mobile number.')).toBeTruthy();
    expect(fetchMock.mock.calls.every(([u]) => u.endsWith('/slots'))).toBe(true);
    await fill('Asha Rao', '98200 12345');
    await userEvent.click(screen.getByRole('button', { name: 'Send me the prices' }));
    expect(await screen.findByText('Thank you, Asha.')).toBeTruthy();
    expect(posted(`/landing/${SAFFRON.id}`)).toEqual([expect.objectContaining({ name: 'Asha Rao', phone: '+919820012345', message: expect.stringContaining('Home: 3 BHK. Site visit: Just send the prices.') })]);
  });

  it('Karnala Ridge: the villa picked in the detail view goes with a booking at a free time', async () => {
    const { posted } = landingApi();
    render(<KarnalaLandingPage />);
    await userEvent.click(screen.getByRole('button', { name: 'The Ridge', pressed: false }));
    await userEvent.click(screen.getByRole('tab', { name: 'Price' }));
    expect(screen.getByText('From ₹4.9 Cr')).toBeTruthy();
    await userEvent.click(screen.getAllByRole('button', { name: 'Call me back' }).at(-1)!);
    // At once, not after a delay: a late jump would take the cursor from a customer who is already typing.
    expect(document.activeElement).toBe(screen.getByLabelText('Full name'));
    await userEvent.selectOptions(screen.getByLabelText('Country code'), '+44');
    await fill('Neel Shah', '07700 900123');
    await userEvent.click(screen.getByRole('button', { name: 'Book my visit' }));
    expect(screen.getByText('Pick a time for your visit.')).toBeTruthy();
    await userEvent.click(await screen.findByRole('radio', { name: 'Sat 26 Dec, 11 AM' }));
    await userEvent.click(screen.getByRole('button', { name: 'Book my visit' }));
    expect(await screen.findByText('See you soon, Neel.')).toBeTruthy();
    expect(screen.getByText('Your visit is booked for Sat 26 Dec, 11 AM.')).toBeTruthy();
    expect(posted(`/landing/${KARNALA.id}/book`)).toEqual([{ name: 'Neel Shah', phone: '+447700900123', slot: SLOTS[0]!.id, home: 'The Ridge' }]);
  });

  it('Altair: a time taken meanwhile shows the fresh free times, and the next pick books', async () => {
    const { fetchMock, posted } = landingApi(
      { result: 'slot_full', slots: [SLOTS[2]], text: 'Sorry, Sat 26 Dec, 11 AM was just taken. Free times:\n1. Sun 27 Dec, 10 AM\nReply with a number.' }, BOOKED);
    render(<AltairLandingPage />);
    expect(screen.getByRole('img', { name: /Floor plan of the penthouse/ })).toBeTruthy();
    await userEvent.click(screen.getAllByRole('button', { name: 'Book a private viewing' })[0]!);
    await fill('Meera Iyer', '9820012345');
    await userEvent.click(await screen.findByRole('radio', { name: 'Sat 26 Dec, 11 AM' }));
    await userEvent.click(screen.getByRole('button', { name: 'Book my visit' }));
    // CI runners are slow: wait longer than the default second, and show what the form said if it differs.
    expect((await screen.findByRole('alert', {}, { timeout: 4000, onTimeout: () => new Error(`No alert. Panel: ${document.querySelector('dialog')?.textContent} Calls: ${JSON.stringify(fetchMock.mock.calls.map(([u]) => u))}`) })).textContent).toBe('Sorry, Sat 26 Dec, 11 AM was just taken. Pick another time.');
    expect(screen.queryByRole('radio', { name: 'Sat 26 Dec, 11 AM' })).toBeNull();
    await userEvent.click(screen.getByRole('radio', { name: 'Sun 27 Dec, 10 AM' }));
    await userEvent.click(screen.getByRole('button', { name: 'Book my visit' }));
    expect(await screen.findByText('See you soon, Meera.', {}, { timeout: 4000 })).toBeTruthy();
    expect(posted(`/landing/${ALTAIR.id}/book`).map((b) => b.slot)).toEqual([SLOTS[0]!.id, SLOTS[2]!.id]);
    expect(posted(`/landing/${ALTAIR.id}/book`)[0]).toMatchObject({ home: 'Duplex Penthouse' });
  });

  it('the chat answers from the project facts and books a visit in the chat', async () => {
    const { posted } = landingApi();
    render(<SaffronLandingPage />);
    await userEvent.click(screen.getByRole('button', { name: 'Chat with us' }));
    const ask = async (q: string) => { await userEvent.type(screen.getByLabelText('Your question'), q); await userEvent.click(screen.getByRole('button', { name: 'Send' })); };
    await ask('Any home loan offers?');
    expect(await screen.findByText(/our sales team answers those/, {}, SLOW)).toBeTruthy();
    await ask('What is the price of 2 BHK?');
    expect(await screen.findByText(/2 BHK: 650 sq ft carpet, from ₹/, {}, SLOW)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Sat 26 Dec, 11 AM' }));
    await userEvent.type(screen.getByLabelText('Your name'), 'Asha Rao');
    await userEvent.type(screen.getByLabelText('Your mobile number'), '98200 12345');
    await userEvent.type(screen.getByLabelText(/Your e-mail/), 'asha@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Book Sat 26 Dec, 11 AM' }));
    expect(await screen.findByText(/booked for Sat 26 Dec, 11 AM\. See you there! The confirmation is on its way to your WhatsApp and e-mail\./)).toBeTruthy();
    expect(posted(`/landing/${SAFFRON.id}/book`)).toEqual([{ name: 'Asha Rao', phone: '+919820012345', email: 'asha@example.com', slot: SLOTS[0]!.id }]);
  });

  it.each(['when i can visit the site?', 'today at 5 PM'])('the chat answers "%s" with the free times, also after a booking', async (q) => {
    const { posted } = landingApi();
    render(<SaffronLandingPage />);
    await userEvent.click(screen.getByRole('button', { name: 'Chat with us' }));
    const ask = async () => { await userEvent.type(screen.getByLabelText('Your question'), q); await userEvent.click(screen.getByRole('button', { name: 'Send' })); };
    await ask();
    await userEvent.click(await screen.findByRole('button', { name: 'Sat 26 Dec, 11 AM' }, SLOW));
    await userEvent.type(screen.getByLabelText('Your name'), 'Asha Rao');
    await userEvent.type(screen.getByLabelText('Your mobile number'), '98200 12345');
    await userEvent.click(screen.getByRole('button', { name: 'Book Sat 26 Dec, 11 AM' }));
    await screen.findByText(/See you there!/);
    await ask();
    expect(await screen.findByText(/Your visit is booked for Sat 26 Dec, 11 AM\. To change it/, {}, SLOW)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sun 27 Dec, 10 AM' })).toBeTruthy();
    expect(posted(`/landing/${SAFFRON.id}/book`)).toHaveLength(1);
  });

  it('the chat answers small talk itself, and sends a question it can’t answer to the CRM', async () => {
    const { posted } = landingApi();
    render(<SaffronLandingPage />);
    await userEvent.click(screen.getByRole('button', { name: 'Chat with us' }));
    const ask = async (q: string) => { await userEvent.type(screen.getByLabelText('Your question'), q); await userEvent.click(screen.getByRole('button', { name: 'Send' })); };
    await ask('whats ur name');
    expect(screen.getByText('Typing…')).toBeTruthy();
    expect(await screen.findByText(/I’m the Test Project assistant/, {}, SLOW)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ask our team' })).toBeNull();
    await ask('Do you allow pets?');
    await userEvent.click(await screen.findByRole('button', { name: 'Ask our team' }, SLOW));
    await userEvent.type(screen.getByLabelText('Your name'), 'Asha Rao');
    await userEvent.type(screen.getByLabelText('Your mobile number'), '98200 12345');
    await userEvent.click(screen.getByRole('button', { name: 'Send my question' }));
    expect(await screen.findByText(/Your question is with our sales team/)).toBeTruthy();
    expect(posted(`/landing/${SAFFRON.id}`)).toEqual([{ name: 'Asha Rao', phone: '+919820012345',
      message: `Asked in the website chat: “Do you allow pets?”. Sent from the ${SAFFRON.name} landing page.` }]);
  }, 15000);
});
