import { useEffect, useRef, useState } from 'react';
import { fetchPlanReminders, REMINDERS, savePlanReminders, saveUsualReminders, type Remind } from '../lib/sharedCalendar';
import { TickButtons } from './TickButtons';

/** When I am reminded of this plan (founder, 28 Dec 2026). Only mine: nobody else's changes. Saved at each tap. */
export function PlanReminders({ planId, timed }: { planId: string; /** It has a start time, so "2 hours before" can be. */ timed: boolean }) {
  const [remind, setRemind] = useState<Remind[] | null>(null), [error, setError] = useState(''), [usual, setUsual] = useState<'ask' | 'saved' | null>(null);
  const run = useRef(0), queue = useRef<Promise<unknown>>(Promise.resolve()), saved = useRef<Remind[]>([]);
  useEffect(() => {
    let live = true;
    // A database without it, or no signal: the page works as before.
    fetchPlanReminders(planId).then((r) => { if (live) { saved.current = r; setRemind(r); } }, () => {});
    return () => { live = false; };
  }, [planId]);
  if (!remind) return null;
  const change = (next: Remind[]) => {
    const mine = ++run.current;
    setRemind(next); setError(''); setUsual('ask');
    queue.current = queue.current.then(() => savePlanReminders(planId, next)).then(() => { saved.current = next; }, () => {
      if (mine === run.current) { setRemind(saved.current); setUsual(null); setError('That could not be saved. Check your connection and try again.'); }
    });
  };
  const always = async () => { try { await saveUsualReminders(remind); setUsual('saved'); } catch { setError('That could not be saved. Check your connection and try again.'); } };
  return <section className="mt-4 rounded-lg border border-border bg-card p-4" aria-labelledby="remind-heading">
    <h3 id="remind-heading" className="text-heading">Remind me</h3>
    <p className="mb-3 mt-1 text-small text-muted-foreground">Only for you. Nobody else's reminders change.</p>
    <TickButtons label="When to remind me" options={REMINDERS} chosen={remind} none="Don't remind me" onChange={change} />
    {!timed && remind.includes('2h') && <p className="mt-2 text-small text-muted-foreground">2 hours before works once the plan has a start time.</p>}
    {usual === 'ask' && <button type="button" className="btn-ghost btn-sm mt-2 text-info" onClick={() => void always()}>Use this for all my plans</button>}
    {usual === 'saved' && <p role="status" className="mt-2 text-small">Saved for all your plans. Ones you set on their own stay as they are.</p>}
    {error && <p role="alert" className="mt-2 text-small text-destructive-text">{error}</p>}
  </section>;
}
