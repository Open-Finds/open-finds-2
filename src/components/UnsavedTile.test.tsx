import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SavedVenue } from '../lib/supabase';
import { UnsavedTile } from './UnsavedTile';

const renew = vi.hoisted(() => vi.fn());
vi.mock('../lib/apiKeys', () => ({ renewPhoto: renew }));

const venue = { id: 'v', name: 'Tenjo', photo_url: 'https://example.com/t.jpg' } as SavedVenue;
const does = { onVenue: vi.fn(), onDiscover: vi.fn() };
const show = (still = false) => render(<UnsavedTile venue={venue} line="Redfern" still={still} {...does} />);
const photo = () => screen.getByRole('button', { name: 'The Unsaved. Open Tenjo' });
const swipe = (x: number, y = 0) => { const el = photo(); fireEvent.pointerDown(el, { clientX: 100, clientY: 100, button: 0 }); fireEvent.pointerMove(el, { clientX: 100 + x, clientY: 100 + y }); fireEvent.pointerUp(el, { clientX: 100 + x, clientY: 100 + y }); fireEvent.click(el); };
const animate = vi.fn(() => ({ cancel: vi.fn() }));
beforeEach(() => {
  vi.useFakeTimers(); localStorage.clear(); Object.values(does).forEach((f) => f.mockReset()); animate.mockClear();
  Object.assign(HTMLElement.prototype, { animate });
  vi.stubGlobal('IntersectionObserver', class { constructor(private seen: (e: unknown[]) => void) {} observe() { this.seen([{ isIntersecting: true }]); } disconnect() {} });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); delete (HTMLElement.prototype as Partial<HTMLElement>).animate; });
const wait = () => act(() => { vi.advanceTimersByTime(2000); });

it('right discovers more, left sees the venue, and the tap that ends a swipe does nothing else', () => {
  show();
  swipe(80); expect(does.onDiscover).toHaveBeenCalledOnce(); expect(does.onVenue).not.toHaveBeenCalled();
  swipe(-80); expect(does.onVenue).toHaveBeenCalledOnce(); expect(does.onDiscover).toHaveBeenCalledOnce();
});
it('a short swipe or a scroll does nothing', () => {
  show(); swipe(30); expect(does.onVenue).not.toHaveBeenCalled();
  const el = photo(); fireEvent.pointerDown(el, { clientX: 100, clientY: 100, button: 0 }); fireEvent.pointerMove(el, { clientX: 160, clientY: 200 }); fireEvent.pointerCancel(el);
  expect(does.onDiscover).not.toHaveBeenCalled();
});
it('both can be tapped too', () => {
  show(); fireEvent.click(photo()); expect(does.onVenue).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: 'Discover more' })); expect(does.onDiscover).toHaveBeenCalledOnce();
});
it('shows how by itself once on every visit and every refresh, also after somebody has swiped it (founder, 29 Dec)', () => {
  const first = show(); wait(); wait(); expect(animate).toHaveBeenCalledOnce();
  swipe(80); first.unmount();
  const tile = (play: number) => <UnsavedTile venue={venue} line="Redfern" play={play} {...does} />;
  const second = render(tile(0)); wait(); wait(); expect(animate).toHaveBeenCalledTimes(2);
  second.rerender(tile(1)); wait(); expect(animate).toHaveBeenCalledTimes(3);
});
it('does not start under a finger that is already swiping', () => {
  show(); swipe(30); wait(); expect(animate).not.toHaveBeenCalled();
});
it('stays still while Home is edited, and for people who want less motion', () => {
  show(true).unmount(); vi.stubGlobal('matchMedia', () => ({ matches: true })); show(); wait();
  expect(animate).not.toHaveBeenCalled();
});
it('gets a new photo when the kept one no longer loads, and says when there is none (founder, 29 Dec)', async () => {
  const gone = vi.fn(), tile = render(<UnsavedTile venue={venue} own line="Redfern" onNoPhoto={gone} {...does} />), img = () => tile.container.querySelector('img');
  renew.mockResolvedValueOnce({ url: 'https://example.com/new.jpg', credit: null });
  await act(async () => { fireEvent.error(img()!); });
  expect(renew).toHaveBeenCalledWith('v', true);
  expect(img()).toHaveAttribute('src', 'https://example.com/new.jpg');
  expect(gone).not.toHaveBeenCalled();
  await act(async () => { fireEvent.error(img()!); });
  expect(gone).toHaveBeenCalledOnce(); expect(renew).toHaveBeenCalledOnce();
});
