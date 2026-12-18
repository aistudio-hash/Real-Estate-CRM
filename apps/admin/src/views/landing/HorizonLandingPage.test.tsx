import { describe, expect, it, vi, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HorizonLandingPage, PROJECT } from './HorizonLandingPage';

beforeAll(() => {
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
});

describe('HorizonLandingPage', () => {
  it('opens the booking panel, checks the form and sends the enquiry with the chosen home', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"data":{"accepted":true}}', { status: 202 }));
    vi.stubGlobal('fetch', fetchMock);
    render(<HorizonLandingPage />);

    await userEvent.click(screen.getByRole('tab', { name: /3 BHK/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Ask for the 3 BHK price' }));
    await userEvent.click(screen.getByRole('button', { name: 'Send me the prices' }));
    expect(screen.getByText('Enter a 10-digit mobile number.')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();

    await userEvent.type(screen.getByLabelText('Full name'), 'Asha Rao');
    await userEvent.type(screen.getByLabelText('Mobile number'), '98200 12345');
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(screen.getByRole('button', { name: 'Send me the prices' }));

    expect(await screen.findByText('Thank you, Asha.')).toBeTruthy();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toContain(`/landing/${PROJECT.id}`);
    expect(JSON.parse(init.body)).toMatchObject({ name: 'Asha Rao', phone: '+919820012345', message: expect.stringContaining('Home: 3 BHK. Site visit: Just send the prices.') });
    vi.unstubAllGlobals();
  });

  it('sends a number from another country with the code picked in the list', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"data":{"accepted":true}}', { status: 202 }));
    vi.stubGlobal('fetch', fetchMock);
    render(<HorizonLandingPage />);
    await userEvent.click(screen.getAllByRole('button', { name: /Book a visit/i })[0]!);
    await userEvent.type(screen.getByLabelText('Full name'), 'Neel Shah');
    await userEvent.selectOptions(screen.getByLabelText('Country code'), '+44');
    await userEvent.type(screen.getByLabelText('Mobile number'), '07700 900123');
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(screen.getByRole('button', { name: /Book my visit|Send me the prices/ }));
    expect(await screen.findByText('Thank you, Neel.')).toBeTruthy();
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toMatchObject({ phone: '+447700900123' });
    vi.unstubAllGlobals();
  });
});
