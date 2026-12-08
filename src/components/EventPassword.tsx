import { useEffect, useState } from 'react';
import { Check, Copy, KeyRound } from 'lucide-react';
import { getPlanPassword, setPlanPassword } from '../lib/supabase';
import { copyToClipboard } from '../lib/invite';

/**
 * The host's password for a private event (founder, 8 Dec). With it, people
 * without the app can open the event from the link. In-app invites don't need
 * it. Only the host sees or changes it; changing it locks out phones that got
 * in with the old one but never RSVP'd.
 */
export function EventPassword({ planId }: { planId: string }) {
  const [password, setPassword] = useState<string | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    getPlanPassword(planId).then((p) => { if (live) setPassword(p); }, () => { if (live) setPassword(null); });
    return () => { live = false; };
  }, [planId]);

  const save = async (value: string) => {
    const next = value.trim();
    if (next && (next.length < 4 || next.length > 64)) { setError('Use 4 to 64 characters.'); return; }
    setBusy(true); setError('');
    try { await setPlanPassword(planId, next); setPassword(next || null); setEditing(false); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not save the password.'); }
    finally { setBusy(false); }
  };

  if (password === undefined) return null;
  return <section className="mt-3 rounded-lg border border-border bg-card p-4" aria-labelledby="event-password-heading">
    <h2 id="event-password-heading" className="flex items-center gap-2 text-label"><KeyRound size={16} className="text-info" />Event password</h2>
    {editing ? <form className="mt-2" onSubmit={(e) => { e.preventDefault(); void save(draft); }}>
      <label className="sr-only" htmlFor="event-password-input">Event password</label>
      <input id="event-password-input" className="ux-field w-full" value={draft} maxLength={64} autoComplete="off" placeholder="e.g. tacos2026" onChange={(e) => setDraft(e.target.value)} />
      {error && <p role="alert" className="mt-2 text-small text-destructive-text">{error}</p>}
      <div className="mt-3 flex gap-2">
        <button type="submit" className="btn-primary btn-sm flex-1" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        <button type="button" className="btn-outline btn-sm" disabled={busy} onClick={() => { setEditing(false); setError(''); }}>Cancel</button>
      </div>
      {password && <button type="button" className="btn-ghost btn-sm mt-2 w-full text-destructive-text" disabled={busy} onClick={() => void save('')}>Remove password</button>}
    </form> : password ? <>
      <div className="mt-2 flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-md bg-muted px-3 py-2 text-body">{password}</code>
        <button type="button" className="btn-ghost size-11 shrink-0 p-0 text-info" aria-label="Copy password"
          onClick={async () => { if (await copyToClipboard(password)) { setCopied(true); window.setTimeout(() => setCopied(false), 1500); } }}>{copied ? <Check size={18} /> : <Copy size={18} />}</button>
        <button type="button" className="btn-outline btn-sm shrink-0" onClick={() => { setDraft(password); setEditing(true); }}>Change</button>
      </div>
      <p className="mt-2 text-small text-muted-foreground">Send it with the link. Friends you invite in the app don't need it.</p>
    </> : <>
      <p className="mt-1 text-small text-muted-foreground">Add one so people without the app can open the link.</p>
      <button type="button" className="btn-outline btn-sm mt-2" onClick={() => { setDraft(''); setEditing(true); }}>Add password</button>
    </>}
  </section>;
}
