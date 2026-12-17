import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { Confirmer, confirmAction } from './feedback';

it('asks inside the app and answers with the button pressed', async () => {
  render(<Confirmer />);
  let answer: Promise<boolean>;
  act(() => { answer = confirmAction({ title: 'Remove Asha?', body: 'This can’t be undone.', confirmLabel: 'Remove lead' }); });
  expect(screen.getByRole('dialog', { name: 'Remove Asha?' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Remove lead' }));
  await expect(answer!).resolves.toBe(true);

  act(() => { answer = confirmAction({ title: 'Remove Ravi?', confirmLabel: 'Remove lead' }); });
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await expect(answer!).resolves.toBe(false);
});
