import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

const events = [
  { id: 'e2', kind: 'whatsapp', title: 'Replied on WhatsApp', actor: 'Customer', at: '2026-12-17T10:02:00Z' },
  { id: 'e1', kind: 'ai_call', title: 'AI call started automatically', actor: 'AI', at: '2026-12-17T10:01:00Z' },
];
vi.mock('@/data/queries', () => ({
  useLeadTimeline: () => ({ data: events, isPending: false, isError: false, refetch: vi.fn() }),
  useAddNote: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock('@/lib/router', () => ({ useSearchParams: () => [new URLSearchParams('event=e1')] }));

describe('LeadTimeline', () => {
  it('scrolls to and lights up the line a notification points at', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const { LeadTimeline } = await import('./LeadTimeline');
    render(<LeadTimeline leadId="a" />);
    const line = screen.getByText('AI call started automatically').closest('li')!;
    expect(line.id).toBe('event-e1');
    await vi.waitFor(() => expect(scroll).toHaveBeenCalled());
    expect(line.className).toContain('bg-accent-subtle');
  });
});
