import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { GUIDE } from '../lib/guide';
import { AppGuide } from './AppGuide';
import { ThemeProvider } from './ThemeProvider';

it('keeps every guide line to one short sentence', () => {
  for (const [name, what] of GUIDE.flatMap((g) => g.lines)) expect(what.match(/[.!?](\s|$)/g), name).toHaveLength(1);
});

it('each part opens on its own page, with a way to the real one', () => {
  const onOpenPage = vi.fn();
  render(<ThemeProvider><AppGuide onBack={vi.fn()} onOpenPage={onOpenPage} /></ThemeProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Plans' }));
  expect(screen.getByText('Month at the top')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Open Plans' }));
  expect(onOpenPage).toHaveBeenCalledWith('events');
});
