import { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { SegmentedControl } from './ui/segmented-control';
import { REACH_MODES, reachKm, reachLabel, reachMinutes, type Reach } from '../lib/quickFind';

/** How far to look: walking, public transport or driving, then a distance in 1 km steps (founder, 24 Dec 2026). */
export function ReachDialog({ reach, count, onClose, onDone }: {
  reach: Reach; /** How many cards a choice would leave, or null when there are none to count yet. */ count: (reach: Reach) => number | null;
  onClose: () => void; onDone: (reach: Reach) => void;
}) {
  // Nothing behind the window moves until Show is tapped: every new front card would pay for a photo.
  const [draft, setDraft] = useState(reach);
  const mode = REACH_MODES.find((m) => m.id === draft.mode)!;
  const km = draft.km[draft.mode];
  const set = (next: number) => setDraft({ ...draft, km: { ...draft.km, [draft.mode]: Math.min(mode.max, Math.max(1, next)) } });
  const left = count(draft);
  const minutes = reachMinutes(draft.mode, km);
  const any = !Number.isFinite(reachKm(draft));
  const step = 'grid size-11 shrink-0 place-items-center rounded-full text-info hover:bg-muted disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-sm"><div className="min-w-0">
        <DialogHeader>
          <DialogTitle>How far?</DialogTitle>
          <DialogDescription>How are you getting there?</DialogDescription>
        </DialogHeader>
        <SegmentedControl ariaLabel="How you are getting there" tone="brand" value={draft.mode} onChange={(next) => setDraft({ ...draft, mode: next })}
          options={REACH_MODES.map((m) => ({ value: m.id, label: m.label, icon: m.Icon }))}
          className="mt-3 grid w-full grid-cols-3 [&>button]:min-h-14 [&>button]:min-w-0 [&>button]:flex-col [&>button]:gap-0.5 [&>button]:whitespace-normal [&>button]:px-1" />
        <div className="mt-5 flex items-baseline justify-between gap-3">
          <label htmlFor="quick-find-km" className="text-label">Distance</label>
          <span className="text-body font-semibold tabular-nums text-primary-text">{any ? 'Any distance' : `Within ${km} km`}</span>
        </div>
        <div className="mt-1 flex items-center gap-1">
          <button type="button" className={step} aria-label="1 km less" disabled={km <= 1} onClick={() => set(km - 1)}><Minus size={20} aria-hidden /></button>
          <input id="quick-find-km" type="range" min={1} max={mode.max} step={1} value={km} aria-valuetext={any ? 'Any distance' : `Within ${km} kilometres`}
            onChange={(e) => set(Number(e.target.value))} className="h-11 w-full min-w-0 flex-1 accent-primary" />
          <button type="button" className={step} aria-label="1 km more" disabled={km >= mode.max} onClick={() => set(km + 1)}><Plus size={20} aria-hidden /></button>
        </div>
        <p className="min-h-5 text-small text-muted-foreground">{minutes === null ? 'Day trips too.' : `Up to about ${minutes} min ${mode.by}.`}</p>
        <button type="button" className="btn-primary mt-5 w-full tabular-nums" onClick={() => onDone(draft)}>
          {left === null ? `Look ${any ? 'any distance' : `within ${reachLabel(draft)}`}` : left === 0 ? 'Nothing left this close' : `Show ${left} ${left === 1 ? 'place' : 'places'}`}
        </button>
      </div></DialogContent>
    </Dialog>
  );
}
