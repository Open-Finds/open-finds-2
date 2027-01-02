import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FullPage } from '../components/FullPage';
import { listenForSwipeBack } from './swipeBack';

let stop = () => {};
beforeEach(() => { stop = listenForSwipeBack(); });
afterEach(() => stop());
const swipe = (el: Element, [x, y]: number[], [toX, toY]: number[]) => {
  fireEvent.touchStart(el, { touches: [{ clientX: x, clientY: y }] });
  fireEvent.touchEnd(el, { changedTouches: [{ clientX: toX, clientY: toY }] });
};

it('a swipe right is the Back arrow of the page on top (founder, 26 Dec 2026)', () => {
  const under = vi.fn(), top = vi.fn();
  render(<><button aria-label="Back" onClick={under} /><FullPage title="Edit Home" onBack={top}><p>Tiles</p></FullPage></>);
  swipe(screen.getByText('Tiles'), [150, 300], [290, 310]);
  expect(top).toHaveBeenCalledOnce();
  expect(under).not.toHaveBeenCalled();
});

it('leaves other swipes alone: left, up and down, short, or over something that scrolls sideways', () => {
  const back = vi.fn();
  render(<><button aria-label="Back" onClick={back} /><p>Page</p><div data-testid="row"><span>Photo</span></div><input aria-label="Name" /><p className="touch-pan-y">Card</p></>);
  swipe(screen.getByText('Page'), [320, 300], [150, 300]);
  swipe(screen.getByText('Page'), [10, 300], [90, 500]);
  swipe(screen.getByText('Page'), [10, 300], [40, 300]);
  screen.getByTestId('row').scrollLeft = 200;
  swipe(screen.getByText('Photo'), [10, 300], [200, 300]);
  swipe(screen.getByLabelText('Name'), [10, 300], [200, 300]);
  swipe(screen.getByText('Card'), [150, 300], [320, 300]);
  // A photo row on its first photo.
  const row = screen.getByTestId('row');
  row.scrollLeft = 0; row.style.overflowX = 'auto';
  Object.defineProperty(row, 'scrollWidth', { value: 900 });
  swipe(screen.getByText('Photo'), [150, 300], [320, 300]);
  expect(back).not.toHaveBeenCalled();
  swipe(screen.getByText('Page'), [10, 300], [200, 300]);
  expect(back).toHaveBeenCalledOnce();
});

it('Back and Done stay at the top of a page over the page', () => {
  render(<FullPage title="Edit Home" onBack={() => {}} action={<button>Done</button>}><p>Tiles</p></FullPage>);
  expect(screen.getByRole('button', { name: 'Done' }).closest('header')).toHaveClass('sticky', 'top-0');
  expect(screen.getByRole('button', { name: 'Back' }).closest('header')).toHaveClass('sticky');
});
