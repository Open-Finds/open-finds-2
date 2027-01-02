import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Button } from './ui/button';
import { answerAddressCheck, fetchAddressCheck, type AddressCheck as Status } from '../lib/supabase';
import { OWN_UNCHECKED_ADDRESS_NOTICE, UNCHECKED_ADDRESS_NOTICE } from '../lib/venuePage';

/**
 * A venue Google has not confirmed: the warning, and "Is this address correct?".
 * Founder decisions (2 Dec 2026): no count is shown (people copy a visible count); the saver can confirm
 * it too; Yes takes a second tap so an accidental press does not count; No is one tap (the safe way).
 * The warning goes once Yes leads No by ten (decided in the database).
 * If the status cannot be read, the warning stays: never claim an address is fine without knowing.
 */
export function AddressCheck({ venueId, owned, signedIn, onLoginRequired }: {
  venueId: string; owned: boolean; signedIn: boolean; onLoginRequired?: () => void;
}) {
  const [status, setStatus] = useState<Status | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [thanks, setThanks] = useState(false);

  useEffect(() => {
    let live = true;
    fetchAddressCheck(venueId).then((s) => { if (live) setStatus(s); }).catch(() => undefined);
    return () => { live = false; };
  }, [venueId, signedIn]);

  const answer = async (correct: boolean) => {
    setConfirming(false);
    if (!signedIn) { onLoginRequired?.(); return; }
    setBusy(true); setError('');
    try { setStatus(await answerAddressCheck(venueId, correct)); setThanks(true); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not send your answer. Try again.'); }
    finally { setBusy(false); }
  };
  const askYes = () => {
    if (!signedIn) { onLoginRequired?.(); return; }
    setThanks(false); setError(''); setConfirming(true);
  };

  if (status?.confirmed) {
    return <p className="mt-3 flex items-start gap-2 rounded-md bg-success-soft px-4 py-3 text-small">
      <CheckCircle2 size={18} aria-hidden className="shrink-0" />
      <span>Address confirmed by people who&rsquo;ve been there.</span>
    </p>;
  }
  const label = `address-check-${venueId}`;
  return (
    <div className="mt-3 grid gap-2 rounded-md bg-warning-soft px-4 py-3 text-small">
      <p className="flex items-start gap-2"><AlertTriangle size={18} aria-hidden className="shrink-0" />
        {owned ? OWN_UNCHECKED_ADDRESS_NOTICE : UNCHECKED_ADDRESS_NOTICE}</p>
      {confirming ? <>
        <p id={label} className="font-semibold">Confirm this address is correct?</p>
        <div role="group" aria-labelledby={label} className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={busy} onClick={() => void answer(true)}>Yes, it&rsquo;s correct</Button>
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => setConfirming(false)}>Cancel</Button>
        </div>
      </> : owned ? (
        status?.my_answer === true
          ? <p className="text-muted-foreground">You&rsquo;ve checked this address.</p>
          : <Button variant="outline" size="sm" className="w-fit" disabled={busy} onClick={askYes}>I&rsquo;ve checked this address</Button>
      ) : <>
        <p id={label} className="font-semibold">Been here? Is this address correct?</p>
        <div role="group" aria-labelledby={label} className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={busy} aria-pressed={status?.my_answer === true} onClick={askYes}>Yes</Button>
          <Button variant="outline" size="sm" disabled={busy} aria-pressed={status?.my_answer === false} onClick={() => void answer(false)}>No</Button>
        </div>
      </>}
      {thanks && !error && !confirming && <p role="status">Thanks, your answer counts.</p>}
      {error && <p role="alert" className="text-destructive-text">{error}</p>}
    </div>
  );
}
