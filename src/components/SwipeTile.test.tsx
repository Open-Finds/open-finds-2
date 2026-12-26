import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { SwipeAway } from './SwipeAway';
import { SwipeTile } from './SwipeTile';

it('the dots move with the finger, not after it (founder, 26 Dec 2026)', () => {
  const { container } = render(<SwipeTile label="Plans" next="Next plan">{[() => <p>One</p>, () => <p>Two</p>, () => <p>Three</p>]}</SwipeTile>);
  const strip = screen.getByText('One').parentElement!.parentElement!, on = () => [...container.querySelectorAll<HTMLElement>('.swipe-dots i')].map((dot) => Number(dot.style.getPropertyValue('--on')));
  expect(on()).toEqual([1, 0, 0]);
  Object.defineProperty(strip, 'clientWidth', { value: 200 });
  strip.scrollLeft = 50;
  fireEvent.scroll(strip);
  expect(on()).toEqual([0.75, 0.25, 0]);
  strip.scrollLeft = 200;
  fireEvent.scroll(strip);
  expect(on()).toEqual([0, 1, 0]);
});

it('shows no arrow: the next card has a button only for a keyboard or a screen reader', () => {
  const { container } = render(<SwipeTile label="Plans" next="Next plan">{[() => <p>One</p>, () => <p>Two</p>]}</SwipeTile>);
  expect(screen.getByRole('button', { name: 'Next plan' })).toHaveClass('sr-only');
  expect(container.querySelector('svg')).toBeNull();
});

it('a message can be swiped away, a short slip leaves it, and the next one shows', () => {
  const undo = vi.fn(), message = { text: 'Skipped' };
  const note = (of: { text: string }) => <SwipeAway of={of}><span>{of.text}</span><button onClick={undo}>Undo</button></SwipeAway>;
  const { rerender } = render(note(message));
  const point = (type: string, x: number, y = 0) => fireEvent(screen.getByText('Skipped'), new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }));
  point('pointerdown', 100); point('pointermove', 120); point('pointerup', 120);
  expect(screen.getByText('Skipped')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Skipped'));
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(undo).toHaveBeenCalledOnce();
  point('pointerdown', 100); point('pointermove', 180); point('pointerup', 180);
  expect(screen.queryByText('Skipped')).toBeNull();
  rerender(note({ text: 'Saved' }));
  expect(screen.getByText('Saved')).toBeInTheDocument();
});
