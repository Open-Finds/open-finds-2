import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { FullPage } from '../components/FullPage';
import { PageTabs } from '../components/ui/page-tabs';

const swipe = (el: Element, x: number, toX: number, down = 0) => {
  fireEvent.touchStart(el, { touches: [{ clientX: x, clientY: 300 }] });
  fireEvent.touchEnd(el, { changedTouches: [{ clientX: toX, clientY: 300 + down }] });
};
function Page({ over }: { over?: boolean }) {
  const [side, setSide] = useState<'find' | 'friends'>('find');
  return <><header><PageTabs label="Discover" value={side} onChange={setSide} options={[{ value: 'find', label: 'Quick Find' }, { value: 'friends', label: 'Friends' }]} /></header>
    <p>Empty space</p><article className="touch-pan-y">Card</article>{over && <FullPage title="Album" onBack={() => {}}><p>Inside</p></FullPage>}</>;
}
const on = () => screen.getByRole('tab', { selected: true, hidden: true }).textContent;

it('a swipe over empty space goes to the side beside it, and stops at the ends (founder, 27 Dec)', () => {
  render(<Page />);
  const space = screen.getByText('Empty space');
  swipe(space, 100, 300); expect(on()).toBe('Quick Find');
  swipe(space, 300, 100); expect(on()).toBe('Friends');
  swipe(space, 300, 100); expect(on()).toBe('Friends');
  swipe(space, 100, 300); expect(on()).toBe('Quick Find');
});

it('a swipe on a card, up or down, short, or under a page with Back changes nothing', () => {
  const { rerender } = render(<Page />);
  swipe(screen.getByText('Card'), 300, 100);
  swipe(screen.getByText('Empty space'), 300, 200, 150);
  swipe(screen.getByText('Empty space'), 300, 250);
  expect(on()).toBe('Quick Find');
  rerender(<Page over />);
  swipe(screen.getByText('Inside'), 300, 100);
  expect(on()).toBe('Quick Find');
});
