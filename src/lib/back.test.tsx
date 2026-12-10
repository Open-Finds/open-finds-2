import { act, render, renderHook, screen } from '@testing-library/react';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { Dialog, DialogContent, DialogTitle } from '../components/ui/dialog';
import { handleBack, useBackHandler, useLastBack } from './back';

function Popups() {
  const [open, setOpen] = useState(2);
  return <>
    <Dialog open={open > 0} onOpenChange={() => setOpen(0)}><DialogContent aria-describedby={undefined}><DialogTitle>First</DialogTitle></DialogContent></Dialog>
    <Dialog open={open > 1} onOpenChange={() => setOpen(1)}><DialogContent aria-describedby={undefined}><DialogTitle>Second</DialogTitle></DialogContent></Dialog>
  </>;
}

it('Back closes pop-ups one at a time, the top one first, before anything else', () => {
  render(<Popups />);
  const back = vi.fn();
  renderHook(() => useBackHandler(true, back));
  act(() => { expect(handleBack(true)).toBe(true); });
  expect(screen.queryByText('Second')).not.toBeInTheDocument();
  expect(screen.getByText('First')).toBeInTheDocument();
  act(() => { expect(handleBack(true)).toBe(true); });
  expect(screen.queryByText('First')).not.toBeInTheDocument();
  expect(back).not.toHaveBeenCalled();
  expect(handleBack(true)).toBe(true);
  expect(back).toHaveBeenCalledOnce();
});

it('Back leaves pages to Android, and goes Home only when there is no page left', () => {
  const home = vi.fn();
  const { rerender } = renderHook(({ away }) => useLastBack(away, home), { initialProps: { away: true } });
  expect(handleBack(true)).toBe(false);
  expect(home).not.toHaveBeenCalled();
  expect(handleBack(false)).toBe(true);
  expect(home).toHaveBeenCalledOnce();
  rerender({ away: false });
  expect(handleBack(false)).toBe(false);
});
