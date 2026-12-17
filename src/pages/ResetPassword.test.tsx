import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { ResetPasswordPage } from './ResetPassword';

const update = vi.hoisted(() => vi.fn());
vi.mock('../lib/supabase', () => ({ updateUserPassword: update }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ endPasswordRecovery: vi.fn() }) }));

beforeEach(() => update.mockReset().mockResolvedValue(undefined));

const save = (password: string) => {
  const { container } = render(<ResetPasswordPage />);
  container.querySelectorAll('input').forEach((input) => fireEvent.change(input, { target: { value: password } }));
  fireEvent.submit(container.querySelector('form')!);
};

it('asks for at least 8 characters, the same as Supabase (founder, 16 Dec)', async () => {
  save('sevench');
  expect(await screen.findByText('Use at least 8 characters.')).toBeInTheDocument();
  expect(update).not.toHaveBeenCalled();
});

it('saves a password of exactly 8 characters', async () => {
  save('eightchr');
  await vi.waitFor(() => expect(update).toHaveBeenCalledWith('eightchr'));
});
