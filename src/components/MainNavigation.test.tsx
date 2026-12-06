import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { MainNavigation } from './MainNavigation';

it('puts Quick Find in the middle and Create a plan where Discover was', async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  const onQuickFind = vi.fn();
  render(<MainNavigation view="home" onChange={onChange} onQuickFind={onQuickFind} />);
  const bottom = screen.getByRole('navigation', { name: 'Primary' });
  const labels = [...bottom.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'));
  expect(labels).toEqual(['Home', 'Saved', 'Quick Find', 'Plans', 'Create a plan']);
  expect(screen.queryByRole('button', { name: 'Discover' })).not.toBeInTheDocument();
  await user.click(screen.getAllByRole('button', { name: 'Quick Find' })[0]);
  expect(onQuickFind).toHaveBeenCalledTimes(1);
  expect(onChange).not.toHaveBeenCalled();
  await user.click(screen.getAllByRole('button', { name: 'Create a plan' })[0]);
  expect(onChange).toHaveBeenCalledWith('planner');
});

it('shows Create a plan as current on an old Discover link', () => {
  render(<MainNavigation view="discover" onChange={vi.fn()} onQuickFind={vi.fn()} />);
  expect(screen.getAllByRole('button', { name: 'Create a plan' })[0]).toHaveAttribute('aria-current', 'page');
});

it('Create a plan shows two people, not a + (+ means save)', () => {
  render(<MainNavigation view="home" onChange={vi.fn()} onQuickFind={vi.fn()} />);
  const create = screen.getAllByRole('button', { name: 'Create a plan' })[0];
  expect(create.querySelector('[data-icon="plan"]')).not.toBeNull();
  expect(create.querySelector('.lucide-plus')).toBeNull();
});

it('Quick Find has its name under the button', () => {
  render(<MainNavigation view="home" onChange={vi.fn()} onQuickFind={vi.fn()} />);
  const quick = screen.getAllByRole('button', { name: 'Quick Find' })[0];
  expect(quick).toHaveTextContent('Quick Find');
  expect(quick.querySelector('.ux-plan-button')).not.toBeNull();
});
