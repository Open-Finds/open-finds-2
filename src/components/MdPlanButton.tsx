import { useState, type ComponentProps } from 'react';
import { Button } from './ui/button';
import { AddToPlanDialog } from './AddToPlanDialog';
import type { PlanVenue } from '../lib/addToPlan';

/**
 * Create Plan, or with MD's Settings tracker 24/25 on, Add to plan: a new plan or one you already have.
 * The new plan still asks when it is, as Create plan always does.
 */
export function MdPlanButton<V extends PlanVenue>({ venue, onPlan, existing, children, ...props }: Omit<ComponentProps<typeof Button>, 'onClick'> & {
  venue: V; onPlan: (venue: V) => void; existing: boolean;
}) {
  const [open, setOpen] = useState(false);
  if (!existing) return <Button {...props} onClick={() => onPlan(venue)}>{children}</Button>;
  const label = typeof props['aria-label'] === 'string' ? props['aria-label'].replace(/^Create Plan/, 'Add to plan') : undefined;
  return <>
    <Button {...props} aria-label={label} onClick={() => setOpen(true)}>Add to plan</Button>
    {open && <AddToPlanDialog venues={[venue]} onClose={() => setOpen(false)} onNewPlan={() => { setOpen(false); onPlan(venue); }} />}
  </>;
}
