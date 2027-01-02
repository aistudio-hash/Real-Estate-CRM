import { afterEach, describe, expect, it } from 'vitest';
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createQueryClient } from '@/data/queries';
import { createMockRepositories, repositories } from '@/data/repositories';
import { ClientMessaging } from './ClientMessaging';

afterEach(cleanup);
const show = (id: string) => render(<QueryClientProvider client={createQueryClient()}><ClientMessaging businessId={id} name="Konkan Realty Partners" /></QueryClientProvider>);
const box = async () => within(await screen.findByRole('dialog'));
const gone = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

describe('a client’s WhatsApp and e-mail', () => {
  it('is connected, tried on our own phone and disconnected', async () => {
    const user = userEvent.setup(); show('b2');
    await user.click(await screen.findByRole('button', { name: 'Connect WhatsApp' }));
    let d = await box();
    expect((d.getByLabelText('Secret key') as HTMLInputElement).readOnly).toBe(true); // the demo takes no real key
    await user.click(d.getByRole('button', { name: 'Connect' }));
    expect(await d.findByText('Paste the phone number ID')).toBeTruthy();
    await user.type(d.getByLabelText('Phone number ID'), '12345');
    await user.click(d.getByRole('button', { name: 'Connect' }));
    expect((await screen.findByTestId('reply-address')).textContent).toMatch(/\/api\/v1\/hooks\/whatsapp\//);
    await user.click(screen.getByRole('button', { name: 'I have pasted it' })); await gone();
    expect(screen.queryByTestId('reply-address')).toBeNull(); // shown once

    await user.click(await screen.findByRole('button', { name: 'Send a test: WhatsApp' }));
    await user.click(await screen.findByRole('button', { name: 'Add test contacts' }));
    d = await box();
    await user.type(d.getByLabelText('WhatsApp numbers'), '12345');
    await user.click(d.getByRole('button', { name: 'Save' }));
    expect(await d.findByText(/Enter Indian mobile numbers/)).toBeTruthy();
    await user.clear(d.getByLabelText('WhatsApp numbers')); await user.type(d.getByLabelText('WhatsApp numbers'), '98300 00001');
    await user.click(d.getByRole('button', { name: 'Save' })); await gone();
    await user.click(await screen.findByRole('button', { name: 'Send a test: WhatsApp' }));
    await user.click((await box()).getByRole('button', { name: 'Send test' })); await gone();
    expect(await screen.findByText(/Demo: nothing was sent/)).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Connect E-mail' }));
    d = await box();
    await user.type(d.getByLabelText('Sender’s e-mail address'), 'hello@'); await user.click(d.getByRole('button', { name: 'Connect' }));
    expect(await d.findByText(/a full e-mail address/)).toBeTruthy();
    await user.type(d.getByLabelText('Sender’s e-mail address'), 'konkan.demo'); await user.click(d.getByRole('button', { name: 'Connect' })); await gone();
    expect(await screen.findByText('Konkan Realty Partners <hello@konkan.demo>')).toBeTruthy();
    expect(screen.getByText('Connected, not tested')).toBeTruthy(); // e-mail; WhatsApp was tried
    await user.click(screen.getByRole('button', { name: 'Disconnect E-mail' })); await user.click((await box()).getByRole('button', { name: 'Disconnect' })); await gone();

    await user.click(screen.getByRole('button', { name: 'Change WhatsApp' }));
    await user.click((await box()).getByRole('button', { name: 'Save' })); await gone();
    expect(screen.queryByTestId('reply-address')).toBeNull(); // a changed key keeps the address
    await user.click(screen.getByRole('button', { name: 'Disconnect WhatsApp' }));
    await user.click((await box()).getByRole('button', { name: 'Disconnect' }));
    expect(await screen.findByRole('button', { name: 'Connect WhatsApp' })).toBeTruthy();
  });
  it('the demo refuses anything that could be a real key', async () => {
    const r = createMockRepositories({ latency: 0 });
    await expect(r.messaging.connectEmail('b1', { key: 're_realLookingKey123', from: 'a@b.com', replyTo: '' })).rejects.toThrow(/demo/);
    await r.messaging.disconnect('b1', 'email'); await r.workspace.setRealMessages(true); // the client's Settings and this tab tell the same
    expect(await r.workspace.customerMessages()).toMatchObject({ mode: 'live', email: null });
    expect((await r.messaging.get('b1')).mode).toBe('live');
    expect(JSON.stringify(await repositories.messaging.get('b1'))).not.toMatch(/token|re_/);
  });
});
