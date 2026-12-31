import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '@/data/queries';
import { useSession } from '@/store/session';
import { memoryRouter } from '@/test/router';
import { RequireBusiness } from './guards';

afterEach(cleanup);
const open = (businessId: string, path: string) => {
  memoryRouter.reset(path);
  useSession.setState({ session: { userId: 'x', name: 'X', email: 'x@x.demo', role: 'business_admin', businessId, issuedAt: '', simulated: true } });
  render(<QueryClientProvider client={createQueryClient()}><RequireBusiness><p>Sample leads</p></RequireBusiness></QueryClientProvider>);
};
describe('the demo keeps clients apart', () => {
  it('shows the sample leads to their own client only', async () => {
    open('b1', '/leads'); expect(screen.getByText('Sample leads')).toBeTruthy(); cleanup();
    for (const path of ['/', '/leads', '/inbox', '/team', '/reports']) { open('b3', path); expect(screen.queryByText('Sample leads'), path).toBeNull(); cleanup(); }
    open('b3', '/'); expect(await screen.findByText(/^Sabarmati Homes: 0 leads/)).toBeTruthy();
  });
  it('leaves the pages that are per client open', () => { open('b3', '/plan'); expect(screen.getByText('Sample leads')).toBeTruthy(); });
});
