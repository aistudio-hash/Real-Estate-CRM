import { expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { STAGES } from '@/data/stages';
import { SoldGauge, SourceRing, StageBars } from './Overview';

const report = vi.hoisted(() => ({ sources: [] as { name: string; leads: number }[] }));
vi.mock('@/data/queries', () => ({ useReport: () => ({ data: { sources: report.sources, trend: [] } }) }));
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });

it('a business with no leads or units yet never shows "NaN"', () => {
  report.sources = [];
  const counts = Object.fromEntries(STAGES.map((s) => [s.id, 0])) as Parameters<typeof StageBars>[0]['counts'];
  const { container } = render(<><StageBars counts={counts} /><SoldGauge total={0} available={0} /><SourceRing /></>);
  expect(container.innerHTML).not.toContain('NaN');
  expect(screen.getByText('No leads yet')).toBeInTheDocument();
});

it('shows the four largest sources and adds up the rest as Other', () => {
  report.sources = [5, 40, 20, 15, 10, 10].map((leads, i) => ({ name: `S${i}`, leads }));
  render(<SourceRing />);
  expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['S140%', 'S220%', 'S315%', 'S410%', 'Other15%']);
});
