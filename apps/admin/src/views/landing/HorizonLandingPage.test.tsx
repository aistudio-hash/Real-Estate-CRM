import { describe, expect, it, vi, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HorizonLandingPage, PROJECT } from './HorizonLandingPage';
import { SLOTS, landingApi } from './testApi';

beforeAll(() => {
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
});

describe('HorizonLandingPage', () => {
  it('opens the booking panel, checks the form and sends the enquiry with the chosen home', async () => {
    const { fetchMock, posted } = landingApi();
    render(<HorizonLandingPage />);

    await userEvent.click(screen.getByRole('tab', { name: /3 BHK/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Ask for the 3 BHK price' }));
    await userEvent.click(screen.getByRole('button', { name: 'Send me the prices' }));
    expect(screen.getByText('Enter a 10-digit mobile number.')).toBeTruthy();
    expect(fetchMock.mock.calls.every(([u]) => u.endsWith('/slots'))).toBe(true);

    await userEvent.type(screen.getByLabelText('Full name'), 'Asha Rao');
    await userEvent.type(screen.getByLabelText('Mobile number'), '98200 12345');
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(screen.getByRole('button', { name: 'Send me the prices' }));

    expect(await screen.findByText('Thank you, Asha.')).toBeTruthy();
    expect(posted(`/landing/${PROJECT.id}`)).toEqual([expect.objectContaining({ name: 'Asha Rao', phone: '+919820012345', message: expect.stringContaining('Home: 3 BHK. Site visit: Just send the prices.') })]);
    vi.unstubAllGlobals();
  });

  it('books a free time, with a number from another country picked in the list', async () => {
    const { posted } = landingApi();
    render(<HorizonLandingPage />);
    await userEvent.click(screen.getAllByRole('button', { name: /Book a visit/i })[0]!);
    await userEvent.type(screen.getByLabelText('Full name'), 'Neel Shah');
    await userEvent.selectOptions(screen.getByLabelText('Country code'), '+44');
    await userEvent.type(screen.getByLabelText('Mobile number'), '07700 900123');
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(await screen.findByRole('radio', { name: 'Sun 27 Dec, 10 AM' }));
    await userEvent.click(screen.getByRole('button', { name: 'Book my visit' }));
    expect(await screen.findByText('See you soon, Neel.')).toBeTruthy();
    expect(posted(`/landing/${PROJECT.id}/book`)).toEqual([expect.objectContaining({ phone: '+447700900123', slot: SLOTS[2]!.id })]);
    vi.unstubAllGlobals();
  });
});
