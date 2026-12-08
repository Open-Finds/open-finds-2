import { useState } from 'react';
import { ChevronLeft, Lock } from 'lucide-react';
import { LoginPage } from '../pages/Login';
import { unlockPrivatePlan } from '../lib/supabase';
import { FriendsTogether } from './EventCover';

/**
 * A private event opened by someone who can't see it yet (founder, 7-8 Dec).
 * Like a private Facebook event it says only that it's private. If the host set
 * a password, typing it opens the event on this phone, no account needed.
 * Signed out, they can also sign in: an in-app invite opens it without a password.
 * The event page's cover runs edge to edge across the top with the lock on it
 * (founder, 8 Dec). It is always the app's own picture: the host's photo stays
 * hidden like everything else about a private event.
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

  return <div className="ux-page event-summary-page relative flex flex-col items-center text-center">
    <div className="event-cover relative self-stretch">
      <div className="relative h-[calc(env(safe-area-inset-top,0px)+13rem)] overflow-hidden rounded-b-lg border-b border-border bg-muted sm:h-[calc(env(safe-area-inset-top,0px)+15rem)]">
        <FriendsTogether />
      </div>
      {onBack && <button onClick={onBack} aria-label="Back" className="ux-icon absolute left-4 top-[calc(env(safe-area-inset-top,0px)+1rem)] rounded-full bg-card/90 text-foreground"><ChevronLeft size={28} strokeWidth={2.5} /></button>}
      <span className="absolute -bottom-8 left-1/2 flex size-16 -translate-x-1/2 items-center justify-center rounded-full border border-border bg-card text-info shadow-2"><Lock size={28} aria-hidden /></span>
    </div>
    <h1 className="mt-12 text-title">This event is private</h1>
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
