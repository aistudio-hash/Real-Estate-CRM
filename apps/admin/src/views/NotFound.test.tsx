import type { ComponentType } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '@/data/queries';
import { repositories, RepositoryError } from '@/data/repositories';
import { createApiLeadRepository } from '@/data/api/leads';
import { memoryRouter } from '@/test/router';
import { NotFoundPage } from './NotFound';
import { BusinessDetailPage } from './admin/BusinessDetailPage';
import { AutomationStudioPage } from './automations/AutomationStudioPage';
import { CallDetailPage } from './calling/CallDetailPage';
import { Customer360Page } from './leads/Customer360Page';
import { ProjectDetailPage } from './projects/ProjectDetailPage';

afterEach(() => { vi.restoreAllMocks(); });

function open(url: string, Page: ComponentType) {
  memoryRouter.reset(url, { id: url.split('/').pop()! });
  render(<QueryClientProvider client={createQueryClient()}><Page /></QueryClientProvider>);
}

describe('an address that leads nowhere', () => {
  it('says "Page not found" and offers a way back', () => {
    open('/no-such-page', NotFoundPage);
    expect(screen.getByText('Page not found')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to Home' })).toHaveAttribute('href', '/');
  });

  it.each([
    ['/leads/nope', Customer360Page, 'Lead not found', '/leads'],
    ['/projects/nope', ProjectDetailPage, 'Project not found', '/projects'],
    ['/admin/businesses/nope', BusinessDetailPage, 'Business not found', '/admin/businesses'],
    ['/ai-calling/nope', CallDetailPage, 'Call not found', '/ai-calling'],
    ['/automations/nope', AutomationStudioPage, 'Automation not found', '/automations'],
  ] as const)('%s says so at once, without technical text', async (url, Page, title, back) => {
    open(url, Page);
    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Back to/ })).toHaveAttribute('href', back);
    expect(document.body.textContent).not.toMatch(/undefined/);
  });
});

describe('a lead that could not be loaded', () => {
  it('says what went wrong, and does not claim that the lead is gone', async () => {
    vi.spyOn(repositories.leads, 'get').mockRejectedValue(new Error('No connection. Check your internet.'));
    open('/leads/L1', Customer360Page);
    expect(await screen.findByText('No connection. Check your internet.', undefined, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.queryByText('Lead not found')).toBeNull();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
  it('is missing, not broken, when the server does not know the address', async () => {
    const get = (code: string, message: string) => createApiLeadRepository(async () => { throw new RepositoryError(message, undefined, code); }).get('x');
    expect(await get('NOT_FOUND', 'Lead not found')).toBeUndefined();
    expect(await get('NOT_FOUND', 'Not found')).toBeUndefined(); // an id that is not even an id
    await expect(get('INTERNAL', 'Something went wrong')).rejects.toThrow('Something went wrong');
  });
});
