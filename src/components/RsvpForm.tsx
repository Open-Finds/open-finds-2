import { useState } from 'react';
import { Check, HelpCircle, PartyPopper, X } from 'lucide-react';
import { changeRsvp, GuestRemovedError, insertRsvp, sendGuestRsvpPushNotification, setGuestName, type Plan, type Rsvp, type Stop } from '../lib/supabase';
import { forgetMyRsvp, planKey, readMyRsvp, saveMyRsvp, type MyRsvp } from '../lib/myRsvp';
import { isUndecided } from '../lib/noDate';
import { AddToCalendar } from './AddToCalendar';
import { Confetti } from './Confetti';

/**
 * "Are you in?" on the event page itself (founder, 7 Dec): guests answer here and
 * the RSVP list updates for everyone. No separate invite or confirmation pages.
 * The phone remembers its answer, so changing it later edits the same RSVP.
 */
export function RsvpForm({ plan, stops = [], signedInName, account, onAnswered, confirmIds = [] }: { plan: Plan; /** For the calendar, once they are in. */ stops?: Stop[]; signedInName?: string; /** What this account answered before, on any phone. */ account?: Rsvp; onAnswered: () => void; confirmIds?: string[] }) {
  const [given, setMine] = useState<MyRsvp | null>(null);
  const [kept] = useState<MyRsvp | null>(() => readMyRsvp(plan.id));
  // The account's own answer before what this phone remembers: answering on a second phone changes it, and never adds them twice.
  const mine = given ?? (account && account.status !== 'pending' ? { id: account.id, key: planKey(plan.id), name: account.name, status: account.status } : account ? null : kept);
  const [changing, setChanging] = useState(false);
  const [name, setName] = useState(signedInName ?? '');
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  /** The answer just tapped, shown while it is being saved. It goes back to the question if that fails. */
  const [sending, setSending] = useState<MyRsvp['status'] | null>(null), busy = !!sending;
  const [error, setError] = useState('');
  const [celebrate, setCelebrate] = useState(false);
  const [removed, setRemoved] = useState(false);

  if (plan.canceled) return null;
  if (removed) return <section role="alert" className="mt-4 rounded-lg border border-border bg-card p-4">
    <p className="text-label">The host removed you from this event</p>
    <p className="mt-1 text-small text-muted-foreground">Your answer was taken off the guest list. Ask the host if you think this is a mistake.</p>
  </section>;

  const answer = async (status: 'in' | 'maybe' | 'declined') => {
    const who = (signedInName || name).trim();
    if (!mine && !who) { setError('Please enter your name.'); return; }
    setSending(status); setError('');
    try {
      let saved: MyRsvp;
      const before = mine ?? (account && { id: account.id, key: planKey(plan.id), name: account.name, status });
      if (before) {
        await changeRsvp(before.id, before.key, status, status === 'declined' ? reason.trim() : undefined);
        saved = { ...before, status };
      } else {
        // The same key as a private event's password pass, so removing the guest also locks this phone out.
        const key = planKey(plan.id);
        const created = await insertRsvp({ plan_id: plan.id, name: who, status, decline_reason: status === 'declined' ? reason.trim() || null : null, guest_key: key });
        saved = { id: created.id, key, name: who, status };
        if (!signedInName) setGuestName(who);
      }
      saveMyRsvp(plan.id, saved);
      setMine(saved); setChanging(false); setDeclining(false); setReason('');
      if (status === 'in') { setCelebrate(true); window.setTimeout(() => setCelebrate(false), 2500); }
      void sendGuestRsvpPushNotification({ planId: plan.id, rsvpName: saved.name, rsvpStatus: status }).catch(() => {});
      onAnswered();
    } catch (e) {
      if (e instanceof GuestRemovedError) {
        // Their answer is gone: forget it here, say so plainly, and refresh the guest list.
        forgetMyRsvp(plan.id); setMine(null); setChanging(false); setDeclining(false); setRemoved(true);
        onAnswered();
        return;
      }
      setError(e instanceof Error && e.message ? e.message : 'Your answer could not be saved. Please try again.');
    } finally { setSending(null); }
  };

  // Only what is true: a plan with no date is on nobody's calendar, and a guest with no account has no Plans page.
  const undecided = isUndecided(plan);
  const nowWhat = undecided ? signedInName ? "We'll tell you when the date is set." : 'Keep this link. The date will show here.'
    : signedInName ? "It's in your Plans. Add it to your own calendar too." : "Add it to your calendar, so you don't forget.";
  const shown = sending ? { name: mine?.name ?? (signedInName || name).trim(), status: sending } : mine && !changing ? mine : null;

  // The host changed the date, time or place after they said yes: one tap to confirm.
  if (!sending && mine && !changing && mine.status === 'in' && confirmIds.includes(mine.id)) return <section className="mt-4 rounded-lg border-2 border-primary bg-card p-4" aria-labelledby="rsvp-confirm-heading">
    <h3 id="rsvp-confirm-heading" className="text-heading">The plan changed. Still in, {mine.name}?</h3>
    <p className="mt-1 text-small text-muted-foreground">Check the new details above, then let the host know.</p>
    <div className="mt-3 grid grid-cols-2 gap-2">
      <button type="button" className="btn-primary" disabled={busy} onClick={() => void answer('in')}>Yes, still in</button>
      <button type="button" className="btn-outline" disabled={busy} onClick={() => void answer('declined')}>Can&apos;t make it</button>
    </div>
    {error && <p role="alert" className="mt-2 text-small text-destructive-text">{error}</p>}
  </section>;

  if (shown) return <section className="mt-4 rounded-lg border border-border bg-card p-4" aria-live="polite">
    {celebrate && <Confetti />}
    <div className="flex items-center gap-3">
      <span className={`flex size-10 shrink-0 items-center justify-center rounded-full ${shown.status === 'in' ? 'bg-success-soft text-success' : 'bg-muted text-muted-foreground'}`}>
        {shown.status === 'in' ? <PartyPopper size={20} /> : shown.status === 'maybe' ? <HelpCircle size={20} /> : <X size={20} />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-label">{shown.status === 'in' ? `You're in, ${shown.name}!` : shown.status === 'maybe' ? `You might come, ${shown.name}.` : `You can't make it, ${shown.name}.`}</p>
        <p className="text-small text-muted-foreground">{sending ? 'Saving…' : shown.status === 'in' ? nowWhat : shown.status === 'maybe' ? 'The host has been told. Change it when you know.' : 'The host has been told.'}</p>
      </div>
      <button type="button" className="btn-ghost btn-sm shrink-0 text-info" disabled={busy} onClick={() => setChanging(true)}>Change</button>
    </div>
    {/* Saying yes puts it in everybody's calendar: the reason to answer here and not in a chat (founder, 30 Dec 2026). */}
    {!sending && shown.status === 'in' && !undecided && <AddToCalendar plan={plan} stops={stops} className="mt-3" />}
  </section>;

  return <section className="mt-4 rounded-lg border border-border bg-card p-4" aria-labelledby="rsvp-form-heading">
    <h3 id="rsvp-form-heading" className="text-heading">{mine ? 'Change your answer' : 'Are you in?'}</h3>
    {!mine && (signedInName
      ? <p className="mt-1 text-small text-muted-foreground">Answering as <span className="font-semibold text-foreground">{signedInName}</span></p>
      : <label className="mt-3 block text-label" htmlFor="rsvp-name">Your name
        <input id="rsvp-name" className="ux-field mt-2 w-full" value={name} autoComplete="name" onChange={(e) => setName(e.target.value)} /></label>)}
    {declining && <label className="mt-3 block text-label" htmlFor="rsvp-reason">Tell the host why <span className="text-small font-normal text-muted-foreground">· optional</span>
      <input id="rsvp-reason" className="ux-field mt-2 w-full" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></label>}
    {error && <p role="alert" className="mt-3 text-small text-destructive-text">{error}</p>}
    <div className="mt-4 grid grid-cols-2 gap-3">
      {declining
        ? <><button type="button" className="btn-outline" disabled={busy} onClick={() => setDeclining(false)}>Back</button>
          <button type="button" className="btn-primary" disabled={busy} onClick={() => void answer('declined')}>Send answer</button></>
        : <><button type="button" className="btn-primary col-span-2" disabled={busy} onClick={() => void answer('in')}><Check size={18} />I'm in</button>
          <button type="button" className="btn-outline" disabled={busy} onClick={() => void answer('maybe')}><HelpCircle size={18} className="shrink-0" />Maybe</button>
          <button type="button" className="btn-outline px-2" disabled={busy} onClick={() => setDeclining(true)}><X size={18} className="shrink-0" />Can't make it</button></>}
    </div>
    {mine && <button type="button" className="btn-ghost btn-sm mt-2 w-full" onClick={() => { setChanging(false); setDeclining(false); }}>Keep my answer</button>}
  </section>;
}
