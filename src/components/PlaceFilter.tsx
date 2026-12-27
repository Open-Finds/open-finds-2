import { useState } from 'react';
import { Check, ChevronDown, EyeOff, LocateFixed } from 'lucide-react';
import { Input } from './ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { CATEGORIES, CATEGORY_LABELS, tagLabel } from '../lib/taxonomy';
import { CATEGORY_ICONS } from '../lib/categoryIcons';
import { AVOIDABLE, DISTANCES, NO_CHOICES, dietLabel, howMany, type Choices } from '../lib/discoverPlaces';
import { DIETS } from '../lib/placeFilter';

/** Discover's filter: one button for what was a row of them (founder, 27 Dec 2026). Nothing behind it changes until Show places. */
export function PlaceFilter({ choices, near, needs, avoid, onClose, onDone }: {
  choices: Choices; /** "Newtown". */ near: string; /** Their dietary needs, from Settings. */ needs: string[]; /** What they never want. Null: it could not be read, so it can't be changed now. */ avoid: string[] | null;
  onClose: () => void; onDone: (choices: Choices, avoid: string[] | null) => void;
}) {
  const [draft, setDraft] = useState(choices), [never, setNever] = useState(avoid ?? []), [showNever, setShowNever] = useState(false);
  const flip = (list: string[], one: string) => list.includes(one) ? list.filter((x) => x !== one) : [...list, one];
  // Their own needs first.
  const diets = [...DIETS].sort((a, b) => Number(needs.includes(b.key)) - Number(needs.includes(a.key)));
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="max-w-sm"><div className="grid min-w-0 gap-5">
      <DialogHeader><DialogTitle>Filter</DialogTitle><DialogDescription className="sr-only">Choose which places Discover shows.</DialogDescription></DialogHeader>
      <div className="grid gap-2"><h3 className="text-label" id="filter-kind">Kind of place</h3>
        <div role="group" aria-labelledby="filter-kind" className="flex flex-wrap gap-2">{CATEGORIES.map((c) => { const Icon = CATEGORY_ICONS[c], on = draft.categories.includes(c);
          return <button key={c} type="button" aria-pressed={on} className="btn-ai-soft px-4" onClick={() => setDraft({ ...draft, categories: on ? draft.categories.filter((x) => x !== c) : [...draft.categories, c] })}>{on ? <Check size={18} aria-hidden /> : <Icon size={18} aria-hidden />}{CATEGORY_LABELS[c]}</button>; })}</div></div>
      <div className="grid gap-2"><h3 className="text-label" id="filter-diet">Dietary</h3>
        <p className="text-small text-muted-foreground">Only places marked for it by people who saved them. Always check with the venue.{needs.length > 0 && ` Food that clashes with ${needs.map((n) => dietLabel(n).toLowerCase()).join(', ')} is already kept out where we can tell.`}</p>
        <div role="group" aria-labelledby="filter-diet" className="flex flex-wrap gap-2">{diets.map((d) => { const on = draft.diets.includes(d.key);
          return <button key={d.key} type="button" aria-pressed={on} className="btn-ai-soft px-4" onClick={() => setDraft({ ...draft, diets: flip(draft.diets, d.key) })}>{on && <Check size={18} aria-hidden />}{d.label}</button>; })}</div></div>
      <div className="grid gap-2"><h3 className="text-label" id="filter-far">How far from {near}</h3>
        <div role="group" aria-labelledby="filter-far" className="flex flex-wrap gap-2">{[...DISTANCES, null].map((km) =>
          <button key={km ?? 'any'} type="button" aria-pressed={draft.km === km} className="btn-ai-soft px-4 tabular-nums" onClick={() => setDraft({ ...draft, km })}>{draft.km === km && <Check size={18} aria-hidden />}{km ? `${km} km` : 'Any'}</button>)}</div></div>
      {avoid && <div className="grid gap-2">
        <button type="button" aria-expanded={showNever} className="flex min-h-11 w-full items-center gap-2 text-left" onClick={() => setShowNever(!showNever)}>
          <EyeOff size={18} className="shrink-0" aria-hidden /><span className="min-w-0 flex-1"><span className="block text-label">Never show me</span><span className="block text-small text-muted-foreground">{never.length ? never.map(tagLabel).join(', ') : 'Kinds of place or food you don’t want'}</span></span>
          <ChevronDown size={20} className={`shrink-0 transition-transform motion-reduce:transition-none ${showNever ? 'rotate-180' : ''}`} aria-hidden /></button>
        {showNever && <><p className="text-small text-muted-foreground">These stay out until you change it here. A search still finds them.</p>
          <div role="group" aria-label="Never show me" className="flex flex-wrap gap-2">{AVOIDABLE.map((tag) => <button key={tag} type="button" aria-pressed={never.includes(tag)} className="btn-ai-soft px-4" onClick={() => setNever(flip(never, tag))}>{never.includes(tag) && <EyeOff size={18} aria-hidden />}{tagLabel(tag)}</button>)}</div></>}
      </div>}
      <div className="flex gap-2">
        <button type="button" className="btn-ghost" disabled={!howMany(draft)} onClick={() => setDraft(NO_CHOICES)}>Clear all</button>
        <button type="button" className="btn-primary flex-1" onClick={() => onDone(draft, avoid && never)}>Show places</button></div>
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
