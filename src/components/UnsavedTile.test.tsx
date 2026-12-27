import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SavedVenue } from '../lib/supabase';
import { homeHint } from '../lib/quickFind';
import { UnsavedTile } from './UnsavedTile';

const venue = { id: 'v', name: 'Tenjo', photo_url: 'https://example.com/t.jpg' } as SavedVenue;
const does = { onVenue: vi.fn(), onDiscover: vi.fn() };
const show = (still = false) => render(<UnsavedTile venue={venue} line="Redfern" still={still} {...does} />);
const photo = () => screen.getByRole('button', { name: 'The Unsaved. Open Tenjo' });
const swipe = (x: number, y = 0) => { const el = photo(); fireEvent.pointerDown(el, { clientX: 100, clientY: 100, button: 0 }); fireEvent.pointerMove(el, { clientX: 100 + x, clientY: 100 + y }); fireEvent.pointerUp(el, { clientX: 100 + x, clientY: 100 + y }); fireEvent.click(el); };
const animate = vi.fn(() => ({ cancel: vi.fn() }));
beforeEach(() => {
  vi.useFakeTimers(); localStorage.clear(); homeHint.shown = false; Object.values(does).forEach((f) => f.mockReset()); animate.mockClear();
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
it('shows how by itself once each time the app opens, until somebody has swiped it', () => {
  const first = show(); wait(); expect(animate).toHaveBeenCalledOnce(); first.unmount();
  const second = show(); wait(); expect(animate).toHaveBeenCalledOnce();
  swipe(80); second.unmount(); homeHint.shown = false;
  show(); wait(); expect(animate).toHaveBeenCalledOnce();
});
it('stays still while Home is edited, and for people who want less motion', () => {
  show(true).unmount(); vi.stubGlobal('matchMedia', () => ({ matches: true })); show(); wait();
  expect(animate).not.toHaveBeenCalled();
});
