import { useState } from 'react';
import { CalendarPlus, Plus } from 'lucide-react';
import { Button } from './ui/button';
import { addVenueToPlan, plansToJoin } from '../lib/mdAddToPlan';
import { formatTime, parseLocalDate } from '../lib/time';
import { NO_DATE_LABEL, isUndecided } from '../lib/noDate';
import type { Plan } from '../lib/supabase';
import { cn } from '../lib/utils';

const day = (date: string) => parseLocalDate(date).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' });

/** MD's Settings, tracker 16: put a place just found into a plan you already have, or start a new one with it. */
export function MdAddToPlan({ venue, onNewPlan, className }: {
  venue: { name: string; address: string; link?: string | null };
  onNewPlan?: () => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [plans, setPlans] = useState<Plan[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  const show = async () => {
    setOpen(true); setError(''); setDone(''); setPlans(undefined);
    try { setPlans(await plansToJoin()); } catch { setError("Couldn't load your plans. Close this and try again."); }
  };
  const add = async (plan: Plan) => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const time = await addVenueToPlan(plan, venue);
      setDone(`Added to ${plan.title}${time ? ` at ${formatTime(time)}` : ''}. You can change it on the event page.`);
      setOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn't add it to that plan. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (!open) return <div className={cn('grid gap-1', className)}>
    <Button type="button" variant="outline" aria-label={`Add ${venue.name} to a plan`} onClick={() => void show()}><CalendarPlus aria-hidden="true" />Add to a plan</Button>
    {done && <p role="status" className="text-small text-muted-foreground">{done}</p>}
  </div>;
  return <div className={cn('grid gap-2 rounded-lg border border-border bg-card p-3', className)} role="group" aria-label="Add to a plan">
    <p className="text-label">Add to which plan?</p>
    {!plans && !error && <p role="status" className="text-small text-muted-foreground">Loading your plans…</p>}
    {plans?.length === 0 && <p className="text-small text-muted-foreground">No upcoming plans yet.</p>}
    {!!plans?.length && <div className="grid max-h-[252px] gap-2 overflow-y-auto">
      {plans.map(plan => <Button key={plan.id} type="button" variant="outline" disabled={busy}
        className="h-auto min-w-0 justify-between gap-3 whitespace-normal py-2 text-left" onClick={() => void add(plan)}>
        <span className="min-w-0 break-words">{plan.title}</span><span className="shrink-0 text-small text-muted-foreground">{isUndecided(plan) ? NO_DATE_LABEL : day(plan.date)}</span>
      </Button>)}
    </div>}
    {onNewPlan && <Button type="button" variant="outline" disabled={busy} onClick={onNewPlan}><Plus aria-hidden="true" />Create a new plan</Button>}
    {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
    <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
  </div>;
}
