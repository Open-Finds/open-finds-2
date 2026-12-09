import { useState } from 'react';
import { CalendarX, ChevronLeft, Lock } from 'lucide-react';
import { LoginPage } from '../pages/Login';
import { unlockPrivatePlan } from '../lib/supabase';
import { BrandWordmark } from './BrandWordmark';

/**
 * A private event opened by someone who can't see it yet (founder, 7-8 Dec).
 * Like a private Facebook event it says only that it's private. If the host set
 * a password, typing it opens the event on this phone, no account needed.
 * Signed out, they can also sign in: an in-app invite opens it without a password.
 * Styled like Home (founder, 9 Dec): the full logo large in the middle, then
 * "Someone saved you a spot" with Home's orange stroke. Nothing about the event
 * (name, date, host, photo) shows until the password is right.
 */
export function PrivateEvent({ planId, hasPassword, signedIn, onBack, onUnlocked }: {
  planId: string; hasPassword: boolean; signedIn: boolean; onBack?: () => void; onUnlocked: () => void;
}) {
  const [signingIn, setSigningIn] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // After signing in, the app re-opens this same link with the account.
  if (signingIn && !signedIn) return <LoginPage />;

  const unlock = async () => {
    if (!password.trim()) { setError('Type the event password.'); return; }
    setBusy(true); setError('');
    try {
      if (await unlockPrivatePlan(planId, password)) onUnlocked();
      else setError("That password isn't right. Check it with the host.");
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not check the password.'); }
    finally { setBusy(false); }
  };

  return <div className="ux-page relative flex min-h-[100dvh] flex-col items-center justify-center pb-10 text-center">
    {onBack && <button onClick={onBack} aria-label="Back" className="ux-icon absolute left-4 top-[calc(env(safe-area-inset-top,0px)+1rem)] rounded-full text-foreground"><ChevronLeft size={28} strokeWidth={2.5} /></button>}
    <BrandWordmark className="block w-52 max-w-[60vw]" />
    <h1 className="mt-8 text-title font-extrabold tracking-tight">Someone saved you a <span className="reference-stroke">spot</span></h1>
    <p className="mt-4 inline-flex items-center gap-1.5 text-label text-info"><Lock size={16} aria-hidden />This event is private</p>
    <p className="mt-2 max-w-sm text-body text-muted-foreground">{hasPassword
      ? 'Enter the password the host gave you.'
      : signedIn ? "You haven't been invited to it. Ask the host to invite you in The Unsaved."
        : 'Only people invited in The Unsaved can see it. Sign in to check your invite.'}</p>
    {hasPassword && <form className="mt-5 w-full max-w-sm text-left" onSubmit={(e) => { e.preventDefault(); void unlock(); }}>
      <label className="block text-label" htmlFor="event-password">Event password
        <input id="event-password" type="password" autoComplete="off" className="ux-field mt-2 w-full" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      {error && <p role="alert" className="mt-2 text-small text-destructive-text">{error}</p>}
      <button type="submit" className="btn-primary mt-3 w-full" disabled={busy}>{busy ? 'Checking…' : 'Open event'}</button>
    </form>}
    {!signedIn && <button className={`${hasPassword ? 'btn-ghost text-info' : 'btn-primary'} mt-4`} onClick={() => setSigningIn(true)}>{hasPassword ? 'Invited in the app? Sign in' : 'Sign in'}</button>}
  </div>;
}

/**
 * A deleted event's link (founder, 9 Dec): the same layout as the private event page,
 * saying the event is no longer available. Nothing about the event is left to show.
 */
export function EventUnavailable({ onBack }: { onBack?: () => void }) {
  return <div className="ux-page relative flex min-h-[100dvh] flex-col items-center justify-center pb-10 text-center">
    {onBack && <button onClick={onBack} aria-label="Back" className="ux-icon absolute left-4 top-[calc(env(safe-area-inset-top,0px)+1rem)] rounded-full text-foreground"><ChevronLeft size={28} strokeWidth={2.5} /></button>}
    <BrandWordmark className="block w-52 max-w-[60vw]" />
    <h1 className="mt-8 text-title font-extrabold tracking-tight">This event is no longer available</h1>
    <p className="mt-4 inline-flex items-center gap-1.5 text-label text-muted-foreground"><CalendarX size={16} aria-hidden />The host deleted it</p>
    <p className="mt-2 max-w-sm text-body text-muted-foreground">Check with the host if you think it's been moved.</p>
    {onBack && <button className="btn-outline mt-6" onClick={onBack}>Back</button>}
  </div>;
}
