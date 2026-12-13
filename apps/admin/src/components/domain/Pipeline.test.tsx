import { describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { render, screen } from '@testing-library/react';
import { STAGES } from '@/data/stages';
import { Pipeline } from './Pipeline';

describe('Pipeline', () => {
  it('a business with no leads yet shows zeros, never "NaN"', () => {
    const counts = Object.fromEntries(STAGES.map((s) => [s.id, 0])) as Parameters<typeof Pipeline>[0]['counts'];
    const { container } = render(<Pipeline counts={counts} />);
    expect(container.textContent).not.toContain('NaN');
    expect(container.innerHTML).not.toContain('NaN');
  });
});

it('shows an empty bar for zero leads and lets a keyboard user choose a stage', async () => {
  const onSelect = vi.fn();
  render(<Pipeline counts={{
    acquisition: 10, awareness: 5, qualification: 0, sales_conversation: 0,
    site_visit: 0, negotiation: 0, booking: 0,
  }} selected="awareness" onSelect={onSelect} />);
  expect(screen.getByRole('button', { pressed: true })).toHaveAccessibleName(/Contacted.*50% of the previous stage count/);
  const empty = screen.getByRole('button', { name: /Qualifying/ });
  expect(empty.querySelector('[aria-hidden] > span')).toHaveStyle({ width: '0%' });
  empty.focus();
  await userEvent.keyboard('{Enter}');
  expect(onSelect).toHaveBeenCalledWith('qualification');
});
