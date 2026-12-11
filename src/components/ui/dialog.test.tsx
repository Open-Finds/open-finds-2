import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { Dialog, DialogContent, DialogTitle } from './dialog';

it('sits inside the scrolling backdrop, so a long window scrolls from anywhere (regression: the area round it did not scroll)', () => {
  render(<Dialog open><DialogContent aria-describedby={undefined}><DialogTitle>Long</DialogTitle></DialogContent></Dialog>);
  expect(screen.getByRole('dialog').closest('.overflow-y-auto')).toHaveClass('fixed', 'inset-0');
});

it('still closes on a tap outside', async () => {
  const onOpenChange = vi.fn();
  render(<Dialog open onOpenChange={onOpenChange}><DialogContent aria-describedby={undefined}><DialogTitle>Long</DialogTitle></DialogContent></Dialog>);
  await new Promise((resolve) => setTimeout(resolve, 10));
  await userEvent.click(screen.getByRole('dialog').parentElement!);
  expect(onOpenChange).toHaveBeenCalledWith(false);
});
