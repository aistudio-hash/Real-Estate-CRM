import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mutate = vi.fn();
vi.mock('@/data/queries', () => ({ useSetProjectWebsite: () => ({ mutate, isPending: false }) }));
vi.mock('@/store/session', () => ({ useSession: (f: (s: unknown) => unknown) => f({}), actsAsBusinessAdmin: () => true }));

describe('ProjectWebsiteLink', () => {
  it('shows the stored link, and lets an admin change it only to a web link', async () => {
    const { ProjectWebsiteLink } = await import('./ProjectWebsiteLink');
    render(<ProjectWebsiteLink projectId="p1" url="https://example.com/horizon" />);
    expect(screen.getByText('https://example.com/horizon')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Change link' }));
    const box = screen.getByLabelText('Website link');
    await userEvent.clear(box); await userEvent.type(box, 'example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Save link' }));
    expect(screen.getByText('Enter a link that starts with https://')).toBeTruthy();
    expect(mutate).not.toHaveBeenCalled();
    await userEvent.clear(box); await userEvent.type(box, 'https://example.com/new');
    await userEvent.click(screen.getByRole('button', { name: 'Save link' }));
    expect(mutate.mock.calls[0]?.[0]).toBe('https://example.com/new');
  });
});
