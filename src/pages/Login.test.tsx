import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sendPasswordReset } from '../lib/supabase';
import { ChooseUsernamePage } from './ChooseUsername';
import { LoginPage } from './Login';

const mocks = vi.hoisted(() => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://crpkzysdtnoomzimibhe.supabase.co');
  return {
    signInWithOtp: vi.fn(),
    verifyOtp: vi.fn(),
    signInWithPassword: vi.fn(),
    resetPasswordForEmail: vi.fn(),
    upsertProfile: vi.fn(),
    refreshProfile: vi.fn(),
    providers: new Set<string>(),
    session: null as { user: { user_metadata: Record<string, string> } } | null,
  };
});
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ auth: mocks }) }));
vi.mock('../lib/supabase', async (original) => ({
  ...await original<typeof import('../lib/supabase')>(),
  checkUsernameAvailable: async () => true,
  fetchEnabledSignInProviders: async () => mocks.providers,
  upsertProfile: mocks.upsertProfile,
}));
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ session: mocks.session, refreshProfile: mocks.refreshProfile }),
}));

const stagingHome = 'https://theunsaved-git-feature-ai-save-quick-share-date-planner.vercel.app/';
const button = (name: string | RegExp) => screen.getByRole('button', { name });

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mocks.providers = new Set();
  mocks.session = null;
  mocks.signInWithOtp.mockResolvedValue({ error: null });
  mocks.verifyOtp.mockResolvedValue({ error: null });
});

const askForCode = async () => {
  await userEvent.type(screen.getByLabelText('Email'), 'tester@example.test');
  await userEvent.click(button('Email me a code'));
  return screen.findByLabelText('Code');
};

describe('signing in', () => {
  it('has one way in for new and returning people: an email, then its code', async () => {
    render(<LoginPage />);
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.queryByLabelText('Password')).toBeNull();
    const code = await askForCode();
    expect(mocks.signInWithOtp).toHaveBeenCalledWith({ email: 'tester@example.test', options: { shouldCreateUser: true, emailRedirectTo: stagingHome } });
    expect(button(/Send a new code in/)).toBeDisabled();
    await userEvent.type(code, '123 456');
    await userEvent.click(button('Continue'));
    expect(mocks.verifyOtp).toHaveBeenCalledWith({ email: 'tester@example.test', token: '123456', type: 'email' });
    await waitFor(() => expect(localStorage.getItem('unsaved:sign-in-code')).toBeNull());
  });

  it('opens on the code again when the app was closed while reading the email', async () => {
    const first = render(<LoginPage />);
    await askForCode();
    first.unmount();
    render(<LoginPage />);
    expect(screen.getByLabelText('Code')).toBeInTheDocument();
    expect(screen.getByText('tester@example.test')).toBeInTheDocument();
    expect(mocks.signInWithOtp).toHaveBeenCalledTimes(1);
    await userEvent.click(button('Use another email'));
    expect(screen.getByLabelText('Email')).toHaveValue('tester@example.test');
  });

  it('keeps the code page and says what to do when the code is wrong', async () => {
    mocks.verifyOtp.mockResolvedValue({ error: { message: 'Token has expired or is invalid', code: 'otp_expired' } });
    render(<LoginPage />);
    await userEvent.type(await askForCode(), '000000');
    await userEvent.click(button('Continue'));
    expect(await screen.findByRole('alert')).toHaveTextContent(/send a new one/i);
    expect(screen.getByLabelText('Code')).toBeInTheDocument();
  });

  it('asks for nothing from the server without a full address, and stays when the email fails', async () => {
    render(<LoginPage />);
    await userEvent.type(screen.getByLabelText('Email'), 'tester');
    await userEvent.click(button('Email me a code'));
    expect(screen.getByRole('alert')).toHaveTextContent(/full email/);
    expect(mocks.signInWithOtp).not.toHaveBeenCalled();
    mocks.signInWithOtp.mockResolvedValue({ error: { message: 'email rate limit exceeded', code: 'over_email_send_rate_limit' } });
    await userEvent.type(screen.getByLabelText('Email'), '@example.test');
    await userEvent.click(button('Email me a code'));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/more emails/));
    expect(screen.queryByLabelText('Code')).toBeNull();
  });

  it('still takes a password, and shows Google only when it is switched on', async () => {
    mocks.providers = new Set(['google']);
    mocks.signInWithPassword.mockResolvedValue({ data: {}, error: null });
    render(<LoginPage />);
    expect(await screen.findByRole('button', { name: /Continue with Google/ })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Email'), 'tester@example.test');
    await userEvent.click(button('Use password instead'));
    expect(screen.getByLabelText('Email')).toHaveValue('tester@example.test');
    await userEvent.type(screen.getByLabelText('Password'), 'test-password');
    await userEvent.click(button('Sign in'));
    expect(mocks.signInWithPassword).toHaveBeenCalledWith({ email: 'tester@example.test', password: 'test-password' });
  });

  it('sends password recovery to the browser instead of the APK origin', async () => {
    mocks.resetPasswordForEmail.mockResolvedValue({ error: null });
    await sendPasswordReset('tester@example.test');
    expect(mocks.resetPasswordForEmail).toHaveBeenCalledWith('tester@example.test', { redirectTo: stagingHome });
  });
});

describe('the name, after signing in', () => {
  it('keeps what somebody chose when they signed up the older way', async () => {
    mocks.session = { user: { user_metadata: { signup_display_name: 'Test Person', signup_username: 'my_own' } } };
    render(<ChooseUsernamePage />);
    await userEvent.click(button('Continue'));
    await waitFor(() => expect(mocks.refreshProfile).toHaveBeenCalled());
    expect(mocks.upsertProfile).toHaveBeenCalledWith('Test Person', 'my_own');
  });

  it('suggests a username from the name, and never replaces a typed one', async () => {
    mocks.session = { user: { user_metadata: {} } };
    render(<ChooseUsernamePage />);
    const name = screen.getByLabelText('Display Name'), username = screen.getByLabelText('Username');
    await userEvent.type(name, 'Zoë Smith');
    await userEvent.tab();
    await waitFor(() => expect(username).toHaveValue('zoe_smith'));
    await userEvent.clear(username);
    await userEvent.type(username, 'zed');
    await userEvent.type(name, ' Lee');
    await userEvent.tab();
    expect(username).toHaveValue('zed');
  });

  it('uses the name Google gave', async () => {
    mocks.session = { user: { user_metadata: { full_name: 'Sam Lee' } } };
    render(<ChooseUsernamePage />);
    await waitFor(() => expect(screen.getByLabelText('Username')).toHaveValue('sam_lee'));
  });
});
