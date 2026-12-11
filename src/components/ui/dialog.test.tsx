import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { MainNavigation } from '../MainNavigation';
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

it('leaves the menu wheel working behind it (regression: a pop-up blocked the wheel)', async () => {
  const onOpenChange = vi.fn();
  const onChange = vi.fn();
  render(<>
    <MainNavigation view="planner" onChange={onChange} onQuickFind={vi.fn()} />
    <Dialog open onOpenChange={onOpenChange}><DialogContent aria-describedby={undefined}><DialogTitle>Start your plan</DialogTitle></DialogContent></Dialog>
  </>);
  await new Promise((resolve) => setTimeout(resolve, 10));
  // jsdom has no stylesheet, so the menu's own pointer-events are not there to override the pop-up's.
  await userEvent.setup({ pointerEventsCheck: 0 }).click(screen.getAllByRole('button', { name: 'Calendar', hidden: true })[0]);
  await waitFor(() => expect(onChange).toHaveBeenCalledWith('events'));
  expect(onOpenChange).not.toHaveBeenCalled();
});
