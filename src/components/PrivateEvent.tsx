import { useState } from 'react';
import { ChevronLeft, Lock } from 'lucide-react';
import { LoginPage } from '../pages/Login';

/**
 * A private event opened by someone who can't see it (founder, 7 Dec): like a
 * private Facebook event, it says only that it's private. Signed out, they can
 * sign in here and the event opens if they were invited.
 */
export function PrivateEvent({ signedIn, onBack }: { signedIn: boolean; onBack?: () => void }) {
  const [signingIn, setSigningIn] = useState(false);
  // After signing in, the app re-opens this same link with the account.
  if (signingIn && !signedIn) return <LoginPage />;
  return <div className="ux-page relative flex flex-col items-center justify-center text-center">
    {onBack && <button onClick={onBack} aria-label="Back" className="absolute left-4 top-[calc(env(safe-area-inset-top,0px)+1rem)] flex size-11 items-center justify-center rounded-full text-foreground hover:bg-muted"><ChevronLeft size={28} strokeWidth={2.5} /></button>}
    <span className="flex size-16 items-center justify-center rounded-full bg-muted text-info"><Lock size={28} /></span>
    <h1 className="mt-4 text-title">This event is private</h1>
    <p className="mt-2 max-w-sm text-body text-muted-foreground">{signedIn
      ? "You haven't been invited to it. Ask the host to invite you in The Unsaved."
      : 'Only people invited in The Unsaved can see it. Sign in to check your invite.'}</p>
    {!signedIn && <button className="btn-primary mt-6" onClick={() => setSigningIn(true)}>Sign in</button>}
  </div>;
}
