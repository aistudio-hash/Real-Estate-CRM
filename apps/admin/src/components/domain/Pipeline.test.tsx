import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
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
