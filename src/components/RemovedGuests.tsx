import { useEffect, useState } from 'react';
import { UserCheck } from 'lucide-react';
import { fetchRemovedGuests, letGuestBackIn, type RemovedGuest } from '../lib/supabase';

/**
 * Private events: the people the host or a co-host removed, each with a
 * "Let back in" button (founder, 9 Dec). A password guest can then open the
 * event again with the current password; an account guest is invited again.
 * Only that one person comes back. Shows nothing when nobody was removed.
 */
export function RemovedGuests({ planId, refreshKey = 0 }: { planId: string; refreshKey?: number }) {
  const [list, setList] = useState<RemovedGuest[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    fetchRemovedGuests(planId).then((l) => { if (live) setList(l); }, () => { /* the list is optional */ });
    return () => { live = false; };
  }, [planId, refreshKey]);

  const letIn = async (g: RemovedGuest) => {
    setBusy(g.id); setError(''); setNote('');
    try {
      const kind = await letGuestBackIn(g.id);
      setList((l) => l.filter((x) => x.id !== g.id));
      setNote(kind === 'account' ? `${g.name} is invited again.` : `${g.name} can open the event again with the password.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not let this guest back in.');
    } finally { setBusy(null); }
  };

  if (!list.length && !note && !error) return null;
  return <section className="mt-4" aria-label="Removed guests">
    {list.length > 0 && <>
      <h3 className="text-label text-muted-foreground">Removed</h3>
      <ul className="mt-2 space-y-2">
        {list.map((g) => <li key={g.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl border border-border bg-background px-4 py-2">
          <span className="min-w-0 truncate text-muted-foreground">{g.name}</span>
          <button type="button" className="btn-outline btn-sm shrink-0" disabled={busy === g.id} onClick={() => void letIn(g)} aria-label={`Let ${g.name} back in`}>
            <UserCheck size={16} aria-hidden />{busy === g.id ? 'Letting in…' : 'Let back in'}
          </button>
        </li>)}
      </ul>
    </>}
    {note && <p role="status" className="mt-2 text-small text-success">{note}</p>}
    {error && <p role="alert" className="mt-2 text-small text-destructive-text">{error}</p>}
  </section>;
}
