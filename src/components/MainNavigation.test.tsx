import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ClipboardPaste } from 'lucide-react';
import { expect, it, vi } from 'vitest';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ displayName: 'Robin', username: 'robin', session: { user: { id: 'me', user_metadata: { profile_photo: 'https://example.com/me.jpg' } } } }) }));
vi.mock('../lib/supabase', () => ({ supabase: {} }));
import { MainNavigation, type AppView } from './MainNavigation';

function setup(view: AppView = 'home', addOpen = false) {
  const onChange = vi.fn(), onAdd = vi.fn();
  render(<MainNavigation view={view} onChange={onChange} onAdd={onAdd} addOpen={addOpen} />);
  return { user: userEvent.setup(), onChange, onAdd, phone: within(screen.getByRole('navigation', { name: 'Primary' })), side: within(screen.getByRole('navigation', { name: 'Desktop primary' })) };
}
const names = (menu: ReturnType<typeof setup>['phone']) => menu.getAllByRole('button').map((b) => b.querySelector('span:last-child:not([aria-hidden])')?.textContent ?? [...b.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent).join(''));

it('has four pages that never move, with Add in the middle (founder, 26 Dec 2026)', () => {
  for (const view of ['home', 'friends'] as const) {
    const { phone } = setup(view);
    expect(names(phone)).toEqual(['Home', 'Discover', 'Add', 'Plans', 'You']);
    const left = phone.getAllByRole('button').filter((b) => b.textContent !== 'Add').map((b) => parseFloat(b.style.left));
    expect([...left].sort((a, b) => a - b)).toEqual(left);
    document.body.innerHTML = '';
  }
});

it('You is my own picture, with the word under it (founder, 26 Dec 2026)', () => {
  const { phone } = setup();
  expect(phone.getByRole('button', { name: 'You' }).querySelector('img')).toHaveAttribute('src', 'https://example.com/me.jpg');
  expect(phone.getByRole('button', { name: 'Plans' }).querySelector('img')).toBeNull();
});

it('opens a page with one tap, and the page they are on again', async () => {
  const { user, phone, onChange } = setup('events');
  await user.click(phone.getByRole('button', { name: 'You' }));
  await user.click(phone.getByRole('button', { name: 'Plans' }));
  expect(onChange.mock.calls).toEqual([['friends'], ['events']]);
});

it('Add says whether its window is open', async () => {
  const { user, phone, onAdd, onChange } = setup('home', true);
  const add = phone.getByRole('button', { name: 'Add' });
  expect(add).toHaveAttribute('aria-expanded', 'true');
  await user.click(add);
  expect(onAdd).toHaveBeenCalledOnce();
  expect(onChange).not.toHaveBeenCalled();
});

it('keeps the menu words upright (founder, 26 Dec 2026)', () => {
  const { phone } = setup();
  for (const button of phone.getAllByRole('button')) expect(button.style.transform).toBe('');
});

it.each([['home', 'Home', 'page'], ['venues', 'Discover', 'page'], ['planner', 'Plans', 'true'], ['discover', 'Plans', 'true'], ['settings', 'You', 'true']] as const)('on %s, %s is marked', (view, name, current) => {
  const { phone } = setup(view);
  expect(phone.getByRole('button', { name })).toHaveAttribute('aria-current', current);
  expect(phone.getAllByRole('button').filter((b) => b.hasAttribute('aria-current'))).toHaveLength(1);
});

it('has the same names on a computer, with Settings at the end', async () => {
  const { user, side, onChange } = setup('settings');
  expect(names(side)).toEqual(['Add', 'Home', 'Discover', 'Plans', 'You', 'Settings']);
  expect(side.getByRole('button', { name: 'Settings' })).toHaveAttribute('aria-current', 'page');
  expect(side.getByRole('button', { name: 'Home' })).not.toHaveAttribute('aria-current');
  await user.click(side.getByRole('button', { name: 'Discover' }));
  expect(onChange).toHaveBeenCalledWith('venues');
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

it("MD's Settings, tracker 8: the plus shows what Michael chose it to open", async () => {
  const onAdd = vi.fn();
  render(<MainNavigation view="home" onChange={vi.fn()} onAdd={onAdd} addFace={{ label: 'Paste', Icon: ClipboardPaste }} />);
  const phone = within(screen.getByRole('navigation', { name: 'Primary' }));
  expect(phone.queryByRole('button', { name: 'Add' })).toBeNull();
  await userEvent.setup().click(phone.getByRole('button', { name: 'Paste' }));
  expect(onAdd).toHaveBeenCalledOnce();
});
