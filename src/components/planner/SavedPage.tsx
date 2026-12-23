import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowUpDown, ChevronRight, Folder, MapPin, SlidersHorizontal, X } from 'lucide-react';
import type { Coord } from '../../lib/geolocation';
import { savedCandidate, venueKey, type PlannerVenue } from '../../lib/planner';
import { activeFilters, cuisinesOf, DIETS, GOOD_FOR, kmFrom, matchedTags, MAX_KM, noFilter, passesFilter, PLACE_SORTS, recentCollections, rememberCollection, sortPlaces, type PlaceFilter, type PlaceSort } from '../../lib/placeFilter';
import { suburbOf } from '../../lib/suburbs';
import type { Collection, SavedVenue } from '../../lib/supabase';
import { CATEGORIES, CATEGORY_LABELS, categoryOf, type Category } from '../../lib/taxonomy';
import { matchesVenueSearch } from '../../lib/venueSearch';
import { formatKm } from '../../lib/venueSort';
import { cn } from '../../lib/utils';
import { QuokkaLoading } from '../Quokka';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { Choices, PlaceRow, PlaceThumb, PlanPage, SearchBox, SectionTitle, TextButton, Tick } from './Calm';
import { useToast } from './useToast';

const PAGE = 20;
const SUBURBS = 10;
const optionRow = 'flex min-h-12 w-full items-center gap-3 border-b border-border text-left last:border-b-0';

/** My saved places: search first, then collections, what's near and what's new (founder, 22 Dec). Several are added at once. */
export function SavedPage({ owner, saved, loading, problem, room, day, at, atName, extra, onLocate, taken, collections, members, collectionId, onBack, onAdd, onMaps }: {
  /** MD's Settings, tracker 22: the distance bar, above the list. */
  extra?: ReactNode;
  owner: string; saved: SavedVenue[]; loading: boolean; problem: string;
  /** How many more places the day can take. */
  room: number; day: string;
  /** Where distances are measured from: the last stop, or the phone. */
  at: Coord | null; atName: string | null; onLocate: () => Promise<boolean>;
  /** The day a place is already on: this one can't be ticked again, another day can. */
  taken: (v: PlannerVenue) => { here: boolean; label: string } | null;
  collections: Collection[]; members: Record<string, string[]> | null; collectionId: string;
  onBack: () => void; onAdd: (venues: PlannerVenue[]) => void; onMaps: (query: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Category | 'all'>('all');
  const [suburb, setSuburb] = useState('');
  const [collection, setCollection] = useState(collectionId);
  const [sort, setSort] = useState<PlaceSort | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [filter, setFilter] = useState(noFilter);
  const [recent, setRecent] = useState(() => recentCollections(owner));
  const [picked, setPicked] = useState<Map<string, PlannerVenue>>(new Map());
  const [shown, setShown] = useState(PAGE);
  const [allSuburbs, setAllSuburbs] = useState(false);
  const [open, setOpen] = useState<'sort' | 'filter' | 'collections' | null>(null);
  const [toast, showToast] = useToast();
  const list = useRef<HTMLDivElement>(null);

  const venues = useMemo(() => saved.map((raw) => ({ ...raw, item: savedCandidate(raw), where: suburbOf(raw.address) })), [saved]);
  type Row = typeof venues[number];
  const ownIds = useMemo(() => new Set(saved.map((v) => v.id)), [saved]);
  const inCollection = (id: string) => Object.entries(members ?? {}).filter(([venue, ids]) => ownIds.has(venue) && ids.includes(id)).length;
  // Nearest first when there's somewhere to measure from; otherwise the newest.
  const order: [PlaceSort, boolean] = sort ? [sort, flipped] : at ? ['near', false] : ['date', true];
  const passing = (f: PlaceFilter) => venues.filter((v) => (category === 'all' || categoryOf(v) === category) && (!suburb || v.where === suburb)
    && (!collection || !!members?.[v.id]?.includes(collection)) && passesFilter(v, f, at) && matchesVenueSearch(v, query));
  const found = sortPlaces(passing(filter), order[0], order[1], at);
  const filters = activeFilters(filter);
  const landing = !query.trim() && category === 'all' && !suburb && !collection && !sort && !filters.length;

  const ranked = [...collections].sort((a, b) => {
    const place = (c: Collection) => { const i = recent.indexOf(c.id); return i < 0 ? Infinity : i; };
    const [x, y] = [place(a), place(b)];
    return x === y ? b.created_at.localeCompare(a.created_at) : x - y;
  });
  const change = (act: () => void) => { act(); setShown(PAGE); };
  const toTop = () => list.current?.scrollIntoView?.({ block: 'start' });
  const openCollection = (id: string) => { setRecent(rememberCollection(owner, id)); change(() => setCollection(id)); setOpen(null); toTop(); };
  const toggle = (v: PlannerVenue) => {
    const key = venueKey(v);
    if (!picked.has(key) && picked.size >= room) { showToast({ text: 'A day holds six places.' }); return; }
    setPicked((now) => { const next = new Map(now); if (!next.delete(key)) next.set(key, v); return next; });
  };
  const pickSort = async (next: PlaceSort) => {
    if (next === 'near' && !at && !await onLocate()) { showToast({ text: "Couldn't get your location. Add a place to the day first." }); return; }
    change(() => { setFlipped(next === order[0] ? !order[1] : false); setSort(next); });
  };
  const row = (v: Row) => {
    const on = taken(v.item); const km = kmFrom(at, v);
    const tags = matchedTags(v.tags, query);
    const extra = on?.label ?? (tags.length ? tags.join(', ') : km == null ? '' : km < 0.1 ? 'close by' : formatKm(km));
    return <PlaceRow key={v.id} name={v.name} line={[v.where ?? v.address, extra].filter(Boolean).join(' · ')} thumb={<PlaceThumb category={v.item.category} raw={v} />}
      on={picked.has(venueKey(v.item))} disabled={on?.here} onToggle={() => toggle(v.item)} />;
  };
  const collectionRow = (c: Collection) => <button key={c.id} type="button" className={optionRow} onClick={() => openCollection(c.id)}>
    <Folder size={20} className="shrink-0 text-info" aria-hidden /><span className="min-w-0 flex-1 truncate text-label">{c.name}</span>
    {members && <span className="text-small tabular-nums text-muted-foreground">{inCollection(c.id)}</span>}
  </button>;

  const landingPage = () => {
    const free = venues.filter((v) => !taken(v.item)?.here);
    const near = at ? sortPlaces(free.filter((v) => v.lat != null && v.lon != null), 'near', false, at).slice(0, 4) : [];
    const fresh = sortPlaces(free.filter((v) => !near.includes(v)), 'date', true, null).slice(0, 4);
    const count = new Map<string, number>();
    for (const v of venues) if (v.where) count.set(v.where, (count.get(v.where) ?? 0) + 1);
    const suburbs = [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    return <>
      {ranked.length > 0 && <><SectionTitle action={ranked.length > 3 && <TextButton onClick={() => setOpen('collections')}>See more</TextButton>}>Collections</SectionTitle>
        <div>{ranked.slice(0, 3).map(collectionRow)}</div></>}
      {near.length > 0 && <section aria-label="Near you"><SectionTitle>Near {atName ?? 'you'}</SectionTitle>{near.map(row)}</section>}
      {fresh.length > 0 && <section aria-label="Recently saved"><SectionTitle>Recently saved</SectionTitle>{fresh.map(row)}</section>}
      {suburbs.length > 0 && <><SectionTitle>Your {venues.length} {venues.length === 1 ? 'place' : 'places'} by suburb</SectionTitle>
        <div>{(allSuburbs ? suburbs : suburbs.slice(0, SUBURBS)).map(([name, n]) => <button key={name} type="button" className={optionRow} onClick={() => { change(() => setSuburb(name)); toTop(); }}>
          <span className="min-w-0 flex-1 truncate text-label">{name}</span><span className="text-small tabular-nums text-muted-foreground">{n}</span><ChevronRight size={18} className="shrink-0 text-info" aria-hidden />
        </button>)}</div>
        {!allSuburbs && suburbs.length > SUBURBS && <TextButton onClick={() => setAllSuburbs(true)}>Show all {suburbs.length} suburbs</TextButton>}</>}
    </>;
  };

  const n = picked.size;
  return <PlanPage title="Saved places" note={day} onBack={onBack} toast={toast}
    dock={n > 0 && <button type="button" className="btn-primary w-full shadow-2" onClick={() => onAdd([...picked.values()])}>Add {n} {n === 1 ? 'place' : 'places'}</button>}>
    <SearchBox label="Name, category, suburb, tag" value={query} onChange={(text) => change(() => setQuery(text))} />
    <Choices label="Category" className="mt-1 grid grid-cols-4" value={category} onChange={(c) => change(() => setCategory(c))}
      options={[{ value: 'all', label: 'All' }, ...CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c] }))]} />
    <div className="mt-1 flex justify-between gap-3 border-y border-border">
      <TextButton icon={<ArrowUpDown size={18} aria-hidden />} label={`Sort by: ${PLACE_SORTS[order[0]][order[1] ? 'flipped' : 'first']}`} onClick={() => setOpen('sort')}>{PLACE_SORTS[order[0]][order[1] ? 'flipped' : 'first']}</TextButton>
      <TextButton icon={<SlidersHorizontal size={18} aria-hidden />} onClick={() => setOpen('filter')}>{filters.length ? `Filter (${filters.length})` : 'Filter'}</TextButton>
    </div>
    {extra}
    <div ref={list} className="scroll-mt-20">
      {loading || (collection && !members) ? <QuokkaLoading label="Loading your saved places…" />
        : !venues.length ? problem ? <p role="alert" className="py-6 text-destructive-text">{problem}</p> : <p className="py-6 text-muted-foreground">No saved places yet. Search on Maps finds any place.</p>
        : landing ? landingPage() : <>
          {filters.length > 0 && <div className="flex flex-wrap gap-x-4 pt-1">{filters.map((f) => <button key={f.label} type="button" aria-label={`Remove filter ${f.label}`} onClick={() => change(() => setFilter(f.without))}
            className="inline-flex min-h-11 items-center gap-1 text-label text-primary-text">{f.label}<X size={15} aria-hidden /></button>)}</div>}
          <SectionTitle action={(suburb || collection) && <TextButton onClick={() => change(() => { setSuburb(''); setCollection(''); })}>All places</TextButton>}>
            {[collections.find((c) => c.id === collection)?.name, suburb, `${found.length} saved`].filter(Boolean).join(', ')}</SectionTitle>
          {!found.length && <p className="py-2 text-muted-foreground">No saved places match. Try fewer filters or other words.</p>}
          <div role="group" aria-label="Saved places">{found.slice(0, shown).map(row)}</div>
          {found.length > shown && <TextButton onClick={() => setShown(shown + PAGE)}>Show {Math.min(PAGE, found.length - shown)} more</TextButton>}
        </>}
      {query.trim() && <div><TextButton icon={<MapPin size={18} className="shrink-0" aria-hidden />} onClick={() => onMaps(query.trim())}>Look for “{query.trim()}” on Maps</TextButton></div>}
    </div>

    <Dialog open={open === 'sort'} onOpenChange={(o) => { if (!o) setOpen(null); }}><DialogContent className="max-w-sm">
      <DialogHeader><DialogTitle className="plain-title">Sort by</DialogTitle><DialogDescription>Tap the same one again to flip it.</DialogDescription></DialogHeader>
      <div>{(Object.keys(PLACE_SORTS) as PlaceSort[]).map((k) => {
        const on = order[0] === k; const s = PLACE_SORTS[k];
        return <button key={k} type="button" aria-pressed={on} className={optionRow} onClick={() => void pickSort(k)}>
          <span className={cn('flex-1', on && 'text-label')}>{s.label}</span>
          <span className={cn('text-small', on ? 'font-semibold text-primary-text' : 'text-muted-foreground')}>{on && order[1] ? s.flipped : s.first}</span>
          {on && <ArrowUpDown size={18} className="shrink-0 text-info" aria-hidden />}
        </button>;
      })}</div>
    </DialogContent></Dialog>
    <Dialog open={open === 'collections'} onOpenChange={(o) => { if (!o) setOpen(null); }}><DialogContent className="max-w-sm">
      <DialogHeader><DialogTitle className="plain-title">Collections</DialogTitle><DialogDescription className="sr-only">Choose a collection to open.</DialogDescription></DialogHeader>
      <div>{ranked.map(collectionRow)}</div>
    </DialogContent></Dialog>
    {open === 'filter' && <FilterWindow value={filter} onChange={(f) => change(() => setFilter(f))} count={passing(filter).length} cuisines={cuisinesOf(saved)} at={at} atName={atName} onLocate={onLocate} onClose={() => setOpen(null)} />}
  </PlanPage>;
}

function FilterWindow({ value: f, onChange, count, cuisines, at, atName, onLocate, onClose }: {
  value: PlaceFilter; onChange: (f: PlaceFilter) => void; count: number; cuisines: { key: string; label: string }[];
  at: Coord | null; atName: string | null; onLocate: () => Promise<boolean>; onClose: () => void;
}) {
  const [section, setSection] = useState<'cuisine' | 'goodFor' | 'dietary' | null>(null);
  const [noPlace, setNoPlace] = useState(false);
  // An opened section comes up under the title, so its choices are in sight.
  const middle = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const top = middle.current?.querySelector('[data-open="true"]');
    if (middle.current && top) middle.current.scrollTop += top.getBoundingClientRect().top - middle.current.getBoundingClientRect().top;
  }, [section]);
  const many = (key: 'cuisine' | 'goodFor' | 'dietary', title: string, options: { key: string; label: string }[], note?: string) => {
    const on = section === key; const chosen = options.filter((o) => f[key].includes(o.key)).map((o) => o.label);
    return <div data-open={on} className="border-b border-border">
      <button type="button" aria-expanded={on} className="flex min-h-[52px] w-full items-center gap-3 text-left" onClick={() => setSection(on ? null : key)}>
        <span className="text-label">{title}</span><span className={cn('min-w-0 flex-1 truncate text-right text-small', chosen.length ? 'text-primary-text' : 'text-muted-foreground')}>{chosen.join(', ') || 'Any'}</span>
        <ChevronRight size={18} className={cn('shrink-0 text-info transition-transform motion-reduce:transition-none', on && 'rotate-90')} aria-hidden />
      </button>
      {on && <div className="pb-2">{options.length ? <div role="group" aria-label={title} className="grid grid-cols-2 gap-x-3">{options.map((o) => {
        const has = f[key].includes(o.key);
        return <button key={o.key} type="button" role="checkbox" aria-checked={has} className="flex min-h-12 items-center gap-2.5 text-left text-small"
          onClick={() => onChange({ ...f, [key]: has ? f[key].filter((x) => x !== o.key) : [...f[key], o.key] })}><Tick on={has} />{o.label}</button>;
      })}</div> : <p className="py-2 text-small text-muted-foreground">None of your saved places have a cuisine tag yet.</p>}
      {note && <p className="py-2 text-small text-muted-foreground">{note}</p>}</div>}
    </div>;
  };
  const rated = [{ value: 0, label: 'Any' }, { value: 3, label: '3+' }, { value: 4, label: '4+' }, { value: 5, label: '5' }];
  return <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}><DialogContent className="max-w-sm">
    <DialogHeader><DialogTitle className="plain-title">Filter</DialogTitle><DialogDescription className="sr-only">Choose which saved places to show.</DialogDescription></DialogHeader>
    {/* Only the middle scrolls, so the title, the X and the buttons stay in sight. */}
    <div ref={middle} className="-mx-5 max-h-[max(9rem,calc(100dvh-19rem))] overflow-y-auto overscroll-contain px-5 sm:-mx-6 sm:px-6">
      <div className="flex justify-between gap-3"><label htmlFor="filter-km" className="text-label">Distance</label><span className="text-label text-primary-text">{f.km ? `Within ${f.km} km` : 'Any distance'}</span></div>
      <input id="filter-km" type="range" min={1} max={MAX_KM + 1} disabled={!at} value={f.km || MAX_KM + 1} aria-valuetext={f.km ? `Within ${f.km} kilometres` : 'Any distance'}
        onChange={(e) => { const km = Number(e.target.value); onChange({ ...f, km: km > MAX_KM ? 0 : km }); }} className="h-11 w-full accent-primary disabled:opacity-40" />
      {at ? <p className="text-small text-muted-foreground">{atName ? `From your last stop, ${atName}` : 'From where you are now'}</p>
        : <><TextButton onClick={() => void onLocate().then((ok) => setNoPlace(!ok))}>Use my location</TextButton>{noPlace && <p role="alert" className="text-small text-destructive-text">Couldn't get your location. Add a place to the day first.</p>}</>}
      <h3 className="plain-title pt-4 text-label">Visited</h3>
      {/* A place not visited yet has no rating of yours, so the two never fight. */}
      <Choices label="Visited" value={f.been === null ? 'any' : f.been ? 'yes' : 'no'} options={[{ value: 'any', label: 'Any' }, { value: 'no', label: 'Not yet' }, { value: 'yes', label: 'Been' }]}
        onChange={(v) => onChange({ ...f, been: v === 'any' ? null : v === 'yes', mine: v === 'no' ? 0 : f.mine })} />
      <h3 className="plain-title pt-4 text-label">Your rating</h3>
      <Choices label="Your rating" value={f.mine} options={rated} onChange={(mine) => onChange({ ...f, mine, been: mine && f.been === false ? null : f.been })} />
      <div className="mt-3 border-t border-border">
        {many('cuisine', 'Cuisine', cuisines)}{many('goodFor', 'Good for', GOOD_FOR)}
        {many('dietary', 'Dietary', DIETS, 'Based on tags people added. With an allergy, always check with the venue.')}
      </div>
    </div>
    <div className="flex items-center gap-4">
      <TextButton className="shrink-0" disabled={!activeFilters(f).length} onClick={() => onChange(noFilter())}>Clear all</TextButton>
      <button type="button" className="btn-primary min-w-0 flex-1" onClick={onClose}>{count ? `Show ${count} ${count === 1 ? 'place' : 'places'}` : 'No places match'}</button>
    </div>
  </DialogContent></Dialog>;
}
