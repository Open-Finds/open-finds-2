import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { MainNavigation, type AppView } from './MainNavigation';

const ALL = ['Discover', 'Saved', 'Quick Find', 'Calendar', 'Create plans', 'Memories', 'Settings'];
const WHEEL = ['Memories', 'Create plans', 'Calendar', 'Discover', 'Quick Find', 'Saved', 'Settings'];
/** `stay`: the app refuses to change page, as it does when a plan is unsaved. */
function setup({ start = 'home' as AppView, stay = false } = {}) {
  const onChange = vi.fn();
  const onQuickFind = vi.fn();
  function App() {
    const [view, setView] = useState<AppView>(start);
    const [finding, setFinding] = useState(false);
    return <>
      <MainNavigation view={view} quickFindOpen={finding} onQuickFind={() => { onQuickFind(); setFinding(true); }}
        onChange={(next) => { onChange(next); if (!stay) setView(next); }} />
      <button onClick={() => setFinding(false)}>Close Quick Find</button>
    </>;
  }
  render(<App />);
  const nav = screen.getByRole('navigation', { name: 'Primary' });
  return { user: userEvent.setup(), onChange, onQuickFind, nav, phone: within(nav) };
}
const middle = (nav: HTMLElement) => nav.querySelector('[data-centre]')?.getAttribute('aria-label');
const swipe = (nav: HTMLElement, dx: number) => {
  fireEvent.pointerDown(nav, { button: 0, clientX: 200 });
  fireEvent.pointerMove(nav, { clientX: 200 + dx });
  fireEvent.pointerUp(nav, { clientX: 200 + dx });
};

it('puts all seven pages on the phone wheel, with this page in the middle', () => {
  const { nav, phone } = setup();
  expect(phone.getAllByRole('button').map((b) => b.getAttribute('aria-label')).filter((name) => ALL.includes(name!))).toEqual(WHEEL);
  const left = WHEEL.map((name) => parseFloat(phone.getByRole('button', { name }).style.left));
  expect([...left].sort((a, b) => a - b)).toEqual(left);
  expect(middle(nav)).toBe('Discover');
  expect(phone.getByRole('button', { name: 'Discover' })).toHaveAttribute('aria-current', 'page');
});

it('tapping a page spins it to the middle and opens it', async () => {
  const { user, nav, phone, onChange } = setup();
  await user.click(phone.getByRole('button', { name: 'Calendar' }));
  await waitFor(() => expect(onChange).toHaveBeenCalledWith('events'));
  await waitFor(() => expect(middle(nav)).toBe('Calendar'));
});

it('shoots a line along the arc when the wheel is turned, not before', () => {
  const { nav } = setup();
  expect(nav.querySelector('canvas')).toBeNull();
  swipe(nav, -5);
  expect(nav.querySelector('canvas')).toBeNull();
  swipe(nav, -60);
  expect(nav.querySelector('canvas')).not.toBeNull();
});

it('goes round the ends', async () => {
  const { nav, phone, onChange } = setup({ start: 'friends' });
  expect(phone.queryByRole('button', { name: /Previous page|Next page/ })).toBeNull();
  swipe(nav, 25);
  await waitFor(() => expect(onChange).toHaveBeenLastCalledWith('settings'));
  swipe(nav, -25);
  await waitFor(() => expect(onChange).toHaveBeenLastCalledWith('friends'));
});

it('quick taps only open the page they stop on', async () => {
  const { phone, onChange, onQuickFind } = setup();
  for (const name of ['Quick Find', 'Saved', 'Settings']) fireEvent.click(phone.getByRole('button', { name }));
  await waitFor(() => expect(onChange).toHaveBeenCalledWith('settings'));
  expect(onChange).toHaveBeenCalledOnce();
  expect(onQuickFind).not.toHaveBeenCalled();
});

it('a short swipe left opens the next page; a tiny one does nothing', async () => {
  const { nav, onChange } = setup({ start: 'planner' });
  swipe(nav, -5);
  swipe(nav, -12);
  await act(() => new Promise((resolve) => setTimeout(resolve, 350)));
  expect(onChange).not.toHaveBeenCalled();
  swipe(nav, -25);
  await waitFor(() => expect(onChange).toHaveBeenCalledWith('events'));
  swipe(nav, 60);
  await waitFor(() => expect(onChange).toHaveBeenLastCalledWith('planner'));
});

it('closing Quick Find spins back to the page underneath', async () => {
  const { user, nav, phone, onQuickFind } = setup();
  await user.click(phone.getByRole('button', { name: 'Quick Find' }));
  await waitFor(() => expect(onQuickFind).toHaveBeenCalledOnce());
  await waitFor(() => expect(middle(nav)).toBe('Quick Find'));
  await user.click(screen.getByText('Close Quick Find'));
  await waitFor(() => expect(middle(nav)).toBe('Discover'));
});

it('spins back when the page did not change', async () => {
  const { user, nav, phone, onChange } = setup({ start: 'planner', stay: true });
  await user.click(phone.getByRole('button', { name: 'Memories' }));
  await waitFor(() => expect(onChange).toHaveBeenCalledWith('friends'));
  await waitFor(() => expect(middle(nav)).toBe('Create plans'), { timeout: 2000 });
});

it('tapping the page you are on opens it again, and never hides the menu', async () => {
  const { user, nav, phone, onChange } = setup({ start: 'events' });
  await user.click(phone.getByRole('button', { name: 'Calendar' }));
  expect(onChange.mock.calls).toEqual([['events']]);
  expect(phone.getAllByRole('button')).toHaveLength(ALL.length);
  expect(nav.querySelector('img')).toBeNull();
});

it('tapping Quick Find while it is open asks for it again', async () => {
  const { user, phone, onQuickFind } = setup();
  await user.click(phone.getByRole('button', { name: 'Quick Find' }));
  await waitFor(() => expect(phone.getByRole('button', { name: 'Quick Find' })).toHaveAttribute('aria-current', 'page'));
  await user.click(phone.getByRole('button', { name: 'Quick Find' }));
  expect(onQuickFind).toHaveBeenCalledTimes(2);
});

it('leaves the computer menu as it was', async () => {
  const { user, onQuickFind } = setup();
  const side = within(screen.getByRole('navigation', { name: 'Desktop primary' }));
  expect(side.getAllByRole('button').map((b) => b.textContent)).toEqual(ALL);
  await user.click(side.getByRole('button', { name: 'Quick Find' }));
  expect(onQuickFind).toHaveBeenCalledOnce();
});

it('shows Create a plan as current on an old Discover link, with two people, not a + (+ means save)', () => {
  const { phone } = setup({ start: 'discover' });
  const create = phone.getByRole('button', { name: 'Create plans' });
  expect(create).toHaveAttribute('aria-current', 'page');
  expect(create.querySelector('[data-icon="plan"]')).not.toBeNull();
  expect(create.querySelector('.lucide-plus')).toBeNull();
});

it('marks the page while the phone keyboard is up, so the menu hides, and not when it goes (founder, 17 Dec)', () => {
  const before = window.innerHeight;
  const height = (px: number) => { window.innerHeight = px; fireEvent(window, new Event('resize')); };
  setup();
  const up = () => document.documentElement.hasAttribute('data-keyboard');
  height(800);
  height(400); expect(up()).toBe(false); // Shorter, but nothing is being typed.
  height(800);
  const box = document.body.appendChild(document.createElement('input'));
  box.focus(); expect(up()).toBe(false);
  height(740); expect(up()).toBe(false); // Only the browser's own bar.
  height(450); expect(up()).toBe(true);
  height(800); expect(up()).toBe(false); // Back closed it, with the box still chosen.
  box.remove(); height(before);
});
