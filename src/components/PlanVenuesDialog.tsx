import { useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import type { SharedVenue } from '../lib/aiSave';
import { STOPS_A_DAY } from '../lib/addToPlan';
import { cn } from '../lib/utils';

/** What Create Plan passes on: the first venue, and any others for the same plan. */
export type PlanVenues = (venue: SharedVenue, more?: SharedVenue[]) => void;

/**
 * A post with several venues, after Create Plan (founder, 17 Dec): choose one
 * or more for a single new plan. All ticked to begin with, up to a day's worth.
 */
export function PlanVenuesDialog({ venues, onClose, onPlan }: { venues: SharedVenue[]; onClose: () => void; onPlan: PlanVenues }) {
  const [ticked, setTicked] = useState(() => venues.map((_, i) => i).slice(0, STOPS_A_DAY));
  const full = ticked.length >= STOPS_A_DAY;
  const toggle = (i: number) => setTicked((now) => now.includes(i) ? now.filter((x) => x !== i) : [...now, i].sort((a, b) => a - b));
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle className="pr-8">Create Plan</DialogTitle>
        <DialogDescription>Choose the venues for this plan.</DialogDescription>
      </DialogHeader>
      <div role="group" aria-label="Venues for this plan" className="grid gap-2">{venues.map((venue, i) => {
        const on = ticked.includes(i);
        return <label key={i} className={cn('flex items-center gap-3 rounded-lg border p-3', on ? 'border-primary bg-card ring-2 ring-inset ring-primary' : 'border-border bg-card', !on && full ? 'opacity-60' : 'cursor-pointer')}>
          <input type="checkbox" className="size-6 shrink-0 accent-primary" checked={on} disabled={!on && full} onChange={() => toggle(i)} aria-label={venue.name} />
          <span className="min-w-0"><span className="look-heading block break-words font-semibold">{venue.name}</span><span className="block break-words text-small text-muted-foreground">{venue.address}</span></span>
        </label>;
      })}</div>
      {venues.length > STOPS_A_DAY && <p className="text-small text-muted-foreground">A plan has up to six stops a day, so you can choose six.</p>}
      <Button disabled={!ticked.length} onClick={() => { const [first, ...more] = ticked.map((i) => venues[i]); onPlan(first, more); }}>
        Create Plan{ticked.length ? ` (${ticked.length})` : ''}
      </Button>
    </DialogContent>
  </Dialog>;
}

/** Create Plan for what a post named: straight on with one venue, or the window above to choose from several. */
export function CreatePlanButton({ venues, onPlan, disabled }: { venues: SharedVenue[]; onPlan: PlanVenues; disabled?: boolean }) {
  const [choosing, setChoosing] = useState(false);
  if (!venues.length) return null;
  return <>
    <Button variant="outline" disabled={disabled} onClick={() => (venues.length === 1 ? onPlan(venues[0]) : setChoosing(true))}>Create Plan</Button>
    {choosing && <PlanVenuesDialog venues={venues} onClose={() => setChoosing(false)} onPlan={(venue, more) => { setChoosing(false); onPlan(venue, more); }} />}
  </>;
}
