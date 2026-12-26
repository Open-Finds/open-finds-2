import { afterEach, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { PullToRefresh } from './PullToRefresh';

const touch = (type: string, y: number) => fireEvent[type as 'touchStart'](window, { touches: [{ clientY: y }] });
afterEach(() => vi.useRealTimers());

it('pulling down from the top shows a spinner and reloads the page (founder, 9 Dec)', () => {
  vi.useFakeTimers();
  const reload = vi.fn();
  render(<PullToRefresh onRefresh={reload} />);
  touch('touchStart', 100); touch('touchMove', 200);
  expect(screen.getByRole('status', { name: 'Pull to reload' })).toBeInTheDocument();
  touch('touchMove', 300);
  expect(screen.getByRole('status', { name: 'Let go to reload' })).toBeInTheDocument();
  fireEvent.touchEnd(window);
  expect(screen.getByRole('status', { name: 'Reloading' })).toBeInTheDocument();
  act(() => { vi.advanceTimersByTime(400); });
  expect(reload).toHaveBeenCalledTimes(1);
});

it('a short pull does nothing, and nothing happens with a dialog open', () => {
  const reload = vi.fn();
  render(<PullToRefresh onRefresh={reload} />);
  touch('touchStart', 100); touch('touchMove', 150); fireEvent.touchEnd(window);
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  const dialog = document.createElement('div'); dialog.setAttribute('role', 'dialog'); document.body.appendChild(dialog);
  touch('touchStart', 100); touch('touchMove', 400); fireEvent.touchEnd(window);
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  expect(reload).not.toHaveBeenCalled();
  dialog.remove();
});
