import { useState, type ComponentProps } from 'react';
import { Button } from './ui/button';
import { AddToPlanDialog } from './AddToPlanDialog';
import type { PlanVenue } from '../lib/addToPlan';

/**
 * Create plan, or with MD's Settings tracker 24/25 on, Add to plan: a new plan or one you already have.
 * The new plan still asks when it is, as Create plan always does.
 */
export function MdPlanButton<V extends PlanVenue>({ venue, onPlan, existing, onViewPlan, onOpenPlan, children, ...props }: Omit<ComponentProps<typeof Button>, 'onClick'> & {
  venue: V; onPlan: (venue: V) => void; existing: boolean;
  /** Tracker 24: closes the pop-up this sits in, so View plan shows the plan. */
  onViewPlan?: () => void;
  /** Tracker 24: on the phone's share screen, opens the plan in the app. */
  onOpenPlan?: (planId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  if (!existing) return <Button {...props} onClick={() => onPlan(venue)}>{children}</Button>;
  const label = typeof props['aria-label'] === 'string' ? props['aria-label'].replace(/^Create plan/i, 'Add to plan') : undefined;
  return <>
    <Button {...props} aria-label={label} onClick={() => setOpen(true)}>Add to plan</Button>
    {open && <AddToPlanDialog venues={[venue]} onClose={() => setOpen(false)} onNewPlan={() => { setOpen(false); onPlan(venue); }}
      onViewPlan={onViewPlan} onOpenPlan={onOpenPlan} />}
  </>;
}
