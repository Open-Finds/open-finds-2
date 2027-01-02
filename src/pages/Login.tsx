import { BRAND } from '../lib/brand';
import { BrandWordmark } from '../components/BrandWordmark';
import { Suspense, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Mail, Lock, Eye, EyeOff, Loader2, ChevronLeft } from 'lucide-react';
import {
  signIn,
  sendSignInCode,
  verifySignInCode,
  sendPasswordReset,
  signInWithProvider,
  fetchEnabledSignInProviders,
  authLinkError,
  type OAuthProvider,
} from '../lib/supabase';
import { keepWaitingCode, RESEND_AFTER_MS, signInProblem, waitingCode, type WaitingCode } from '../lib/signInCode';
import { LegalLinks } from '../components/LegalLinks';
import { lazyPage } from '../lib/lazyPage';
import type { LegalId } from '../lib/legal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/**
 * A social sign-in button shows only while that provider is switched on in
 * Supabase (Authentication → Providers), checked when the page opens, so
 * there's never a button that can't work and no release is needed to add
 * one. VITE_GOOGLE_SIGN_IN / VITE_FACEBOOK_SIGN_IN = "false" hides it anyway.
 */
const SOCIAL_PROVIDERS: { id: OAuthProvider; label: string; allowed: boolean }[] = [
  { id: 'google', label: 'Continue with Google', allowed: import.meta.env.VITE_GOOGLE_SIGN_IN !== 'false' },
  { id: 'facebook', label: 'Continue with Facebook', allowed: import.meta.env.VITE_FACEBOOK_SIGN_IN !== 'false' },
];

const LegalPage = lazyPage(() => import('../components/LegalPage').then((m) => m.LegalPage), { quietly: false });

const EXPIRED_LINK = 'That link has expired or was already used. Enter your email to get a new one.';
const isEmail = (value: string) => /^\S+@\S+\.\S+$/.test(value);

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

/** start: who are you; code: prove it with the email we sent; password: the older way; reset: a new password. */
type Step = 'start' | 'code' | 'password' | 'reset';

/**
 * One door for everybody (founder, 2 Jan 2027): no Sign In or Sign Up to choose between. Google, or an email address and
 * the code we send to it; somebody new gets an account on the way and is asked their name after. Passwords made before
 * still work, one tap away.
 */
export function LoginPage({ onBack, compact = false }: { onBack?: () => void; compact?: boolean }) {
  const [waiting, setWaiting] = useState<WaitingCode | null>(() => (authLinkError ? null : waitingCode()));
  const [step, setStep] = useState<Step>(authLinkError ? 'reset' : waiting ? 'code' : 'start');
  const [email, setEmail] = useState(waiting?.email ?? '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(authLinkError ? EXPIRED_LINK : null);
  const [resetSent, setResetSent] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [reading, setReading] = useState<LegalId | null>(null);
  const [liveProviders, setLiveProviders] = useState<Set<OAuthProvider>>(new Set());
  const codeField = useRef<HTMLInputElement>(null);
  const socialProviders = compact ? [] : SOCIAL_PROVIDERS.filter((p) => p.allowed && liveProviders.has(p.id));
  const resendIn = waiting ? Math.max(0, Math.ceil((waiting.sentAt + RESEND_AFTER_MS - now) / 1000)) : 0;

  useEffect(() => {
    if (compact) return;
    let live = true;
    void fetchEnabledSignInProviders().then((set) => { if (live) setLiveProviders(set); });
    return () => { live = false; };
  }, [compact]);

  // Counts down to when another code can be asked for.
  useEffect(() => {
    if (step !== 'code' || resendIn === 0) return;
    const timer = setTimeout(() => setNow(Date.now()), 1000);
    return () => clearTimeout(timer);
  }, [step, resendIn, now]);

  // An expired email link leaves #error=… in the address; tidy it once shown.
  useEffect(() => {
    if (authLinkError) window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }, []);

  const go = (to: Step) => { setStep(to); setError(null); setResetSent(false); setCode(''); setPassword(''); setShowPassword(false); };

  /** One thing at a time: shows it is busy, and says what went wrong. */
  const run = async (job: () => Promise<void>) => {
    setLoading(true);
    setError(null);
    try { await job(); } catch (err) { setError(signInProblem(err)); } finally { setLoading(false); }
  };

  const sendCode = async () => {
    const to = email.trim();
    await sendSignInCode(to);
    const sent = { email: to, sentAt: Date.now() };
    keepWaitingCode(sent);
    setWaiting(sent);
    setNow(Date.now());
    setCode('');
  };

  const askForCode = (e: FormEvent) => {
    e.preventDefault();
    const to = email.trim();
    if (!isEmail(to)) { setError('Enter your full email address.'); return; }
    // One was sent to this address a moment ago: it still works, and the server would refuse another.
    if (waiting?.email === to && Date.now() - waiting.sentAt < RESEND_AFTER_MS) { setNow(Date.now()); go('code'); return; }
    void run(async () => { await sendCode(); setStep('code'); });
  };

  const checkCode = (e: FormEvent) => {
    e.preventDefault();
    if (!code) { setError('Type the code from the email.'); codeField.current?.focus(); return; }
    void run(async () => {
      await verifySignInCode(waiting?.email ?? email.trim(), code);
      keepWaitingCode(null); // AuthContext picks up the session and the app opens
    });
  };

  const checkPassword = (e: FormEvent) => {
    e.preventDefault();
    if (!isEmail(email.trim()) || !password) { setError('Enter your email and password.'); return; }
    void run(async () => { await signIn(email.trim(), password); keepWaitingCode(null); });
  };

  const askForReset = (e: FormEvent) => {
    e.preventDefault();
    if (!isEmail(email.trim())) { setError('Enter the email you signed up with.'); return; }
    void run(async () => { await sendPasswordReset(email.trim()); setResetSent(true); });
  };

  const handleProvider = async (provider: OAuthProvider) => {
    setLoading(true);
    setError(null);
    try {
      await signInWithProvider(provider); // leaves the page on success
    } catch (err) {
      setError(signInProblem(err));
      setLoading(false);
    }
  };

  const iconClass = 'pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground';
  const problem = error && (
    <div role="alert" className="mb-5 rounded-md border border-destructive-text/30 bg-destructive-soft px-4 py-3 text-small text-destructive-text">{error}</div>
  );
  const emailField = (
    <div className="flex flex-col gap-2">
      <Label htmlFor="login-email">Email</Label>
      <div className="relative">
        <Mail size={17} className={iconClass} aria-hidden />
        <Input id="login-email" name="email" type="email" inputMode="email" value={email} onChange={(e) => { setEmail(e.target.value); setError(null); }}
          placeholder="you@example.com" autoComplete="email" autoCapitalize="none" spellCheck={false} className="pl-11" />
      </div>
    </div>
  );
  const mainButton = (words: string, busy: string) => (
    <Button type="submit" size="lg" full disabled={loading}>{loading ? <><Loader2 className="animate-spin" /> {busy}</> : words}</Button>
  );
  const heading = (title: string, words: ReactNode) => (
    <div className="mb-5"><h2 className="text-heading text-foreground">{title}</h2><p className="mt-1 text-small text-muted-foreground [overflow-wrap:anywhere]">{words}</p></div>
  );

  return (
    // Phones fill the viewport; larger screens centre a bounded card instead
    // of stretching the form across the width of a monitor.
    <div className={compact ? 'flex flex-col items-center' : 'flex min-h-screen min-h-[100dvh] flex-col items-center justify-center bg-background px-5 py-10 sm:px-6'}>
      <div className="w-full max-w-md">
        <div className="flex flex-col items-center text-center">
          <h1 className="w-full max-w-[208px]">
            <BrandWordmark className="block" />
          </h1>
          <p className="mt-3 brand-title text-base text-foreground">{BRAND.tagline}</p>
        </div>

        <div className="mt-8 rounded-lg border border-border bg-card p-5 sm:p-7">
          {step === 'start' && <>
            {problem}
            {socialProviders.length > 0 && (
              <div className="mb-5 flex flex-col gap-3">
                {socialProviders.map((p) => (
                  <Button key={p.id} type="button" variant="outline" size="lg" full disabled={loading} onClick={() => handleProvider(p.id)}>
                    {p.id === 'google' && <GoogleMark />} {p.label}
                  </Button>
                ))}
                <div className="flex items-center gap-3 text-label text-muted-foreground">
                  <span className="h-px flex-1 bg-border" /> or <span className="h-px flex-1 bg-border" />
                </div>
              </div>
            )}
            <form onSubmit={askForCode} className="flex flex-col gap-4" noValidate>
              {emailField}
              {mainButton('Email me a code', 'Sending…')}
            </form>
            <p className="mt-3 text-center text-small text-muted-foreground">New here? This makes your account too.</p>
            <Button variant="ghost" full className="mt-2" onClick={() => go('password')}>Use password instead</Button>
          </>}

          {step === 'code' && <>
            {heading('Check your email', <>We sent a code to <strong className="font-semibold text-foreground">{waiting?.email}</strong>. If it isn't there, look in spam.</>)}
            {problem}
            <form onSubmit={checkCode} className="flex flex-col gap-4" noValidate>
              <div className="flex flex-col gap-2">
                <Label htmlFor="login-code">Code</Label>
                <Input ref={codeField} id="login-code" name="code" type="text" inputMode="numeric" autoComplete="one-time-code" value={code}
                  onChange={(e) => { setCode(e.target.value.replace(/\D/g, '').slice(0, 10)); setError(null); }}
                  className="text-center text-heading tracking-[0.3em]" />
              </div>
              {mainButton('Continue', 'Checking…')}
            </form>
            <Button variant="ghost" full className="mt-3" disabled={loading || resendIn > 0} onClick={() => void run(sendCode)}>
              {resendIn > 0 ? `Send a new code in ${resendIn}s` : 'Send a new code'}
            </Button>
            <Button variant="ghost" full onClick={() => { keepWaitingCode(null); go('start'); }}>Use another email</Button>
          </>}

          {step === 'password' && <>
            {heading('Use your password', 'For accounts that already have one.')}
            {problem}
            <form onSubmit={checkPassword} className="flex flex-col gap-4" noValidate>
              {emailField}
              <div className="flex flex-col gap-2">
                <Label htmlFor="login-password">Password</Label>
                <div className="relative">
                  <Lock size={17} className={iconClass} aria-hidden />
                  <Input id="login-password" name="password" type={showPassword ? 'text' : 'password'} value={password}
                    onChange={(e) => { setPassword(e.target.value); setError(null); }} autoComplete="current-password" className="pl-11 pr-12" />
                  <button type="button" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-0.5 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-primary-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
                <button type="button" onClick={() => go('reset')} className="min-h-11 self-end text-label text-info underline-offset-2 hover:underline">Forgot password?</button>
              </div>
              {mainButton('Sign in', 'Signing in…')}
            </form>
            <Button variant="ghost" full className="mt-3" onClick={() => go('start')}>Email me a code instead</Button>
          </>}

          {step === 'reset' && <>
            {heading('Reset your password', "We'll email you a link to set a new one.")}
            {problem}
            {resetSent ? (
              <p role="status" className="rounded-md border border-border bg-primary-soft px-4 py-3 text-small text-primary-soft-foreground [overflow-wrap:anywhere]">
                If there's an account for {email.trim()}, a reset link is on its way. Check your inbox (and spam).
              </p>
            ) : (
              <form onSubmit={askForReset} className="flex flex-col gap-4" noValidate>
                {emailField}
                {mainButton('Send reset link', 'Sending…')}
              </form>
            )}
            <Button variant="ghost" full className="mt-3" onClick={() => go('start')}><ChevronLeft size={16} /> Back to sign in</Button>
          </>}

          {onBack && step === 'start' && <Button variant="ghost" full onClick={onBack}>Back</Button>}
        </div>

        <p className="mt-6 text-center text-small text-muted-foreground">
          Your notes are private. Friends you accept can see places you save, and you can turn that off in Settings.
        </p>
        <LegalLinks onOpen={setReading} before="By continuing you agree to our" />
        {reading && <Suspense fallback={null}><LegalPage id={reading} onBack={() => setReading(null)} /></Suspense>}
      </div>
    </div>
  );
}
