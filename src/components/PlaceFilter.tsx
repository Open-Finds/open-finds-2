import { useEffect, useState } from 'react';
import { EyeOff, Leaf, LocateFixed } from 'lucide-react';
import { Input } from './ui/input';
import { SegmentedControl } from './ui/segmented-control';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { FilterEnd, KindTiles, OptionLine, TickList } from './FilterParts';
import { tagLabel } from '../lib/taxonomy';
import { AVOIDABLE, DISTANCES, NO_CHOICES, dietLabel, howMany, type Choices } from '../lib/discoverPlaces';
import { DIETS } from '../lib/placeFilter';

const COUNT_WAIT_MS = 250;
const avoidable = (family: string) => AVOIDABLE.filter((tag) => tag.startsWith(family)).map((key) => ({ key, label: tagLabel(key) }));

/** Discover's filter: one button for what was a row of them (founder, 27 Dec 2026). Nothing behind it changes until Show. */
export function PlaceFilter({ choices, near, needs, avoid, count, filledUnder = 0, onClose, onDone }: {
  /** Fewer than this and the page adds some from Google, which nobody can count before asking: then the button says "2+". */ filledUnder?: number;
  choices: Choices; /** "Newtown". */ near: string; /** Their dietary needs, from Settings. */ needs: string[]; /** What they never want. Null: it could not be read, so it can't be changed now. */ avoid: string[] | null;
  /** How many places these would show. Free. */ count: (choices: Choices) => Promise<number>; onClose: () => void; onDone: (choices: Choices, avoid: string[] | null) => void;
}) {
  const [draft, setDraft] = useState(choices), [never, setNever] = useState(avoid ?? []), [list, setList] = useState<'diets' | 'never' | null>(null), [found, setFound] = useState<number | null>(null);
  const some = howMany(draft) > 0, sameNever = [...never].sort().join() === [...(avoid ?? [])].sort().join();
  useEffect(() => {
    setFound(null);
    // What they never want is only known to the database once it is kept, so no number is better than a wrong one.
    if (!some || !sameNever) return;
    let live = true;
    const timer = window.setTimeout(() => { count(draft).then((n) => { if (live) setFound(n); }, () => {}); }, COUNT_WAIT_MS);
    return () => { live = false; window.clearTimeout(timer); };
  }, [draft, some, sameNever, count]);
  const more = (n: number) => n < filledUnder && !draft.diets.length;
  // Their own needs first.
  const diets = [...DIETS].sort((a, b) => Number(needs.includes(b.key)) - Number(needs.includes(a.key))).map((d) => ({ ...d, hint: needs.includes(d.key) ? 'From your settings' : undefined }));
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="max-w-sm" onEscapeKeyDown={(e) => { if (list) { e.preventDefault(); setList(null); } }}>
      {list === 'diets' ? <TickList title="Dietary needs" groups={[{ items: diets }]} value={draft.diets} onChange={(d) => setDraft({ ...draft, diets: d })} onBack={() => setList(null)}
        about={<>Shows only places somebody marked for it. Always check with the venue.{needs.length > 0 && ` Food that clashes with ${needs.map((n) => dietLabel(n).toLowerCase()).join(', ')} is already kept out where we can tell.`}</>} />
      : list === 'never' ? <TickList title="Never show me" about="These stay out until you change it here. A search still finds them." value={never} onChange={setNever} onBack={() => setList(null)}
        groups={[{ name: 'Kinds of place', items: avoidable('category:') }, { name: 'Food and drink', items: avoidable('specialty:') }, { name: 'Cuisines', items: avoidable('cuisine:') }]} />
      : <div className="grid min-w-0 gap-4">
        <DialogHeader><DialogTitle>Filter</DialogTitle><DialogDescription className="sr-only">Choose which places Discover shows.</DialogDescription></DialogHeader>
        <KindTiles value={draft.categories} onChange={(categories) => setDraft({ ...draft, categories })} />
        <section className="grid gap-2"><h3 className="text-label">How far from {near}?</h3>
          <SegmentedControl tone="frame" ariaLabel={`How far from ${near}?`} value={String(draft.km ?? 'any')} onChange={(km) => setDraft({ ...draft, km: km === 'any' ? null : Number(km) })}
            options={[...DISTANCES.map((km) => ({ value: String(km), label: `${km} km` })), { value: 'any', label: 'Any' }]} className="grid w-full grid-cols-5 tabular-nums [&>button]:min-h-11 [&>button]:min-w-0 [&>button]:px-0" /></section>
        <div className="border-b border-border">
          <OptionLine icon={Leaf} title="Dietary needs" value={draft.diets.map(dietLabel).join(', ') || 'Any'} set={!!draft.diets.length} onClick={() => setList('diets')} />
          {avoid && <OptionLine icon={EyeOff} title="Never show me" value={never.map(tagLabel).join(', ') || 'Nothing hidden'} set={!!never.length} onClick={() => setList('never')} />}
        </div>
        <div className="-mt-4 [&>div]:border-t-0"><FilterEnd clearable={some} onClear={() => setDraft(NO_CHOICES)} onShow={() => onDone(draft, avoid && never)}><span role="status">{found === null || (!found && more(found)) ? 'Show places' : `Show ${found}${more(found) ? '+' : ''} ${found === 1 && !more(found) ? 'place' : 'places'}`}</span></FilterEnd></div>
      </div>}
    </DialogContent>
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
