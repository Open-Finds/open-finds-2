import { useState } from 'react';
import { setPlanPassword } from '../lib/supabase';
import { passwordProblem } from '../lib/eventEdit';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

/**
 * Pops up when the host switches an event to private (founder, 8 Dec), so
 * people without the app can open the link with a password. It isn't shown
 * on the page afterwards: the host changes it with the date card's pencil.
 * In-app invites never need it.
 */
export function EventPasswordDialog({ planId, open, onClose, ideas }: { planId: string; open: boolean; onClose: () => void;
  /** MD's Settings, tracker 26: a few passwords to tap. */
  ideas?: string[] }) {
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const close = () => { setDraft(''); setError(''); onClose(); };
  const save = async () => {
    const problem = passwordProblem(draft) || (draft.trim() ? '' : 'Type a password, or tap Not now.');
    if (problem) { setError(problem); return; }
    setBusy(true); setError('');
    try { await setPlanPassword(planId, draft.trim()); close(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not save the password.'); }
    finally { setBusy(false); }
  };
  return <Dialog open={open} onOpenChange={(v) => { if (!v && !busy) close(); }}>
    <DialogContent className="sm:max-w-sm">
      <DialogHeader>
        <DialogTitle>Event password</DialogTitle>
        <DialogDescription>People without the app open the link with it. Friends you invite in the app don't need it. Change it any time with the pencil on the date card.</DialogDescription>
      </DialogHeader>
      <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <label className="sr-only" htmlFor="event-password-new">Event password</label>
        <input id="event-password-new" className="ux-field w-full" value={draft} maxLength={64} autoComplete="off" placeholder="e.g. tacos2026" onChange={(e) => setDraft(e.target.value)} />
        {!!ideas?.length && <div className="mt-3">
          <p className="text-small text-muted-foreground">Ideas</p>
          <div className="mt-1 flex flex-wrap gap-2">{ideas.map(idea => <button key={idea} type="button" className="min-h-11 rounded-full border border-border bg-card px-3.5 text-small hover:bg-muted" onClick={() => { setDraft(idea); setError(''); }}>{idea}</button>)}</div>
        </div>}
        {error && <p role="alert" className="mt-2 text-small text-destructive-text">{error}</p>}
        <div className="mt-4 flex gap-2">
          <button type="submit" className="btn-primary flex-1" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button>
          <button type="button" className="btn-ghost" disabled={busy} onClick={close}>Not now</button>
        </div>
      </form>
    </DialogContent>
  </Dialog>;
}
