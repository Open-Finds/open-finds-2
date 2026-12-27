import { useState } from 'react';
import { Check, LocateFixed } from 'lucide-react';
import { Input } from './ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { SegmentedControl } from './ui/segmented-control';
import { CATEGORIES, CATEGORY_LABELS } from '../lib/taxonomy';
import { CATEGORY_ICONS } from '../lib/categoryIcons';
import { DISTANCES, NO_CHOICES, howMany, type Choices } from '../lib/discoverPlaces';

/** Discover's filter: one button for what was a row of them (founder, 27 Dec 2026). Nothing behind it changes until Show places. */
export function PlaceFilter({ choices, near, onClose, onDone }: { choices: Choices; /** "Newtown". */ near: string; onClose: () => void; onDone: (choices: Choices) => void }) {
  const [draft, setDraft] = useState(choices);
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="max-w-sm"><div className="grid min-w-0 gap-5">
      <DialogHeader><DialogTitle>Filter</DialogTitle><DialogDescription className="sr-only">Choose which places Discover shows.</DialogDescription></DialogHeader>
      <div className="grid gap-2"><h3 className="text-label">Saved by</h3>
        <SegmentedControl ariaLabel="Saved by" tone="brand" value={draft.friends ? 'friends' : 'all'} onChange={(v) => setDraft({ ...draft, friends: v === 'friends' })}
          options={[{ value: 'all', label: 'Everyone' }, { value: 'friends', label: 'My friends' }]} className="grid w-full grid-cols-2 [&>button]:min-h-11" /></div>
      <div className="grid gap-2"><h3 className="text-label" id="filter-kind">Kind of place</h3>
        <div role="group" aria-labelledby="filter-kind" className="flex flex-wrap gap-2">{CATEGORIES.map((c) => { const Icon = CATEGORY_ICONS[c], on = draft.categories.includes(c);
          return <button key={c} type="button" aria-pressed={on} className="btn-ai-soft px-4" onClick={() => setDraft({ ...draft, categories: on ? draft.categories.filter((x) => x !== c) : [...draft.categories, c] })}>{on ? <Check size={18} aria-hidden /> : <Icon size={18} aria-hidden />}{CATEGORY_LABELS[c]}</button>; })}</div></div>
      <div className="grid gap-2"><h3 className="text-label" id="filter-far">How far from {near}</h3>
        <div role="group" aria-labelledby="filter-far" className="flex flex-wrap gap-2">{[...DISTANCES, null].map((km) =>
          <button key={km ?? 'any'} type="button" aria-pressed={draft.km === km} className="btn-ai-soft px-4 tabular-nums" onClick={() => setDraft({ ...draft, km })}>{draft.km === km && <Check size={18} aria-hidden />}{km ? `${km} km` : 'Any'}</button>)}</div></div>
      <div className="flex gap-2">
        <button type="button" className="btn-ghost" disabled={!howMany(draft)} onClick={() => setDraft(NO_CHOICES)}>Clear all</button>
        <button type="button" className="btn-primary flex-1" onClick={() => onDone(draft)}>Show places</button></div>
    </div></DialogContent>
  </Dialog>;
}

/** Where to look: a suburb, or where they are. */
export function WhereWindow({ busy, error, onClose, onHere, onSuburb }: { busy: boolean; error: string; onClose: () => void; onHere: () => void; onSuburb: (text: string) => void }) {
  const [text, setText] = useState('');
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="max-w-sm"><form className="grid min-w-0 gap-4" onSubmit={(e) => { e.preventDefault(); if (text.trim() && !busy) onSuburb(text.trim()); }}>
      <DialogHeader><DialogTitle>Where should we look?</DialogTitle><DialogDescription>Type a suburb, or use where you are now.</DialogDescription></DialogHeader>
      <div className="grid gap-1.5"><label htmlFor="feed-suburb" className="text-label">Suburb or postcode</label>
        <Input id="feed-suburb" value={text} onChange={(e) => setText(e.target.value)} maxLength={60} autoComplete="off" enterKeyHint="search" placeholder="Newtown or 2042" /></div>
      {error && <p role="alert" className="text-small text-destructive-text">{error}</p>}
      <button type="submit" className="btn-primary" disabled={!text.trim() || busy}>{busy ? 'Finding it…' : 'Look here'}</button>
      <button type="button" className="btn-ai-soft h-12" disabled={busy} onClick={onHere}><LocateFixed size={18} aria-hidden />Use my location</button>
    </form></DialogContent>
  </Dialog>;
}
