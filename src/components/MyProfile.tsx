import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BIO_MAX, saveBio } from '../lib/supabase';
import { ProfilePicture } from './ProfileButton';

/** My picture, name and a few words, on top of My memories. Changed in place; nobody else sees the words yet. */
export function MyProfile() {
  const { session, displayName } = useAuth();
  const now = String(session?.user.user_metadata?.bio ?? '');
  const [saved, setSaved] = useState<string | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const bio = saved ?? now;
  const save = async () => {
    setBusy(true); setFailed(false);
    try { await saveBio(draft!); setSaved(draft!.trim()); setDraft(null); } catch { setFailed(true); } finally { setBusy(false); }
  };
  return <section aria-label="My profile" className="mt-5">
    <div className="flex items-center gap-4">
      <ProfilePicture className="reference-avatar-large shrink-0" />
      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]"><h2 className="text-heading">{displayName?.trim() || 'My memories'}</h2>
        {draft === null && <p className="text-small text-muted-foreground">{bio || 'A few words about you'}</p>}</div>
      {draft === null && <button type="button" className="grid size-11 shrink-0 place-items-center rounded-full text-info hover:bg-muted" aria-label="Change your bio" onClick={() => setDraft(bio)}><Pencil size={18} aria-hidden /></button>}
    </div>
    {draft !== null && <form className="mt-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <label className="text-label" htmlFor="my-bio">A little bio</label>
      <textarea id="my-bio" className="ux-field mt-2 min-h-20 w-full py-3" maxLength={BIO_MAX} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Always up for noodles" />
      {failed && <p role="alert" className="mt-1 text-small text-destructive-text">That could not be saved. Try again.</p>}
      <div className="mt-2 grid grid-cols-2 gap-2"><button type="button" className="btn-outline" disabled={busy} onClick={() => setDraft(null)}>Cancel</button><button type="submit" className="btn-secondary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div>
    </form>}
  </section>;
}
