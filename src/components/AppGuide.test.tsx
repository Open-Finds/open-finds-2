import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { GUIDE } from '../lib/guide';
import { AppGuide } from './AppGuide';
import { ThemeProvider } from './ThemeProvider';

it('keeps every guide line to one short sentence', () => {
  for (const [name, what] of GUIDE.flatMap((g) => g.lines)) expect(what.match(/[.!?](\s|$)/g), name).toHaveLength(1);
});

it('Open closes the window and goes to the page', () => {
  const onOpenPage = vi.fn();
  render(<ThemeProvider><AppGuide onOpenPage={onOpenPage} /></ThemeProvider>);
  fireEvent.click(screen.getByRole('button', { name: /How the app works/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Open Calendar', hidden: true }));
  expect(onOpenPage).toHaveBeenCalledWith('events');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
