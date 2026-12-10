import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PrivacySwitch } from './PrivacySwitch';

function Harness() {
  const [isPublic, setPublic] = useState(true);
  return <PrivacySwitch isPublic={isPublic} onChange={setPublic} />;
}

beforeEach(() => { localStorage.clear(); vi.useFakeTimers({ shouldAdvanceTime: true }); });
afterEach(() => vi.useRealTimers());

it('one tap flips it, and a short note explains then fades away', async () => {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  render(<Harness />);
  const toggle = screen.getByRole('switch', { name: 'Private event' });
  await user.click(toggle);
  expect(toggle).toHaveAttribute('aria-checked', 'true');
  expect(screen.getByRole('status')).toHaveTextContent('Now private');
  act(() => { vi.advanceTimersByTime(4000); });
  expect(screen.getByRole('status')).toHaveTextContent('');
});

it('the note only shows the first 3 times on this device', async () => {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  render(<Harness />);
  const toggle = screen.getByRole('switch', { name: 'Private event' });
  for (let i = 0; i < 3; i++) { await user.click(toggle); act(() => { vi.advanceTimersByTime(4000); }); }
  await user.click(toggle);
  expect(toggle).toHaveTextContent('Public');
  expect(screen.getByRole('status')).toHaveTextContent('');
});

it('private shows blue (founder, 8 Dec)', () => {
  const { rerender } = render(<PrivacySwitch isPublic={false} onChange={() => {}} />);
  expect(screen.getByText('Private').className).toContain('text-info');
  rerender(<PrivacySwitch isPublic onChange={() => {}} />);
  expect(screen.getByText('Public').className).not.toContain('text-info');
});
