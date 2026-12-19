import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronRight, Loader2, Plus } from 'lucide-react';
import { addProblem, addVenuesToPlan, fetchJoinablePlans, STOPS_A_DAY, stopsOn, type JoinablePlan, type PlanVenue } from '../lib/addToPlan';
import { addDays } from '../lib/planDays';
import { NO_DATE_LABEL, isUndecided } from '../lib/noDate';
import { parseLocalDate } from '../lib/time';
import { navigate } from '../lib/router';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { LoadError } from './LoadError';

const dayLabel = (date: string) => parseLocalDate(date).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/,/g, '');

/**
 * "Add to plan" (founder, 17 Dec): a new plan, or one of your upcoming ones.
 * With no upcoming plans it goes straight on to a new plan, as it always did.
 */
export function AddToPlanDialog({ venues: chosen, onClose, onNewPlan, onAdded, onViewPlan, onOpenPlan }: {
  venues: PlanVenue[];
  onClose: () => void;
  onNewPlan: () => void;
  onAdded?: () => void;
  /** Before going to the plan's page: close what's open over it. */
  onViewPlan?: () => void;
  /** Opens the plan somewhere else instead (the phone's share screen hands it to the app). */
  onOpenPlan?: (planId: string) => void;
}) {
  // As they were when this opened: the list behind it may clear its ticks once they're added.
  const [venues] = useState(chosen);
  const [plans, setPlans] = useState<JoinablePlan[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [choosing, setChoosing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ id: string; title: string; count: number; day: number; days: number } | null>(null);
  const startNew = useRef(onNewPlan);
  startNew.current = onNewPlan;

  const load = useCallback(() => {
    let live = true;
    setFailed(false);
    fetchJoinablePlans().then((rows) => {
      if (!live) return;
      if (rows.length) setPlans(rows); else startNew.current();
    }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, []);
  useEffect(() => load(), [load]);

  const add = async (target: JoinablePlan, day: number) => {
    if (busy) return;
    const problem = addProblem(target.stops, venues, day);
    if (problem) { setError(problem); return; }
    setBusy(true); setError('');
    try {
      const count = await addVenuesToPlan(target.plan, venues, day);
      setDone({ id: target.plan.id, title: target.plan.title, count, day, days: target.days });
      onAdded?.();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not add to this plan. Try again.'); }
    finally { setBusy(false); }
  };

  const what = venues.length === 1 ? venues[0].name : `${venues.length} venues`;
  return <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
    <DialogContent className="sm:max-w-md">
      {done ? <>
        <DialogHeader>
          <DialogTitle className="pr-8">Added</DialogTitle>
          <DialogDescription className="[overflow-wrap:anywhere]">{done.count === 1 && venues.length === 1 ? what : `${done.count} ${done.count === 1 ? 'venue' : 'venues'}`} added to {done.title}{done.days > 1 ? `, day ${done.day}` : ''}.</DialogDescription>
        </DialogHeader>
        <button type="button" className="btn-primary" onClick={() => {
          if (onOpenPlan) { onClose(); onOpenPlan(done.id); return; }
          onViewPlan?.(); onClose(); navigate(`/plan/${done.id}/dashboard`);
        }}>View plan<ArrowRight size={17} aria-hidden /></button>
        <button type="button" className="btn-outline" onClick={onClose}><Check size={17} aria-hidden />Done</button>
      </> : <>
        <DialogHeader>
          <DialogTitle className="pr-8">Add to plan</DialogTitle>
          <DialogDescription className="[overflow-wrap:anywhere]">{what}</DialogDescription>
        </DialogHeader>
        {venues.length > STOPS_A_DAY && <p className="text-small text-muted-foreground">Six stops is the most for one day.</p>}
        <button type="button" className="btn-ai" disabled={busy || venues.length > STOPS_A_DAY} onClick={onNewPlan}><Plus size={17} aria-hidden />New plan</button>
        {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
        {failed ? <LoadError onRetry={load} />
          : !plans ? <p role="status" className="flex items-center gap-2 text-small text-muted-foreground"><Loader2 size={16} className="animate-spin" aria-hidden />Finding your plans…</p>
          : <section aria-labelledby="your-plans">
            <h3 id="your-plans" className="mb-2 text-label text-muted-foreground">Or add to an upcoming plan</h3>
            <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">{plans.map((p) => {
              const open = choosing === p.plan.id;
              const count = p.stops.length;
              return <li key={p.plan.id}>
                <button type="button" disabled={busy} aria-expanded={p.days > 1 ? open : undefined}
                  onClick={() => { setError(''); if (p.days > 1) setChoosing(open ? null : p.plan.id); else void add(p, 1); }}
                  className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted disabled:opacity-60">
                  <span className="min-w-0 flex-1">
                    <span className="look-heading block truncate text-body font-medium text-foreground">{p.plan.title}</span>
                    <span className="block text-small text-muted-foreground tabular-nums">{isUndecided(p.plan) ? NO_DATE_LABEL : dayLabel(p.plan.date)}{p.days > 1 ? ` · ${p.days} days` : ''} · {count} {count === 1 ? 'stop' : 'stops'}</span>
                  </span>
                  {p.days > 1 ? <ChevronRight size={18} className={`shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none ${open ? 'rotate-90' : ''}`} aria-hidden /> : <Plus size={18} className="shrink-0 text-info" aria-hidden />}
                </button>
                {open && <div className="flex flex-wrap gap-2 px-4 pb-3" role="group" aria-label={`Which day of ${p.plan.title}`}>{Array.from({ length: p.days }, (_, i) => i + 1).map((day) => (
                  <button key={day} type="button" disabled={busy} onClick={() => void add(p, day)}
                    className="min-h-11 rounded-full border border-border bg-card px-3.5 text-small tabular-nums transition-colors hover:bg-muted disabled:opacity-60">
                    Day {day}{isUndecided(p.plan) ? '' : ` · ${dayLabel(addDays(p.plan.date, day - 1))}`} <span className="text-muted-foreground">{stopsOn(p.stops, day)}/{STOPS_A_DAY}</span>
                  </button>
                ))}</div>}
              </li>;
            })}</ul>
          </section>}
      </>}
    </DialogContent>
  </Dialog>;
}
