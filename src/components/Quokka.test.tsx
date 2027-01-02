import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { PerchedQuokka, QuokkaLoading, TalkingQuokka } from './Quokka';
import { DID_YOU_KNOW } from '../lib/tips';

it('says what is loading, to screen readers too', () => {
  render(<QuokkaLoading label="Loading your places…" />);
  expect(screen.getByRole('status')).toHaveTextContent('Loading your places…');
});

it('shows one quokka at a time: the loading screen\'s hops to its place on Home (founder, 16 Dec)', () => {
  const box = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 140, width: 80, bottom: 440, height: 112 } as DOMRect);
  const tall = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(80);
  const trip = { cancel: vi.fn(), onfinish: null as null | (() => void) };
  const animate = vi.fn(() => trip);
  Object.assign(HTMLElement.prototype, { animate });
  const seen = () => [...document.querySelectorAll('img')].filter((img) => !img.classList.contains('invisible'));

  const { rerender } = render(<QuokkaLoading page />);
  expect(seen()).toHaveLength(1);
  rerender(<main><PerchedQuokka searching /></main>);
  expect(animate).toHaveBeenCalledOnce();
  expect(seen()).toHaveLength(1);
  expect(seen()[0]).toHaveClass('quokka-climber');
  act(() => trip.onfinish?.());
  expect(seen()).toHaveLength(1);
  expect(seen()[0]).toHaveClass('reference-quokka');
  rerender(<main><PerchedQuokka searching={false} /></main>);
  expect(seen()[0].getAttribute('src')).toContain('wave');
  expect(animate).toHaveBeenCalledOnce();

  box.mockRestore();
  tall.mockRestore();
  delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
});

it('says a tip in AI Save only when it is tapped, so it stays out of the way of the steps (founder, 28 Dec 2026)', () => {
  vi.useFakeTimers();
  render(<TalkingQuokka />);
  const quokka = screen.getByRole('button', { name: 'Show a tip' });
  const said = () => quokka.previousElementSibling?.querySelector('span')?.textContent;
  // Every tip holds its place in the bubble, so the window never changes size on a tap (founder, 29 Dec 2026).
  expect(quokka.previousElementSibling?.querySelectorAll('[data-room][aria-hidden]')).toHaveLength(DID_YOU_KNOW.length);
  act(() => { vi.advanceTimersByTime(20_000); });
  expect(said()).toBe('Tap me for tips!');
  fireEvent.click(quokka);
  const first = said();
  expect(first).toMatch(/^Did you know/);
  act(() => { vi.advanceTimersByTime(20_000); });
  expect(said()).toBe(first);
  vi.useRealTimers();
});

it("Home's quokka asks once to be tapped, then says a tip that fades, only when tapped", () => {
  vi.useFakeTimers();
  const onTapped = vi.fn();
  const said = () => screen.getByRole('status').textContent;
  const { unmount } = render(<PerchedQuokka searching={false} intro onTapped={onTapped} />);
  act(() => { vi.advanceTimersByTime(1000); });
  expect(said()).toBe('Tap me for tips!');
  act(() => { vi.advanceTimersByTime(6000); });
  expect(said()).toBe('');
  act(() => { vi.advanceTimersByTime(60_000); });
  expect(said()).toBe('');
  fireEvent.click(screen.getByRole('button', { name: 'Show a tip' }));
  expect(said()).toMatch(/^Did you know/);
  expect(onTapped).toHaveBeenCalledOnce();
  act(() => { vi.advanceTimersByTime(6000); });
  expect(said()).toBe('');
  // Coming back to Home does not ask again until the app is next opened.
  unmount();
  render(<PerchedQuokka searching={false} intro />);
  act(() => { vi.advanceTimersByTime(2000); });
  expect(said()).toBe('');
  vi.useRealTimers();
});
