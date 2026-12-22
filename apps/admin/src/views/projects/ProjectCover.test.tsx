import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { filmOf, ProjectCover } from './ProjectCover';

describe('filmOf', () => {
  it('gives a project without its own film the same one every time, never the villas', () => {
    expect(filmOf('some-new-project')).toBe(filmOf('some-new-project'));
    for (let i = 0; i < 50; i++) expect(filmOf(`project-${i}`)).not.toBe('villas');
  });
});

describe('ProjectCover', () => {
  it('says the film is illustrative, and offers a pause button only when it loops', async () => {
    const { rerender } = render(<ProjectCover projectId="p1" hue={30} name="2 BHK" />);
    expect(screen.getByText('Illustrative 3D')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    rerender(<ProjectCover projectId="p1" hue={30} name="2 BHK" looping />);
    await userEvent.click(screen.getByRole('button', { name: 'Pause animation' }));
    expect(screen.getByRole('button', { name: 'Play animation' })).toBeInTheDocument();
  });
});
