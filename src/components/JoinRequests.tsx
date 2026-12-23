import { useEffect, useState } from 'react';
import { answerJoinRequest, fetchJoinRequests, type JoinRequest } from '../lib/supabase';
import { PersonInitial } from './PersonInitial';

/** For the host and co-hosts: friends who saw the event in Discover and asked to join. Nothing when nobody has. */
export function JoinRequests({ planId }: { planId: string }) {
  const [list, setList] = useState<JoinRequest[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    fetchJoinRequests(planId).then((rows) => { if (live) setList(rows); }, () => { /* the list is optional */ });
    return () => { live = false; };
  }, [planId]);
  const answer = async (who: JoinRequest, yes: boolean) => {
    setBusy(true); setError(''); setNote('');
    try {
      await answerJoinRequest(planId, who.user_id, yes);
      setList((now) => now.filter((r) => r.user_id !== who.user_id));
      if (yes) setNote(`${who.name} is invited. They show in the list once they answer.`);
    } catch { setError('That could not be saved. Try again.'); } finally { setBusy(false); }
  };
  if (!list.length && !note && !error) return null;
  return <section className="mt-4" aria-label="Asked to join">
    {list.length > 0 && <><h3 className="text-label">Asked to join</h3>
      <ul className="mt-2 grid gap-2">{list.map((r) => <li key={r.user_id} className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-background p-3">
        <PersonInitial name={r.name} /><span className="min-w-0 flex-1 font-semibold [overflow-wrap:anywhere]">{r.name}</span>
        <span className="flex gap-2"><button type="button" className="btn-ghost btn-sm min-h-11" disabled={busy} aria-label={`Not this time, ${r.name}`} onClick={() => void answer(r, false)}>Not this time</button>
          <button type="button" className="btn-secondary btn-sm min-h-11" disabled={busy} aria-label={`Let ${r.name} in`} onClick={() => void answer(r, true)}>Let in</button></span>
      </li>)}</ul></>}
    {note && <p role="status" className="mt-2 text-small text-success">{note}</p>}
    {error && <p role="alert" className="mt-2 text-small text-destructive-text">{error}</p>}
  </section>;
}
