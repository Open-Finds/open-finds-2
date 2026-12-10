import { useEffect, useState } from 'react';
import { BookmarkCheck, BookmarkPlus } from 'lucide-react';
import { fetchInvitedPlanIds, fetchSavedPlanIds, savePlan, unsavePlan } from '../lib/supabase';
import { navigate } from '../lib/router';

/**
 * Keep someone else's plan in your own Calendar (founder, 10 Dec). It stays
 * linked to the host's event, so changes show up. Without an account it's kept
 * on this phone. Hidden when an in-app invite already puts it in the Calendar.
 */
export function SavePlanButton({ planId, signedIn }: { planId: string; signedIn: boolean }) {
  const [state, setState] = useState<'loading' | 'invited' | 'saved' | 'unsaved'>('loading');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    (async () => {
      const saved = await fetchSavedPlanIds();
      const invited = !saved.includes(planId) && signedIn ? await fetchInvitedPlanIds() : [];
      if (live) setState(saved.includes(planId) ? 'saved' : invited.includes(planId) ? 'invited' : 'unsaved');
    })().catch(() => { if (live) setState('unsaved'); });
    return () => { live = false; };
  }, [planId, signedIn]);

  if (state === 'loading' || state === 'invited') return null;
  const saved = state === 'saved';
  const toggle = async () => {
    setBusy(true); setError('');
    try {
      await (saved ? unsavePlan(planId) : savePlan(planId));
      setState(saved ? 'unsaved' : 'saved');
    } catch { setError(saved ? 'Could not remove this plan. Please try again.' : 'Could not save this plan. Please try again.'); }
    finally { setBusy(false); }
  };
  return <div className="mt-4">
    <button type="button" className="btn-outline w-full" aria-pressed={saved} disabled={busy} onClick={() => void toggle()}>
      {saved ? <BookmarkCheck size={18} /> : <BookmarkPlus size={18} />}{saved ? 'Plan saved' : 'Save plan'}
    </button>
    {saved && <p role="status" className="mt-2 text-small text-muted-foreground">{signedIn ? 'It’s in your Calendar.' : <>
      Saved on this phone. <button type="button" className="min-h-11 font-semibold text-info underline" onClick={() => navigate('/')}>Sign in</button> to see it in your Calendar.
    </>}</p>}
    {error && <p role="alert" className="mt-2 text-small text-destructive-text">{error}</p>}
  </div>;
}
