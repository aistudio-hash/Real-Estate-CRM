import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SaffronLandingPage, PROJECT as SAFFRON } from './SaffronLandingPage';
import { KarnalaLandingPage, PROJECT as KARNALA } from './KarnalaLandingPage';
import { AltairLandingPage, PROJECT as ALTAIR } from './AltairLandingPage';

beforeAll(() => {
  // jsdom has no modal dialogs or smooth scrolling.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
  Element.prototype.scrollIntoView ??= () => {};
});
afterEach(() => vi.unstubAllGlobals());

const accepted = () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response('{"data":{"accepted":true}}', { status: 202 }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};
const fill = async (name: string, phone: string) => {
  await userEvent.type(screen.getByLabelText('Full name'), name);
  await userEvent.type(screen.getByLabelText('Mobile number'), phone);
  await userEvent.click(screen.getByRole('checkbox'));
};

describe('project landing pages', () => {
  it('Saffron Square: a home card opens the panel with that home and asks for prices', async () => {
    const fetchMock = accepted();
    render(<SaffronLandingPage />);
    await userEvent.click(screen.getByRole('button', { name: 'Ask for the 3 BHK price' }));
    await userEvent.click(screen.getByRole('button', { name: 'Send me the prices' }));
    expect(screen.getByText('Enter a 10-digit mobile number.')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
    await fill('Asha Rao', '98200 12345');
    await userEvent.click(screen.getByRole('button', { name: 'Send me the prices' }));
    expect(await screen.findByText('Thank you, Asha.')).toBeTruthy();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toContain(`/landing/${SAFFRON.id}`);
    expect(JSON.parse(init.body)).toMatchObject({ name: 'Asha Rao', phone: '+919820012345', message: expect.stringContaining('Home: 3 BHK. Site visit: Just send the prices.') });
  });

  it('Karnala Ridge: the villa picked in the detail view goes with the enquiry from the form on the page', async () => {
    const fetchMock = accepted();
    render(<KarnalaLandingPage />);
    await userEvent.click(screen.getByRole('button', { name: 'The Ridge', pressed: false }));
    await userEvent.click(screen.getByRole('tab', { name: 'Price' }));
    expect(screen.getByText('From ₹4.9 Cr')).toBeTruthy();
    await userEvent.click(screen.getAllByRole('button', { name: 'Call me back' }).at(-1)!);
    await userEvent.selectOptions(screen.getByLabelText('Country code'), '+44');
    await fill('Neel Shah', '07700 900123');
    await userEvent.click(screen.getByRole('button', { name: 'Book my visit' }));
    expect(await screen.findByText('Thank you, Neel.')).toBeTruthy();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toContain(`/landing/${KARNALA.id}`);
    expect(JSON.parse(init.body)).toMatchObject({ phone: '+447700900123', message: expect.stringContaining('Home: The Ridge.') });
  });

  it('Altair: the floor plan is described for screen readers and a viewing can be booked', async () => {
    const fetchMock = accepted();
    render(<AltairLandingPage />);
    expect(screen.getByRole('img', { name: /Floor plan of the penthouse/ })).toBeTruthy();
    await userEvent.click(screen.getAllByRole('button', { name: 'Book a private viewing' })[0]!);
    await fill('Meera Iyer', '9820012345');
    await userEvent.click(screen.getByRole('button', { name: 'Book my visit' }));
    expect(await screen.findByText('Thank you, Meera.')).toBeTruthy();
    expect(fetchMock.mock.calls[0]![0]).toContain(`/landing/${ALTAIR.id}`);
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toMatchObject({ message: expect.stringContaining('Home: Duplex Penthouse.') });
  });
});
