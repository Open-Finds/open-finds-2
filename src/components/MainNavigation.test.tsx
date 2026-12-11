import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { handleBack } from '../lib/back';
import { MainNavigation } from './MainNavigation';

const ALL = ['Home', 'Saved', 'Friends', 'Quick Find', 'Settings', 'Calendar', 'Create plans'];
const setup = () => {
  const onChange = vi.fn();
  const onQuickFind = vi.fn();
  render(<MainNavigation view="home" onChange={onChange} onQuickFind={onQuickFind} />);
  const bottom = within(screen.getByRole('navigation', { name: 'Primary' }));
  return { user: userEvent.setup(), onChange, onQuickFind, bottom };
};
const fan = () => screen.queryByRole('dialog', { name: 'All pages' });
const original = document.elementFromPoint;
afterEach(() => { document.elementFromPoint = original; vi.useRealTimers(); });

it('keeps the five buttons on the phone menu, with More in the middle', async () => {
  const { user, onChange, bottom } = setup();
  expect(bottom.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Home', 'Saved', 'More', 'Calendar', 'Create plans']);
  expect(screen.queryByRole('button', { name: 'Discover' })).not.toBeInTheDocument();
  await user.click(bottom.getByRole('button', { name: 'Create plans' }));
  expect(onChange).toHaveBeenCalledWith('planner');
});

it('leaves the computer menu as it was', async () => {
  const { user, onQuickFind } = setup();
  const side = within(screen.getByRole('navigation', { name: 'Desktop primary' }));
  expect(side.getAllByRole('button').map((b) => b.textContent)).toEqual(['Home', 'Saved', 'Quick Find', 'Calendar', 'Create plans', 'Friends', 'Settings']);
  await user.click(side.getByRole('button', { name: 'Quick Find' }));
  expect(onQuickFind).toHaveBeenCalledOnce();
  expect(fan()).toBeNull();
});

it('a tap fans out all seven, and choosing one opens it and closes the fan', async () => {
  const { user, onChange, bottom } = setup();
  await user.click(bottom.getByRole('button', { name: 'More' }));
  expect(within(fan()!).getAllByRole('button').map((b) => b.textContent)).toEqual(ALL);
  await user.click(within(fan()!).getByRole('button', { name: 'Friends' }));
  expect(onChange).toHaveBeenCalledWith('friends');
  expect(fan()).toBeNull();
});

it('a second tap goes to Quick Find', async () => {
  const { user, onQuickFind, bottom } = setup();
  await user.dblClick(bottom.getByRole('button', { name: 'More' }));
  expect(onQuickFind).toHaveBeenCalledOnce();
  expect(fan()).toBeNull();
});

it('the phone Back button, or a tap outside, closes the fan', async () => {
  const { user, onChange, bottom } = setup();
  await user.click(bottom.getByRole('button', { name: 'More' }));
  act(() => { expect(handleBack(true)).toBe(true); });
  expect(fan()).toBeNull();
  await user.click(bottom.getByRole('button', { name: 'More' }));
  await user.click(fan()!);
  expect(fan()).toBeNull();
  expect(onChange).not.toHaveBeenCalled();
});

it('hold, slide and let go opens the page under the thumb', () => {
  vi.useFakeTimers();
  const { onChange, onQuickFind, bottom } = setup();
  const more = bottom.getByRole('button', { name: 'More' });
  fireEvent.pointerDown(more, { button: 0 });
  act(() => { vi.advanceTimersByTime(350); });
  const friends = within(fan()!).getByRole('button', { name: 'Friends' });
  document.elementFromPoint = () => friends;
  fireEvent.pointerMove(more);
  expect(friends).toHaveAttribute('data-over');
  fireEvent.pointerUp(more);
  fireEvent.click(more, { detail: 1 });
  expect(onChange).toHaveBeenCalledWith('friends');
  expect(onQuickFind).not.toHaveBeenCalled();
  expect(fan()).toBeNull();
});

it('holding and letting go on the button leaves the fan open', () => {
  vi.useFakeTimers();
  const { onQuickFind, bottom } = setup();
  const more = bottom.getByRole('button', { name: 'More' });
  document.elementFromPoint = () => more;
  fireEvent.pointerDown(more, { button: 0 });
  act(() => { vi.advanceTimersByTime(350); });
  fireEvent.pointerUp(more);
  fireEvent.click(more, { detail: 1 });
  expect(fan()).not.toBeNull();
  expect(onQuickFind).not.toHaveBeenCalled();
});

it('shows Create a plan as current on an old Discover link', () => {
  render(<MainNavigation view="discover" onChange={vi.fn()} onQuickFind={vi.fn()} />);
  expect(screen.getAllByRole('button', { name: 'Create plans' })[0]).toHaveAttribute('aria-current', 'page');
});

it('Create a plan shows two people, not a + (+ means save)', () => {
  render(<MainNavigation view="home" onChange={vi.fn()} onQuickFind={vi.fn()} />);
  const create = screen.getAllByRole('button', { name: 'Create plans' })[0];
  expect(create.querySelector('[data-icon="plan"]')).not.toBeNull();
  expect(create.querySelector('.lucide-plus')).toBeNull();
});
