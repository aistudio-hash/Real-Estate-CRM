import { beforeAll, describe, expect, it } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { websiteDetailsSchema, type WebsiteDetails } from '@fms/shared/website-details';
import { createMockRepositories } from '@/data/repositories';
import { ProjectDetailPage } from './ProjectDetailPage';
import { vi } from 'vitest';

vi.mock('@/lib/router', async (load) => ({ ...(await load<object>()), useParams: () => ({ id: 'p1' }), Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));
beforeAll(() => { URL.createObjectURL = () => 'blob:photo'; });

describe('changing a project', () => {
  it('is a plain edit until the project was sent', async () => {
    render(<QueryClientProvider client={new QueryClient()}><ProjectDetailPage /></QueryClientProvider>);
    await userEvent.click(await screen.findByRole('button', { name: 'Edit project' }));
    expect(screen.queryByLabelText(/Note for the website team/)).toBeNull();
    const name = screen.getByLabelText('Project name');
    await userEvent.clear(name);
    await userEvent.type(name, 'New Name');
    await userEvent.clear(screen.getByLabelText('PIN code'));
    await userEvent.type(screen.getByLabelText('PIN code'), '410210');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByText('New Name')).toBeTruthy());
  });

  it('becomes a request with the old and the new value afterwards, also for a price', async () => {
    const repo = createMockRepositories({ latency: 0 });
    const r = repo.websiteDetails, jpg = (n: string) => new File(['x'], n, { type: 'image/jpeg' });
    const details = websiteDetailsSchema.parse({ developer: 'A', description: 'B', address: 'C', mapUrl: 'https://maps.app.goo.gl/x', phone: '9812345670', whatsapp: '9812345670', reraPending: true, rightsConfirmed: true }) as WebsiteDetails;
    await expect(r.send('p1')).rejects.toThrow(/Still missing/);
    await r.save('p1', details);
    await r.addFile('p1', 'main_photo', jpg('m.jpg'));
    for (const n of ['1', '2', '3', '4', '5']) await r.addFile('p1', 'photo', jpg(`${n}.jpg`));
    for (const f of (await r.get('p1')).files) await r.setFile(f.id, { label: '', source: 'real' });
    await r.send('p1');
    const p = (await repo.projects.getDetailed('p1'))!;
    await r.change('p1', { name: p.name, status: p.status, reraId: 'P52000054321', possession: p.possession, locality: p.locality, city: p.city, pincode: '410210', note: '', prices: [{ id: p.unitTypes[0]!.id, priceLakh: 85.5 }] });
    await r.addFile('p1', 'floor_plan', jpg('plan.jpg'));
    const { requests } = await r.get('p1');
    expect(requests.map((x) => x.kind)).toEqual(['change', 'new']);
    expect(requests[0]!.changes).toEqual(expect.arrayContaining([{ field: 'reraId', old: p.reraId, new: 'P52000054321' }, { field: 'files', old: '', new: 'Added plan.jpg' }]));
    expect(requests[0]!.changes).toContainEqual({ field: `price:${p.unitTypes[0]!.configuration}, ${p.unitTypes[0]!.carpetSqft} sq ft`, old: String(p.unitTypes[0]!.price), new: '8550000' });
    expect((await repo.projects.getDetailed('p1'))!.unitTypes[0]!.price).toBe(8_550_000);
  });
});
