import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Toaster, toast } from './feedback';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it('closes on its own, but waits while the pointer is on it', () => {
  render(<Toaster />);
  act(() => toast({ tone: 'success', title: 'Saved' }));
  const el = screen.getByText('Saved').closest('div.pointer-events-auto')!;
  act(() => vi.advanceTimersByTime(3000));
  fireEvent.mouseEnter(el);
  act(() => vi.advanceTimersByTime(10000));
  expect(screen.getByText('Saved')).toBeInTheDocument();
  fireEvent.mouseLeave(el);
  act(() => vi.advanceTimersByTime(1900));
  expect(screen.getByText('Saved')).toBeInTheDocument();
  act(() => vi.advanceTimersByTime(200)); // timer runs out; the exit animation starts
  act(() => vi.advanceTimersByTime(300));
  expect(screen.queryByText('Saved')).toBeNull();
});

it('keeps errors up longer than confirmations', () => {
  render(<Toaster />);
  act(() => toast({ tone: 'error', title: 'Couldn’t save' }));
  act(() => vi.advanceTimersByTime(6000));
  expect(screen.getByText('Couldn’t save')).toBeInTheDocument();
  act(() => vi.advanceTimersByTime(3100));
  act(() => vi.advanceTimersByTime(300));
  expect(screen.queryByText('Couldn’t save')).toBeNull();
});
